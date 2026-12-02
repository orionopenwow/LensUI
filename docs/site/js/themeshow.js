// Themes, below the theme lab. Two parts:
//  • The gallery: sixteen looks people build (art in js/themescenes.js) as a slideshow with style
//    filters, a filmstrip, keyboard and swipe. Every look is a built-in Lens theme (src/themes/looks):
//    "Try on the demo desk" puts that theme, the Dock it was drawn with and its Backdrop Lab wallpaper
//    on the lab's desk; "Remix it" carries the look's colours into the story below.
//  • The theme-pack story: Make (tune a look) → Export (the real .lenstheme, line by line) → Share →
//    Import (drop any .lenstheme and the demo desk wears it, checked by Lens's own importer).
import { reducedMotion } from "./site.js";
import { getPacks } from "./desk.js";
import { ACCENTS } from "./themelab.js";
import { SCENES, SCENE_BASE_CSS, sceneHTML } from "./themescenes.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const themesMod = () => import(new URL("../live/themes/themes.js", import.meta.url).href);
const DUR = 7000;

export async function init(root, labReady) {
  const style = document.createElement("style");
  style.textContent = SCENE_BASE_CSS + SCENES.map((s) => s.css).join("\n");
  document.head.append(style);
  const packs = await getPacks();
  const story = initStory(root, packs, labReady);
  initGallery(root, packs, labReady, story);
}

/** Scroll the lab's desk into view and give it a moment of accent wash. */
function showOnDesk(lab, color) {
  const host = document.getElementById("lab-desk");
  host?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" });
  setTimeout(() => lab?.wash?.(color), reducedMotion() ? 0 : 450);
}

