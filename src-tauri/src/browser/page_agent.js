// Lens Browser page agent. Injected into the main frame of every tab before page scripts run.
//
// Lens talks to it only through `webview.eval_with_callback("__lensAgent.run(<nonce>, <cmd>)")`:
// the page never gets Tauri IPC. Everything it returns is treated by Lens as untrusted data.
// Captured natives (click, value setters, fetch, JSON) are taken before page scripts can patch
// them, and `__lensAgent` is a frozen, non-configurable global.
(() => {
  if (window.top !== window || window.__lensAgent) return;
  const W = window;
  const D = document;
  const JSONs = JSON.stringify.bind(JSON);
  const JSONp = JSON.parse.bind(JSON);
  const natClick = HTMLElement.prototype.click;
  const natFetch = W.fetch ? W.fetch.bind(W) : null;
  const inputSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  const areaSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
  const selectSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
  const TEXT_CAP = 200000;
  const refs = new Map(); // ref number → element (rebuilt by each snapshot)
  const jobs = new Map(); // async jobs (captions) → result
  const events = []; // context-menu choices waiting for Lens to collect
  let muted = false;
  let menuHost = null;

  const clip = (s, n) => (s && s.length > n ? s.slice(0, n) : s || "");
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
  };
  const labelOf = (el) => {
    if (el.labels && el.labels.length) return clean(el.labels[0].textContent);
    const by = el.getAttribute("aria-labelledby");
    if (by) return clean(by.split(/\s+/).map((id) => (D.getElementById(id) || {}).textContent || "").join(" "));
    return clean(el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("title") || "");
  };
  const isCaptcha = (el) => {
    const s = `${el.id} ${el.className} ${el.getAttribute("name") || ""} ${el.src || ""}`.toLowerCase();
    return /captcha|recaptcha|hcaptcha|turnstile|cf-chl/.test(s);
  };
  const formFlags = (form) => {
    if (!form) return { pw: false, card: false };
    const pw = !!form.querySelector('input[type="password"]');
    const card = !!form.querySelector('input[autocomplete^="cc-"],input[name*="card" i],input[name*="cvc" i],input[name*="cvv" i]') ||
      /stripe|braintree|adyen|checkout|payment|paypal/i.test(form.getAttribute("action") || "");
    return { pw, card };
  };
  const pageHasPassword = () => [...D.querySelectorAll('input[type="password"]')].some(visible);
  const captchaOnPage = () => [...D.querySelectorAll("iframe,div")].slice(0, 400).some((e) => isCaptcha(e) && visible(e));

  function targetOf(el) {
    const form = el.form || el.closest("form");
    const f = formFlags(form);
    return {
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute("role") || "",
      inputType: (el.getAttribute("type") || "").toLowerCase(),
      name: clip(el.getAttribute("name") || el.id || "", 80),
      label: clip(labelOf(el), 160),
      text: clip(clean(el.innerText || el.value || ""), 160),
      autocomplete: (el.getAttribute("autocomplete") || "").toLowerCase(),
      href: el.href ? String(el.href).slice(0, 2048) : "",
      inForm: !!form,
      formHasPassword: f.pw,
      formHasCard: f.card,
      isCaptcha: isCaptcha(el) || (!!form && [...form.querySelectorAll("iframe")].some(isCaptcha)),
    };
  }

  // ---- Readable text (a small readability: main/article, minus nav, ads and boilerplate) ----
  function readable() {
    const root = D.querySelector("article, main, [role=main]") || D.body;
    if (!root) return "";
    const skip = /^(nav|header|footer|aside|script|style|noscript|svg|form|button|iframe)$/i;
    const out = [];
    const walk = (n) => {
      if (out.join("").length > TEXT_CAP) return;
      if (n.nodeType === 3) {
        const t = n.textContent.replace(/\s+/g, " ");
        if (t.trim()) out.push(t);
        return;
      }
      if (n.nodeType !== 1 || skip.test(n.tagName)) return;
      const cls = `${n.className}`.toLowerCase();
      if (/\b(ad|ads|advert|cookie|banner|promo|newsletter|share|social|related)\b/.test(cls)) return;
      const tag = n.tagName;
      if (/^H[1-6]$/.test(tag)) out.push(`\n\n${"#".repeat(Number(tag[1]))} `);
      else if (tag === "LI") out.push("\n- ");
      else if (/^(P|DIV|SECTION|BR|TR|BLOCKQUOTE|PRE)$/.test(tag)) out.push("\n");
      if (tag === "A" && n.href && /^https?:/.test(n.href)) {
        const t = clean(n.textContent);
        if (t) { out.push(`[${t}](${n.href})`); return; }
      }
      for (const c of n.childNodes) walk(c);
    };
    walk(root);
    return clip(out.join("").replace(/\n{3,}/g, "\n\n").trim(), TEXT_CAP);
  }

  // Lines that mention money, fees or irreversibility — shown on the approval card.
  function notes() {
    const text = (D.body && D.body.innerText) || "";
    const lines = text.split(/\n+/).map(clean).filter((l) => l.length > 6 && l.length < 220);
    const hits = lines.filter((l) => /(\$|€|£)\s?\d|\bfee\b|no[- ]show|non[- ]refundable|cannot be undone|charged|cancellation/i.test(l));
    return [...new Set(hits)].slice(0, 6);
  }

  function snapshot() {
    refs.clear();
    const sel = 'a[href],button,input,select,textarea,[role=button],[role=link],[role=checkbox],[role=tab],[contenteditable="true"],summary';
    const els = [...D.querySelectorAll(sel)].filter(visible).slice(0, 250);
    const elements = els.map((el, i) => {
      refs.set(i + 1, el);
      const r = el.getBoundingClientRect();
      return { ref: i + 1, ...targetOf(el), rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] };
    });
    return {
      url: location.href,
      title: D.title,
      lang: D.documentElement.lang || "",
      text: readable(),
      elements,
      notes: notes(),
      hasPasswordField: pageHasPassword(),
      captcha: captchaOnPage(),
      scrollY: W.scrollY,
    };
  }

  // ---- Compact snapshot: the page as a short outline for agents (docs/AGENT_CLI.md) ----
  // Document order, accessibility-tree style: headings, short text lines and the interactive
  // elements as "[n] role "name"" with the same numbers `act` and `describe` use. Repeated
  // lines are dropped, every line is capped, and the whole outline stops at `max` characters.
  function compact(max) {
    refs.clear();
    const cap = Math.max(800, Math.min(Number(max) || 6000, 40000));
    const SEL = 'a[href],button,input,select,textarea,[role=button],[role=link],[role=checkbox],[role=tab],[role=switch],[role=menuitem],[contenteditable="true"],summary';
    const skip = /^(script|style|noscript|svg|template|iframe|canvas|head)$/i;
    const lines = [];
    const seen = new Set();
    let used = 0;
    let n = 0;
    let full = false;
    const push = (line) => {
      const l = line.length > 200 ? line.slice(0, 199) + "…" : line;
      if (!l.trim() || seen.has(l)) return;
      if (used + l.length + 1 > cap) { full = true; return; }
      seen.add(l);
      lines.push(l);
      used += l.length + 1;
    };
    const short = (href) => {
      try { const u = new URL(href); return u.origin === location.origin ? (u.pathname + u.search).slice(0, 80) : (u.host + u.pathname).slice(0, 80); } catch { return ""; }
    };
    const roleOf = (el) => {
      const r = el.getAttribute("role");
      if (r) return r;
      const t = el.tagName;
      if (t === "A") return "link";
      if (t === "BUTTON" || t === "SUMMARY") return "button";
      if (t === "SELECT") return "select";
      if (t === "TEXTAREA") return "textbox";
      if (el.isContentEditable) return "textbox";
      const ty = (el.getAttribute("type") || "text").toLowerCase();
      if (ty === "checkbox" || ty === "radio") return ty;
      if (ty === "submit" || ty === "button" || ty === "reset" || ty === "image") return "button";
      if (ty === "password") return "password";
      if (ty === "hidden") return "";
      return "textbox";
    };
    // A label's own words, without the text of the control inside it (a select's options).
    const nameOf = (el) => {
      const lab = el.labels && el.labels[0];
      if (lab) {
        const own = [...lab.childNodes].filter((c) => c.nodeType === 3 || !(c.matches && c.matches("select,input,textarea,button"))).map((c) => c.textContent).join(" ");
        if (clean(own)) return own;
      }
      return labelOf(el) || (el.tagName === "SELECT" ? "" : el.innerText || el.value) || el.getAttribute("name") || "";
    };
    const element = (el, quiet) => {
      const role = roleOf(el);
      if (!role || n >= 250) return;
      n += 1;
      refs.set(n, el);
      const name = clip(clean(nameOf(el)), 80);
      let extra = "";
      if (role === "link" && el.href) extra = ` → ${short(el.href)}`;
      else if (role === "checkbox" || role === "radio") extra = el.checked ? " [x]" : " [ ]";
      else if (role === "select") extra = ` = ${clip(clean(el.options[el.selectedIndex]?.text || ""), 40)} (${el.options.length} options)`;
      else if (role === "password") extra = " (Lens never types here)";
      else if (role === "textbox" && el.value) extra = ` = "${clip(clean(el.value), 40)}"`;
      if (el.disabled) extra += " (disabled)";
      if (isCaptcha(el)) extra += " (CAPTCHA: left to you)";
      const line = `[${n}] ${role} "${name}"${extra}`;
      if (quiet) return `[${n}] ${name || role}`;
      push(line);
    };
    // Navigation bars and footers: their links on one line ("nav: [1] Home · [2] News …").
    const landmark = (node, label) => {
      const parts = [];
      for (const el of node.querySelectorAll(SEL)) if (visible(el)) { const p = element(el, true); if (p) parts.push(p); }
      if (!parts.length) return;
      const line = `${label}: ${parts.join(" · ")}`;
      const l = line.length > 600 ? line.slice(0, 599) + "…" : line;
      if (used + l.length + 1 > cap) { full = true; return; }
      lines.push(l);
      used += l.length + 1;
    };
    const walk = (node) => {
      if (full) return;
      if (node.nodeType === 3) {
        const t = clean(node.textContent);
        if (t.length > 1) push(t);
        return;
      }
      if (node.nodeType !== 1 || skip.test(node.tagName)) return;
      if (node === menuHost) return;
      if (!visible(node) && node.tagName !== "BODY") return;
      if (node.matches(SEL)) { element(node); return; }
      if (/^(NAV|FOOTER)$/.test(node.tagName) || node.getAttribute("role") === "navigation") { landmark(node, node.tagName === "FOOTER" ? "footer" : "nav"); const t = [...node.querySelectorAll("p")].map((p) => clean(p.innerText)).filter(Boolean).join(" "); if (t) push(t); return; }
      // A label's words become the control's name; don't repeat them as text.
      if (node.tagName === "LABEL" && node.querySelector("input,select,textarea")) { for (const el of node.querySelectorAll(SEL)) if (visible(el)) element(el); return; }
      const h = /^H([1-6])$/.exec(node.tagName);
      if (h) { push(`${"#".repeat(Number(h[1]))} ${clean(node.innerText)}`); return; }
      for (const c of node.childNodes) walk(c);
    };
    push(`# ${clean(D.title) || location.host}`);
    push(`url: ${location.href.slice(0, 200)}`);
    if (D.body) walk(D.body);
    const nts = notes();
    if (nts.length) push(`notes: ${nts.join(" | ")}`);
    if (pageHasPassword()) push("This page has a password field: signing in is left to you.");
    if (full) lines.push(`… (outline cut at ${cap} characters; ${n} elements numbered)`);
    return { url: location.href, title: D.title, text: lines.join("\n"), elements: n, truncated: full };
  }

  // Everything the "Needs your OK" card shows about one element.
  function describe(ref) {
    const el = refs.get(ref);
    if (!el || !el.isConnected) return { ok: false, msg: "That element is gone; take a fresh look at the page." };
    el.scrollIntoView({ block: "center", inline: "nearest" });
    const r = el.getBoundingClientRect();
    const form = el.form || el.closest("form");
    const fields = form
      ? [...form.querySelectorAll("input,select,textarea")].filter((f) => f.type !== "hidden" && visible(f)).slice(0, 12).map((f) => {
          const secret = f.type === "password" || /^cc-|one-time-code/.test(f.autocomplete || "");
          return { label: clip(labelOf(f) || f.name || f.type, 60), value: secret ? "••••" : clip(f.type === "checkbox" ? (f.checked ? "yes" : "no") : f.value, 80) };
        })
      : [];
    const cs = getComputedStyle(el);
    return {
      ok: true,
      target: targetOf(el),
      rect: [r.left, r.top, r.width, r.height],
      dpr: W.devicePixelRatio || 1,
      look: { bg: cs.backgroundColor, fg: cs.color, radius: cs.borderRadius, font: cs.fontFamily, weight: cs.fontWeight },
      context: clip(clean((el.closest("section,form,article,div") || el).innerText), 400),
      fields,
      notes: notes(),
      host: location.host,
      title: D.title,
      at: Date.now(),
    };
  }

  function act(cmd) {
    const el = cmd.ref ? refs.get(cmd.ref) : null;
    if (cmd.ref && (!el || !el.isConnected)) return { ok: false, msg: "That element is gone; take a fresh look at the page." };
    switch (cmd.do) {
      case "scroll":
        if (el) el.scrollIntoView({ block: "center" });
        else W.scrollBy({ top: Number(cmd.dy) || 600, behavior: "smooth" });
        return { ok: true, msg: "Scrolled." };
      case "click":
      case "submit":
        el.scrollIntoView({ block: "center" });
        el.focus && el.focus();
        natClick.call(el);
        return { ok: true, msg: `Clicked “${clip(clean(el.innerText || el.value || labelOf(el)), 60)}”.` };
      case "type": {
        if (el.type === "password") return { ok: false, msg: "Lens never types passwords." };
        const v = String(cmd.text ?? "");
        el.focus && el.focus();
        if (el.isContentEditable) el.textContent = v;
        else (el.tagName === "TEXTAREA" ? areaSetter : inputSetter).call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return { ok: true, msg: `Typed into “${clip(labelOf(el) || el.name, 40)}”.` };
      }
      case "select": {
        selectSetter.call(el, String(cmd.value ?? ""));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return { ok: true, msg: "Picked an option." };
      }
      default:
        return { ok: false, msg: "Unknown action." };
    }
  }

  // ---- YouTube captions: the caption tracks the player itself loads (captions only) ----
  function captionTracks() {
    let pr = null;
    try {
      const p = D.getElementById("movie_player");
      pr = (p && p.getPlayerResponse && p.getPlayerResponse()) || W.ytInitialPlayerResponse || null;
    } catch (_) { pr = W.ytInitialPlayerResponse || null; }
    const list = pr && pr.captions && pr.captions.playerCaptionsTracklistRenderer && pr.captions.playerCaptionsTracklistRenderer.captionTracks;
    const vid = pr && pr.videoDetails ? { id: pr.videoDetails.videoId, title: pr.videoDetails.title, author: pr.videoDetails.author, seconds: Number(pr.videoDetails.lengthSeconds) || 0 } : null;
    return {
      video: vid,
      tracks: (list || []).map((t) => ({ baseUrl: t.baseUrl, lang: t.languageCode, name: (t.name && (t.name.simpleText || (t.name.runs || []).map((r) => r.text).join(""))) || t.languageCode, auto: t.kind === "asr" })),
    };
  }
  function startCaptions(job, lang) {
    const { video, tracks } = captionTracks();
    if (!/(^|\.)youtube\.com$/.test(location.hostname)) { jobs.set(job, { done: true, error: "not_youtube" }); return; }
    if (!tracks.length) { jobs.set(job, { done: true, error: "no_captions", video }); return; }
    const pick = tracks.find((t) => t.lang === lang && !t.auto) || tracks.find((t) => t.lang === lang) || tracks.find((t) => !t.auto) || tracks[0];
    const url = new URL(pick.baseUrl, location.href);
    if (!/(^|\.)youtube\.com$/.test(url.hostname)) { jobs.set(job, { done: true, error: "bad_track" }); return; }
    url.searchParams.set("fmt", "json3");
    jobs.set(job, { done: false });
    natFetch(url.toString(), { credentials: "same-origin" })
      .then((r) => r.text())
      .then((body) => jobs.set(job, { done: true, video, track: { lang: pick.lang, name: pick.name, auto: pick.auto }, tracks: tracks.map(({ baseUrl, ...t }) => t), body: clip(body, 2000000) }))
      .catch((e) => jobs.set(job, { done: true, error: String(e && e.message || e) }));
  }

  // ---- Unsaved work: edited fields or chosen files keep the tab awake ----
  let dirty = false;
  addEventListener("input", (e) => { const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (t && t.isContentEditable)) dirty = true; }, true);
  addEventListener("submit", () => { dirty = false; }, true);
  const busy = () => dirty || [...D.querySelectorAll('input[type="file"]')].some((f) => f.files && f.files.length > 0);

  // ---- Lens shortcuts while the page has focus (only Lens's own combos) ----
  const LENS_KEYS = {
    "ctrl+l": 1, "ctrl+t": 1, "ctrl+w": 1, "ctrl+f": 1, "ctrl+j": 1, "ctrl+shift+t": 1, "ctrl+shift+k": 1, "ctrl+shift+a": 1, "ctrl+d": 1,
    "ctrl+tab": 1, "ctrl+shift+tab": 1, "ctrl+h": 1, "ctrl+=": 1, "ctrl++": 1, "ctrl+shift++": 1, "ctrl+-": 1, "ctrl+0": 1,
    "ctrl+shift+s": 1, "ctrl+shift+x": 1,
    "ctrl+1": 1, "ctrl+2": 1, "ctrl+3": 1, "ctrl+4": 1, "ctrl+5": 1, "ctrl+6": 1, "ctrl+7": 1, "ctrl+8": 1, "ctrl+9": 1,
  };
  addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const combo = `ctrl+${e.shiftKey ? "shift+" : ""}${(e.key || "").toLowerCase()}`;
    if (!LENS_KEYS[combo]) return;
    e.preventDefault();
    e.stopPropagation();
    events.push({ action: "key", key: combo, selection: "", linkUrl: "", imageUrl: "", hasVideo: false, isYouTube: false, url: location.href, title: D.title, videoTime: null, at: Date.now() });
  }, true);

  // ---- Glance: Alt+click (or a long press) on a link opens a floating preview in Lens ----
  let pressTimer = 0;
  const glance = (a) => events.push({ action: "glance", linkUrl: a.href, selection: "", imageUrl: "", hasVideo: false, isYouTube: false, url: location.href, title: D.title, videoTime: null, at: Date.now() });
  addEventListener("click", (e) => {
    if (!e.altKey) return;
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a || !/^https?:/.test(a.href)) return;
    e.preventDefault();
    e.stopPropagation();
    glance(a);
  }, true);
  addEventListener("pointerdown", (e) => {
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a || e.pointerType === "mouse" || !/^https?:/.test(a.href)) return;
    pressTimer = setTimeout(() => glance(a), 550);
  }, true);
  addEventListener("pointerup", () => clearTimeout(pressTimer), true);
  // Split view: a press inside this page tells Lens which side the person is working in.
  let lastFocus = 0;
  addEventListener("pointerdown", () => {
    const now = Date.now();
    if (now - lastFocus < 500) return;
    lastFocus = now;
    events.push({ action: "focus", selection: "", linkUrl: "", imageUrl: "", hasVideo: false, isYouTube: false, url: location.href, title: D.title, videoTime: null, at: now });
  }, true);

  // ---- Media ----
  const media = () => [...D.querySelectorAll("video,audio")];
  function applyMute() { for (const m of media()) m.muted = muted || m.muted; }
  new MutationObserver(() => { if (muted) applyMute(); }).observe(D, { childList: true, subtree: true });
  // Chromium's built-in error page ("This site can't be reached"): report its code so Lens can
  // draw its own page instead. Empty on every normal page.
  function netError() {
    try {
      const body = D.body;
      const onErrorPage = location.protocol === "chrome-error:" || !!(body && body.classList && body.classList.contains("neterror"));
      if (!onErrorPage) return "";
      const code = D.querySelector(".error-code");
      return ((code && code.textContent) || "ERR_FAILED").trim().slice(0, 60);
    } catch (_) {
      return "";
    }
  }
  function status() {
    const icon = D.querySelector('link[rel~="icon"]');
    const nav = W.navigation;
    return {
      canBack: nav && typeof nav.canGoBack === "boolean" ? nav.canGoBack : history.length > 1,
      canForward: nav && typeof nav.canGoForward === "boolean" ? nav.canGoForward : false,
      ready: D.readyState,
      error: netError(),
      url: location.href,
      title: D.title,
      favicon: icon ? icon.href : "",
      audible: media().some((m) => !m.paused && !m.muted && m.volume > 0),
      hasVideo: !!D.querySelector("video"),
      scrollY: W.scrollY,
      isYouTube: /(^|\.)youtube\.com$/.test(location.hostname) && location.pathname === "/watch",
      busy: busy(),
      playing: media().some((m) => !m.paused),
      isPdf: D.contentType === "application/pdf",
    };
  }

  // ---- Lens context menu (Shift+right-click always shows the page's own menu) ----
  let menuEnabled = true;
  let aiItems = true;
  let transcriptItems = true;
  const AI_IDS = ["ask", "summarise", "explain", "translate", "rewrite", "extract", "transcribe", "context_add"];
  const ITEMS = [
    ["ask", "Ask about this"], ["summarise", "Summarise"], ["explain", "Explain simply"], ["translate", "Translate"],
    ["rewrite", "Rewrite"], ["extract", "Extract…"], ["-"], ["shelf_add", "Add to Shelf"], ["copy_markdown", "Copy as Markdown"],
    ["context_add", "Copy into context"], ["-"], ["transcribe", "Transcribe video"], ["yt_transcript", "YouTube transcript"], ["pip", "Picture in picture"],
  ];
  function closeMenu() { if (menuHost) { menuHost.remove(); menuHost = null; } }
  function openMenu(e) {
    closeMenu();
    const selection = clip(String(W.getSelection ? W.getSelection() : ""), 20000);
    const t = e.target;
    const link = t.closest && t.closest("a[href]");
    const img = t.closest && t.closest("img");
    const vid = (t.closest && t.closest("video")) || D.querySelector("video");
    const ctx = { selection, linkUrl: link ? link.href : "", imageUrl: img ? img.src : "", hasVideo: !!vid, isYouTube: status().isYouTube };
    menuHost = D.createElement("lens-menu");
    const root = menuHost.attachShadow({ mode: "closed" });
    const items = ITEMS.filter(([id]) => (id === "pip" || id === "transcribe" ? ctx.hasVideo : id === "yt_transcript" ? ctx.isYouTube && transcriptItems : true))
      .filter(([id]) => aiItems || !AI_IDS.includes(id))
      .filter((it, i, all) => it[0] !== "-" || (i > 0 && all[i - 1][0] !== "-" && i < all.length - 1));
    root.innerHTML = `<style>
      :host{all:initial}
      .m{position:fixed;z-index:2147483647;min-width:208px;padding:4px;border-radius:10px;background:var(--b,#141416);color:var(--f,#ededed);
         border:1px solid rgba(255,255,255,.12);box-shadow:0 12px 32px rgba(0,0,0,.38);font:13px/20px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
      button{all:unset;display:block;box-sizing:border-box;width:100%;padding:4px 10px;border-radius:6px;cursor:default}
      button:hover,button:focus{background:rgba(255,255,255,.08)} hr{border:0;border-top:1px solid rgba(255,255,255,.1);margin:4px 2px}
      .h{padding:2px 10px 4px;font:11px/16px ui-monospace,Consolas,monospace;opacity:.6}
    </style><div class="m" role="menu"><div class="h">Lens${ctx.selection ? " · selection" : link ? " · link" : ""}</div>${items
      .map(([id, label]) => (id === "-" ? "<hr>" : `<button role="menuitem" data-id="${id}">${label}</button>`)).join("")}</div>`;
    const m = root.querySelector(".m");
    D.documentElement.appendChild(menuHost);
    const w = 220, h = items.length * 28 + 32;
    m.style.left = `${Math.max(4, Math.min(e.clientX, innerWidth - w - 4))}px`;
    m.style.top = `${Math.max(4, Math.min(e.clientY, innerHeight - h - 4))}px`;
    root.addEventListener("click", (ev) => {
      const b = ev.target.closest && ev.target.closest("button");
      if (!b) return;
      const id = b.dataset.id;
      closeMenu();
      if (id === "pip" && vid) { vid.requestPictureInPicture && vid.requestPictureInPicture().catch(() => {}); return; }
      events.push({ action: id, ...ctx, url: location.href, title: D.title, videoTime: vid ? vid.currentTime : null, at: Date.now() });
      if (events.length > 20) events.shift();
    });
    const first = root.querySelector("button");
    first && first.focus();
  }
  // ---- Magic snip: hold the right button, then drag over anything (magic_snip.js) ----
  // Hold and let go = Magic on the thing under the pointer; hold and drag = an area. A quick
  // right-click is untouched. The flyout's choice goes to Lens through the same queue as the
  // menu; Lens runs it through the shared safety check. Nothing is captured here: screenshots
  // and recordings are taken by Lens after the flyout and the highlight are gone.
  const MS = W.LensMagicSnip || null;
  // The Magic Mouse pointer frames, rendered by Lens (cursor_art.rs) and put here at injection.
  const MAGIC_CURSORS = [] /*__LENS_MAGIC_CURSORS__*/;
  const MAGIC_FALLBACK = 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f73d3d"/><stop offset=".35" stop-color="#f8c432"/><stop offset=".6" stop-color="#28ed6c"/><stop offset=".8" stop-color="#34baf9"/><stop offset="1" stop-color="#805cfc"/></linearGradient></defs><path d="M2 2 L11 6 L7 7 L6 11 Z" fill="#fafafa" stroke="#0b0b0e" stroke-width="1"/><circle cx="18" cy="18" r="10.5" fill="#0b0b0e" stroke="#fafafa" stroke-width="1"/><circle cx="18" cy="18" r="7" fill="url(#g)"/></svg>') + '") 2 2, crosshair';
  let magicOn = true;
  let magicHoldMs = 400;
  let magicAi = true;
  let magicTranscripts = true;
  let gs = MS ? MS.IDLE : null;
  let holdTimer = 0;
  let swallowUntil = 0;
  let deferredMenu = null;
  let magicHost = null;
  let magicRoot = null;
  let cursorTimer = 0;
  let magicArea = null;
  let magicFocus = 0;
  const magicStats = { holds: 0, grabs: 0, clicks: 0, last: "", senseMs: 0 };
  let magicSet = null;

  const IC = {
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    "file-text": '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h6"/>',
    code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
    table: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15v4M17 17h4"/>',
    languages: '<path d="M4 5h8M8 3v2M6 5c0 4 3 7 6 8M10 5c0 4-3 7-6 8"/><path d="M13 21l4-9 4 9M14.5 18h5"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
    message: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/>',
    bug: '<rect x="8" y="6" width="8" height="14" rx="4"/><path d="M12 20v-9M4 13h4M16 13h4M5 7l3 2M19 7l-3 2M5 19l3-2M19 19l-3-2"/>',
    scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
    record: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>',
    pin: '<path d="M12 17v5M9 10.8V5h6v5.8l2 2.2v2H7v-2z"/>',
    scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 9h10M7 13h10M7 17h6"/>',
    shelf: '<path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/><path d="M12 7v6M9 10h6"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    captions: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 13h3M14 13h3M7 16h10"/>',
    pip: '<rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="11" width="8" height="6" rx="1"/>',
    volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || IC.sparkles}</svg>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const reduceMotion = () => { try { return W.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (_) { return false; } };
  const ours = (el) => !!el && (el === magicHost || el === menuHost);

  function magicClose() {
    if (cursorTimer) { clearInterval(cursorTimer); cursorTimer = 0; }
    if (magicHost) { magicHost.remove(); magicHost = null; magicRoot = null; }
    magicArea = null;
  }
  function magicCancel() {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
    if (MS && gs && gs.phase !== "idle") gs = MS.step(gs, { type: "cancel" })[0];
    magicClose();
  }
  /** Armed: the Magic pointer over the page, the dimmer, and the hint. */
  function magicArm() {
    closeMenu();
    magicClose();
    swallowUntil = Date.now() + 60000;
    magicHost = D.createElement("lens-magic");
    magicRoot = magicHost.attachShadow({ mode: "closed" });
    const frames = MAGIC_CURSORS.length ? MAGIC_CURSORS : [MAGIC_FALLBACK];
    magicRoot.innerHTML = `<style>
      :host{all:initial}
      .ov{position:fixed;inset:0;z-index:2147483646;cursor:${frames[0]};background:rgba(0,0,0,.06)}
      .ov.has{background:transparent}
      .r{position:fixed;display:none;border:1.5px solid #fafafa;outline:1px solid rgba(9,9,11,.55);border-radius:4px;background:rgba(250,250,250,.08);box-shadow:0 0 0 100vmax rgba(9,9,11,.28);pointer-events:none}
      .hint{position:fixed;left:50%;top:12px;transform:translateX(-50%);padding:5px 12px;border-radius:999px;background:#09090b;color:#fafafa;border:1px solid rgba(255,255,255,.14);font:12px/18px "Segoe UI Variable Text","Segoe UI",Arial,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);pointer-events:none;white-space:nowrap}
      .f{position:fixed;z-index:2147483647;width:252px;padding:6px;border-radius:12px;background:#09090b;color:#fafafa;border:1px solid rgba(255,255,255,.12);box-shadow:0 16px 40px rgba(0,0,0,.45);font:13px/20px "Segoe UI Variable Text","Segoe UI",Arial,system-ui,sans-serif;cursor:default}
      .hd{display:flex;align-items:center;gap:8px;padding:4px 8px 2px}
      .orb{width:12px;height:12px;border-radius:50%;flex:none;background:conic-gradient(#f73d3d,#f8c432,#28ed6c,#34baf9,#805cfc,#f54ae2,#f73d3d);box-shadow:0 0 0 2px #09090b,0 0 0 3px rgba(255,255,255,.25)}
      .k{font-weight:600;font-size:12px;letter-spacing:.01em}
      .sn{padding:0 8px 6px 28px;font-size:11px;line-height:16px;opacity:.62;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .note{margin:0 4px 6px;padding:4px 8px;border-radius:6px;background:rgba(248,196,50,.12);color:#f8d77a;font-size:11px;line-height:16px}
      button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;width:100%;padding:5px 8px;border-radius:7px;cursor:default}
      button:hover,button:focus-visible,button.on{background:rgba(255,255,255,.09)}
      button svg{flex:none;opacity:.9}
      .l{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .kb{font:11px/16px ui-monospace,Consolas,monospace;opacity:.45;min-width:10px;text-align:right}
      .g{font:10px/14px ui-monospace,Consolas,monospace;opacity:.45;text-transform:uppercase;letter-spacing:.06em}
      hr{border:0;border-top:1px solid rgba(255,255,255,.08);margin:4px 2px}
      .more{opacity:.7}
      @media (prefers-color-scheme: light){.f,.hint{background:#fafafa;color:#09090b;border-color:rgba(9,9,11,.14)} button:hover,button:focus-visible,button.on{background:rgba(9,9,11,.07)} .orb{box-shadow:0 0 0 2px #fafafa,0 0 0 3px rgba(9,9,11,.2)} hr{border-top-color:rgba(9,9,11,.1)} .note{color:#7a5a00}}
    </style><div class="ov" part="overlay"></div><div class="r"></div><div class="hint">Drag over anything \u00b7 let go for what's under the pointer \u00b7 Esc cancels</div>`;
    D.documentElement.appendChild(magicHost);
    const ov = magicRoot.querySelector(".ov");
    ov.addEventListener("contextmenu", (e) => e.preventDefault());
    ov.addEventListener("pointerdown", (e) => { if (magicArea && e.button === 0) { e.preventDefault(); magicClose(); swallowUntil = 0; } });
    if (frames.length > 1 && !reduceMotion()) {
      let i = 0;
      cursorTimer = setInterval(() => { i = (i + 1) % frames.length; if (magicRoot) magicRoot.querySelector(".ov").style.cursor = frames[i]; }, 167);
    }
  }
  function magicDraw(r) {
    if (!magicRoot || !r) return;
    const el = magicRoot.querySelector(".r");
    el.style.display = "block";
    el.style.left = `${r.x}px`; el.style.top = `${r.y}px`; el.style.width = `${r.w}px`; el.style.height = `${r.h}px`;
    magicRoot.querySelector(".ov").classList.add("has");
    const hint = magicRoot.querySelector(".hint");
    if (hint) hint.remove();
  }

  // What's under the pointer for "hold and let go": the media first, then a code block, table,
  // link or paragraph; the area is that element's box on screen.
  function pickAt(x, y) {
    const stack = (D.elementsFromPoint ? D.elementsFromPoint(x, y) : []).filter((e) => !ours(e) && e !== D.documentElement && e !== D.body);
    const media = stack.find((e) => /^(VIDEO|IMG|CANVAS)$/.test(e.tagName) || (e.tagName === "IFRAME" && /youtube\.com\/embed|player\.vimeo/.test(e.src || "")));
    const top = stack[0];
    const el = media || (top && top.closest && top.closest("pre,table,[role=table],a[href],figure,blockquote,li,p,h1,h2,h3,h4,h5,h6,td,th,dd,dt,svg,article")) || top;
    const view = { x: 0, y: 0, w: innerWidth, h: innerHeight };
    if (el) {
      const b = el.getBoundingClientRect();
      const r = { x: Math.max(0, b.left), y: Math.max(0, b.top), w: 0, h: 0 };
      r.w = Math.min(view.w, b.right) - r.x; r.h = Math.min(view.h, b.bottom) - r.y;
      if (r.w >= 8 && r.h >= 8 && r.w * r.h < view.w * view.h * 0.9) return r;
    }
    return { x: Math.max(0, x - 160), y: Math.max(0, y - 100), w: Math.min(320, view.w), h: Math.min(200, view.h) };
  }

  /** Measures what is inside `area` (viewport CSS px). Only what a person can see counts. */
  function senseArea(area) {
    const a = { x: area.x, y: area.y, w: Math.max(1, area.w), h: Math.max(1, area.h) };
    const toR = (b) => ({ x: b.left, y: b.top, w: b.width, h: b.height });
    const hits = (b) => b.width > 0 && b.height > 0 && b.right > a.x && b.left < a.x + a.w && b.bottom > a.y && b.top < a.y + a.h;
    const centerIn = (b) => { const cx = b.left + b.width / 2, cy = b.top + b.height / 2; return cx >= a.x && cx <= a.x + a.w && cy >= a.y && cy <= a.y + a.h; };
    const shown = new Map();
    const isShown = (el) => {
      if (shown.has(el)) return shown.get(el);
      const cs = getComputedStyle(el);
      const ok = cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05 && parseFloat(cs.fontSize || "12") >= 4;
      shown.set(el, ok);
      return ok;
    };
    const boxes = new Map();
    const boxOf = (el) => { let b = boxes.get(el); if (!b) { b = el.getBoundingClientRect(); boxes.set(el, b); } return b; };
    const BLOCK = "p,div,li,h1,h2,h3,h4,h5,h6,td,th,pre,blockquote,section,article,tr,dd,dt,figcaption,header,footer,main,aside,nav,ul,ol,table,label";
    let text = "";
    let linkChars = 0;
    let codeChars = 0;
    let codeText = "";
    let codeLang = "";
    let lastBlock = null;
    let lastCodeBlock = null;
    const langs = new Map();
    const rng = D.createRange();
    const walker = D.createTreeWalker(D.body || D.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA|OPTION|SELECT)$/.test(p.tagName)) return NodeFilter.FILTER_REJECT;
        return n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    let n;
    let visited = 0;
    while ((n = walker.nextNode()) && text.length < TEXT_CAP / 10 && visited < 30000) {
      visited++;
      const p = n.parentElement;
      if (!hits(boxOf(p)) || !isShown(p)) continue;
      rng.selectNodeContents(n);
      const rects = [...rng.getClientRects()].filter((b) => b.width > 0);
      if (!rects.some(hits)) continue;
      const inCode = p.closest("pre,code");
      const raw = n.textContent;
      let part;
      if (rects.every(centerIn)) part = raw;
      else {
        // Partly inside: keep the words whose box centre is in the area.
        const out = [];
        const re = /\S+/g;
        let m;
        let count = 0;
        let lastEnd = -1;
        while ((m = re.exec(raw)) && count++ < 4000) {
          rng.setStart(n, m.index);
          rng.setEnd(n, m.index + m[0].length);
          const wb = rng.getBoundingClientRect();
          if (wb.width > 0 && centerIn(wb)) {
            out.push((lastEnd >= 0 && inCode ? raw.slice(lastEnd, m.index) : out.length ? " " : "") + m[0]);
            lastEnd = m.index + m[0].length;
          }
        }
        part = out.join("");
      }
      if (!part.trim()) continue;
      const block = p.closest(BLOCK);
      const sep = text && block !== lastBlock ? "\n" : text && !/\s$/.test(text) && !/^\s/.test(part) ? " " : "";
      lastBlock = block;
      const piece = inCode ? part : part.replace(/\s+/g, " ");
      text += sep + piece;
      if (p.closest("a[href]")) linkChars += piece.trim().length;
      if (inCode) {
        const cb = inCode.closest("pre") || inCode;
        codeText += (codeText && cb !== lastCodeBlock && !codeText.endsWith("\n") ? "\n" : "") + part;
        lastCodeBlock = cb;
        codeChars += part.trim().length;
        if (!codeLang) {
          const cls = `${cb.className || ""} ${(cb.querySelector && cb.querySelector("code") || {}).className || ""} ${inCode.className || ""}`;
          const m2 = /(?:language|lang|highlight-source)-([a-z0-9+#]+)/i.exec(cls) || /\bhljs ([a-z0-9]+)/i.exec(cls);
          if (m2) codeLang = m2[1].toLowerCase();
        }
      }
      const lg = (p.closest("[lang]") || D.documentElement).getAttribute("lang") || "";
      langs.set(lg, (langs.get(lg) || 0) + piece.length);
    }
    text = clip(text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), 20000);
    let lang = "";
    let most = 0;
    for (const [k, v] of langs) if (v > most) { most = v; lang = k; }

    const links = [...D.querySelectorAll("a[href]")]
      .filter((el) => { const b = boxOf(el); return hits(b) && centerIn(b) && isShown(el); })
      .slice(0, 200)
      .map((el) => ({ href: String(el.href).slice(0, 2048), text: clip(clean(el.innerText || el.getAttribute("aria-label") || ""), 200) }))
      .filter((l) => l.href && !/^javascript:/i.test(l.href));

    const images = [...D.querySelectorAll("img,canvas,svg,[role=img]")]
      .filter((el) => { const b = boxOf(el); return b.width >= 24 && b.height >= 24 && hits(b) && isShown(el) && !(el.closest("svg") && el.tagName !== "svg" && el.closest("svg") !== el); })
      .slice(0, 60)
      .map((el) => {
        const o = MS.overlap(a, toR(boxOf(el)));
        const fig = el.closest("figure");
        const cap = fig && fig.querySelector("figcaption");
        return {
          tag: el.tagName.toLowerCase(),
          src: el.tagName === "IMG" ? String(el.currentSrc || el.src || "").slice(0, 2048) : "",
          alt: clip(clean(el.getAttribute("alt") || el.getAttribute("aria-label") || (cap && cap.textContent) || ""), 300),
          w: Math.round(boxOf(el).width), h: Math.round(boxOf(el).height),
          cover: Math.round(o.cover * 100) / 100, seen: Math.round(o.seen * 100) / 100,
        };
      })
      .filter((im) => im.seen >= 0.3 || im.cover >= 0.1);

    const ytPage = /(^|\.)youtube\.com$/.test(location.hostname) && location.pathname === "/watch";
    const videos = [...D.querySelectorAll("video,iframe")]
      .filter((el) => (el.tagName === "VIDEO" || /youtube\.com\/embed|youtube-nocookie\.com\/embed|player\.vimeo\.com/.test(el.src || "")) && hits(boxOf(el)) && isShown(el))
      .slice(0, 6)
      .map((el) => {
        const o = MS.overlap(a, toR(boxOf(el)));
        const isV = el.tagName === "VIDEO";
        return {
          tag: el.tagName.toLowerCase(),
          src: isV ? String(el.currentSrc || el.src || "").slice(0, 2048) : String(el.src).slice(0, 2048),
          youtube: isV ? ytPage : /youtube/.test(el.src),
          captions: isV ? !!(el.textTracks && el.textTracks.length) : false,
          time: isV ? Math.round(el.currentTime || 0) : 0,
          duration: isV && isFinite(el.duration) ? Math.round(el.duration) : 0,
          pipBlocked: isV ? !!el.disablePictureInPicture : true,
          cover: Math.round(o.cover * 100) / 100, seen: Math.round(o.seen * 100) / 100,
        };
      })
      .filter((v) => v.cover >= 0.05 || v.seen >= 0.3);

    const tables = [...D.querySelectorAll("table,[role=table],[role=grid]")]
      .filter((el) => hits(boxOf(el)) && isShown(el) && !el.parentElement.closest("table"))
      .slice(0, 4)
      .map((el) => {
        const rows = [...el.querySelectorAll("tr,[role=row]")].filter((tr) => tr.closest("table,[role=table],[role=grid]") === el && hits(boxOf(tr))).slice(0, 200);
        const cells = rows
          .map((tr) => [...tr.querySelectorAll("th,td,[role=cell],[role=gridcell],[role=columnheader]")].filter((c) => { const b = boxOf(c); return hits(b) && centerIn(b); }).slice(0, 30).map((c) => clip(clean(c.innerText), 400)))
          .filter((r) => r.length);
        const chars = cells.reduce((s, r) => s + r.join("").length, 0);
        return { rows: cells.length, cols: cells.reduce((m, r) => Math.max(m, r.length), 0), chars, cells };
      })
      .filter((t) => t.rows);

    const password = [...D.querySelectorAll('input[type="password"]')].some((el) => hits(boxOf(el)) && isShown(el));
    return {
      text, words: MS.countWords(text), chars: text.length, lang, links, linkChars,
      images, videos, tables, password,
      code: codeChars ? { chars: codeChars, lang: codeLang, text: clip(codeText.replace(/^\n+|\s+$/g, ""), 20000) } : null,
    };
  }

  function magicShow(area, how) {
    if (!MS) return;
    if (!magicHost) magicArm();
    magicArea = area;
    magicDraw(area);
    const t0 = performance.now();
    const sense = senseArea(area);
    magicStats.senseMs = Math.round(performance.now() - t0);
    const set = MS.actionsFor(sense, { ai: magicAi, transcripts: magicTranscripts, userLang: navigator.language || "en" });
    magicSet = { kind: set.kind, label: set.label, rows: set.rows.map((r) => r.id), more: set.more.map((r) => r.id), labels: set.rows.map((r) => r.label), password: !!sense.password, words: sense.words };
    magicStats.last = `${how}:${set.kind}`;
    const snippet = set.kind === "link" ? (sense.links[0] || {}).href || ""
      : set.kind === "image" ? (sense.images.slice().sort((x, y) => y.cover - x.cover)[0] || {}).alt || ""
      : set.kind === "video" ? D.title
      : set.kind === "code" && sense.code ? sense.code.text.split("\n").find((l) => l.trim()) || ""
      : sense.text.replace(/\s+/g, " ");
    const row = (r, i) => `<button role="menuitem" data-id="${r.id}" data-i="${i}">${icon(r.icon)}<span class="l">${esc(r.label)}</span><span class="kb">${r.key}</span></button>`;
    const f = D.createElement("div");
    f.className = "f";
    f.setAttribute("role", "menu");
    f.setAttribute("aria-label", `Lens Magic: ${set.label}`);
    f.innerHTML = `<div class="hd"><span class="orb"></span><span class="k">${esc(set.label)}</span></div>${snippet ? `<div class="sn">${esc(clip(snippet, 140))}</div>` : ""}${sense.password ? '<div class="note">A password field is in this area. Lens left it out.</div>' : ""}${set.rows.map(row).join("")}${set.more.length ? `<hr><button class="more" data-more="1">${icon("sparkles")}<span class="l">More (${set.more.length})</span><span class="kb">\u2026</span></button><div class="mr" hidden>${set.more.map((r, i) => row(r, set.rows.length + i)).join("")}</div>` : ""}`;
    magicRoot.appendChild(f);
    const pos = MS.flyoutPosition(area, { w: 252, h: f.offsetHeight || 320 }, { w: innerWidth, h: innerHeight });
    f.style.left = `${pos.x}px`;
    f.style.top = `${pos.y}px`;
    const all = () => [...f.querySelectorAll("button[data-id]")].filter((b) => !b.closest("[hidden]"));
    magicFocus = 0;
    const focus = (i) => { const bs = all(); if (!bs.length) return; magicFocus = (i + bs.length) % bs.length; bs.forEach((b, j) => b.classList.toggle("on", j === magicFocus)); bs[magicFocus].focus({ preventScroll: true }); };
    const runId = (id) => {
      const area0 = magicArea;
      magicClose();
      swallowUntil = 0;
      const vid = sense.videos[0];
      const img = sense.images.slice().sort((x, y) => y.cover - x.cover)[0];
      const tab = sense.tables.slice().sort((x, y) => y.chars - x.chars)[0];
      events.push({
        action: "magic:" + id,
        selection: sense.code && (id === "copy_code" || id === "explain_code" || id === "review_code") ? sense.code.text : sense.text,
        linkUrl: (sense.links[0] || {}).href || "",
        imageUrl: (img && img.src) || "",
        hasVideo: !!vid,
        isYouTube: !!(vid && vid.youtube),
        url: location.href,
        title: D.title,
        videoTime: vid ? vid.time : null,
        at: Date.now(),
        magic: {
          kind: set.kind, label: set.label,
          rect: { x: Math.round(area0.x), y: Math.round(area0.y), w: Math.round(area0.w), h: Math.round(area0.h) },
          dpr: W.devicePixelRatio || 1, vw: innerWidth, vh: innerHeight,
          lang: sense.lang, words: sense.words,
          code: sense.code ? { lang: sense.code.lang, text: sense.code.text } : null,
          table: tab ? tab.cells : null,
          links: sense.links.slice(0, 100),
          image: img ? { src: img.src, alt: img.alt } : null,
          video: vid ? { src: vid.src, time: vid.time, youtube: vid.youtube } : null,
        },
      });
      if (events.length > 20) events.shift();
      if (id === "pip") { const v = D.querySelector("video"); v && v.requestPictureInPicture && v.requestPictureInPicture().catch(() => {}); }
    };
    f.addEventListener("click", (ev) => {
      const b = ev.target.closest && ev.target.closest("button");
      if (!b) return;
      if (b.dataset.more) { const m = f.querySelector(".mr"); m.hidden = !m.hidden; b.remove(); const pos2 = MS.flyoutPosition(area, { w: 252, h: f.offsetHeight }, { w: innerWidth, h: innerHeight }); f.style.top = `${pos2.y}px`; return; }
      if (b.dataset.id) runId(b.dataset.id);
    });
    f.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") { ev.preventDefault(); magicClose(); swallowUntil = 0; return; }
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); focus(magicFocus + (ev.key === "ArrowDown" ? 1 : -1)); return; }
      if (ev.key === "Enter") { ev.preventDefault(); const b = all()[magicFocus]; b && runId(b.dataset.id); return; }
      const hit = /^[1-9]$/.test(ev.key) && set.rows.find((r) => r.key === ev.key);
      if (hit) { ev.preventDefault(); runId(hit.id); }
    });
    focus(0);
  }

  // Pointer wiring. Registered before the Lens menu's listener so a swallowed menu never opens.
  const magicStep = (ev) => {
    const r = MS.step(gs, ev, { holdMs: magicHoldMs });
    gs = r[0];
    return r[1];
  };
  addEventListener("pointerdown", (e) => {
    if (!MS || !magicOn) return;
    if (e.button === 2 && ours(e.target) && magicHost) {
      // Right-click on the open flyout or the dimmed page: close Magic, eat that menu.
      magicClose();
      swallowUntil = Date.now() + 1500;
      return;
    }
    if (e.button === 2 && !e.shiftKey && !ours(e.target)) {
      if (magicArea) magicClose();
      if (holdTimer) clearTimeout(holdTimer);
      gs = MS.IDLE;
      deferredMenu = null;
      magicStep({ type: "down", button: "right", x: e.clientX, y: e.clientY, t: e.timeStamp });
      const t0 = e.timeStamp;
      holdTimer = setTimeout(() => {
        holdTimer = 0;
        const res = magicStep({ type: "tick", t: t0 + magicHoldMs });
        if (res.kind === "armed") magicArm();
      }, magicHoldMs);
    } else if (gs && gs.phase !== "idle" && e.button === 0) {
      magicCancel();
    }
  }, true);
  addEventListener("pointermove", (e) => {
    if (!MS || !gs || gs.phase === "idle" || gs.phase === "passthrough") return;
    const res = magicStep({ type: "move", x: e.clientX, y: e.clientY, t: e.timeStamp });
    if (res.kind === "passthrough") {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
      if (deferredMenu) { const d = deferredMenu; deferredMenu = null; if (menuEnabled) openMenu(d); }
      return;
    }
    if (res.kind === "armed") magicArm();
    if (gs.phase === "grabbing") { e.preventDefault(); magicDraw(gs.rect); }
  }, true);
  addEventListener("pointerup", (e) => {
    // The menu that Windows sends right after this release belongs to the gesture: eat it, but
    // never hold on to a swallow longer than that.
    if (e.button === 2 && swallowUntil > Date.now()) swallowUntil = Date.now() + 400;
    if (!MS || !gs || gs.phase === "idle" || e.button !== 2) return;
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
    const res = magicStep({ type: "up", x: e.clientX, y: e.clientY, t: e.timeStamp });
    if (res.kind === "click") {
      magicStats.clicks++;
      // Platforms that send the menu on press (not Windows) had it held back: open it now.
      if (deferredMenu) { const d = deferredMenu; deferredMenu = null; if (menuEnabled) openMenu(d); }
      return;
    }
    if (res.kind === "hold") {
      magicStats.holds++;
      e.preventDefault();
      swallowUntil = Date.now() + 400;
      magicShow(pickAt(res.x, res.y), "hold");
    } else if (res.kind === "grab") {
      magicStats.grabs++;
      e.preventDefault();
      swallowUntil = Date.now() + 400;
      magicShow(res.rect, "grab");
    }
  }, true);
  addEventListener("contextmenu", (e) => {
    if (!MS || !magicOn || e.shiftKey) return;
    if (Date.now() < swallowUntil) {
      e.preventDefault();
      e.stopImmediatePropagation();
      swallowUntil = 0;
      return;
    }
    // Menu sent on press (Linux, macOS) while a hold may still start: hold it until we know.
    if (gs && gs.phase === "pressed" && menuEnabled) {
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      deferredMenu = { clientX: e.clientX, clientY: e.clientY, target: e.target };
    }
  }, true);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && (magicHost || (gs && gs.phase !== "idle"))) magicCancel(); }, true);
  addEventListener("blur", () => { if (gs && gs.phase !== "idle" && gs.phase !== "passthrough") magicCancel(); });
  addEventListener("scroll", () => { if (magicArea) magicClose(); }, { passive: true });

  addEventListener("contextmenu", (e) => {
    if (!menuEnabled || e.shiftKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName))) return; // keep spellcheck/paste menus
    e.preventDefault();
    openMenu(e);
  }, true);
  addEventListener("mousedown", (e) => { if (menuHost && !e.composedPath().includes(menuHost)) closeMenu(); }, true);
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); }, true);
  addEventListener("scroll", closeMenu, { passive: true });

  function find(text, back) {
    if (!text) return { ok: true, found: false };
    const found = W.find ? W.find(String(text), false, !!back, true, false, false, false) : false;
    const total = D.body ? (D.body.innerText.toLowerCase().split(String(text).toLowerCase()).length - 1) : 0;
    return { ok: true, found, total };
  }

  // In-page Lens marks hand their choice to Lens through the same queue as the right-click menu.
  // Only "mark:<id>" actions; Lens Browser maps them to safe flows (Shelf, panels, Command
  // prefilled for the person to confirm).
  Object.defineProperty(W, "__lensMarkEvent", {
    value: (id, ctx) => {
      if (!/^[a-z][a-z-]{1,24}$/.test(String(id))) return;
      const c = ctx || {};
      const vid = D.querySelector("video");
      events.push({ action: "mark:" + id, selection: String(c.text || c.request || "").slice(0, 20000), linkUrl: String(c.url || "").slice(0, 2000), imageUrl: "", hasVideo: !!vid, isYouTube: /(^|\.)youtube\.com$/.test(location.hostname), url: location.href, title: D.title, videoTime: vid ? vid.currentTime : null, at: Date.now() });
      if (events.length > 20) events.shift();
    },
    writable: false, configurable: false, enumerable: false,
  });

  const handlers = {
    snapshot: () => snapshot(),
    compact: (c) => compact(c.max),
    readable: () => ({ url: location.href, title: D.title, text: readable() }),
    describe: (c) => describe(Number(c.ref)),
    act: (c) => act(c.action || {}),
    status: () => status(),
    events: () => events.splice(0, events.length),
    captionsStart: (c) => { startCaptions(String(c.job), String(c.lang || "en")); return { ok: true }; },
    job: (c) => { const r = jobs.get(String(c.job)); if (r && r.done) jobs.delete(String(c.job)); return r || { done: false }; },
    seek: (c) => { const v = D.querySelector("video"); if (v) v.currentTime = Math.max(0, Number(c.t) || 0); return { ok: !!v }; },
    mute: (c) => { muted = !!c.on; for (const m of media()) m.muted = muted; return { ok: true }; },
    media: (c) => {
      const m = media().find((x) => !x.paused) || media()[0];
      if (!m) return { ok: false };
      if (c.action === "toggle") { if (m.paused) m.play().catch(() => {}); else m.pause(); }
      return { ok: true, playing: !m.paused, title: D.title };
    },
    pip: () => { const v = D.querySelector("video"); if (!v || !v.requestPictureInPicture) return { ok: false }; v.requestPictureInPicture().catch(() => {}); return { ok: true }; },
    pipState: () => ({ ok: true, on: !!D.pictureInPictureElement }),
    find: (c) => find(c.text, c.back),
    menu: (c) => {
      menuEnabled = !!c.on; aiItems = c.ai !== false; transcriptItems = c.transcripts !== false; if (!menuEnabled) closeMenu();
      if (typeof c.magic === "boolean") { magicOn = c.magic; if (!magicOn) magicCancel(); }
      if (c.holdMs) magicHoldMs = Math.max(200, Math.min(1200, Number(c.holdMs) || 400));
      magicAi = c.ai !== false; magicTranscripts = c.transcripts !== false;
      return { ok: true };
    },
    // What the flyout shows right now (Lens's E2E and the parity check; the flyout's shadow root is closed).
    magicStatus: () => {
      const ov = magicRoot && magicRoot.querySelector(".ov");
      return { on: magicOn && !!MS, holdMs: magicHoldMs, phase: gs ? gs.phase : "off", armed: !!magicHost, open: !!magicArea, cursor: ov ? getComputedStyle(ov).cursor : "", area: magicArea, flyout: magicArea ? magicSet : null, ...magicStats };
    },
    scrollTo: (c) => { W.scrollTo(0, Number(c.y) || 0); return { ok: true }; },
    back: () => { history.back(); return { ok: true }; },
    forward: () => { history.forward(); return { ok: true }; },
    stop: () => { W.stop(); return { ok: true }; },
  };

  const agent = Object.freeze({
    // Returns a JSON string. Lens matches `nonce` so a page can't pass off its own reply.
    run(nonce, cmd) {
      try {
        const c = typeof cmd === "string" ? JSONp(cmd) : cmd || {};
        const h = handlers[c.op];
        return JSONs({ nonce, ok: true, data: h ? h(c) : null, error: h ? null : "unknown_op" });
      } catch (e) {
        return JSONs({ nonce, ok: false, error: String((e && e.message) || e).slice(0, 300) });
      }
    },
  });
  Object.defineProperty(W, "__lensAgent", { value: agent, writable: false, configurable: false, enumerable: false });
})();
