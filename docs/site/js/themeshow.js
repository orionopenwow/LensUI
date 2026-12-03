// Themes, below the theme lab: sixteen looks people build (art in js/themescenes.js) as a slideshow
// with style filters, a filmstrip, keyboard and swipe. Every look is a built-in Lens theme
// (src/themes/looks): "Try on the demo desk" puts that theme, the Dock it was drawn with and its
// Backdrop Lab wallpaper on the lab's desk.
import { reducedMotion } from "./site.js";
import { getPacks } from "./desk.js";
import { SCENES, SCENE_BASE_CSS, sceneHTML } from "./themescenes.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const DUR = 7000;

export async function init(root, labReady) {
  const style = document.createElement("style");
  style.textContent = SCENE_BASE_CSS + SCENES.map((s) => s.css).join("\n");
  document.head.append(style);
  const packs = await getPacks();
  initGallery(root, packs, labReady);
}

/** Scroll the lab's desk into view and give it a moment of accent wash. */
function showOnDesk(lab, color) {
  const host = document.getElementById("lab-desk");
  host?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" });
  setTimeout(() => lab?.wash?.(color), reducedMotion() ? 0 : 450);
}

// ---- gallery ----------------------------------------------------------------------------------------
function initGallery(root, packs, labReady) {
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

  window.lensSite = { ...(window.lensSite ?? {}), gallery: { go: (n) => go(n, 1), get current() { return cur(); }, scenes: SCENES } };
  render(list()[0], 0);
}