// ---- gallery ----------------------------------------------------------------------------------------
function initGallery(root, packs, labReady, story) {
  const g = root.querySelector("#theme-gallery");
  if (!g) return;
  const stage = g.querySelector(".tg-stage"), slides = g.querySelector(".tg-slides"), strip = g.querySelector(".tg-strip");
  const prog = g.querySelector(".tg-prog i"), side = g.querySelector(".tg-side");
  const $ = (s) => side.querySelector(s);
  const byId = (id) => packs.find((p) => p.id === id);
  let fam = "all", idx = 0, paused = false, hover = false, inView = false, timer = 0, startAt = 0, left = DUR;
  const list = () => SCENES.filter((s) => fam === "all" || s.family === fam);

  // Filmstrip: every look as a tiny live-drawn thumbnail (paused).
  strip.innerHTML = SCENES.map((s) => `<button type="button" role="tab" aria-selected="false" data-id="${s.id}"><span class="tg-th">${sceneHTML(s)}</span>${esc(s.name)}<small>${esc(s.style)}</small></button>`).join("");

  // Fit the scene canvas (1280×800) to the stage.
  const fit = () => { const w = stage.clientWidth * 1.03; stage.style.setProperty("--stage-k", String(w / 1280)); };
  new ResizeObserver(fit).observe(stage); fit();

  function render(s, dir = 0, origin) {
    const old = slides.querySelector(".tg-slide:not(.leave)");
    const el = document.createElement("div");
    el.className = "tg-slide";
    el.innerHTML = `<div class="tg-par">${sceneHTML(s).replace('class="tsc', 'class="tsc is-live')}</div>`;
    if (old && !reducedMotion()) {
      const ox = origin?.x ?? (dir < 0 ? 0 : dir > 0 ? 100 : 50), oy = origin?.y ?? 50;
      el.style.setProperty("--ox", `${ox}%`); el.style.setProperty("--oy", `${oy}%`);
      el.classList.add("enter"); old.classList.add("leave");
      old.querySelector(".tsc")?.classList.remove("is-live");
      setTimeout(() => { old.remove(); el.classList.remove("enter"); }, 950);
    } else old?.remove();
    slides.append(el);
    // The side panel.
    const L = list(), i = L.indexOf(s);
    g.style.setProperty("--tg-acc", s.palette[2]);
    $(".tg-n").textContent = String(i + 1).padStart(2, "0");
    $(".tg-of").textContent = String(L.length).padStart(2, "0");
    $(".tg-fam").textContent = s.family === "mac" ? "Mac" : s.family[0].toUpperCase() + s.family.slice(1);
    $(".tg-name").textContent = s.name;
    $(".tg-style").textContent = s.style;
    $(".tg-blurb").textContent = s.blurb;
    $(".tg-pal").innerHTML = s.palette.map((c) => `<i style="background:${c}"></i>`).join("");
    $(".tg-specs").innerHTML = s.specs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
    const p = byId(s.pack);
    $(".tg-near").innerHTML = p ? `Built into Lens as <b>${esc(p.label)}</b> \u00b7 Settings \u203a Appearance \u203a Looks` : "";
    $("[data-try]").textContent = "Try on the demo desk";
    strip.querySelectorAll("button").forEach((b) => { const on = b.dataset.id === s.id; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; if (on && inView) b.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reducedMotion() ? "auto" : "smooth" }); });
    restart();
  }
  const cur = () => list()[idx] ?? list()[0];
  const go = (n, dir, origin) => { const L = list(); idx = (n + L.length) % L.length; render(L[idx], dir, origin); };

  // Autoplay: a progress line, paused on hover/focus, off-screen, in a background tab, or by the button.
  const running = () => !paused && !hover && inView && !document.hidden && !reducedMotion();
  function restart() { left = DUR; tick(true); }
  function tick(reset) {
    clearTimeout(timer);
    stage.classList.toggle("is-paused", !running());
    if (reset) { prog.classList.remove("run"); void prog.offsetWidth; prog.style.setProperty("--tg-dur", `${DUR}ms`); prog.classList.add("run"); }
    if (!running()) return;
    startAt = performance.now();
    timer = setTimeout(() => go(idx + 1, 1), left);
  }
  function hold() { if (timer) { clearTimeout(timer); timer = 0; left = Math.max(400, left - (performance.now() - startAt)); } stage.classList.add("is-paused"); }
  const resume = () => { if (running()) tick(false); };
  stage.addEventListener("pointerenter", () => { hover = true; hold(); });
  stage.addEventListener("pointerleave", () => { hover = false; stage.style.setProperty("--px", 0); stage.style.setProperty("--py", 0); slides.querySelectorAll(".tg-par").forEach((p) => { p.style.removeProperty("--px"); p.style.removeProperty("--py"); }); resume(); });
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; inView ? resume() : hold(); }, { threshold: 0.35 }).observe(stage);
  document.addEventListener("visibilitychange", () => (document.hidden ? hold() : resume()));
  const pauseBtn = $("[data-pause]");
  pauseBtn.addEventListener("click", () => { paused = !paused; pauseBtn.setAttribute("aria-pressed", String(paused)); pauseBtn.setAttribute("aria-label", paused ? "Play the slideshow" : "Pause the slideshow"); paused ? hold() : resume(); });

  // Parallax: the scene leans a little away from the pointer.
  stage.addEventListener("pointermove", (e) => {
    if (reducedMotion() || e.pointerType === "touch") return;
    const r = stage.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    slides.querySelectorAll(".tg-par").forEach((p) => { p.style.setProperty("--px", x.toFixed(3)); p.style.setProperty("--py", y.toFixed(3)); });
  });

  // Navigation: arrows, keys, swipe, filmstrip, filters.
  g.querySelectorAll(".tg-nav").forEach((b) => b.addEventListener("click", () => go(idx + Number(b.dataset.step), Number(b.dataset.step))));
  stage.addEventListener("keydown", (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); go(idx + d, d); }
    if (e.key === "Home") { e.preventDefault(); go(0, -1); }
    if (e.key === "End") { e.preventDefault(); go(list().length - 1, 1); }
  });
  let sw = null;
  stage.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") sw = { x: e.clientX, y: e.clientY }; });
  stage.addEventListener("pointerup", (e) => { if (!sw) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y; sw = null; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(idx + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); });
  strip.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]"); if (!b) return;
    const L = list(), n = L.findIndex((s) => s.id === b.dataset.id); if (n < 0 || n === idx) return;
    // The new look opens out from the side its thumbnail sits on.
    const r = stage.getBoundingClientRect(), br = b.getBoundingClientRect();
    go(n, n > idx ? 1 : -1, { x: Math.max(0, Math.min(100, ((br.left + br.width / 2 - r.left) / r.width) * 100)), y: 100 });
  });
  strip.addEventListener("keydown", (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
    e.preventDefault(); go(idx + d, d); strip.querySelector(`[data-id="${cur().id}"]`)?.focus();
  });
  g.querySelector(".tg-filters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-fam]"); if (!b || b.dataset.fam === fam) return;
    fam = b.dataset.fam;
    g.querySelectorAll("[data-fam]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    strip.querySelectorAll("button[data-id]").forEach((x) => { x.hidden = fam !== "all" && SCENES.find((s) => s.id === x.dataset.id).family !== fam; });
    idx = 0; render(list()[0], 0);
  });

  // Try on the demo desk: the real theme look, with the Dock it was drawn with and its wallpaper.
  const wallUrl = (p) => (p.wallpaper ? new URL(`../media/looks/${p.wallpaper}.webp`, import.meta.url).href : null);
  $("[data-try]").addEventListener("click", async (e) => {
    const s = cur(), p = byId(s.pack), lab = await labReady;
    if (!p || !lab) return;
    lab.setPack(p, { dockStyle: s.dock, wallpaper: wallUrl(p) });
    e.currentTarget.textContent = "On the demo desk ↑";
    showOnDesk(lab, p.accent);
  });
  // Remix: carry the colours into Make.
  $("[data-remix]").addEventListener("click", () => { const s = cur(); story.remix(s.remix, `${s.name} remix`); });

  window.lensSite = { ...(window.lensSite ?? {}), gallery: { go: (n) => go(n, 1), get current() { return cur(); }, scenes: SCENES } };
  render(list()[0], 0);
}

