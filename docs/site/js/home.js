// The home page: the Dock widget (the real dock, live, with a Type → Finish → Size → Feel step
// flow), the Theme lab desk, and (when it's on) the hero desk in js/hero.js. Desks come from
// js/desk.js (the app's real surfaces), and the sections' exhibits
// from js/exhibits.js. Nothing touches your system.
import { reducedMotion } from "./site.js";
import { createDesk, getPacks, APPS, OVERS } from "./desk.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const $ = (s, r = document) => r.querySelector(s);

// ---- OS-aware download buttons ----------------------------------------------------------------
export function detectOS(ua = navigator.userAgent, platform = navigator.userAgentData?.platform ?? navigator.platform ?? "") {
  const s = `${ua} ${platform}`;
  if (/Windows/i.test(s)) return "windows";
  if (/Mac|iPhone|iPad/i.test(s)) return "mac";
  if (/Linux|X11|CrOS|Android/i.test(s)) return "linux";
  return "other";
}
const os = detectOS();
document.documentElement.dataset.os = os;
document.querySelectorAll(".hero [data-dl]").forEach((a) => {
  const lbl = a.querySelector(".lbl") ?? a;
  if (os === "windows") lbl.textContent = "Download for Windows";
  else if (os === "mac" || os === "linux") { lbl.textContent = "Get Lens for Windows"; a.querySelector(".hint")?.replaceChildren(`${os === "mac" ? "macOS" : "Linux"} is on the roadmap`); a.href = a.href.replace(/download\.html.*$/, "download.html#platforms"); }
});

// ---- clips below the hero: they play only when asked (click, or hover with a mouse) ------------
{
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const playing = new Set();
  const stop = (f) => { const v = f.querySelector("video"); v.pause(); f.classList.remove("is-playing"); playing.delete(f); f.querySelector(".clip-play").setAttribute("aria-label", f.querySelector(".clip-play").getAttribute("aria-label").replace(/^Pause/, "Play")); };
  const play = (f) => { const v = f.querySelector("video"); v.play().then(() => { f.classList.add("is-playing"); playing.add(f); f.querySelector(".clip-play").setAttribute("aria-label", f.querySelector(".clip-play").getAttribute("aria-label").replace(/^Play/, "Pause")); }).catch(() => {}); };
  document.querySelectorAll("[data-clip]").forEach((f) => {
    let pinned = false;
    f.querySelector(".clip-play").addEventListener("click", () => { if (playing.has(f)) { pinned = false; stop(f); } else { pinned = true; play(f); } });
    f.querySelector("video").addEventListener("click", () => { if (playing.has(f)) { pinned = false; stop(f); } else { pinned = true; play(f); } });
    f.addEventListener("pointerenter", () => { if (fine.matches && !reducedMotion() && !playing.has(f)) play(f); });
    f.addEventListener("pointerleave", () => { if (!pinned && playing.has(f)) stop(f); });
  });
  // Clips that scroll away stop, so nothing keeps running unseen.
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting && playing.has(e.target)) stop(e.target); }), { threshold: 0.1 });
  document.querySelectorAll("[data-clip]").forEach((f) => io.observe(f));
}

window.lensSite = { ...(window.lensSite ?? {}), detectOS, APPS, OVERS };

// ---- the Dock widget: the real dock, live, and a short step flow under it ---------------------------
// Type → Finish → Size → Feel, one step at a time, then a summary. The type cards are drawn by
// tools/site/pages.mjs from the app's own DOCK_STYLES (src/dock/styles.ts) with its DockStylePreview
// drawing, so a new style shows up here by itself. Every pick is a real Dock setting sent to the live
// DockSurface, which changes in place with its own transition; the caption under the steps says in
// plain words what changed (crossfading in the direction of travel, DESIGN §5.3). No top bar here.
const cards = (sel) => [...document.querySelectorAll(`${sel} [role=radio]`)];
/** [style, name, line, { shape, pack, rec }] for each type card, in the page's order. */
export const DOCKS = cards("#dw-styles").map((b) => [b.dataset.style, b.dataset.label, b.dataset.line, { ...(b.dataset.shape ? { shape: b.dataset.shape } : {}), ...(b.dataset.pack ? { pack: b.dataset.pack } : {}), rec: Number(b.dataset.rec) || 40 }]);
const EDGES = cards("#dw-edges").map((b) => [b.dataset.edge, b.dataset.label, b.dataset.line]);
const ink = (h) => { const n = parseInt(h.slice(1, 7), 16); return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? "#09090b" : "#fafafa"; };
/**
 * A radio group of buttons with role=radio and a roving tabindex: arrow keys (and Home/End) move and
 * pick, as a radio group does. A `.dw-ind` in the group is the selection ring: it slides to the
 * picked option (transform only). pick(i, dir) is called on change, dir = +1 forward, -1 back.
 */
