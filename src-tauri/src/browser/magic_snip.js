// Lens Magic snip for Lens Browser: hold the right mouse button on a page, then drag over
// anything. Lens reads what is in the area (text, code, a table, an image, a video, links, or
// just pixels) and offers the actions that make sense for it in one flyout. A quick right-click
// still opens the normal menu.
//
// This file is the pure part (no DOM): the gesture state machine, what a sensed area *is*, and
// which actions it gets, in what order. The page agent (page_agent.js) feeds it pointer events
// and the facts it measured, and draws the result. Lens Browser routes each chosen action
// through the shared safety check (src/browser/magicSnip.ts).
//
// It is the right-button twin of the Magic Mouse grab (src/magic/mouse/gesture.ts): same hold
// time, same "hold and let go" vs "hold and drag" split, same action family as the Snip studio.
// Classic script (no imports/exports): attaches a frozen globalThis.LensMagicSnip. Also loaded by
// bun tests (src/__tests__/browserMagicSnip.test.ts).
(function (root) {
  "use strict";
  if (root.LensMagicSnip) return;

  /** Owner default hold (Magic Mouse "Hold time", 200–1200 ms), pointer slop, smallest area. */
  const DEFAULTS = Object.freeze({ holdMs: 400, slopPx: 6, minGrabPx: 8 });
  const IDLE = Object.freeze({ phase: "idle", origin: null, downAt: 0, rect: null });

  function rectFrom(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return { x, y, w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  }

  /**
   * One gesture step. Events: {type:"down", button:"right"|…, x, y, t} | {type:"move", x, y, t} |
   * {type:"tick", t} | {type:"up", x, y, t} | {type:"cancel"}.
   * Results: "none" | "click" (quick right-click: let the menu open) | "passthrough" (moved
   * before the hold: leave it to the page) | "armed" (show the Magic pointer) | "hold" (held still
   * and let go: Magic on the thing under the pointer) | "grab" (dragged an area) | "cancel".
   */
  function step(state, ev, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    o.holdMs = Math.max(200, Math.min(1200, Number(o.holdMs) || DEFAULTS.holdMs));
    if (ev.type === "cancel") return [IDLE, { kind: state.phase === "armed" || state.phase === "grabbing" ? "cancel" : "none" }];
    switch (state.phase) {
      case "idle":
        if (ev.type === "down" && ev.button === "right") {
          return [{ phase: "pressed", origin: { x: ev.x, y: ev.y }, downAt: ev.t, rect: null }, { kind: "none" }];
        }
        return [state, { kind: "none" }];
      case "pressed": {
        const or = state.origin;
        if (ev.type === "up") return [IDLE, { kind: "click" }];
        if (ev.type === "move" || ev.type === "tick") {
          const moved = ev.type === "move" && Math.hypot(ev.x - or.x, ev.y - or.y) > o.slopPx;
          if (moved && ev.t - state.downAt < o.holdMs) return [Object.assign({}, state, { phase: "passthrough" }), { kind: "passthrough" }];
          if (ev.t - state.downAt >= o.holdMs) {
            if (moved) return [Object.assign({}, state, { phase: "grabbing", rect: rectFrom(or, ev) }), { kind: "armed" }];
            return [Object.assign({}, state, { phase: "armed" }), { kind: "armed" }];
          }
        }
        return [state, { kind: "none" }];
      }
      case "armed": {
        const or = state.origin;
        if (ev.type === "up") return [IDLE, { kind: "hold", x: or.x, y: or.y }];
        if (ev.type === "move" && Math.hypot(ev.x - or.x, ev.y - or.y) > o.slopPx) {
          return [Object.assign({}, state, { phase: "grabbing", rect: rectFrom(or, ev) }), { kind: "none" }];
        }
        return [state, { kind: "none" }];
      }
      case "grabbing": {
        const or = state.origin;
        if (ev.type === "move") return [Object.assign({}, state, { rect: rectFrom(or, ev) }), { kind: "none" }];
        if (ev.type === "up") {
          const rect = rectFrom(or, ev);
          // Too small to be an area: treat it like hold-and-let-go on the press point.
          if (rect.w < o.minGrabPx || rect.h < o.minGrabPx) return [IDLE, { kind: "hold", x: or.x, y: or.y }];
          return [IDLE, { kind: "grab", rect }];
        }
        return [state, { kind: "none" }];
      }
      case "passthrough":
        if (ev.type === "up") return [IDLE, { kind: "none" }];
        return [state, { kind: "none" }];
    }
    return [IDLE, { kind: "none" }];
  }

  /** Runs events and returns the results that weren't "none" (tests, replays). */
  function run(events, opts) {
    let s = IDLE;
    const out = [];
    for (const e of events) {
      const r = step(s, e, opts);
      s = r[0];
      if (r[1].kind !== "none") out.push(r[1]);
    }
    return out;
  }

  // ---- What is in the area ---------------------------------------------------------------------

  const num = (v) => (typeof v === "number" && isFinite(v) ? v : 0);
  const best = (list, key) => (list || []).reduce((m, x) => (num(x[key]) > num(m && m[key]) ? x : m), null);
  const baseLang = (l) => String(l || "").toLowerCase().split(/[-_]/)[0];

  /**
   * Text in a script the person's language doesn't use, or a page language that differs from
   * theirs: worth offering Translate near the top.
   */
  function foreign(sense, userLang) {
    const mine = baseLang(userLang || "en");
    const theirs = baseLang(sense.lang);
    if (theirs && mine && theirs !== mine) return true;
    const t = String(sense.text || "").slice(0, 2000);
    if (!t) return false;
    const letters = (t.match(/\p{L}/gu) || []).length || 1;
    const latin = (t.match(/[A-Za-z\u00c0-\u024f]/g) || []).length;
    const latinLangs = ["en", "de", "fr", "es", "it", "pt", "nl", "sv", "da", "no", "nb", "fi", "pl", "cs", "ro", "hu", "tr", "id", "ms", "vi"];
    const userLatin = latinLangs.includes(mine);
    return userLatin ? latin / letters < 0.5 : latin / letters > 0.8;
  }

  /**
   * Decide what the area mostly is. `sense` is what the page agent measured:
   * { text, words, chars, lang, images:[{cover, seen, w, h, alt, src}], videos:[{cover, seen}],
   *   canvases:[{cover}], code:{chars, lang, text}, tables:[{rows, cols, chars, cells}],
   *   links:[{href, text}], linkChars, password }
   * `cover` = share of the area the element fills; `seen` = share of the element inside the area.
   * Returns { kind, also:[kinds], label }.
   */
  function classify(sense) {
    const s = sense || {};
    const chars = num(s.chars) || String(s.text || "").length;
    const words = num(s.words);
    const vid = best(s.videos, "cover");
    const img = best(s.images, "cover");
    const tab = best(s.tables, "chars");
    const code = s.code && num(s.code.chars) >= 8 ? s.code : null;
    const links = s.links || [];
    const linkChars = num(s.linkChars);
    const also = [];
    const vidStrong = vid && (num(vid.cover) >= 0.3 || (num(vid.seen) >= 0.8 && num(vid.cover) >= 0.15));
    const imgStrong = img && (num(img.cover) >= 0.35 || (num(img.seen) >= 0.8 && num(img.cover) >= 0.2));
    const tabStrong = tab && num(tab.rows) >= 2 && num(tab.cols) >= 2 && num(tab.chars) >= 0.5 * chars;
    const codeStrong = code && num(code.chars) >= 0.5 * chars;
    let kind;
    if (vidStrong) kind = "video";
    else if (tabStrong) kind = "table";
    else if (codeStrong) kind = "code";
    else if (imgStrong && words < 40) kind = "image";
    else if (links.length === 1 && words <= 15 && linkChars >= 0.6 * chars) kind = "link";
    else if (links.length >= 3 && linkChars >= 0.6 * chars) kind = "links";
    else if (words >= 1 && words <= 3) kind = "word";
    else if (words >= 4) kind = "text";
    else kind = "visual";
    if (kind !== "image" && imgStrong) also.push("image");
    if (kind !== "video" && vid && num(vid.cover) >= 0.15) also.push("video");
    if (kind !== "code" && code && !codeStrong && num(code.chars) >= 40) also.push("code");
    if (kind !== "table" && tab && num(tab.rows) >= 2 && num(tab.cols) >= 2 && !tabStrong) also.push("table");
    if ((kind === "text" || kind === "word") && links.length === 1) also.push("link");
    return { kind, also, label: labelFor(kind, s, { words, tab, code, links }) };
  }

  function hostOf(u) {
    try { return new URL(u).hostname.replace(/^www\./, ""); } catch (_) { return ""; }
  }

  const CODE_NAMES = { js: "JavaScript", javascript: "JavaScript", ts: "TypeScript", typescript: "TypeScript", py: "Python", python: "Python", rs: "Rust", rust: "Rust", go: "Go", java: "Java", cs: "C#", csharp: "C#", cpp: "C++", c: "C", rb: "Ruby", ruby: "Ruby", php: "PHP", sh: "Shell", bash: "Shell", shell: "Shell", ps1: "PowerShell", powershell: "PowerShell", sql: "SQL", html: "HTML", css: "CSS", json: "JSON", yaml: "YAML", yml: "YAML", kotlin: "Kotlin", swift: "Swift", tsx: "TSX", jsx: "JSX" };

  function labelFor(kind, s, x) {
    switch (kind) {
      case "video": return s.videos && s.videos[0] && s.videos[0].youtube ? "YouTube video" : "Video";
      case "table": return `Table \u00b7 ${num(x.tab.rows)} \u00d7 ${num(x.tab.cols)}`;
      case "code": { const n = CODE_NAMES[String((x.code && x.code.lang) || "").toLowerCase()]; return n ? `Code \u00b7 ${n}` : "Code"; }
      case "image": return "Image";
      case "link": { const h = hostOf(x.links[0].href); return h ? `Link \u00b7 ${h}` : "Link"; }
      case "links": return `${x.links.length} links`;
      case "word": return x.words === 1 ? "Word" : "Phrase";
      case "text": return `Text \u00b7 ${x.words} word${x.words === 1 ? "" : "s"}`;
      default: return "Screen area";
    }
  }

  // ---- Actions ---------------------------------------------------------------------------------

  /**
   * id → [label, icon, group]. Groups: "copy", "ai" (needs the AI helper), "capture" (uses the
   * Snip capture of this exact area), "save", "open", "media". Labels are short verbs.
   */
  const ACTIONS = Object.freeze({
    copy_text: ["Copy text", "copy", "copy"],
    copy_md: ["Copy as Markdown", "file-text", "copy"],
    copy_code: ["Copy code", "code", "copy"],
    copy_csv: ["Copy table as CSV", "table", "copy"],
    copy_table_md: ["Copy as Markdown table", "file-text", "copy"],
    copy_link: ["Copy link", "link", "copy"],
    copy_links: ["Copy all links", "link", "copy"],
    summarize: ["Summarise", "sparkles", "ai"],
    explain: ["Explain simply", "sparkles", "ai"],
    translate: ["Translate", "languages", "ai"],
    define: ["Define", "book", "ai"],
    ask: ["Ask about this\u2026", "message", "ai"],
    explain_code: ["Explain this code", "sparkles", "ai"],
    review_code: ["Check for bugs", "bug", "ai"],
    analyze_table: ["Summarise this table", "sparkles", "ai"],
    describe_image: ["Ask about this image", "message", "ai"],
    studio: ["Screenshot\u2026", "scissors", "capture"],
    copy_image: ["Copy as image", "image", "capture"],
    frame: ["Grab this frame", "camera", "capture"],
    record: ["Record this area", "record", "capture"],
    pin: ["Pin on screen", "pin", "capture"],
    ocr: ["Copy text in the picture", "scan", "capture"],
    shelf: ["Add to Shelf", "shelf", "save"],
    save_image: ["Save image", "download", "save"],
    open_link: ["Open link in new tab", "external", "open"],
    glance: ["Preview link", "eye", "open"],
    open_image: ["Open image in new tab", "external", "open"],
    find_similar: ["Find similar images", "search", "open"],
    search: ["Search the web", "search", "open"],
    transcript: ["Video transcript", "captions", "media"],
    pip: ["Picture in picture", "pip", "media"],
    read_aloud: ["Read aloud", "volume", "media"],
  });

  /** The order of actions for each kind, best first. */
  const KIND_ACTIONS = Object.freeze({
    text: ["copy_text", "summarize", "explain", "translate", "ask", "shelf", "copy_md", "read_aloud", "studio", "copy_image", "record", "pin"],
    word: ["copy_text", "define", "translate", "search", "ask", "shelf", "studio", "copy_image"],
    code: ["copy_code", "explain_code", "review_code", "ask", "shelf", "studio", "copy_image", "pin"],
    table: ["copy_csv", "copy_table_md", "analyze_table", "ask", "shelf", "studio", "copy_image", "pin"],
    image: ["copy_image", "save_image", "describe_image", "find_similar", "ocr", "shelf", "studio", "pin", "open_image", "record"],
    video: ["record", "frame", "transcript", "pip", "shelf", "ask", "studio", "copy_image"],
    link: ["open_link", "glance", "copy_link", "shelf", "copy_text", "studio", "copy_image"],
    links: ["copy_links", "copy_md", "shelf", "summarize", "copy_text", "studio", "copy_image", "record"],
    visual: ["studio", "copy_image", "ocr", "record", "pin", "shelf", "ask"],
  });

  /** Visible rows before "More". */
  const MAX_ROWS = 8;

  /**
   * The flyout for an area: { kind, label, rows, more }. `caps`: { ai, transcripts, userLang }.
   * Every row is { id, label, icon, group, key } (key "1"–"8" for the visible ones).
   */
  function actionsFor(sense, caps) {
    const c = Object.assign({ ai: true, transcripts: true, userLang: "en" }, caps || {});
    const s = sense || {};
    const k = classify(s);
    let ids = KIND_ACTIONS[k.kind].slice();
    const words = num(s.words);
    if (k.kind === "text") {
      // Short text: nothing to summarise; explain it instead. Long text leads with Summarise.
      if (words < 40) ids = ids.filter((id) => id !== "summarize");
      if (words <= 12) ids.splice(ids.indexOf("ask"), 0, "search");
    }
    // Text in another language: Translate moves up right after the copy.
    if ((k.kind === "text" || k.kind === "word") && foreign(s, c.userLang)) {
      ids = ids.filter((id) => id !== "translate");
      ids.splice(1, 0, "translate");
    }
    if (k.kind === "video") {
      const v = (s.videos || [])[0] || {};
      if (!v.youtube && !v.captions) ids = ids.filter((id) => id !== "transcript");
      if (v.pipBlocked) ids = ids.filter((id) => id !== "pip");
    }
    if (k.kind === "image") {
      const im = best(s.images, "cover") || {};
      // Canvas or CSS-only pictures have no file to save or open.
      if (!/^https?:/.test(String(im.src || ""))) ids = ids.filter((id) => id !== "save_image" && id !== "open_image" && id !== "find_similar");
    }
    if (k.kind === "link") {
      const href = String(((s.links || [])[0] || {}).href || "");
      if (!/^https?:/.test(href)) ids = ids.filter((id) => id !== "open_link" && id !== "glance");
    }
    // Secondary content adds its two best actions after the top three.
    let at = Math.min(3, ids.length);
    for (const extra of k.also) {
      const add = (KIND_ACTIONS[extra] || []).filter((id) => !ids.includes(id) && ACTIONS[id][2] !== "capture").slice(0, extra === "link" ? 1 : 2);
      ids.splice(at, 0, ...add);
      at += add.length;
    }
    // A password field in the area: nothing from it goes to the AI or the Shelf.
    if (s.password) ids = ids.filter((id) => ACTIONS[id][2] !== "ai" && id !== "shelf" && id !== "copy_text" && id !== "copy_md");
    if (!c.ai) ids = ids.filter((id) => ACTIONS[id][2] !== "ai");
    if (!c.transcripts || !c.ai) ids = ids.filter((id) => id !== "transcript");
    const seen = new Set();
    const rows = ids
      .filter((id) => ACTIONS[id] && !seen.has(id) && seen.add(id))
      .map((id, i) => ({
        id,
        label: id === "copy_links" ? `Copy ${(s.links || []).length} links` : id === "record" && k.kind === "video" ? "Record this clip" : ACTIONS[id][0],
        icon: ACTIONS[id][1],
        group: ACTIONS[id][2],
        key: i < MAX_ROWS ? String(i + 1) : "",
      }));
    return { kind: k.kind, also: k.also, label: k.label, rows: rows.slice(0, MAX_ROWS), more: rows.slice(MAX_ROWS) };
  }

  // ---- Layout and formats ----------------------------------------------------------------------

  /** Where the flyout goes: right of the area, else left, else below, else above; always inside. */
  function flyoutPosition(rect, size, view) {
    const gap = 8;
    const W = num(view.w), H = num(view.h), w = num(size.w), h = num(size.h);
    const clampX = (x) => Math.max(4, Math.min(x, W - w - 4));
    const clampY = (y) => Math.max(4, Math.min(y, H - h - 4));
    if (rect.x + rect.w + gap + w <= W - 4) return { x: rect.x + rect.w + gap, y: clampY(rect.y), side: "right" };
    if (rect.x - gap - w >= 4) return { x: rect.x - gap - w, y: clampY(rect.y), side: "left" };
    if (rect.y + rect.h + gap + h <= H - 4) return { x: clampX(rect.x), y: rect.y + rect.h + gap, side: "below" };
    if (rect.y - gap - h >= 4) return { x: clampX(rect.x), y: rect.y - gap - h, side: "above" };
    return { x: clampX(rect.x + rect.w - w - gap), y: clampY(rect.y + gap), side: "inside" };
  }

  function csvCell(v) {
    const t = String(v == null ? "" : v);
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }
  function toCsv(cells) {
    return (cells || []).map((r) => r.map(csvCell).join(",")).join("\r\n");
  }
  function toMarkdownTable(cells) {
    const rows = (cells || []).filter((r) => r && r.length);
    if (!rows.length) return "";
    const cols = Math.max.apply(null, rows.map((r) => r.length));
    const cell = (v) => String(v == null ? "" : v).replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();
    const line = (r) => `| ${Array.from({ length: cols }, (_, i) => cell(r[i])).join(" | ")} |`;
    return [line(rows[0]), `| ${Array.from({ length: cols }, () => "---").join(" | ")} |`, ...rows.slice(1).map(line)].join("\n");
  }

  /** Share of `a` covered by `b` (0–1), and share of `b` inside `a`. Rects are {x, y, w, h}. */
  function overlap(a, b) {
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    const r = Math.min(a.x + a.w, b.x + b.w), btm = Math.min(a.y + a.h, b.y + b.h);
    const inter = Math.max(0, r - x) * Math.max(0, btm - y);
    const aa = Math.max(1, a.w * a.h), bb = Math.max(1, b.w * b.h);
    return { cover: inter / aa, seen: inter / bb };
  }

  /** Words in a string (CJK characters count as words so a Chinese sentence isn't "one word"). */
  function countWords(t) {
    const s = String(t || "");
    const cjk = (s.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
    const rest = s.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, " ").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    return rest + cjk;
  }

  const api = Object.freeze({
    DEFAULTS, IDLE, ACTIONS, KIND_ACTIONS, MAX_ROWS,
    step, run, classify, actionsFor, foreign, flyoutPosition, toCsv, toMarkdownTable, overlap, countWords,
  });
  try {
    Object.defineProperty(root, "LensMagicSnip", { value: api, writable: false, configurable: false, enumerable: false });
  } catch (_) {
    root.LensMagicSnip = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