// ---- the theme-pack story --------------------------------------------------------------------------
const SURFACES = [["#09090B", "Obsidian", "dark"], ["#1E1B2E", "Plum night", "dark"], ["#0F2A2E", "Deep teal", "dark"], ["#2B2118", "Walnut", "dark"], ["#F4F4F5", "Paper", "light"], ["#F4ECDC", "Cream", "light"]];

function initStory(root, packs, labReady) {
  const w = root.querySelector("#how-themes");
  const st = { name: "My look", base: "#1E1B2E", scheme: "dark", accent: "#818CF8", radius: 10, glass: 88 };
  let file = null, fileText = "";
  if (!w) return { remix() {} };
  const tabs = [...w.querySelectorAll('[role="tab"]')], panels = [...w.querySelectorAll('[role="tabpanel"]')];
  const pv = w.querySelector(".tw-pv"), nameIn = w.querySelector("#tw-name");
  const swBase = w.querySelector('[data-k="base"]'), swAcc = w.querySelector('[data-k="accent"]');
  const lum = (h) => { const n = parseInt(h.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const clean = (s) => (s.replace(/[^\w .'&-]/g, "").trim().slice(0, 32) || "My look");
  const slug = (s) => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "my-look";

  // Steps (tabs with arrow keys).
  function show(id, focus = false) {
    const i = tabs.findIndex((t) => t.dataset.tw === id);
    tabs.forEach((t, j) => { t.setAttribute("aria-selected", String(j === i)); t.tabIndex = j === i ? 0 : -1; });
    panels.forEach((p, j) => { p.hidden = j !== i; });
    w.style.setProperty("--tw-p", String(i / (tabs.length - 1)));
    if (focus) tabs[i].focus();
    if (id === "export" || id === "share") build();
  }
  tabs.forEach((t) => t.addEventListener("click", () => show(t.dataset.tw)));
  w.querySelector(".tw-steps").addEventListener("keydown", (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
    const i = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
    e.preventDefault(); show(tabs[(i + d + tabs.length) % tabs.length].dataset.tw, true);
  });

  // Make: swatches, sliders and a live preview.
  const swatches = (el, items, key) => {
    el.innerHTML = items.map(([h, n]) => `<button type="button" role="radio" aria-checked="false" aria-label="${esc(n)}" data-v="${h}" style="--c:${h}"></button>`).join("");
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (!b) return; set({ [key]: b.dataset.v, ...(key === "base" ? { scheme: lum(b.dataset.v) > 0.4 ? "light" : "dark" } : {}) }); });
    el.addEventListener("keydown", (e) => {
      const bs = [...el.querySelectorAll("[data-v]")], i = bs.indexOf(document.activeElement), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (i < 0 || !d) return; e.preventDefault(); const b = bs[(i + d + bs.length) % bs.length]; b.focus(); b.click();
    });
  };
  swatches(swBase, SURFACES, "base");
  swatches(swAcc, ACCENTS, "accent");
  w.querySelector("#tw-r").addEventListener("input", (e) => set({ radius: Number(e.target.value) }));
  w.querySelector("#tw-g").addEventListener("input", (e) => set({ glass: Number(e.target.value) }));
  nameIn.addEventListener("input", () => set({ name: nameIn.value }, false));
  /** Adds a one-off swatch for a colour a remix brought in. */
  const ensure = (el, h, label) => { if (!el.querySelector(`[data-v="${h}"]`)) { el.querySelector(".x")?.remove(); el.insertAdjacentHTML("beforeend", `<button type="button" role="radio" class="x" aria-checked="false" aria-label="${esc(label)}" data-v="${h}" style="--c:${h}"></button>`); } };
  function set(patch, rebuild = true) {
    Object.assign(st, patch);
    st.base = st.base.toUpperCase(); st.accent = st.accent.toUpperCase();
    ensure(swBase, st.base, "Remixed surface"); ensure(swAcc, st.accent, "Remixed accent");
    swBase.querySelectorAll("[data-v]").forEach((b) => { const on = b.dataset.v.toUpperCase() === st.base; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; });
    swAcc.querySelectorAll("[data-v]").forEach((b) => { const on = b.dataset.v.toUpperCase() === st.accent; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; });
    w.querySelector("#tw-r").value = st.radius; w.querySelector("#tw-g").value = st.glass;
    w.querySelector('[data-o="radius"]').textContent = `${st.radius}px`; w.querySelector('[data-o="glass"]').textContent = `${st.glass}%`;
    if (nameIn.value !== st.name && document.activeElement !== nameIn) nameIn.value = st.name;
    pv.style.setProperty("--b", st.base); pv.style.setProperty("--a", st.accent); pv.style.setProperty("--r", `${st.radius}px`); pv.style.setProperty("--g", String(st.glass / 100));
    pv.dataset.scheme = st.scheme;
    w.style.setProperty("--twa", st.accent);
    w.querySelector(".tw-prev-n").innerHTML = `<b>${esc(clean(st.name))}</b> · ${st.scheme === "light" ? "light" : "dark"} surface ${st.base}, accent ${st.accent}`;
    const tk = w.querySelector(".tw-ticket"); tk.querySelector(".tk-sw").style.cssText = `--a:${st.accent};--b:${st.base}`; tk.querySelector(".tk-n").textContent = clean(st.name);
    file = null;
    if (rebuild && !panels[1].hidden) build();
  }

  // Export: the real file, from Lens's own exporter, checked by Lens's own importer.
  const config = () => ({
    theme: { preset: "obsidian", accentMode: "custom", customAccent: st.accent, glassOpacity: st.glass / 100, blurPx: Math.round(8 + (100 - st.glass) * 0.4), borderRadius: st.radius, accentTintStrength: 0, customCss: "", fontFamily: "rounded-arial", uiScale: 100 },
    iconStyle: { theme: st.scheme === "light" ? "native" : "obsidian-squircle", shape: "squircle" },
    windowControls: { style: "traffic-classic", order: "green-yellow-red", position: "top-right", frameStyle: "obsidian-hairline", frameBorderEnabled: true },
    folderStyle: { theme: "accent", globalExplorerOverride: false }, dock: { pinnedFolders: [] },
  });
  async function build() {
    if (file) return file;
    const T = await themesMod();
    const name = clean(st.name);
    try {
      file = T.exportLensThemeAsCustomPack(config(), name, { label: name, base: st.base, scheme: st.scheme });
      T.importLensTheme(config(), JSON.parse(JSON.stringify(file)));
    } catch (err) { w.querySelector(".tw-msg").textContent = `Lens would reject this: ${err.message}`; return null; }
    fileText = JSON.stringify(file, null, 2);
    const size = new Blob([fileText]).size;
    w.querySelector(".tw-fn").textContent = `${slug(name)}.lenstheme`;
    w.querySelector(".tw-fs").textContent = `${(size / 1024).toFixed(1)} KB · plain text`;
    w.querySelector(".tk-s").textContent = `${(size / 1024).toFixed(1)} KB`;
    w.querySelector(".tw-code").innerHTML = annotate(fileText);
    w.querySelector(".tw-msg").textContent = "Made by Lens's own exporter, and it passes Lens's own import check.";
    return file;
  }
  // Each line of the file gets a group, so the list beside it can light up what it explains.
  const GROUP = { name: "name", preset: "pack", customAccent: "accent", accentMode: "accent", accentTintStrength: "accent", glassOpacity: "glass", blurPx: "glass", borderRadius: "corners", fontFamily: "type", uiScale: "type", iconStyle: "chrome", windowControls: "chrome", folderTheme: "chrome", pack: "pack" };
  function annotate(text) {
    let top = null;
    return text.split("\n").map((l, i) => {
      const m = /^(\s*)"([^"]+)":/.exec(l), depth = m ? m[1].length / 2 : -1;
      if (depth === 1) top = m[2];
      if (/^[}\]]/.test(l)) top = null;
      const key = depth === 2 && top === "theme" ? m[2] : top;
      const gr = GROUP[key] ?? "";
      const html = esc(l).replace(/&quot;([^&]*)&quot;(\s*:)/g, '<span class="k">"$1"</span>$2').replace(/:\s(&quot;[^&]*&quot;)/g, ': <span class="s">$1</span>').replace(/:\s(-?\d[\d.]*)/g, ': <span class="n">$1</span>').replace(/:\s(true|false)/g, ': <span class="b">$1</span>');
      return `<span class="ln" data-n="${i + 1}"${gr ? ` data-g="${gr}"` : ""}>${html}</span>`;
    }).join("");
  }
  const code = w.querySelector(".tw-code"), anat = w.querySelector(".tw-anat");
  const hl = (gr) => {
    if (gr) code.dataset.hl = gr; else delete code.dataset.hl;
    code.querySelectorAll(".ln").forEach((l) => l.classList.toggle("hl", !!gr && l.dataset.g === gr));
    anat.querySelectorAll("li").forEach((li) => li.classList.toggle("hl", li.dataset.g === gr));
    const first = gr && code.querySelector(`.ln[data-g="${gr}"]`);
    if (first) { const t = first.getBoundingClientRect().top - code.getBoundingClientRect().top + code.scrollTop - code.clientHeight / 3; code.scrollTo({ top: t, behavior: reducedMotion() ? "auto" : "smooth" }); }
  };
  anat.addEventListener("pointerover", (e) => { const li = e.target.closest("li"); if (li) hl(li.dataset.g); });
  anat.addEventListener("pointerleave", () => hl(null));
  anat.addEventListener("focusin", (e) => { const li = e.target.closest("li"); if (li) hl(li.dataset.g); });
  anat.addEventListener("focusout", () => hl(null));
  code.addEventListener("pointerover", (e) => { const l = e.target.closest(".ln[data-g]"); if (l && l.dataset.g !== code.dataset.hl) { code.dataset.hl = l.dataset.g; code.querySelectorAll(".ln").forEach((x) => x.classList.toggle("hl", x.dataset.g === l.dataset.g)); anat.querySelectorAll("li").forEach((li) => li.classList.toggle("hl", li.dataset.g === l.dataset.g)); } });
  code.addEventListener("pointerleave", () => hl(null));

  const download = async () => {
    if (!(await build())) return;
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([fileText], { type: "application/json" })), download: `${slug(st.name)}.lenstheme` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    w.querySelector(".tw-msg").textContent = `Saved ${a.download}.`;
  };
  w.querySelector("[data-dl]").addEventListener("click", download);
  w.querySelector("[data-copy]").addEventListener("click", async () => {
    if (!(await build())) return;
    try { await navigator.clipboard.writeText(fileText); w.querySelector(".tw-msg").textContent = "Copied. Paste it anywhere."; } catch { w.querySelector(".tw-msg").textContent = "Your browser blocked the copy. Use Download instead."; }
  });

  // Import: any .lenstheme onto the demo desk, through Lens's own importer.
  const msg = w.querySelector(".tw-imp-msg"), drop = w.querySelector(".tw-drop");
  async function wear(raw, label) {
    const T = await themesMod();
    const base = config();
    let next;
    try { next = T.importLensTheme(base, raw); } catch (err) { msg.textContent = `Lens would reject this file: ${err.message}`; return; }
    let p = null;
    if (raw.pack) { const c = T.validateCustomPack(raw.pack); if (c) p = { id: c.id, label: c.label, scheme: c.scheme === "light" ? "light" : "dark", base: c.base, accent: c.accent, radius: c.radius, dockStyle: "floating", frameStyle: c.frameStyle, controlStyle: c.controlStyle, collection: "Custom" }; }
    p ??= packs.find((x) => x.id === next.theme.preset) ?? packs.find((x) => x.id === "obsidian");
    const acc = next.theme.accentMode === "custom" ? next.theme.customAccent : null;
    const lab = await labReady;
    if (!lab) return;
    lab.setPack(p, { acc });
    drop.classList.remove("ok"); void drop.offsetWidth; drop.classList.add("ok");
    msg.textContent = `The demo desk is wearing ${typeof raw.name === "string" ? raw.name.slice(0, 40) : label}.`;
    showOnDesk(lab, acc ?? p.accent);
  }
  w.querySelector("[data-wear]").addEventListener("click", async () => { const f = await build(); if (f) wear(JSON.parse(JSON.stringify(f)), clean(st.name)); });
  const readFile = (f) => {
    if (!f) return;
    if (f.size > 64 * 1024) { msg.textContent = "That file is too big to be a .lenstheme."; return; }
    f.text().then((t) => { let raw; try { raw = JSON.parse(t); } catch { msg.textContent = "That isn't a .lenstheme file (it isn't JSON)."; return; } wear(raw, f.name); });
  };
  w.querySelector("#tw-file").addEventListener("change", (e) => { readFile(e.target.files?.[0]); e.target.value = ""; });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); readFile(e.dataTransfer?.files?.[0]); });

  set({});
  show("make");
  const remix = (r, name) => {
    set({ base: r.base, scheme: r.scheme, accent: r.accent, radius: r.radius, glass: r.glass, name });
    show("make");
    w.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    pv.animate?.([{ transform: "scale(.97)", filter: "brightness(1.3)" }, { transform: "none", filter: "none" }], { duration: 500, easing: "cubic-bezier(.22,1,.36,1)" });
  };
  window.lensSite = { ...(window.lensSite ?? {}), story: { show, set, build, wear, get state() { return { ...st }; } } };
  return { remix };
}