export function radios(el, pick) {
  const all = () => [...el.querySelectorAll("[role=radio]")];
  const ind = el.querySelector(".dw-ind");
  const cur = () => all().findIndex((b) => b.getAttribute("aria-checked") === "true");
  const place = (instant = false) => {
    const b = all()[cur()];
    if (!ind || !b || !b.offsetWidth) return;
    if (instant) ind.style.transition = "none";
    Object.assign(ind.style, { width: `${b.offsetWidth}px`, height: `${b.offsetHeight}px`, transform: `translate3d(${b.offsetLeft}px, ${b.offsetTop}px, 0)` });
    ind.classList.add("is-on");
    if (instant) { void ind.offsetWidth; ind.style.transition = ""; }
  };
  const set = (i, { focus = false } = {}) => {
    all().forEach((b, k) => { b.setAttribute("aria-checked", String(k === i)); b.tabIndex = k === i ? 0 : -1; });
    place();
    if (focus) all()[i]?.focus({ preventScroll: true });
  };
  const go = (i, opts) => { const was = cur(); if (i === was) return; set(i, opts); pick(i, i > was ? 1 : -1); };
  el.addEventListener("click", (e) => { const b = e.target.closest("[role=radio]"); if (b) go(all().indexOf(b)); });
  el.addEventListener("keydown", (e) => {
    const bs = all(), i = cur(), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const n = e.key === "Home" ? 0 : e.key === "End" ? bs.length - 1 : d != null ? (i + d + bs.length) % bs.length : null;
    if (n == null) return;
    e.preventDefault();
    go(n, { focus: true });
  });
  // The pressed state shows for at least 90 ms, even on the quickest click (DESIGN §5.1).
  el.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[role=radio]"); if (!b) return;
    const t0 = performance.now(); b.classList.add("is-pressed");
    const up = () => { removeEventListener("pointerup", up); removeEventListener("pointercancel", up); setTimeout(() => b.classList.remove("is-pressed"), Math.max(0, 90 - (performance.now() - t0))); };
    addEventListener("pointerup", up); addEventListener("pointercancel", up);
  });
  // A step that was hidden has no size: the ring finds its place when the step shows.
  new ResizeObserver(() => place(true)).observe(el);
  place(true);
  return { set, cur, go, all };
}
/** A line that crossfades to new text with a 6 px slide in the direction of travel (DESIGN §5.3). */
export function crossfade(box, html, dir = 1) {
  box.querySelectorAll(".is-out").forEach((n) => n.remove());
  const old = box.querySelector(".dw-info-t");
  const nu = document.createElement("span");
  nu.className = "dw-info-t"; nu.innerHTML = html;
  if (!old || reducedMotion()) { box.replaceChildren(nu); return; }
  old.classList.add("is-out");
  box.append(nu);
  const gone = () => old.remove();
  old.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translate3d(${-6 * dir}px, 0, 0)` }], { duration: 120, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" }).finished.then(gone, gone);
  nu.animate([{ opacity: 0, transform: `translate3d(${6 * dir}px, 0, 0)` }, { opacity: 1, transform: "none" }], { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
}
{
  const host = $("#dock-desk");
  if (host) {
    // A short strip of desktop with only the dock on it (no top bar), close enough that the dock reads.
    // The dock holds the six sample apps, so it fits up the side of the strip on the Left and Right edges.
    const RATIO = { across: [0.25, 0.56], side: [0.44, 0.95] };
    const dock = createDesk(host, { label: "Lens dock, live", layout: [], ratio: RATIO.across[0], mobileRatio: RATIO.across[1], mobileW: 540, designW: 1120, accentLayer: true, hint: false, running: ["browser", "music", "notes"], topBar: false, dockQuery: "mini=1" });
    // The desk shows the theme's own ambient backdrop, exactly as the app draws it: no extra horizon line,
    // dot grid or glow painted on top (those scaled into banding and stray lines).
    const w = $("#dockw"), info = $("#dock-info"), hint = $("#dw-style-hint"), finHint = $("#dw-fin-hint");
    const label = (sel) => document.querySelector(`${sel} [aria-checked="true"]`)?.dataset.label ?? "";
    const pick = { style: 0, edge: 0, acc: null, accLabel: "Theme's own", finish: "matte", rim: "none", size: "m", space: "normal", mag: "subtle", launch: "bounce", mark: "line" };
    let basePack = null, shownPack = null;
    const say = (html, dir) => crossfade(info, html, dir);
    const packFor = async (id) => (await getPacks()).find((p) => p.id === id);
    const tint = () => { const c = pick.acc || shownPack?.accent || basePack?.accent || "#fafafa"; w.style.setProperty("--dw-acc", c); w.style.setProperty("--dw-on", ink(c)); };
    const applyPack = async () => { const o = DOCKS[pick.style][3]; const p = (o.pack && (await packFor(o.pack))) || basePack; shownPack = p; if (p) dock.setPack(p, { acc: pick.acc }); tint(); };
    // Icon size: Medium is the type's own size (as Lens sets it when you pick a type); Small and Large step from it.
    const iconSize = () => { const rec = DOCKS[pick.style][3].rec; return pick.size === "s" ? rec - 6 : pick.size === "l" ? rec + 10 : rec; };
    const sendDock = (patch) => dock.config({ dock: patch });

    // 1 · Type
    radios($("#dw-styles"), (i, dir) => {
      pick.style = i; const [st, name, line, o] = DOCKS[i];
      w.dataset.style = st;
      dock.dockStyle(st, o.shape ?? "classic"); applyPack();
      if (pick.size !== "m") sendDock({ iconSize: iconSize() });
      hint.textContent = line;
      say(`<b>${esc(name)}</b>. ${esc(line)}`, dir);
    });
    // The hint under the heading names what a card does while you point at it or focus it.
    const showHint = (b) => { hint.textContent = b ? b.dataset.line : DOCKS[pick.style]?.[2] ?? ""; };
    $("#dw-styles").addEventListener("pointerover", (e) => { const b = e.target.closest("[role=radio]"); if (b) showHint(b); });
    $("#dw-styles").addEventListener("pointerleave", () => showHint(document.activeElement?.closest?.("#dw-styles [role=radio]")));
    $("#dw-styles").addEventListener("focusin", (e) => showHint(e.target.closest("[role=radio]")));
    $("#dw-styles").addEventListener("focusout", () => showHint(null));

    // 2 · Finish: families are tabs over one tidy grid of six; a dot marks the family the dock is wearing.
    const sendFinish = () => sendDock({ finish: pick.finish, edge: pick.rim });
    const tabs = [...document.querySelectorAll("#dw-fin-tabs [role=tab]")];
    const markFam = () => tabs.forEach((t) => t.classList.toggle("has-pick", !!$(`#dw-fam-${t.dataset.fam} [aria-checked="true"]`)));
    const showFam = (t, focus) => {
      tabs.forEach((x) => { const on = x === t; x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1; const panel = $(`#dw-fam-${x.dataset.fam}`); if (panel) panel.hidden = !on; });
      // The panel's tab stop is its picked tile, or its first one when the pick lives in another family.
      const panel = $(`#dw-fam-${t.dataset.fam}`); const tiles = panel ? [...panel.querySelectorAll("[role=radio]")] : [];
      if (tiles.length && !tiles.some((b) => b.tabIndex === 0)) tiles[0].tabIndex = 0;
      if (focus) t.focus();
    };
    $("#dw-fin-tabs")?.addEventListener("click", (e) => { const t = e.target.closest("[role=tab]"); if (t) showFam(t); });
    $("#dw-fin-tabs")?.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
      e.preventDefault(); const i = tabs.indexOf(document.activeElement); showFam(tabs[(i + d + tabs.length) % tabs.length], true);
    });
    markFam();
    // Finish tiles: one radio set across the families; arrows move among the tiles you can see.
    const fins = $("#dw-fins");
    const finTiles = () => [...fins.querySelectorAll("[role=radio]")];
    const setFinish = (b, focus) => {
      finTiles().forEach((x) => { const on = x === b; x.setAttribute("aria-checked", String(on)); x.tabIndex = on ? 0 : -1; });
      if (focus) b.focus();
      pick.finish = b.dataset.finish; finHint.textContent = b.dataset.line; markFam(); sendFinish();
      say(`<b>${esc(b.dataset.label)}</b> finish. ${esc(b.dataset.line)}`, 1);
    };
    fins.addEventListener("click", (e) => { const b = e.target.closest("[role=radio]"); if (b && b.getAttribute("aria-checked") !== "true") setFinish(b); });
    fins.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
      e.preventDefault(); const a = finTiles().filter((x) => !x.closest("[hidden]")), i = a.indexOf(document.activeElement); setFinish(a[(i + d + a.length) % a.length], true);
    });
    const segs = {};
    const seg = (id, key, onPick) => { segs[key] = radios($(`#${id}`), (i, dir) => { const b = cards(`#${id}`)[i]; pick[key] = b.dataset.rim ?? b.dataset.v; onPick(b, dir); }); };
    seg("dw-rims", "rim", (b, dir) => { sendFinish(); say(`<b>${esc(b.dataset.label === "None" ? "No rim" : `${b.dataset.label} rim`)}</b>. ${esc(b.dataset.line)}`, dir); });

    // 3 · Size and place
    seg("dw-size", "size", (b, dir) => { sendDock({ iconSize: iconSize() }); say(`<b>${esc(b.dataset.label)}</b> icons. ${esc(b.dataset.line)}`, dir); });
    seg("dw-space", "space", (b, dir) => { sendDock({ iconSpacing: pick.space }); say(`<b>${esc(b.dataset.label)}</b> spacing. ${esc(b.dataset.line)}`, dir); });
    radios($("#dw-edges"), (i, dir) => {
      pick.edge = i;
      // A dock up the side needs a taller strip of desktop; across the top or bottom, a short one.
      const side = /left|right/.test(EDGES[i][0]); dock.setRatio(...RATIO[side ? "side" : "across"]);
      dock.dockEdge(EDGES[i][0]);
      w.dataset.edge = EDGES[i][0];
      say(`Moved to the <b>${esc(EDGES[i][1].toLowerCase())}</b> edge. ${esc(EDGES[i][2])}`, dir);
    });

    // 4 · Feel
    seg("dw-mag", "mag", (b, dir) => { sendDock({ magnification: pick.mag }); say(`Magnify: <b>${esc(b.dataset.label)}</b>. ${esc(b.dataset.line)} Point at the dock to see it.`, dir); });
    seg("dw-launch", "launch", (b, dir) => { sendDock({ launchAnimation: pick.launch }); say(`<b>${esc(b.dataset.label)}</b> on click. ${esc(b.dataset.line)} Click an app on the dock.`, dir); });
    seg("dw-run", "mark", (b, dir) => { sendDock({ indicator: pick.mark }); say(`Running apps: <b>${esc(b.dataset.label)}</b>. ${esc(b.dataset.line)}`, dir); });
    const accs = radios($("#dw-acc"), (i, dir) => {
      const b = cards("#dw-acc")[i]; pick.acc = b.dataset.acc || null; pick.accLabel = b.dataset.name || "Theme's own";
      applyPack(); dock.wash(pick.acc || basePack?.accent || "#fafafa");
      say(pick.acc ? `<b>${esc(pick.accLabel)}</b> accent. The dock's running marks and focus follow it.` : `The <b>theme's own</b> accent again.`, dir);
    });

    // ---- the steps: tabs you can jump between, Back and Next, then a summary of the picks ----
    const stepTabs = [...document.querySelectorAll(".dk-steps [role=tab]")];
    const panels = [...document.querySelectorAll(".dk-p")];
    const back = $(".dk-back"), next = $(".dk-next");
    const LAST = stepTabs.length; // the summary
    const names = stepTabs.map((t) => t.querySelector(".dk-sl").textContent);
    let step = 0;
    const summary = () => {
      const row = (k, v) => `<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`;
      $("#dk-sum").innerHTML = [
        row("Type", DOCKS[pick.style][1]), row("Finish", label("#dw-fins")), row("Rim", label("#dw-rims")),
        row("Icons", label("#dw-size")), row("Spacing", label("#dw-space")), row("Edge", EDGES[pick.edge][1]),
        row("Magnify", label("#dw-mag")), row("On click", label("#dw-launch")), row("Running", label("#dw-run")), row("Accent", pick.accLabel),
      ].join("");
    };
    const go = (to, { focus = false } = {}) => {
      if (to === step || to < 0 || to > LAST) return;
      const dir = to > step ? 1 : -1, from = panels[step], into = panels[to];
      if (to === LAST) summary();
      step = to;
      from.hidden = true; into.hidden = false;
      // The new step slides in from the side it comes from (transform and opacity only).
      if (!reducedMotion()) into.animate([{ opacity: 0, transform: `translate3d(${24 * dir}px, 0, 0)` }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      stepTabs.forEach((t, i) => { const on = i === to; t.setAttribute("aria-selected", String(on)); t.tabIndex = on || (to === LAST && i === 0) ? 0 : -1; t.classList.toggle("is-done", i < to); });
      w.dataset.step = String(to);
      back.disabled = to === 0;
      next.hidden = to === LAST;
      next.textContent = to === LAST - 1 ? "Done" : `Next: ${names[to + 1]}`;
      say(STEP_SAY[to](), dir);
      if (focus) (to === LAST ? $("#dk-done-h") : stepTabs[to]).focus({ preventScroll: true });
    };
    // What the caption says as a step opens: where to look and what to try.
    const STEP_SAY = [
      () => `<b>${esc(DOCKS[pick.style][1])}</b> now. Pick any type: each is a real Lens dock style.`,
      () => `<b>${esc(label("#dw-fins"))}</b> now. Try a material, then a rim if you like.`,
      () => `Make the icons bigger or smaller, or move the dock to <b>any edge</b>.`,
      () => `Point at the dock to feel the magnify, and click an app to see it open.`,
      () => `<b>Ten picks</b>, and every one is a real setting in Lens.`,
    ];
    $("#dk-done-h").tabIndex = -1;
    stepTabs.forEach((t, i) => t.addEventListener("click", () => go(i)));
    $(".dk-steps").addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
      e.preventDefault(); const i = stepTabs.indexOf(document.activeElement); const n = (i + d + stepTabs.length) % stepTabs.length; go(n); stepTabs[n].focus();
    });
    next.addEventListener("click", () => go(step + 1, { focus: step + 1 === LAST }));
    back.addEventListener("click", () => go(step - 1));
    // Start over: every pick back to Lens's defaults, and the first step again.
    $("#dk-again").addEventListener("click", () => {
      const first = (sel, v) => cards(sel).findIndex((b) => (b.dataset.v ?? b.dataset.rim) === v);
      cards("#dw-styles")[0]?.click(); cards("#dw-edges")[0]?.click(); accs.go(0);
      for (const [k, sel, v] of [["rim", "#dw-rims", "none"], ["size", "#dw-size", "m"], ["space", "#dw-space", "normal"], ["mag", "#dw-mag", "subtle"], ["launch", "#dw-launch", "bounce"], ["mark", "#dw-run", "line"]]) segs[k].go(first(sel, v));
      const matte = fins.querySelector('[data-finish="matte"]'); if (matte && pick.finish !== "matte") setFinish(matte);
      showFam(tabs.find((t) => t.contains(matte) || $(`#dw-fam-${t.dataset.fam}`)?.contains(matte)) ?? tabs[0]);
      go(0, { focus: true });
    });

    packFor(isLightSite() ? "alabaster-daylight" : "obsidian").then((p) => { basePack = p; shownPack = p; dock.setPack(p); tint(); const a = $("#dw-acc .auto"); if (a && p) { a.style.setProperty("--c", p.accent); a.style.setProperty("--on", ink(p.accent)); } });
    w.dataset.style = DOCKS[0]?.[0] ?? "floating"; w.dataset.edge = "bottom"; w.dataset.step = "0";
    tint();
    window.lensSite = { ...window.lensSite, dock, dockStyles: DOCKS, dockFlow: { go, get step() { return step; } } };
  }
}
function isLightSite() { return document.documentElement.dataset.scheme === "light"; }

// ---- the hero desk (off for now; js/hero.js) ---------------------------------------------------------
let hero = null;
if ($("#desk-host")) hero = import("./hero.js");

// ---- the rest loads when it comes near ------------------------------------------------------------
const lazy = (sel, f) => { const el = $(sel); if (!el) return; new IntersectionObserver(([e], ob) => { if (e.isIntersecting) { ob.disconnect(); f(el); } }, { rootMargin: "500px" }).observe(el); };
let labDone;
const labReady = new Promise((r) => { labDone = r; });
lazy("#themes", (el) => import("./themelab.js").then((m) => m.init(el)).then(() => labDone(window.lensSite.lab)));
lazy("#theme-gallery", () => import("./themeshow.js").then((m) => m.init(document.getElementById("themes"), labReady)));
import("./exhibits.js").then((m) => m.init());
if (document.querySelector(".md")) import("./minidemos.js");
/** Opens a real app: on the hero desk when it's on, otherwise on the Theme lab's desk. */
async function openApp(app) {
  if (hero) { const m = await hero; return m.openApp(app); }
  document.getElementById("themes")?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  const d = await labReady;
  return d.open(app);
}
const SCENE_TO_APP = { music: "music", cleaner: "cleaner", apps: "store", core: "monitor", "core-apps": "monitor" };
export function playScene(id) {
  if (hero) return hero.then((m) => m.playScene(id));
  return openApp(SCENE_TO_APP[id] ?? "browser");
}
window.lensSite = { ...window.lensSite, playScene, openApp, labReady };
addEventListener("lens-play-scene", (e) => playScene(e.detail));
document.querySelectorAll("[data-play-scene]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); playScene(b.dataset.playScene); }));
// "Get" opens the real Lens Apps on a desk; a core app's picture opens that app there.
document.querySelectorAll("[data-get]").forEach((b) => b.addEventListener("click", () => openApp("store")));
document.querySelectorAll("[data-open-app]").forEach((b) => b.addEventListener("click", () => openApp(b.dataset.openApp)));
// ---- pop-outs: a small app or an extra opens a card with its picture on top and three descriptors ----
{
  const dlg = document.getElementById("pop");
  if (dlg) {
    const pic = dlg.querySelector(".pop-pic"), go = dlg.querySelector(".pop-go"), open = dlg.querySelector(".pop-open");
    let from = null;
    const show = (b) => {
      from = b;
      const d = b.dataset;
      // A small app's card holds its live mini demo: the pop-out shows the same demo, larger.
      const demo = b.querySelector(".md");
      if (demo) {
        const big = demo.cloneNode(true), bar = document.createElement("span");
        bar.className = "md-bar"; bar.append(document.createElement("i"), d.popT);
        big.prepend(bar);
        pic.replaceChildren(big);
      }
      else pic.innerHTML = d.popClip && !reducedMotion()
        ? `<video muted playsinline loop autoplay poster="${d.popImg}" aria-hidden="true"><source src="${d.popClip}" type="video/mp4"></video>`
        : `<img src="${d.popImg}" alt="">`;
      dlg.querySelector("#pop-t").textContent = d.popT;
      dlg.querySelector(".pop-line").textContent = d.popLine;
      let pts = [];
      try { pts = JSON.parse(d.popPoints || "[]"); } catch { /* none */ }
      dlg.querySelector(".pop-pts").replaceChildren(...pts.map((t) => Object.assign(document.createElement("li"), { textContent: t })));
      go.hidden = !d.popHref; if (d.popHref) { go.href = d.popHref; go.textContent = "Visit the website"; }
      open.hidden = !d.popOpen; open.dataset.app = d.popOpen ?? "";
      dlg.showModal();
    };
    const close = () => { if (dlg.open) dlg.close(); };
    dlg.addEventListener("close", () => { pic.querySelector("video")?.pause(); pic.replaceChildren(); from?.focus({ preventScroll: true }); });
    dlg.querySelector(".pop-x").addEventListener("click", close);
    // A click on the dimmed backdrop (outside the card) closes it.
    dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
    open.addEventListener("click", () => { const app = open.dataset.app; close(); if (app) openApp(app); });
    document.querySelectorAll("[data-pop]").forEach((b) => b.addEventListener("click", () => show(b)));
  }
}
