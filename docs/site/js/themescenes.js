// Theme ideas for the Themes gallery (js/themeshow.js): sixteen hand-drawn desktops in the styles
// people make, from tiling rices to CRT glow. Each scene is original art in CSS and inline SVG on a
// 1280×800 canvas, scaled to fit. No OS logos or stock wallpapers: these evoke a style, they don't
// copy one. `pack` is the built-in theme look it was made as (src/themes/looks/packs.ts; "Try on the demo desk"); `remix` seeds the Make
// step of the theme-pack story with the scene's colours.

// ---- helpers ----------------------------------------------------------------------------------------
/** A small seeded random, so the stars and grains land in the same place on every visit. */
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");

// A 5×7 bitmap font for the pixel and terminal scenes.
const G = {
  A: "01110100011000111111100011000110001", B: "11110100011000111110100011000111110", C: "01110100011000010000100001000101110",
  D: "11110100011000110001100011000111110", E: "11111100001000011110100001000011111", F: "11111100001000011110100001000010000",
  G: "01110100011000010111100011000101111", H: "10001100011000111111100011000110001", I: "01110001000010000100001000010001110",
  J: "00111000100001000010000101001001100", K: "10001100101010011000101001001010001", L: "10000100001000010000100001000011111",
  M: "10001110111010110101100011000110001", N: "10001100011100110101100111000110001", O: "01110100011000110001100011000101110",
  P: "11110100011000111110100001000010000", Q: "01110100011000110001101011001001101", R: "11110100011000111110101001001010001",
  S: "01111100001000001110000010000111110", T: "11111001000010000100001000010000100", U: "10001100011000110001100011000101110",
  V: "10001100011000110001100010101000100", W: "10001100011000110101101011010101010", X: "10001100010101000100010101000110001",
  Y: "10001100010101000100001000010000100", Z: "11111000010001000100010001000011111",
  0: "01110100011001110101110011000101110", 1: "00100011000010000100001000010001110", 2: "01110100010000100010001000100011111",
  3: "11110000010000101110000010000111110", 4: "00010001100101010010111110001000010", 5: "11111100001111000001000011000101110",
  6: "00110010001000011110100011000101110", 7: "11111000010001000100010000100001000", 8: "01110100011000101110100011000101110",
  9: "01110100011000101111000010001001100", ":": "00000001000010000000001000010000000", ".": "00000000000000000000000000110001100",
  "-": "00000000000000011111000000000000000", "/": "00001000100001000100010000100010000", "!": "00100001000010000100001000000000100",
  ">": "01000001000001000001000100010001000", " ": "00000000000000000000000000000000000",
};
const glyph = (c) => G[c] ?? G[" "];
/** Pixel text as one SVG path (crisp at any scale). */
export function pixText(str, px = 4, fill = "currentColor", gap = 1) {
  let d = "", x = 0;
  for (const c of String(str).toUpperCase()) { const g = glyph(c); for (let i = 0; i < 35; i++) if (g[i] === "1") d += `M${x + (i % 5) * px} ${Math.floor(i / 5) * px}h${px}v${px}h-${px}z`; x += (5 + gap) * px; }
  const w = Math.max(0, x - gap * px);
  return `<svg class="px" viewBox="0 0 ${w} ${7 * px}" width="${w}" height="${7 * px}" shape-rendering="crispEdges" aria-hidden="true"><path d="${d}" fill="${fill}"/></svg>`;
}
/** Block letters for terminals: one line per glyph row. */
export function blockText(str, on = "█", off = " ") {
  const rows = Array.from({ length: 7 }, () => "");
  for (const c of String(str).toUpperCase()) { const g = glyph(c); for (let r = 0; r < 7; r++) rows[r] += g.slice(r * 5, r * 5 + 5).replace(/1/g, on).replace(/0/g, off) + off; }
  return rows;
}
const stars = (seed, n, w, h, max = 1.6, cls = "") => { const r = rng(seed); return range(n, () => `<circle class="${cls}" cx="${(r() * w).toFixed(1)}" cy="${(r() * h).toFixed(1)}" r="${(0.3 + r() * max).toFixed(2)}" opacity="${(0.25 + r() * 0.75).toFixed(2)}"/>`); };
/** A soft paper / film grain, as an SVG filter on a full-canvas rect. */
const grain = (id, freq = 0.8, op = 0.12, blend = "overlay") => `<svg class="grain" style="mix-blend-mode:${blend};opacity:${op}" viewBox="0 0 1280 800" preserveAspectRatio="none" aria-hidden="true"><filter id="${id}"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1.4 -.2"/></filter><rect width="1280" height="800" filter="url(#${id})"/></svg>`;
/** Tiny line glyphs for icons. */
const I = {
  term: '<path d="M4 6l5 5-5 5M11 17h8"/>', folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>', music: '<path d="M9 18V6l11-2v12"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>', image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-6-6-9 9"/>', chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>', code: '<path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  wifi: '<path d="M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0"/><circle cx="12" cy="19" r="1"/>', vol: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 010 6M19 6a8 8 0 010 12"/>', bat: '<rect x="2" y="7" width="18" height="10" rx="2"/><path d="M22 10v4M5 10h9v4H5z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', play: '<path d="M7 4l13 8-13 8z"/>', prev: '<path d="M18 5l-9 7 9 7zM6 5v14"/>', next: '<path d="M6 5l9 7-9 7zM18 5v14"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>', heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.5-7 10-7 10z"/>',
};
const ic = (k, sw = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;

// The Lens mark drawn small (a ring with a highlight), used where an OS would put its logo.
const lensMark = (c = "currentColor") => `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="${c}" stroke-width="2.6"/><circle cx="9" cy="9" r="2.4" fill="${c}"/></svg>`;

// ---- the scenes ---------------------------------------------------------------------------------------
export const FAMILIES = [["all", "All"], ["linux", "Linux"], ["windows", "Windows"], ["mac", "Mac"], ["retro", "Retro"], ["art", "Art"]];

export const SCENES = [
  // 1 ── Linux: a neon tiling rice ──────────────────────────────────────────────────────────────
  {
    id: "neon-tiles", name: "Neon Tiles", family: "linux", style: "Tiling rice",
    blurb: "Gapped tiles with glowing gradient borders, a floating status bar and a terminal that shows off. The look people post after a long weekend of dotfiles.",
    pack: "look-neon-tiles", dock: "split", font: "ui-monospace, 'Cascadia Mono', monospace",
    palette: ["#0d0221", "#1b1035", "#33ccff", "#ff4fd8", "#9d7bff"],
    remix: { base: "#110B22", accent: "#33CCFF", radius: 10, glass: 82, scheme: "dark" },
    specs: [["Corners", "10px tiles"], ["Borders", "glowing gradient"], ["Type", "monospace"]],
    css: `
.ts-neon { background: #0d0221; font-family: ui-monospace, "Cascadia Mono", "SF Mono", Consolas, monospace; color: #e6e1ff; }
.ts-neon .wall { position: absolute; inset: 0; }
.ts-neon .bar { position: absolute; left: 14px; right: 14px; top: 12px; height: 38px; display: flex; align-items: center; gap: 10px; padding: 0 10px; border-radius: 14px; background: rgb(18 11 38 / .72); box-shadow: 0 0 0 1px rgb(157 123 255 / .35), 0 10px 30px rgb(0 0 0 / .4); backdrop-filter: blur(10px); font-size: 13px; }
.ts-neon .ws { display: flex; gap: 6px; } .ts-neon .ws b { width: 26px; height: 22px; display: grid; place-items: center; border-radius: 8px; color: #8f86b8; font-weight: 600; }
.ts-neon .ws b.on { width: 46px; color: #0d0221; background: linear-gradient(90deg, #33ccff, #ff4fd8); }
.ts-neon .bar .mid { margin: 0 auto; color: #cfc6ff; letter-spacing: .04em; }
.ts-neon .chip { display: flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px; border-radius: 8px; background: rgb(255 255 255 / .06); color: #cfc6ff; }
.ts-neon .chip svg { width: 14px; height: 14px; } .ts-neon .chip i { width: 34px; height: 6px; border-radius: 3px; background: linear-gradient(90deg, #33ccff 62%, rgb(255 255 255 / .12) 0); }
.ts-neon .tile { position: absolute; border-radius: 12px; padding: 2px; background: conic-gradient(from var(--ang, 0deg), #33ccff, #9d7bff, #ff4fd8, #33ccff); animation: ts-spin 8s linear infinite; }
.ts-neon .tile.dim { background: linear-gradient(140deg, rgb(51 204 255 / .35), rgb(255 79 216 / .25)); animation: none; }
.ts-neon .tile.on { box-shadow: 0 0 28px rgb(51 204 255 / .35), 0 0 60px rgb(255 79 216 / .18); }
.ts-neon .in { width: 100%; height: 100%; border-radius: 10px; background: rgb(13 8 30 / .7); backdrop-filter: blur(14px); overflow: hidden; padding: 16px 18px; font-size: 13.5px; line-height: 1.55; }
.ts-neon .fetch { display: flex; gap: 22px; margin: 10px 0 14px; }
.ts-neon .fetch pre { margin: 0; font: inherit; line-height: 1.05; background: linear-gradient(180deg, #33ccff, #ff4fd8); -webkit-background-clip: text; background-clip: text; color: transparent; font-weight: 700; }
.ts-neon .k { color: #33ccff; font-weight: 700; } .ts-neon .p { color: #ff4fd8; } .ts-neon .g { color: #8f86b8; } .ts-neon .y { color: #ffd479; } .ts-neon .v { color: #b9a7ff; }
.ts-neon .blocks { display: flex; gap: 4px; margin-top: 8px; } .ts-neon .blocks i { width: 26px; height: 14px; border-radius: 3px; }
.ts-neon .cur { display: inline-block; width: 9px; height: 17px; vertical-align: -3px; background: #33ccff; animation: ts-blink 1.1s steps(1) infinite; }
.ts-neon .ln { display: block; white-space: pre; } .ts-neon .num { display: inline-block; width: 28px; color: #4b4372; }
.ts-neon .viz { position: absolute; inset: 52px 18px 18px; display: flex; align-items: end; gap: 5px; }
.ts-neon .viz i { flex: 1; height: calc(var(--h) * 1%); border-radius: 4px 4px 1px 1px; background: linear-gradient(0deg, #33ccff, #9d7bff 55%, #ff4fd8); transform-origin: bottom; animation: ts-eq calc(var(--s) * 1s) ease-in-out infinite alternate; }
.ts-neon .ring { width: 120px; height: 120px; border-radius: 50%; display: grid; place-items: center; background: radial-gradient(closest-side, #0d081e 76%, transparent 78%), conic-gradient(#33ccff 0 42%, #ff4fd8 42% 64%, rgb(255 255 255 / .08) 0); font-size: 22px; font-weight: 700; }
`,
    html: () => `
<svg class="wall" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs><linearGradient id="nt-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#090118"/><stop offset=".55" stop-color="#2a0e55"/><stop offset="1" stop-color="#5a1a6e"/></linearGradient>
  <radialGradient id="nt-moon" cx=".72" cy=".3" r=".35"><stop offset="0" stop-color="#ff9be8" stop-opacity=".55"/><stop offset="1" stop-color="#ff9be8" stop-opacity="0"/></radialGradient>
  <linearGradient id="nt-m1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b1f8c"/><stop offset="1" stop-color="#170937"/></linearGradient>
  <linearGradient id="nt-m2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b0f60"/><stop offset="1" stop-color="#0b0420"/></linearGradient></defs>
  <rect width="1280" height="800" fill="url(#nt-sky)"/><rect width="1280" height="800" fill="url(#nt-moon)"/>
  <g fill="#fff">${stars(7, 140, 1280, 460)}</g>
  <circle cx="920" cy="230" r="70" fill="#ffd6f6" opacity=".9"/><circle cx="900" cy="214" r="70" fill="#2a0e55" opacity=".35"/>
  <path d="M0 560 L120 470 L210 520 L330 400 L450 500 L560 430 L690 520 L820 410 L960 500 L1090 420 L1280 520 V800 H0Z" fill="url(#nt-m1)"/>
  <path d="M0 640 L160 560 L300 620 L420 560 L560 640 L720 570 L860 650 L1000 580 L1140 640 L1280 600 V800 H0Z" fill="url(#nt-m2)"/>
  <rect y="600" width="1280" height="200" fill="#ff4fd8" opacity=".06"/>
</svg>
<div class="bar"><div class="ws"><b class="on">1</b><b>2</b><b>3</b><b>4</b><b>5</b></div><span class="mid">tue 01 dec · 16:20</span><span class="chip">${ic("music")}lofi</span><span class="chip">cpu <i></i></span><span class="chip">${ic("wifi")}${ic("vol")}</span></div>
<div class="tile on" style="left:14px;top:62px;width:612px;height:724px"><div class="in">
  <span class="ln"><span class="p">λ</span> <span class="k">~/dots</span> <span class="g">on</span> <span class="v">main</span> fetch</span>
  <div class="fetch"><pre>${["    .-''''-.    ", "  .'  .--.  '.  ", " /   /    \\   \\ ", "|   |  ()  |   |", " \\   \\    /   / ", "  '.  '--'  .'  ", "    '-....-'    "].join("\n")}</pre>
  <div><span class="ln"><span class="k">user</span>@<span class="p">lens</span></span><span class="ln g">──────────────</span><span class="ln"><span class="k">wm     </span> tiles, 12px gaps</span><span class="ln"><span class="k">theme  </span> Neon Tiles</span><span class="ln"><span class="k">shell  </span> zsh</span><span class="ln"><span class="k">font   </span> mono 11</span><span class="ln"><span class="k">uptime </span> 3 days, 4 h</span>
  <div class="blocks">${["#1b1035", "#ff4fd8", "#33ccff", "#ffd479", "#9d7bff", "#7cf5c4", "#e6e1ff"].map((c) => `<i style="background:${c}"></i>`).join("")}</div></div></div>
  <span class="ln"><span class="p">λ</span> <span class="k">~/dots</span> lens theme export --name "neon tiles"</span>
  <span class="ln g">  ✓ saved neon-tiles.lenstheme (1.1 KB)</span>
  <span class="ln"><span class="p">λ</span> <span class="k">~/dots</span> <span class="cur"></span></span>
</div></div>
<div class="tile dim" style="left:640px;top:62px;width:626px;height:410px"><div class="in">
  ${[["<span class='g'>{</span>"], ["  <span class='k'>\"lenstheme\"</span>: <span class='y'>1</span>,"], ["  <span class='k'>\"name\"</span>: <span class='p'>\"Neon Tiles\"</span>,"], ["  <span class='k'>\"theme\"</span>: <span class='g'>{</span>"], ["    <span class='k'>\"accentMode\"</span>: <span class='p'>\"custom\"</span>,"], ["    <span class='k'>\"customAccent\"</span>: <span class='p'>\"#33CCFF\"</span>,"], ["    <span class='k'>\"glassOpacity\"</span>: <span class='y'>0.82</span>,"], ["    <span class='k'>\"blurPx\"</span>: <span class='y'>24</span>,"], ["    <span class='k'>\"borderRadius\"</span>: <span class='y'>10</span>"], ["  <span class='g'>}</span>,"], ["  <span class='k'>\"windowControls\"</span>: <span class='g'>{</span> <span class='k'>\"style\"</span>: <span class='p'>\"accent-pills\"</span> <span class='g'>}</span>"], ["<span class='g'>}</span>"]].map(([l], i) => `<span class="ln"><span class="num">${i + 1}</span>${l}</span>`).join("")}
</div></div>
<div class="tile dim" style="left:640px;top:486px;width:376px;height:300px"><div class="in"><span class="k">♪ now playing</span> <span class="g">· night drive</span><div class="viz">${range(22, (i) => `<i style="--h:${30 + ((i * 37) % 65)};--s:${0.45 + ((i * 13) % 7) / 10}"></i>`)}</div></div></div>
<div class="tile dim" style="left:1030px;top:486px;width:236px;height:300px"><div class="in" style="display:grid;place-items:center;text-align:center"><div><div class="ring">42%</div><p class="g" style="margin:10px 0 0">cpu · 46°C</p></div></div></div>
`,
  },

  // 2 ── Linux: a warm terminal rice ──────────────────────────────────────────────────────────────
  {
    id: "ember-term", name: "Ember Terminal", family: "linux", style: "Terminal rice",
    blurb: "Everything is a terminal: hairline splits, a numbered status bar and ASCII art in warm retro colours. Keyboard first, mouse optional.",
    pack: "look-ember-terminal", dock: "taskbar", font: "ui-monospace, monospace",
    palette: ["#1d2021", "#3c3836", "#fe8019", "#fabd2f", "#b8bb26"],
    remix: { base: "#1D2021", accent: "#FE8019", radius: 2, glass: 100, scheme: "dark" },
    specs: [["Corners", "square"], ["Splits", "1px hairlines"], ["Type", "monospace"]],
    css: `
.ts-ember { background: #1d2021; color: #ebdbb2; font: 13px/1.5 ui-monospace, "Cascadia Mono", Consolas, monospace; }
.ts-ember .pane { position: absolute; border: 1px solid #504945; padding: 12px 14px; overflow: hidden; background: #1d2021; }
.ts-ember .pane.on { border-color: #fe8019; }
.ts-ember .t { position: absolute; top: -1px; left: 14px; padding: 0 6px; background: #fe8019; color: #1d2021; font-weight: 700; font-size: 11px; }
.ts-ember pre { margin: 0; font: inherit; white-space: pre; }
.ts-ember .o { color: #fe8019; } .ts-ember .y { color: #fabd2f; } .ts-ember .g { color: #b8bb26; } .ts-ember .a { color: #8ec07c; } .ts-ember .r { color: #fb4934; } .ts-ember .b { color: #83a598; } .ts-ember .m { color: #d3869b; } .ts-ember .d { color: #7c6f64; }
.ts-ember .big { font-size: 15px; line-height: 1; font-weight: 700; background: linear-gradient(180deg, #fabd2f, #fe8019 60%, #fb4934); -webkit-background-clip: text; background-clip: text; color: transparent; }
.ts-ember .art { line-height: 1.1; font-size: 15px; }
.ts-ember .barrow { display: flex; gap: 10px; align-items: center; white-space: pre; }
.ts-ember .meter { color: #b8bb26; } .ts-ember .meter b { color: #fb4934; font-weight: 400; }
.ts-ember .status { position: absolute; left: 0; right: 0; bottom: 0; height: 28px; display: flex; align-items: center; background: #282828; border-top: 1px solid #504945; font-size: 12.5px; }
.ts-ember .status span { padding: 0 12px; height: 100%; display: flex; align-items: center; }
.ts-ember .status .on { background: #fe8019; color: #1d2021; font-weight: 700; } .ts-ember .status .n { color: #a89984; }
.ts-ember .status .r { margin-left: auto; color: #ebdbb2; }
.ts-ember .cur { display: inline-block; width: 8px; height: 15px; vertical-align: -3px; background: #ebdbb2; animation: ts-blink 1s steps(1) infinite; }
.ts-ember .rain i { position: absolute; width: 1px; height: 30px; background: linear-gradient(transparent, #fe801980); animation: ts-fall calc(var(--s) * 1s) linear infinite; animation-delay: calc(var(--d) * -1s); }
`,
    html: () => {
      const big = blockText("EMBER", "█", " ").join("\n");
      const art = [
        ["d", "        .                 *            .        "],
        ["y", "     *        .-~~~-.            .             "],
        ["o", "            .'  ___  '.       ___               "],
        ["o", "   ___     /   (___)   \\   .-'   '-.     ___     "],
        ["r", " _/   \\___/_____________\\_/         \\___/   \\__  "],
        ["m", "/  ^^     ^^^      ^^       ^^^^       ^^      \\ "],
        ["d", "~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~"],
      ].map(([c, l]) => `<span class="${c}">${l}</span>`).join("\n");
      const meters = [["1", 64], ["2", 38], ["3", 81], ["4", 22]].map(([n, v]) => `<div class="barrow"><span class="b">${n}</span><span class="meter">[${"|".repeat(Math.round(v / 4)).replace(/\|{3}$/, (m) => (v > 60 ? `<b>${m}</b>` : m))}${" ".repeat(25 - Math.round(v / 4))}]</span><span class="d">${String(v).padStart(3)}%</span></div>`).join("");
      return `
<div class="pane on" style="left:0;top:0;width:700px;height:772px"><span class="t">1 · zsh</span>
<pre><span class="g">➜</span> <span class="a">~</span> figlet ember | lolcat</pre>
<pre class="big">${big}</pre><br>
<pre class="art">${art}</pre><br>
<pre><span class="g">➜</span> <span class="a">~</span> lens theme apply ember.lenstheme
<span class="d">  surface  </span><span class="o">#1D2021</span><span class="d">   accent  </span><span class="y">#FE8019</span><span class="d">   corners  </span>0px
<span class="g">  ✓ applied in 0.2s</span>

<span class="g">➜</span> <span class="a">~</span> tree ~/themes
<span class="b">~/themes</span>
├── <span class="o">ember.lenstheme</span>          <span class="d">1.0K</span>
├── <span class="y">kiln-light.lenstheme</span>     <span class="d">1.0K</span>
├── <span class="m">dusk-rose.lenstheme</span>      <span class="d">1.1K</span>
└── <span class="b">wallpapers/</span>
    ├── coals.png
    └── <span class="a">tide-ascii.txt</span>

<span class="d">4 files, 1 directory</span>
<span class="g">➜</span> <span class="a">~</span> <span class="cur"></span></pre>
</div>
<div class="pane" style="left:699px;top:0;width:581px;height:420px"><span class="t" style="background:#504945;color:#ebdbb2">2 · top</span>
<div style="margin-top:6px">${meters}</div>
<pre style="margin-top:10px"><span class="d">Mem</span> <span class="meter">[<span class="g">||||||||||||</span><span class="b">||||</span><span class="y">||</span>          ]</span> <span class="d">5.1G/16G</span>
<span class="d">Tasks: <span class="o">142</span>, 1 running   Load: <span class="y">0.42</span> 0.38 0.31</span>

<span style="background:#b8bb26;color:#1d2021">  PID USER   CPU%  MEM%  COMMAND                </span>
 1203 <span class="a">you  </span>  <span class="r">12.4</span>   3.1  <span class="o">lens-dock</span>
  982 <span class="a">you  </span>   6.0   2.2  compositor
 1544 <span class="a">you  </span>   3.2   4.8  <span class="b">browser</span>
 2210 <span class="a">you  </span>   1.1   0.6  music --visual
  410 root     0.4   0.2  netd</pre>
</div>
<div class="pane" style="left:699px;top:419px;width:581px;height:353px"><span class="t" style="background:#504945;color:#ebdbb2">3 · music</span>
<pre style="margin-top:6px"><span class="y">♪ Ember Sessions</span> <span class="d">— side B</span>

  <span class="d">01</span>  Coals at Midnight        <span class="d">3:42</span>
<span style="background:#3c3836">  <span class="o">02  ▶ Kiln Light             </span><span class="o">4:05</span> </span>
  <span class="d">03</span>  Slow Burn                <span class="d">5:11</span>
  <span class="d">04</span>  Sparks Over the Bay      <span class="d">2:58</span>

  <span class="o">━━━━━━━━━━━━━━━━━━</span><span class="d">─────────────────</span>  <span class="d">1:52</span>
  <span class="g">⇄</span>  ⏮  <span class="o">⏸</span>  ⏭  <span class="g">↻</span>       vol <span class="y">▮▮▮▮▮▮</span><span class="d">▮▮▮</span></pre>
</div>
<div class="status"><span class="on">1 term</span><span class="n">2 web</span><span class="n">3 mail</span><span class="n">4 art</span><span class="r"><span class="y">♪</span>&nbsp;kiln light · <span class="g">63%</span> · 22°C · 16:20</span></div>`;
    },
  },

  // 3 ── Linux: a frosted glass desktop ─────────────────────────────────────────────────────────────
  {
    id: "frost-glass", name: "Frost Glass", family: "linux", style: "Glassy desktop",
    blurb: "Thick frosted glass over a wallpaper of soft colour. Widgets on the desktop, a floating panel and windows you can almost see through.",
    pack: "look-frost-glass", dock: "floating", font: "system-ui, sans-serif",
    palette: ["#2e3440", "#88c0d0", "#b48ead", "#ebcb8b", "#a3be8c"],
    remix: { base: "#2E3440", accent: "#88C0D0", radius: 16, glass: 62, scheme: "dark" },
    specs: [["Corners", "16px"], ["Glass", "62%, heavy blur"], ["Type", "light sans"]],
    css: `
.ts-frost { background: #1c2333; color: #eceff4; font-family: "Segoe UI Variable Text", system-ui, sans-serif; }
.ts-frost .blob { position: absolute; border-radius: 50%; filter: blur(60px); animation: ts-drift 18s ease-in-out infinite alternate; }
.ts-frost .glass { position: absolute; border-radius: 18px; background: linear-gradient(160deg, rgb(255 255 255 / .2), rgb(255 255 255 / .07)); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .22), 0 30px 60px -20px rgb(0 0 0 / .45); backdrop-filter: blur(26px) saturate(1.4); }
.ts-frost .clock { position: absolute; left: 70px; top: 70px; font-weight: 200; font-size: 120px; letter-spacing: -.04em; line-height: 1; text-shadow: 0 6px 30px rgb(0 0 0 / .2); }
.ts-frost .date { position: absolute; left: 76px; top: 200px; font-size: 20px; font-weight: 300; opacity: .85; letter-spacing: .02em; }
.ts-frost .wx { left: 70px; top: 262px; width: 300px; height: 150px; padding: 20px 22px; display: grid; grid-template-columns: 1fr auto; }
.ts-frost .wx b { font-size: 46px; font-weight: 300; } .ts-frost .wx span { opacity: .8; font-size: 14px; }
.ts-frost .sunny { width: 70px; height: 70px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #fff6cf, #ebcb8b 55%, #d08770); box-shadow: 0 0 40px #ebcb8b; }
.ts-frost .wx .days { grid-column: 1 / -1; display: flex; justify-content: space-between; font-size: 12px; opacity: .8; }
.ts-frost .fm { left: 430px; top: 110px; width: 640px; height: 450px; display: grid; grid-template-columns: 170px 1fr; grid-template-rows: 46px 1fr; overflow: hidden; }
.ts-frost .fm .tb { grid-column: 1 / -1; display: flex; align-items: center; gap: 10px; padding: 0 14px; border-bottom: 1px solid rgb(255 255 255 / .12); font-size: 13px; }
.ts-frost .crumb { display: flex; gap: 6px; padding: 5px 12px; border-radius: 10px; background: rgb(255 255 255 / .1); } .ts-frost .crumb b { font-weight: 600; }
.ts-frost .ctl { margin-left: auto; display: flex; gap: 8px; } .ts-frost .ctl i { width: 14px; height: 14px; border-radius: 50%; background: rgb(255 255 255 / .35); } .ts-frost .ctl i:last-child { background: #bf616a; }
.ts-frost .side { padding: 14px 10px; font-size: 13px; display: grid; align-content: start; gap: 2px; background: rgb(0 0 0 / .08); }
.ts-frost .side span { display: flex; gap: 10px; align-items: center; padding: 7px 10px; border-radius: 9px; } .ts-frost .side span.on { background: rgb(136 192 208 / .35); }
.ts-frost .side svg { width: 16px; height: 16px; }
.ts-frost .grid { padding: 18px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px 8px; align-content: start; font-size: 12.5px; text-align: center; }
.ts-frost .fold { width: 64px; height: 50px; margin: 0 auto 6px; border-radius: 8px; background: linear-gradient(180deg, var(--c1), var(--c2)); position: relative; box-shadow: 0 6px 14px -6px var(--c2); }
.ts-frost .fold::before { content: ""; position: absolute; left: 0; top: -7px; width: 26px; height: 12px; border-radius: 6px 6px 0 0; background: var(--c2); }
.ts-frost .player { left: 830px; top: 590px; width: 330px; height: 100px; padding: 14px; display: flex; gap: 14px; align-items: center; }
.ts-frost .disc { width: 72px; height: 72px; border-radius: 14px; background: conic-gradient(from 30deg, #b48ead, #88c0d0, #a3be8c, #ebcb8b, #b48ead); }
.ts-frost .player b { display: block; font-weight: 600; } .ts-frost .player span { font-size: 12.5px; opacity: .75; }
.ts-frost .player .bar { height: 4px; border-radius: 2px; margin-top: 10px; background: linear-gradient(90deg, #eceff4 40%, rgb(255 255 255 / .2) 0); }
.ts-frost .panel { left: 50%; bottom: 16px; transform: translateX(-50%); height: 58px; padding: 0 12px; display: flex; align-items: center; gap: 10px; border-radius: 20px; }
.ts-frost .app { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; color: #fff; background: linear-gradient(150deg, var(--a), var(--b)); box-shadow: inset 0 1px 0 rgb(255 255 255 / .35); position: relative; }
.ts-frost .app svg { width: 21px; height: 21px; } .ts-frost .app.run::after { content: ""; position: absolute; bottom: -7px; width: 14px; height: 3px; border-radius: 2px; background: #88c0d0; }
.ts-frost .sep { width: 1px; height: 30px; background: rgb(255 255 255 / .2); margin: 0 4px; }
.ts-frost .tray { display: flex; gap: 10px; align-items: center; font-size: 13px; padding: 0 6px; } .ts-frost .tray svg { width: 16px; height: 16px; }
`,
    html: () => `
<i class="blob" style="left:-120px;top:-80px;width:620px;height:520px;background:#5e81ac"></i>
<i class="blob" style="left:520px;top:-160px;width:600px;height:500px;background:#b48ead;animation-delay:-6s"></i>
<i class="blob" style="left:840px;top:360px;width:560px;height:520px;background:#88c0d0;animation-delay:-11s"></i>
<i class="blob" style="left:160px;top:460px;width:520px;height:420px;background:#d08770;opacity:.8;animation-delay:-3s"></i>
<svg style="position:absolute;inset:0" viewBox="0 0 1280 800" preserveAspectRatio="none" aria-hidden="true"><path d="M-20 560 C 260 440, 480 700, 760 560 S 1180 420, 1300 520" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="2"/><path d="M-20 600 C 260 480, 520 740, 780 600 S 1180 470, 1300 570" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="1.5"/></svg>
${grain("fg-gr", 0.9, 0.12)}
<div class="clock">16:20</div><div class="date">Tuesday, 1 December</div>
<div class="glass wx"><div><b>18°</b><br><span>Clear, light breeze</span></div><i class="sunny"></i><div class="days"><span>Wed 17°</span><span>Thu 15°</span><span>Fri 19°</span><span>Sat 21°</span></div></div>
<div class="glass fm"><div class="tb"><span class="crumb">Home › <b>Pictures</b></span><span class="ctl"><i></i><i></i><i></i></span></div>
<div class="side">${[["folder", "Home", 0], ["image", "Pictures", 1], ["music", "Music", 0], ["doc", "Documents", 0], ["code", "Projects", 0], ["globe", "Network", 0]].map(([i, t, on]) => `<span class="${on ? "on" : ""}">${ic(i)}${t}</span>`).join("")}</div>
<div class="grid">${[["Wallpapers", "#88c0d0", "#5e81ac"], ["Screens", "#b48ead", "#8f6f9c"], ["Trips", "#a3be8c", "#7d9a68"], ["Sketches", "#ebcb8b", "#d08770"], ["Rices", "#81a1c1", "#5e81ac"], ["Family", "#d08770", "#bf616a"], ["Film", "#8fbcbb", "#5e9a98"], ["Inbox", "#e5e9f0", "#9aa5b8"]].map(([t, a, b]) => `<div><div class="fold" style="--c1:${a};--c2:${b}"></div>${t}</div>`).join("")}</div></div>
<div class="glass player"><i class="disc"></i><div style="flex:1"><b>Polar Lights</b><span>Ice Choir · Northbound</span><div class="bar"></div></div></div>
<div class="glass panel"><span class="app" style="--a:#88c0d0;--b:#5e81ac">${lensMark("#fff")}</span><span class="sep"></span>
${[["folder", "#81a1c1", "#5e81ac", 1], ["globe", "#d08770", "#bf616a", 1], ["term", "#4c566a", "#2e3440", 0], ["music", "#b48ead", "#8f6f9c", 1], ["image", "#a3be8c", "#7d9a68", 0], ["gear", "#8fbcbb", "#5e9a98", 0]].map(([i, a, b, r]) => `<span class="app${r ? " run" : ""}" style="--a:${a};--b:${b}">${ic(i)}</span>`).join("")}
<span class="sep"></span><span class="tray">${ic("wifi")}${ic("vol")}${ic("bat")}<b style="font-weight:500">16:20</b></span></div>
`,
  },

  // 4 ── Linux: calm, light, rounded ──────────────────────────────────────────────────────────────
  {
    id: "quiet-hills", name: "Quiet Hills", family: "linux", style: "Calm and rounded",
    blurb: "A black top bar, generous rounded windows and boxed lists, over a sunrise of soft hills. Nothing shouts; everything has room.",
    pack: "look-quiet-hills", dock: "slim", font: "system-ui, sans-serif",
    palette: ["#fafafa", "#f6d5c0", "#3584e4", "#f9a77a", "#7b6fb5"],
    remix: { base: "#FAFAFA", accent: "#3584E4", radius: 14, glass: 96, scheme: "light" },
    specs: [["Corners", "14px"], ["Lists", "boxed rows"], ["Type", "friendly sans"]],
    css: `
.ts-quiet { background: #fde2cf; font-family: "Segoe UI Variable Text", system-ui, sans-serif; color: #241f31; }
.ts-quiet .top { position: absolute; inset: 0 0 auto; height: 32px; background: #000; color: #fff; display: flex; align-items: center; padding: 0 12px; font-size: 13.5px; font-weight: 600; }
.ts-quiet .wsp { display: flex; gap: 5px; align-items: center; padding: 4px 10px; border-radius: 99px; background: rgb(255 255 255 / .12); }
.ts-quiet .wsp i { width: 7px; height: 7px; border-radius: 4px; background: rgb(255 255 255 / .5); } .ts-quiet .wsp i.on { width: 26px; background: #fff; }
.ts-quiet .top .mid { position: absolute; left: 50%; transform: translateX(-50%); }
.ts-quiet .top .sys { margin-left: auto; display: flex; gap: 10px; padding: 4px 12px; border-radius: 99px; background: rgb(255 255 255 / .12); } .ts-quiet .top svg { width: 15px; height: 15px; }
.ts-quiet .win { position: absolute; border-radius: 14px; background: #fafafa; box-shadow: 0 0 0 1px rgb(0 0 0 / .06), 0 2px 4px rgb(0 0 0 / .06), 0 24px 60px -16px rgb(80 40 30 / .45); overflow: hidden; }
.ts-quiet .hb { height: 48px; display: flex; align-items: center; justify-content: center; position: relative; font-weight: 700; font-size: 14px; background: #ebebeb; }
.ts-quiet .hb .x { position: absolute; right: 12px; width: 24px; height: 24px; border-radius: 50%; background: rgb(0 0 0 / .08); display: grid; place-items: center; font-size: 13px; color: #555; }
.ts-quiet .hb .back { position: absolute; left: 12px; width: 32px; height: 30px; border-radius: 8px; display: grid; place-items: center; } .ts-quiet .hb .back svg { width: 16px; height: 16px; }
.ts-quiet .body { padding: 22px 26px; }
.ts-quiet h4 { margin: 0 0 8px; font-size: 14px; } .ts-quiet .muted { color: #77767b; font-size: 13px; }
.ts-quiet .box { border-radius: 12px; background: #fff; box-shadow: 0 0 0 1px rgb(0 0 0 / .07), 0 1px 2px rgb(0 0 0 / .05); margin-bottom: 20px; }
.ts-quiet .row { display: flex; align-items: center; gap: 14px; padding: 13px 16px; font-size: 14px; } .ts-quiet .row + .row { border-top: 1px solid rgb(0 0 0 / .07); }
.ts-quiet .row span { flex: 1; } .ts-quiet .row small { display: block; color: #77767b; font-size: 12.5px; }
.ts-quiet .sw { width: 44px; height: 24px; border-radius: 12px; background: #d6d6d6; position: relative; } .ts-quiet .sw::after { content: ""; position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgb(0 0 0 / .25); }
.ts-quiet .sw.on { background: #3584e4; } .ts-quiet .sw.on::after { left: 23px; }
.ts-quiet .accs { display: flex; gap: 10px; } .ts-quiet .accs i { width: 22px; height: 22px; border-radius: 50%; } .ts-quiet .accs i.on { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #3584e4; }
.ts-quiet .sel { padding: 4px 12px; border-radius: 8px; background: #ebebeb; font-size: 13px; }
.ts-quiet .ed { left: 812px; top: 380px; width: 400px; height: 300px; }
.ts-quiet .ed p { margin: 0 0 10px; font: 15px/1.7 Georgia, serif; color: #3d3846; }
`,
    html: () => `
<svg style="position:absolute;inset:0" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><linearGradient id="qh-s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a8b4e6"/><stop offset=".45" stop-color="#f7c6c2"/><stop offset=".75" stop-color="#ffe3c7"/></linearGradient>
${[["qh1", "#c9a8d8", "#b293c9"], ["qh2", "#e9a6a1", "#d98d8f"], ["qh3", "#f4b08a", "#e5916c"], ["qh4", "#9f8fc9", "#7b6fb5"], ["qh5", "#5c4f99", "#3f3578"]].map(([id, a, b]) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join("")}</defs>
<rect width="1280" height="800" fill="url(#qh-s)"/><circle cx="880" cy="330" r="110" fill="#fff6e0" opacity=".9"/><circle cx="880" cy="330" r="190" fill="#fff6e0" opacity=".25"/>
<path d="M0 420 C 200 360, 380 400, 560 380 S 960 330, 1280 390 V800 H0Z" fill="url(#qh1)"/>
<path d="M0 480 C 240 420, 420 500, 700 450 S 1100 420, 1280 470 V800 H0Z" fill="url(#qh2)"/>
<path d="M0 560 C 180 500, 460 580, 700 530 S 1080 500, 1280 560 V800 H0Z" fill="url(#qh3)"/>
<path d="M0 640 C 260 580, 520 660, 820 610 S 1160 600, 1280 630 V800 H0Z" fill="url(#qh4)"/>
<path d="M0 720 C 300 670, 600 740, 900 700 S 1200 690, 1280 710 V800 H0Z" fill="url(#qh5)"/>
<g fill="#5c4f99" opacity=".6"><path d="M310 352 q8 -6 16 0 q8 -6 16 0" fill="none" stroke="#5c4f99" stroke-width="2"/><path d="M360 330 q6 -5 12 0 q6 -5 12 0" fill="none" stroke="#5c4f99" stroke-width="2"/></g>
</svg>
${grain("qh-gr", 0.85, 0.1)}
<div class="top"><span class="wsp"><i class="on"></i><i></i><i></i></span><span class="mid">Tue 1 Dec 16:20</span><span class="sys">${ic("wifi")}${ic("vol")}${ic("bat")}</span></div>
<div class="win" style="left:90px;top:84px;width:640px;height:610px"><div class="hb"><span class="back">${ic("search")}</span>Appearance<span class="x">✕</span></div>
<div class="body"><h4>Style</h4><div class="box"><div class="row"><span>Dark style<small>Easier on the eyes at night</small></span><i class="sw"></i></div><div class="row"><span>Accent colour</span><div class="accs">${["#3584e4", "#2190a4", "#3a944a", "#c88800", "#ed5b00", "#e62d42", "#d56199", "#9141ac"].map((c, i) => `<i class="${i ? "" : "on"}" style="background:${c}"></i>`).join("")}</div></div></div>
<h4>Desktop</h4><div class="box"><div class="row"><span>Rounded corners<small>14px everywhere</small></span><span class="sel" style="flex:none">Generous</span></div><div class="row"><span>Hot corner<small>Top left shows every window</small></span><i class="sw on"></i></div><div class="row"><span>Animations</span><i class="sw on"></i></div></div>
<h4>Background</h4><div class="box"><div class="row"><span>Quiet Hills<small>Changes with the time of day</small></span><i class="sw on"></i></div></div></div></div>
<div class="win ed" style="height:230px"><div class="hb">Morning.txt<span class="x">✕</span></div><div class="body"><p>The hills wake in layers, lilac first, then rose, then the warm gold of the near field.</p><p class="muted" style="font-family:inherit">142 words · Saved</p></div></div>
`,
  },

  // 5 ── Windows: glossy glass ──────────────────────────────────────────────────────────────────────
  {
    id: "aero-glass", name: "Sky Glass", family: "windows", style: "Glossy glass, 2009",
    blurb: "Translucent window frames with a glossy highlight, a glowing round start orb and light streaks across a blue sky. Peak shine.",
    pack: "look-sky-glass", dock: "taskbar", font: "'Segoe UI', sans-serif",
    palette: ["#0b2f6b", "#1e88e5", "#9ad7ff", "#ffffff", "#d9472b"],
    remix: { base: "#0F2A4F", accent: "#4FC3F7", radius: 8, glass: 55, scheme: "dark" },
    specs: [["Frames", "glass + gloss"], ["Corners", "8px"], ["Close", "red glow"]],
    css: `
.ts-aero { background: #0b2f6b; font-family: "Segoe UI", Tahoma, sans-serif; color: #1a1a1a; font-size: 13px; }
.ts-aero .streak { position: absolute; border-radius: 50%; filter: blur(6px); }
.ts-aero .aw { position: absolute; padding: 0 8px 8px; border-radius: 8px; background: linear-gradient(180deg, rgb(190 225 255 / .55), rgb(120 175 230 / .4)); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .6), 0 0 0 1px rgb(0 20 60 / .55), 0 18px 40px rgb(0 10 40 / .55); backdrop-filter: blur(8px); overflow: hidden; }
.ts-aero .aw::before { content: ""; position: absolute; inset: 0 0 auto; height: 30px; background: linear-gradient(180deg, rgb(255 255 255 / .55), rgb(255 255 255 / .08)); pointer-events: none; }
.ts-aero .aw::after { content: ""; position: absolute; inset: -40%; background: linear-gradient(115deg, transparent 42%, rgb(255 255 255 / .35) 47%, transparent 52%); animation: ts-sheen 7s ease-in-out infinite; pointer-events: none; }
.ts-aero .at svg { width: 16px; height: 16px; flex: none; }
.ts-aero .at { white-space: nowrap; height: 30px; display: flex; align-items: center; gap: 8px; color: #000; font-size: 13px; text-shadow: 0 0 10px #fff, 0 0 6px #fff; position: relative; z-index: 1; }
.ts-aero .cb { margin-left: auto; display: flex; align-self: start; } .ts-aero .cb i { width: 27px; height: 19px; display: grid; place-items: center; font-style: normal; font-size: 11px; color: #fff; background: linear-gradient(180deg, rgb(255 255 255 / .55), rgb(140 180 220 / .5) 50%, rgb(90 140 200 / .55) 51%); border: 1px solid rgb(0 30 70 / .5); text-shadow: 0 0 3px #000; }
.ts-aero .cb i:first-child { border-radius: 0 0 0 5px; } .ts-aero .cb i.x { width: 44px; border-radius: 0 0 5px 0; background: linear-gradient(180deg, #f3a28f, #d9472b 50%, #b5250e 51%, #e2603c); box-shadow: 0 0 10px rgb(255 120 90 / .7); }
.ts-aero .ac { position: relative; z-index: 1; background: #fff; border: 1px solid rgb(0 30 70 / .45); height: calc(100% - 30px); display: grid; grid-template-columns: 170px 1fr; }
.ts-aero .nav { background: linear-gradient(180deg, #f1f6fc, #dfe9f5); border-right: 1px solid #c9d8ea; padding: 10px 0; }
.ts-aero .nav span { display: flex; gap: 8px; align-items: center; padding: 4px 14px; color: #1e3f73; } .ts-aero .nav svg { width: 16px; height: 16px; color: #3778c6; }
.ts-aero .nav b { display: block; padding: 8px 14px 2px; color: #1e3f73; font-size: 12px; }
.ts-aero .files { padding: 14px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; align-content: start; }
.ts-aero .file { text-align: center; padding: 8px 4px; border-radius: 4px; border: 1px solid transparent; }
.ts-aero .file.sel { background: linear-gradient(180deg, #e8f4fe, #c4e3fc); border-color: #7ab8ee; }
.ts-aero .file i { display: block; width: 56px; height: 44px; margin: 0 auto 6px; border-radius: 4px; background: linear-gradient(180deg, #ffe9a6, #f4c44a); box-shadow: inset 0 1px 0 #fff, 0 2px 4px rgb(0 0 0 / .2); }
.ts-aero .file i.pic { background: linear-gradient(160deg, #7ec8ff, #2a7bd6 60%, #6bbf4a 61%, #3f8f2c); border: 2px solid #fff; }
.ts-aero .tbar { position: absolute; left: 0; right: 0; bottom: 0; height: 44px; display: flex; align-items: center; gap: 4px; padding: 0 8px; background: linear-gradient(180deg, rgb(120 170 220 / .45), rgb(20 50 100 / .55) 50%, rgb(10 30 70 / .7)); border-top: 1px solid rgb(255 255 255 / .45); backdrop-filter: blur(10px); }
.ts-aero .orb { width: 44px; height: 44px; margin: -6px 10px 0 4px; border-radius: 50%; display: grid; place-items: center; background: radial-gradient(circle at 50% 30%, #bfe8ff, #3ea0ef 45%, #0f4f9f 70%, #0a2c66); box-shadow: inset 0 0 0 2px rgb(255 255 255 / .45), 0 0 18px rgb(100 200 255 / .9); position: relative; }
.ts-aero .orb::before { content: ""; position: absolute; left: 8px; right: 8px; top: 3px; height: 18px; border-radius: 50%; background: linear-gradient(180deg, rgb(255 255 255 / .85), rgb(255 255 255 / 0)); }
.ts-aero .orb svg { width: 22px; height: 22px; position: relative; filter: drop-shadow(0 0 4px #fff); }
.ts-aero .pin { width: 58px; height: 38px; border-radius: 4px; display: grid; place-items: center; color: #fff; border: 1px solid rgb(255 255 255 / .25); background: linear-gradient(180deg, rgb(255 255 255 / .28), rgb(255 255 255 / .05) 50%, rgb(255 255 255 / .1)); }
.ts-aero .pin.hot { box-shadow: inset 0 -10px 18px -6px #6fd0ff, 0 0 0 1px rgb(150 220 255 / .6); } .ts-aero .pin svg { width: 22px; height: 22px; filter: drop-shadow(0 1px 2px rgb(0 0 0 / .5)); }
.ts-aero .clk { margin-left: auto; color: #fff; text-align: center; font-size: 12px; line-height: 1.3; padding: 0 10px; text-shadow: 0 1px 2px #000; }
.ts-aero .gadget { position: absolute; right: 40px; top: 40px; width: 150px; height: 150px; border-radius: 50%; background: radial-gradient(circle at 50% 35%, #fff, #dbe9f7 60%, #9bb6d6); box-shadow: inset 0 0 0 6px rgb(255 255 255 / .7), 0 0 0 1px rgb(0 30 70 / .4), 0 12px 30px rgb(0 0 0 / .45); }
.ts-aero .gadget i { position: absolute; left: 50%; bottom: 50%; width: 4px; margin-left: -2px; border-radius: 2px; background: #1e3f73; transform-origin: bottom; }
.ts-aero .gadget .s { width: 2px; margin-left: -1px; background: #d9472b; animation: ts-rot 60s steps(60) infinite; }
`,
    html: () => `
<svg style="position:absolute;inset:0" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><radialGradient id="ag-s" cx=".4" cy=".35" r=".9"><stop offset="0" stop-color="#3fa9f5"/><stop offset=".55" stop-color="#145fb8"/><stop offset="1" stop-color="#062457"/></radialGradient>
<linearGradient id="ag-r" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#e6fbff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<filter id="ag-b"><feGaussianBlur stdDeviation="8"/></filter><filter id="ag-b2"><feGaussianBlur stdDeviation="2"/></filter></defs>
<rect width="1280" height="800" fill="url(#ag-s)"/>
<g filter="url(#ag-b)" opacity=".7"><path d="M-60 520 C 300 380, 700 640, 1340 300" stroke="url(#ag-r)" stroke-width="60" fill="none"/><path d="M-60 600 C 360 470, 760 700, 1340 420" stroke="#7fe0ff" stroke-opacity=".5" stroke-width="30" fill="none"/></g>
<g filter="url(#ag-b2)"><path d="M-60 540 C 300 400, 700 660, 1340 320" stroke="#fff" stroke-width="3" fill="none"/><path d="M-60 560 C 320 430, 720 690, 1340 360" stroke="#bff3ff" stroke-width="1.5" fill="none" opacity=".8"/></g>
<g fill="#cdf3ff">${(() => { const r = rng(31); return range(26, () => `<circle cx="${(r() * 1280).toFixed(0)}" cy="${(200 + r() * 500).toFixed(0)}" r="${(4 + r() * 22).toFixed(1)}" opacity="${(0.08 + r() * 0.22).toFixed(2)}"/>`); })()}</g>
<path d="M0 700 C 300 640, 600 700, 900 660 S 1200 640, 1280 650 V800 H0Z" fill="#0a3f2a" opacity=".55"/>
</svg>
<div class="gadget"><i style="height:38px;transform:rotate(130deg);width:5px"></i><i style="height:56px;transform:rotate(-60deg)"></i><i class="s" style="height:60px"></i></div>
<div class="aw" style="left:120px;top:90px;width:700px;height:470px"><div class="at">${ic("folder")} Pictures › Holiday<span class="cb"><i>–</i><i>▢</i><i class="x">✕</i></span></div>
<div class="ac"><div class="nav"><b>Favourites</b>${[["sun", "Desktop"], ["folder", "Downloads"], ["globe", "Recent places"]].map(([i, t]) => `<span>${ic(i)}${t}</span>`).join("")}<b>Libraries</b>${[["doc", "Documents"], ["music", "Music"], ["image", "Pictures"]].map(([i, t]) => `<span>${ic(i)}${t}</span>`).join("")}</div>
<div class="files">${["Beach", "Harbour", "Lighthouse", "Dunes", "Sunset", "Old town", "Ferry", "Picnic"].map((t, i) => `<div class="file${i === 4 ? " sel" : ""}"><i class="${i % 3 === 2 ? "" : "pic"}"></i>${t}</div>`).join("")}</div></div></div>
<div class="aw" style="left:640px;top:400px;width:420px;height:270px"><div class="at">${ic("music")} Now playing<span class="cb"><i>–</i><i>▢</i><i class="x">✕</i></span></div>
<div class="ac" style="grid-template-columns:1fr;background:linear-gradient(180deg,#1b2d4a,#0b1426);color:#fff;place-items:center;text-align:center"><div><div style="width:110px;height:110px;margin:0 auto 12px;border-radius:6px;background:linear-gradient(150deg,#9ad7ff,#1e88e5 55%,#0b2f6b);box-shadow:0 10px 24px rgb(0 0 0 / .5),inset 0 1px 0 #fff"></div><b>Glass Harbour</b><br><span style="opacity:.7">Sky Choir</span></div></div></div>
<div class="tbar"><span class="orb">${lensMark("#fff")}</span>${[["folder", 1], ["globe", 0], ["music", 1], ["image", 0], ["mail", 0]].map(([i, h]) => `<span class="pin${h ? " hot" : ""}">${ic(i)}</span>`).join("")}<span class="clk">16:20<br>01/12/2026</span></div>
`,
  },

  // 6 ── Windows: chunky, blue, friendly ───────────────────────────────────────────────────────────
  {
    id: "meadow-blue", name: "Meadow Blue", family: "windows", style: "Chunky and friendly, 2001",
    blurb: "Fat rounded title bars in saturated blue, a big green button bottom left and a golden-hour meadow behind it all. Cheerful on purpose.",
    pack: "look-meadow-blue", dock: "taskbar", font: "Tahoma, Verdana, sans-serif",
    palette: ["#ece9d8", "#0a54e3", "#3c9a2f", "#f0a33b", "#c63a1e"],
    remix: { base: "#ECE9D8", accent: "#0A54E3", radius: 8, glass: 100, scheme: "light" },
    specs: [["Title bars", "fat, glossy blue"], ["Corners", "8px top"], ["Type", "Tahoma-ish"]],
    css: `
.ts-meadow { background: #6aa7e8; font-family: Tahoma, Verdana, "Segoe UI", sans-serif; font-size: 12px; color: #000; }
.ts-meadow .icon { position: absolute; width: 84px; text-align: center; color: #fff; text-shadow: 1px 1px 1px #000, 0 0 3px #000; }
.ts-meadow .icon i { display: block; width: 48px; height: 48px; margin: 0 auto 4px; border-radius: 6px; }
.ts-meadow .xw { position: absolute; border-radius: 8px 8px 0 0; background: #0b5cdc; padding: 0 3px 3px; box-shadow: 4px 6px 16px rgb(0 0 0 / .35); }
.ts-meadow .xt { height: 30px; display: flex; align-items: center; gap: 6px; padding: 0 4px 0 8px; margin: 0 -3px; border-radius: 8px 8px 0 0; color: #fff; font: 700 13px Trebuchet MS, Tahoma, sans-serif; text-shadow: 1px 1px #0a246a; background: linear-gradient(180deg, #0997ff 0%, #0053ee 8%, #0050ee 40%, #06f 88%, #06f 93%, #005bff 95%, #003dd7 96%, #003dd7); }
.ts-meadow .xt svg { width: 16px; height: 16px; }
.ts-meadow .bt { margin-left: auto; display: flex; gap: 2px; } .ts-meadow .bt i { width: 22px; height: 22px; border-radius: 4px; border: 1px solid #fff; display: grid; place-items: center; font-style: normal; font-weight: 700; color: #fff; background: radial-gradient(circle at 30% 30%, #6ea5ff, #2563eb 60%, #1846b8); }
.ts-meadow .bt i.x { background: radial-gradient(circle at 30% 30%, #f6a58b, #e3512b 60%, #b8320f); }
.ts-meadow .xb { background: #ece9d8; height: calc(100% - 30px); display: grid; grid-template-columns: 190px 1fr; }
.ts-meadow .tasks { padding: 12px 10px; background: linear-gradient(180deg, #7ba2e7, #6375d6); display: grid; gap: 12px; align-content: start; }
.ts-meadow .tp { border-radius: 4px 4px 0 0; overflow: hidden; } .ts-meadow .tp b { display: block; padding: 5px 10px; color: #215dc6; background: linear-gradient(90deg, #fff, #c6d3f7); font-size: 12px; }
.ts-meadow .tp div { background: #d6dff7; padding: 8px 10px; display: grid; gap: 6px; color: #215dc6; }
.ts-meadow .items { padding: 14px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; align-content: start; }
.ts-meadow .it { display: flex; gap: 8px; align-items: center; } .ts-meadow .it i { width: 40px; height: 40px; flex: none; border-radius: 6px; }
.ts-meadow .it small { display: block; color: #7a7a7a; }
.ts-meadow .task { position: absolute; left: 0; right: 0; bottom: 0; height: 34px; display: flex; align-items: center; background: linear-gradient(180deg, #3168d5 0%, #4993e6 4%, #2157d7 12%, #2663e0 92%, #1941a5); }
.ts-meadow .go { height: 34px; padding: 0 22px 0 10px; display: flex; align-items: center; gap: 6px; border-radius: 0 12px 12px 0; color: #fff; font: italic 700 19px Trebuchet MS, Tahoma, sans-serif; text-shadow: 1px 1px 2px #1a3f0f; background: linear-gradient(180deg, #3c8a3c, #4bb84b 12%, #3ea33e 50%, #2f8a2f 88%, #286f28); box-shadow: inset -2px 0 4px rgb(0 0 0 / .3); }
.ts-meadow .go svg { width: 20px; height: 20px; filter: drop-shadow(1px 1px 1px #1a3f0f); }
.ts-meadow .tk { margin-left: 8px; height: 26px; width: 170px; padding: 0 8px; display: flex; gap: 6px; align-items: center; border-radius: 3px; color: #fff; background: linear-gradient(180deg, #1e52b7, #3c7ae5); box-shadow: inset 0 0 0 1px rgb(0 0 0 / .25); }
.ts-meadow .tk svg { width: 16px; height: 16px; } .ts-meadow .tk.on { background: #1a48a8; box-shadow: inset 1px 1px 2px rgb(0 0 0 / .5); }
.ts-meadow .tray { margin-left: auto; height: 100%; display: flex; align-items: center; gap: 8px; padding: 0 12px; color: #fff; background: linear-gradient(180deg, #0c59b9, #139ee9 6%, #18b5f2 10%, #139beb 14%, #1290e8 90%, #0d8dea); border-left: 1px solid #0a3d8c; }
.ts-meadow .tray svg { width: 15px; height: 15px; }
.ts-meadow .bubble { position: absolute; right: 18px; bottom: 50px; width: 250px; padding: 10px 12px; border-radius: 8px; background: #ffffe1; border: 1px solid #000; box-shadow: 2px 3px 6px rgb(0 0 0 / .3); }
.ts-meadow .bubble::after { content: ""; position: absolute; right: 40px; bottom: -10px; border: 10px solid transparent; border-top-color: #ffffe1; border-bottom: 0; }
.ts-meadow .bubble b { display: flex; gap: 6px; align-items: center; } .ts-meadow .bubble b i { width: 14px; height: 14px; border-radius: 50%; background: #2a6ee8; color: #fff; font-size: 10px; display: grid; place-items: center; font-style: normal; }
`,
    html: () => `
<svg style="position:absolute;inset:0" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><linearGradient id="mb-s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f6fd6"/><stop offset=".5" stop-color="#83bdf3"/><stop offset=".78" stop-color="#ffe2a8"/></linearGradient>
<linearGradient id="mb-h1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ccc4a"/><stop offset="1" stop-color="#4a8a1f"/></linearGradient>
<linearGradient id="mb-h2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#78b83a"/><stop offset="1" stop-color="#2f6a14"/></linearGradient>
<radialGradient id="mb-sun" cx=".8" cy=".62" r=".3"><stop offset="0" stop-color="#fff2c4"/><stop offset="1" stop-color="#fff2c4" stop-opacity="0"/></radialGradient>
<filter id="mb-c"><feGaussianBlur stdDeviation="3"/></filter></defs>
<rect width="1280" height="800" fill="url(#mb-s)"/><rect width="1280" height="800" fill="url(#mb-sun)"/>
<g fill="#fff" filter="url(#mb-c)" opacity=".92">${[[180, 150, 1], [560, 110, 0.8], [980, 180, 1.2], [760, 260, 0.6]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})"><ellipse cx="0" cy="20" rx="90" ry="26"/><ellipse cx="-34" cy="4" rx="40" ry="32"/><ellipse cx="20" cy="-6" rx="50" ry="42"/><ellipse cx="62" cy="10" rx="34" ry="26"/></g>`).join("")}</g>
<path d="M0 560 C 260 470, 520 520, 760 500 S 1140 440, 1280 470 V800 H0Z" fill="url(#mb-h1)"/>
<path d="M0 640 C 300 560, 640 640, 900 590 S 1180 560, 1280 590 V800 H0Z" fill="url(#mb-h2)"/>
<g transform="translate(1010 470)"><rect x="-4" y="0" width="8" height="40" fill="#4a3320"/><circle cx="0" cy="-14" r="30" fill="#3d7a1c"/><circle cx="-20" cy="-2" r="20" fill="#356d17"/><circle cx="22" cy="-4" r="22" fill="#468a22"/></g>
<g stroke="#2f6a14" stroke-width="2" opacity=".5">${(() => { const r = rng(5); return range(60, () => { const x = r() * 1280, y = 620 + r() * 170; return `<path d="M${x.toFixed(0)} ${y.toFixed(0)} l${(r() * 6 - 3).toFixed(1)} -${(6 + r() * 10).toFixed(0)}"/>`; }); })()}</g>
<g>${(() => { const r = rng(9); return range(28, () => `<circle cx="${(r() * 1280).toFixed(0)}" cy="${(640 + r() * 140).toFixed(0)}" r="${(2 + r() * 2).toFixed(1)}" fill="${["#ffe066", "#fff", "#ff9fb2"][Math.floor(r() * 3)]}"/>`); })()}</g>
</svg>
${[["My Files", 24, 26, "linear-gradient(160deg,#ffe9a6,#f0b73b)"], ["Web", 24, 120, "radial-gradient(circle at 35% 35%,#bfe6ff,#2a7bd6 60%,#0b3d8c)"], ["Recycle", 24, 214, "linear-gradient(180deg,#e9f1f7,#9fb5c8)"]].map(([t, x, y, bg]) => `<div class="icon" style="left:${x}px;top:${y}px"><i style="background:${bg};box-shadow:1px 2px 4px rgb(0 0 0 / .4)"></i>${t}</div>`).join("")}
<div class="xw" style="left:170px;top:70px;width:720px;height:480px"><div class="xt">${ic("folder", 2.2)} Themes<span class="bt"><i>_</i><i>□</i><i class="x">✕</i></span></div>
<div class="xb"><div class="tasks"><div class="tp"><b>Theme tasks</b><div><span>▸ Apply this theme</span><span>▸ Share it with a friend</span><span>▸ Make a copy</span></div></div><div class="tp"><b>Other places</b><div><span>▸ My Files</span><span>▸ Wallpapers</span></div></div><div class="tp"><b>Details</b><div style="color:#000"><b style="padding:0;background:none;color:#000">Meadow Blue</b>.lenstheme · 1 KB</div></div></div>
<div class="items">${[["Meadow Blue", "Applied", "linear-gradient(180deg,#0997ff,#0050ee)"], ["Olive Day", "Theme", "linear-gradient(180deg,#b8c98a,#6f8a3a)"], ["Silver Mist", "Theme", "linear-gradient(180deg,#f2f2f6,#a7a9b8)"], ["Wallpapers", "Folder", "linear-gradient(160deg,#ffe9a6,#f0b73b)"], ["Sounds", "Folder", "linear-gradient(160deg,#ffe9a6,#f0b73b)"], ["Cursors", "Folder", "linear-gradient(160deg,#ffe9a6,#f0b73b)"]].map(([t, s, bg]) => `<div class="it"><i style="background:${bg};box-shadow:inset 0 1px 0 rgb(255 255 255 / .6),1px 1px 3px rgb(0 0 0 / .3)"></i><span>${t}<small>${s}</small></span></div>`).join("")}</div></div></div>
<div class="bubble"><b><i>i</i>Theme applied</b>Meadow Blue is now on your desktop. Click here to share it.</div>
<div class="task"><span class="go">${lensMark("#fff")}lens</span><span class="tk on">${ic("folder", 2.2)}Themes</span><span class="tk">${ic("globe", 2.2)}Web</span><span class="tray">${ic("vol")}${ic("wifi")}16:20</span></div>
`,
  },

  // 7 ── Windows: soft, modern, centred ─────────────────────────────────────────────────────────────
  {
    id: "fluent-bloom", name: "Silk Bloom", family: "windows", style: "Soft and modern",
    blurb: "Mica surfaces, a centred bar and an open start menu over a silky ribbon of light. Rounded, quiet and very of-the-moment.",
    pack: "look-silk-bloom", dock: "taskbar", font: "'Segoe UI Variable Text', sans-serif",
    palette: ["#202028", "#2b2b36", "#4cc2ff", "#7f6bff", "#ff8ad8"],
    remix: { base: "#202028", accent: "#4CC2FF", radius: 8, glass: 86, scheme: "dark" },
    specs: [["Surfaces", "mica"], ["Corners", "8px"], ["Bar", "centred"]],
    css: `
.ts-silk { background: #0a0f2a; font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: #fff; font-size: 13px; }
.ts-silk .mica { position: absolute; border-radius: 10px; background: rgb(36 36 46 / .82); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .08), 0 30px 60px rgb(0 0 0 / .45); backdrop-filter: blur(40px) saturate(1.6); }
.ts-silk .start { left: 50%; bottom: 62px; width: 600px; height: 560px; transform: translateX(-50%); padding: 28px 30px; animation: ts-rise .6s cubic-bezier(.2,.8,.2,1) both; }
.ts-silk .srch { height: 36px; border-radius: 18px; display: flex; align-items: center; gap: 10px; padding: 0 14px; background: rgb(255 255 255 / .06); box-shadow: inset 0 -1px 0 #4cc2ff; color: rgb(255 255 255 / .6); } .ts-silk .srch svg { width: 16px; height: 16px; }
.ts-silk h5 { margin: 22px 0 14px; font-size: 13.5px; font-weight: 600; display: flex; justify-content: space-between; } .ts-silk h5 span { font-weight: 400; font-size: 12px; padding: 2px 10px; border-radius: 4px; background: rgb(255 255 255 / .06); }
.ts-silk .pins { display: grid; grid-template-columns: repeat(6, 1fr); gap: 16px 6px; text-align: center; font-size: 12px; }
.ts-silk .pins i { display: grid; place-items: center; width: 44px; height: 44px; margin: 0 auto 6px; border-radius: 12px; background: linear-gradient(150deg, var(--a), var(--b)); box-shadow: inset 0 1px 0 rgb(255 255 255 / .3), 0 6px 14px -6px var(--b); }
.ts-silk .pins svg { width: 22px; height: 22px; }
.ts-silk .rec { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 20px; } .ts-silk .rec div { display: flex; gap: 12px; align-items: center; padding: 8px; border-radius: 6px; } .ts-silk .rec div:first-child { background: rgb(255 255 255 / .05); }
.ts-silk .rec i { width: 32px; height: 32px; border-radius: 6px; background: linear-gradient(150deg, var(--a), var(--b)); flex: none; } .ts-silk .rec small { display: block; color: rgb(255 255 255 / .55); }
.ts-silk .foot { position: absolute; left: 0; right: 0; bottom: 0; height: 60px; border-top: 1px solid rgb(255 255 255 / .06); border-radius: 0 0 10px 10px; background: rgb(0 0 0 / .15); display: flex; align-items: center; padding: 0 30px; gap: 10px; }
.ts-silk .av { width: 32px; height: 32px; border-radius: 50%; background: conic-gradient(#ff8ad8, #7f6bff, #4cc2ff, #ff8ad8); }
.ts-silk .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 52px; display: flex; align-items: center; justify-content: center; gap: 4px; background: rgb(28 28 36 / .85); border-top: 1px solid rgb(255 255 255 / .08); backdrop-filter: blur(40px); }
.ts-silk .tb { width: 42px; height: 42px; border-radius: 6px; display: grid; place-items: center; position: relative; } .ts-silk .tb.on { background: rgb(255 255 255 / .08); }
.ts-silk .tb svg { width: 24px; height: 24px; } .ts-silk .tb.run::after { content: ""; position: absolute; bottom: 2px; width: 6px; height: 3px; border-radius: 2px; background: rgb(255 255 255 / .55); } .ts-silk .tb.on::after { width: 16px; background: #4cc2ff; }
.ts-silk .tray { position: absolute; right: 12px; bottom: 0; height: 52px; display: flex; align-items: center; gap: 12px; font-size: 12px; text-align: right; } .ts-silk .tray svg { width: 16px; height: 16px; }
.ts-silk .wid { left: 40px; top: 60px; width: 300px; height: 330px; padding: 18px; }
.ts-silk .photo { height: 150px; margin: 12px 0; border-radius: 8px; background: radial-gradient(circle at 70% 30%, #ffd59a, #ff8ad8 30%, #7f6bff 60%, #1b1f4a); position: relative; overflow: hidden; }
.ts-silk .photo::after { content: ""; position: absolute; left: -10%; right: -10%; bottom: -30px; height: 90px; border-radius: 50%; background: #0e1233; }
`,
    html: () => `
<svg style="position:absolute;inset:0" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><radialGradient id="sb-bg" cx=".5" cy=".6" r=".8"><stop offset="0" stop-color="#1c2a6b"/><stop offset=".6" stop-color="#0b1236"/><stop offset="1" stop-color="#05071a"/></radialGradient>
<linearGradient id="sb-r1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4cc2ff"/><stop offset=".5" stop-color="#7f6bff"/><stop offset="1" stop-color="#ff8ad8"/></linearGradient>
<linearGradient id="sb-r2" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9be7ff" stop-opacity=".9"/><stop offset="1" stop-color="#5b4bff" stop-opacity=".2"/></linearGradient>
<filter id="sb-f"><feGaussianBlur stdDeviation="14"/></filter><filter id="sb-f2"><feGaussianBlur stdDeviation="1.2"/></filter></defs>
<rect width="1280" height="800" fill="url(#sb-bg)"/>
<g filter="url(#sb-f)" opacity=".85"><path d="M200 900 C 360 520, 700 300, 1100 120 C 900 420, 760 640, 640 900Z" fill="url(#sb-r1)"/><path d="M420 900 C 560 600, 860 380, 1280 260 C 1000 520, 900 700, 860 900Z" fill="url(#sb-r2)"/></g>
<g filter="url(#sb-f2)" fill="none" stroke="#fff"><path d="M230 880 C 380 540, 720 320, 1100 130" stroke-opacity=".6" stroke-width="2"/><path d="M300 880 C 440 580, 760 380, 1180 210" stroke-opacity=".35" stroke-width="1.5"/><path d="M440 880 C 580 620, 880 420, 1280 290" stroke-opacity=".25"/></g>
</svg>
<div class="mica wid"><b>Photos</b><div class="photo"></div><b style="font-size:26px;font-weight:300">18°</b> <span style="opacity:.7">Mostly clear · Tue</span></div>
<div class="mica start"><div class="srch">${ic("search")}Search apps, files and themes</div>
<h5>Pinned <span>All ›</span></h5>
<div class="pins">${[["Files", "folder", "#ffd36b", "#f29d38"], ["Browser", "globe", "#4cc2ff", "#1f6fe5"], ["Mail", "mail", "#5ad1ff", "#2e8ff0"], ["Photos", "image", "#ff9ad8", "#c94fd8"], ["Music", "music", "#ff8a8a", "#e8455b"], ["Code", "code", "#7f6bff", "#4b37d8"], ["Chat", "chat", "#6ee7b7", "#14a37f"], ["Terminal", "term", "#4b4b5c", "#24242e"], ["Notes", "doc", "#ffe58a", "#e6b42e"], ["Settings", "gear", "#9aa6c0", "#5a6684"], ["Weather", "sun", "#ffd27a", "#ff8f4a"], ["Themes", "heart", "#ff8ad8", "#7f6bff"]].map(([t, i, a, b]) => `<div><i style="--a:${a};--b:${b}">${ic(i)}</i>${t}</div>`).join("")}</div>
<h5>Recommended <span>More ›</span></h5>
<div class="rec">${[["Silk Bloom.lenstheme", "Just now", "#ff8ad8", "#7f6bff"], ["Holiday photos", "2h ago", "#ffd36b", "#f29d38"], ["Budget 2027", "Yesterday", "#6ee7b7", "#14a37f"], ["Trip notes", "Mon", "#4cc2ff", "#1f6fe5"]].map(([t, s, a, b]) => `<div><i style="--a:${a};--b:${b}"></i><span>${t}<small>${s}</small></span></div>`).join("")}</div>
<div class="foot"><i class="av"></i>Alex<span style="margin-left:auto;opacity:.7">⏻</span></div></div>
<div class="bar">${[[null, 1, 1], ["search", 0, 0], ["folder", 0, 1], ["globe", 0, 1], ["mail", 0, 0], ["music", 0, 1], ["gear", 0, 0]].map(([i, on, run]) => `<span class="tb${on ? " on" : ""}${run ? " run" : ""}">${i ? ic(i) : lensMark("#4cc2ff")}</span>`).join("")}</div>
<div class="tray">${ic("wifi")}${ic("vol")}${ic("bat")}<span>16:20<br>01/12/2026</span></div>
`,
  },

  // 8 ── Mac: glossy gel ──────────────────────────────────────────────────────────────────────────────
  {
    id: "aqua-gel", name: "Gel Candy", family: "mac", style: "Glossy gel, 2001",
    blurb: "Lickable gel buttons, pinstripes, a pulsing default button and a glass shelf of a dock. Shine you could pour.",
    pack: "look-gel-candy", dock: "floating", font: "'Lucida Grande', 'Helvetica Neue', sans-serif",
    palette: ["#e8e8e8", "#ffffff", "#3a8be8", "#ff5f57", "#28c840"],
    remix: { base: "#ECECEC", accent: "#2F7DE1", radius: 10, glass: 92, scheme: "light" },
    specs: [["Buttons", "glossy gel"], ["Texture", "pinstripes"], ["Corners", "10px"]],
    css: `
.ts-gel { background: #2b6fd0; font: 13px "Lucida Grande", "Helvetica Neue", "Segoe UI", sans-serif; color: #111; }
.ts-gel .menu { position: absolute; inset: 0 0 auto; height: 24px; display: flex; align-items: center; gap: 18px; padding: 0 14px; background: linear-gradient(180deg, #fff, #e8e8e8 60%, #d8d8d8); box-shadow: 0 1px 3px rgb(0 0 0 / .4); font-size: 13.5px; }
.ts-gel .menu svg { width: 16px; height: 16px; color: #2f7de1; } .ts-gel .menu b { font-weight: 700; } .ts-gel .menu .r { margin-left: auto; }
.ts-gel .gw { position: absolute; border-radius: 9px 9px 6px 6px; overflow: hidden; box-shadow: 0 0 0 1px rgb(0 0 0 / .35), 0 16px 40px rgb(0 0 0 / .45); background: repeating-linear-gradient(180deg, #f2f2f2 0 2px, #e6e6e6 2px 4px); }
.ts-gel .gt { height: 24px; display: flex; align-items: center; justify-content: center; position: relative; font-size: 13px; background: linear-gradient(180deg, #f6f6f6, #d4d4d4); border-bottom: 1px solid #9c9c9c; }
.ts-gel .lights { position: absolute; left: 8px; display: flex; gap: 7px; } .ts-gel .lights i { width: 13px; height: 13px; border-radius: 50%; position: relative; box-shadow: inset 0 0 0 1px rgb(0 0 0 / .35), 0 1px 1px rgb(0 0 0 / .2); }
.ts-gel .lights i::before { content: ""; position: absolute; left: 2px; right: 2px; top: 1px; height: 6px; border-radius: 50%; background: linear-gradient(rgb(255 255 255 / .95), rgb(255 255 255 / .1)); }
.ts-gel .lights i:nth-child(1) { background: radial-gradient(circle at 50% 80%, #ffb3ad, #e0281c 70%); } .ts-gel .lights i:nth-child(2) { background: radial-gradient(circle at 50% 80%, #ffe6a3, #e39b0b 70%); } .ts-gel .lights i:nth-child(3) { background: radial-gradient(circle at 50% 80%, #b7f5a4, #2c9e1d 70%); }
.ts-gel .list { margin: 12px; background: #fff; border: 1px solid #8e8e8e; box-shadow: inset 0 1px 3px rgb(0 0 0 / .2); }
.ts-gel .lh { display: grid; grid-template-columns: 1fr 120px 80px; padding: 3px 10px; font-size: 11.5px; background: linear-gradient(#fdfdfd, #dcdcdc); border-bottom: 1px solid #a8a8a8; }
.ts-gel .lr { display: grid; grid-template-columns: 1fr 120px 80px; padding: 3px 10px; } .ts-gel .lr:nth-child(odd) { background: #edf3fe; }
.ts-gel .lr.sel { color: #fff; background: linear-gradient(180deg, #6ea9f3, #2f7de1 55%, #1d65cf); }
.ts-gel .gelbtn { display: inline-block; padding: 4px 22px; border-radius: 12px; font-size: 13px; border: 1px solid #6d6d6d; background: linear-gradient(180deg, #fff, #e7e7e7 50%, #d5d5d5 51%, #f4f4f4); box-shadow: 0 1px 2px rgb(0 0 0 / .3); position: relative; }
.ts-gel .gelbtn.def { border-color: #1b4f9f; background: linear-gradient(180deg, #d4e8ff, #7fb4f5 50%, #3d87e8 51%, #9ccaff); animation: ts-pulse 1.6s ease-in-out infinite; }
.ts-gel .scroll { position: absolute; right: 13px; top: 61px; bottom: 54px; width: 15px; background: repeating-linear-gradient(90deg, #e9e9e9 0 2px, #f5f5f5 2px 4px); border-left: 1px solid #b0b0b0; }
.ts-gel .scroll i { position: absolute; left: 1px; right: 1px; top: 20px; height: 70px; border-radius: 8px; background: linear-gradient(90deg, #2a6fd0, #8cc0ff 40%, #4f95ee 60%, #1e5ec0); box-shadow: inset 0 0 0 1px rgb(0 0 0 / .3); }
.ts-gel .shelf { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); width: 640px; height: 62px; }
.ts-gel .shelf::before { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 32px; background: linear-gradient(180deg, rgb(255 255 255 / .55), rgb(255 255 255 / .2)); border: 1px solid rgb(255 255 255 / .7); transform: perspective(300px) rotateX(45deg); transform-origin: bottom; box-shadow: 0 8px 20px rgb(0 0 0 / .3); }
.ts-gel .docki { position: absolute; bottom: 14px; left: 0; right: 0; display: flex; justify-content: center; gap: 14px; align-items: end; }
.ts-gel .docki i { width: 52px; height: 52px; border-radius: 13px; display: grid; place-items: center; color: #fff; background: linear-gradient(160deg, var(--a), var(--b)); box-shadow: inset 0 1px 0 rgb(255 255 255 / .7), 0 4px 8px rgb(0 0 0 / .35); position: relative; -webkit-box-reflect: below 6px linear-gradient(transparent 55%, rgb(255 255 255 / .35)); }
.ts-gel .docki i::before { content: ""; position: absolute; left: 4px; right: 4px; top: 3px; height: 22px; border-radius: 10px 10px 50% 50%; background: linear-gradient(rgb(255 255 255 / .75), rgb(255 255 255 / 0)); }
.ts-gel .docki svg { width: 26px; height: 26px; position: relative; filter: drop-shadow(0 1px 1px rgb(0 0 0 / .4)); }
.ts-gel .docki i.big { width: 70px; height: 70px; border-radius: 17px; } .ts-gel .docki i.mid { width: 60px; height: 60px; }
.ts-gel .hd { position: absolute; right: 30px; top: 50px; width: 90px; text-align: center; color: #fff; text-shadow: 0 1px 3px #000; }
.ts-gel .hd i { display: block; width: 64px; height: 50px; margin: 0 auto 4px; border-radius: 6px; background: linear-gradient(180deg, #f5f5f5, #b7b7b7 60%, #8a8a8a); box-shadow: inset 0 1px 0 #fff, 0 4px 8px rgb(0 0 0 / .45); }
`,
    html: () => `
<svg style="position:absolute;inset:0" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><linearGradient id="gc-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5fb0ff"/><stop offset=".5" stop-color="#1f62c9"/><stop offset="1" stop-color="#0d2f7a"/></linearGradient><filter id="gc-b"><feGaussianBlur stdDeviation="10"/></filter></defs>
<rect width="1280" height="800" fill="url(#gc-bg)"/>
<g filter="url(#gc-b)">${range(7, (i) => `<path d="M-100 ${300 + i * 40} C 300 ${120 + i * 70}, 700 ${640 - i * 30}, 1400 ${200 + i * 60}" fill="none" stroke="${i % 2 ? "#bfe3ff" : "#ffffff"}" stroke-opacity="${0.12 + (i % 3) * 0.08}" stroke-width="${40 - i * 4}"/>`)}</g>
${range(7, (i) => `<path d="M-100 ${300 + i * 40} C 300 ${120 + i * 70}, 700 ${640 - i * 30}, 1400 ${200 + i * 60}" fill="none" stroke="#fff" stroke-opacity="${0.18 + (i % 2) * 0.2}" stroke-width="1.2"/>`)}
</svg>
<div class="menu">${lensMark("#2f7de1")}<b>Files</b><span>File</span><span>Edit</span><span>View</span><span>Go</span><span>Window</span><span>Help</span><span class="r">Tue 4:20 PM</span></div>
<div class="hd"><i></i>Macintosh&nbsp;HD</div>
<div class="gw" style="left:150px;top:70px;width:600px;height:440px"><div class="gt"><span class="lights"><i></i><i></i><i></i></span>Themes</div>
<div class="list"><div class="lh"><span>Name</span><span>Date Modified</span><span>Size</span></div>${[["Gel Candy.lenstheme", "Today, 4:12 PM", "1 KB", 1], ["Graphite Day.lenstheme", "Yesterday", "1 KB"], ["Brushed Steel.lenstheme", "28 Nov", "1 KB"], ["Blueberry.lenstheme", "27 Nov", "1 KB"], ["Tangerine.lenstheme", "26 Nov", "1 KB"], ["Wallpapers", "20 Nov", "--"], ["Sounds", "18 Nov", "--"], ["Read Me", "1 Nov", "4 KB"], ["Icons", "1 Nov", "--"], ["Old looks", "30 Oct", "--"]].map(([n, d, s, sel]) => `<div class="lr${sel ? " sel" : ""}"><span>${n}</span><span>${d}</span><span>${s}</span></div>`).join("")}</div>
<div style="display:flex;justify-content:flex-end;gap:10px;padding:0 14px"><span class="gelbtn">Cancel</span><span class="gelbtn def">Apply</span></div>
<div class="scroll"><i></i></div></div>
<div class="gw" style="left:790px;top:380px;width:400px;height:250px"><div class="gt"><span class="lights"><i></i><i></i><i></i></span>Gel Candy</div>
<div style="padding:18px;display:flex;gap:18px;align-items:center"><div style="width:96px;height:96px;border-radius:22px;background:radial-gradient(circle at 50% 25%,#e7f3ff,#5aa4f7 45%,#1b5fc9);box-shadow:inset 0 0 0 1px rgb(0 0 0 / .25),0 6px 14px rgb(0 0 0 / .35);position:relative"><i style="position:absolute;left:10px;right:10px;top:6px;height:40px;border-radius:18px 18px 50% 50%;background:linear-gradient(rgb(255 255 255 / .9),rgb(255 255 255 / 0))"></i></div><div><b style="font-size:15px">Gel Candy</b><br><span style="color:#555">Blue gel, pinstripes, a glass dock.</span><br><br><span class="gelbtn def">Share…</span></div></div></div>
<div class="shelf"><div class="docki">${[["folder", "#7fc4ff", "#1f6fd8", ""], ["globe", "#8fd8ff", "#1b7fd0", ""], ["mail", "#b4dcff", "#3d7fd0", "mid"], ["music", "#ffffff", "#7ec4ff", "big"], ["image", "#ffd27a", "#e37b14", "mid"], ["chat", "#9ef0a2", "#2aa84a", ""], ["gear", "#d8d8d8", "#7a7a7a", ""]].map(([i, a, b, s]) => `<i class="${s}" style="--a:${a};--b:${b}">${ic(i, 2.2)}</i>`).join("")}</div></div>
`,
  },

  // 9 ── Mac: modern studio over dunes ─────────────────────────────────────────────────────────────
  {
    id: "dune-studio", name: "Dune Studio", family: "mac", style: "Modern studio",
    blurb: "A slim translucent menu bar, vibrant sidebars and a magnifying dock over layered dunes at dusk. Polished, warm and calm.",
    pack: "look-dune-studio", dock: "magnify", font: "-apple-system, 'Helvetica Neue', sans-serif",
    palette: ["#1e1b2e", "#ff9f6e", "#ffcf8b", "#b56ad6", "#0a84ff"],
    remix: { base: "#1E1B2E", accent: "#FF9F6E", radius: 14, glass: 70, scheme: "dark" },
    specs: [["Sidebars", "vibrant glass"], ["Corners", "14px"], ["Dock", "magnify"]],
    css: `
.ts-dune { background: #2a1a3e; font-family: -apple-system, "SF Pro Text", "Helvetica Neue", "Segoe UI", sans-serif; color: #fff; font-size: 13px; }
.ts-dune .mb { position: absolute; inset: 0 0 auto; height: 28px; display: flex; align-items: center; gap: 18px; padding: 0 16px; background: rgb(40 20 50 / .25); backdrop-filter: blur(20px); font-size: 13.5px; }
.ts-dune .mb svg { width: 15px; height: 15px; } .ts-dune .mb b { font-weight: 700; } .ts-dune .mb .r { margin-left: auto; display: flex; gap: 14px; align-items: center; }
.ts-dune .vib { position: absolute; border-radius: 16px; background: rgb(30 22 40 / .55); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .14), 0 30px 70px rgb(20 0 30 / .5); backdrop-filter: blur(30px) saturate(1.8); }
.ts-dune .cal { left: 36px; top: 56px; width: 170px; height: 170px; padding: 16px; } .ts-dune .cal small { color: #ff6f61; font-weight: 700; letter-spacing: .06em; } .ts-dune .cal b { display: block; font-size: 64px; font-weight: 300; line-height: 1.05; }
.ts-dune .wxw { left: 218px; top: 56px; width: 170px; height: 170px; padding: 16px; background: linear-gradient(170deg, rgb(255 160 110 / .55), rgb(120 60 160 / .55)); } .ts-dune .wxw b { display: block; font-size: 44px; font-weight: 300; }
.ts-dune .app { left: 300px; top: 150px; width: 820px; height: 500px; display: grid; grid-template-columns: 210px 1fr; overflow: hidden; }
.ts-dune .sb { padding: 46px 12px 12px; background: rgb(255 255 255 / .06); border-right: 1px solid rgb(255 255 255 / .08); position: relative; }
.ts-dune .tl { position: absolute; left: 16px; top: 16px; display: flex; gap: 8px; } .ts-dune .tl i { width: 12px; height: 12px; border-radius: 50%; }
.ts-dune .sb p { margin: 12px 8px 6px; font-size: 11px; font-weight: 700; color: rgb(255 255 255 / .45); }
.ts-dune .sb span { display: flex; gap: 10px; align-items: center; padding: 6px 8px; border-radius: 7px; } .ts-dune .sb span.on { background: rgb(255 255 255 / .12); } .ts-dune .sb svg { width: 16px; height: 16px; color: #ff9f6e; }
.ts-dune .main { padding: 26px 28px; overflow: hidden; }
.ts-dune .hero { display: flex; gap: 22px; align-items: end; }
.ts-dune .art { width: 170px; height: 170px; border-radius: 12px; box-shadow: 0 20px 40px rgb(0 0 0 / .45); background: radial-gradient(circle at 70% 30%, #ffe1a8 0 12%, transparent 13%), linear-gradient(180deg, #ff9f6e, #b56ad6 60%, #3a2160); position: relative; overflow: hidden; }
.ts-dune .art::after { content: ""; position: absolute; left: -20%; right: -20%; bottom: -40px; height: 100px; border-radius: 50%; background: #2a1840; box-shadow: 0 -18px 0 #6a3a7a; }
.ts-dune .hero h6 { margin: 0; font-size: 30px; font-weight: 700; letter-spacing: -.01em; } .ts-dune .hero p { margin: 4px 0 14px; color: #ff9f6e; font-size: 16px; }
.ts-dune .pl { display: inline-flex; gap: 8px; } .ts-dune .pl span { padding: 7px 18px; border-radius: 8px; background: #ff9f6e; color: #2a1840; font-weight: 700; } .ts-dune .pl span + span { background: rgb(255 255 255 / .12); color: #fff; }
.ts-dune .tracks { margin-top: 22px; } .ts-dune .tracks div { display: grid; grid-template-columns: 30px 1fr 60px; padding: 9px 6px; border-bottom: 1px solid rgb(255 255 255 / .07); } .ts-dune .tracks div.on { color: #ff9f6e; }
.ts-dune .tracks span:first-child, .ts-dune .tracks span:last-child { color: rgb(255 255 255 / .45); }
.ts-dune .dock { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); height: 68px; padding: 0 10px 8px; display: flex; align-items: end; gap: 8px; border-radius: 22px; background: rgb(60 30 70 / .35); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .2); backdrop-filter: blur(24px); }
.ts-dune .dock i { width: var(--s); height: var(--s); border-radius: calc(var(--s) * .24); display: grid; place-items: center; background: linear-gradient(160deg, var(--a), var(--b)); box-shadow: inset 0 1px 0 rgb(255 255 255 / .35), 0 4px 10px rgb(0 0 0 / .3); position: relative; transition: all .3s; }
.ts-dune .dock svg { width: 50%; height: 50%; } .ts-dune .dock i.run::after { content: ""; position: absolute; bottom: -7px; width: 4px; height: 4px; border-radius: 50%; background: #fff; }
`,
    html: () => `
<svg style="position:absolute;inset:0" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><linearGradient id="ds-s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1d55"/><stop offset=".4" stop-color="#8a4c9e"/><stop offset=".7" stop-color="#ff8f6b"/><stop offset=".9" stop-color="#ffd08a"/></linearGradient>
${[["d1", "#f0a27a", "#b86a6e"], ["d2", "#d47d72", "#7d3f6a"], ["d3", "#9c4f7a", "#4d2458"], ["d4", "#5a2a63", "#24123a"]].map(([id, a, b]) => `<linearGradient id="ds-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join("")}
<radialGradient id="ds-sun" cx=".66" cy=".56" r=".22"><stop offset="0" stop-color="#fff1c9"/><stop offset=".35" stop-color="#ffd08a" stop-opacity=".8"/><stop offset="1" stop-color="#ffd08a" stop-opacity="0"/></radialGradient></defs>
<rect width="1280" height="800" fill="url(#ds-s)"/><rect width="1280" height="800" fill="url(#ds-sun)"/><circle cx="845" cy="448" r="54" fill="#fff4d6"/>
<g fill="#fff">${stars(17, 60, 1280, 260, 1.1)}</g>
<path d="M0 470 C 200 420, 420 520, 640 470 S 1060 400, 1280 460 V800 H0Z" fill="url(#ds-d1)"/>
<path d="M0 540 C 260 470, 520 600, 800 520 S 1150 500, 1280 540 V800 H0Z" fill="url(#ds-d2)"/>
<path d="M-40 640 C 240 540, 520 700, 820 600 S 1160 580, 1320 630 V800 H-40Z" fill="url(#ds-d3)"/>
<path d="M-40 720 C 300 640, 640 780, 960 690 S 1220 680, 1320 700 V800 H-40Z" fill="url(#ds-d4)"/>
<path d="M0 540 C 260 470, 520 600, 800 520" fill="none" stroke="#ffd9b0" stroke-opacity=".5" stroke-width="2"/><path d="M-40 640 C 240 540, 520 700, 820 600" fill="none" stroke="#ffb3a0" stroke-opacity=".35" stroke-width="2"/>
</svg>
${grain("ds-gr", 0.9, 0.1)}
<div class="mb">${lensMark("#fff")}<b>Music</b><span>File</span><span>Edit</span><span>Song</span><span>View</span><span>Window</span><span class="r">${ic("wifi")}${ic("search")}<span>Tue 1 Dec 4:20 PM</span></span></div>
<div class="vib cal"><small>TUESDAY</small><b>1</b><span style="opacity:.7">Golden hour 4:41</span></div>
<div class="vib wxw"><span>Dune Bay</span><b>21°</b><span style="opacity:.85">Clear skies</span></div>
<div class="vib app"><div class="sb"><span class="tl"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></span>
<p>Library</p>${[["music", "Songs", 1], ["image", "Albums", 0], ["heart", "Loved", 0], ["globe", "Radio", 0]].map(([i, t, on]) => `<span class="${on ? "on" : ""}">${ic(i)}${t}</span>`).join("")}<p>Playlists</p>${[["music", "Golden Hour"], ["music", "Dune Drive"], ["music", "Late Studio"]].map(([i, t]) => `<span>${ic(i)}${t}</span>`).join("")}</div>
<div class="main"><div class="hero"><div class="art"></div><div><h6>Sand Sessions</h6><p>The Dusk Ensemble</p><div class="pl"><span>▶ Play</span><span>Shuffle</span></div></div></div>
<div class="tracks">${[["1", "Low Sun", "3:48"], ["2", "Wind Over Ridges", "4:20", 1], ["3", "Long Shadows", "5:02"], ["4", "Violet Hour", "3:31"]].map(([n, t, d, on]) => `<div class="${on ? "on" : ""}"><span>${on ? "♫" : n}</span><span>${t}</span><span>${d}</span></div>`).join("")}</div></div></div>
<div class="dock">${[["folder", "#7cc4ff", "#2479e8", 46, 1], ["globe", "#7ad7ff", "#1d8bd8", 50, 1], ["mail", "#8fd0ff", "#3d7fd0", 58, 0], ["music", "#ffb08a", "#e8456b", 70, 1], ["image", "#ffd27a", "#f0874a", 58, 0], ["chat", "#8ef0a4", "#2aa84a", 50, 0], ["gear", "#c8c8d0", "#6a6a7a", 46, 0]].map(([i, a, b, s, r]) => `<i class="${r ? "run" : ""}" style="--a:${a};--b:${b};--s:${s}px">${ic(i, 2)}</i>`).join("")}</div>
`,
  },

  // 10 ── Retro: phosphor CRT ───────────────────────────────────────────────────────────────────────
  {
    id: "phosphor", name: "Phosphor", family: "retro", style: "CRT terminal",
    blurb: "Green phosphor that glows and bleeds, scanlines, a rolling bar and a curved screen in a beige bezel. Every pixel hums.",
    pack: "look-phosphor", dock: "taskbar", font: "ui-monospace, monospace",
    palette: ["#020a04", "#0c2412", "#33ff66", "#b3ffc6", "#ffb000"],
    remix: { base: "#03100A", accent: "#33FF66", radius: 0, glass: 100, scheme: "dark" },
    specs: [["Glow", "phosphor bloom"], ["Lines", "scanlines"], ["Corners", "square"]],
    css: `
.ts-crt { background: radial-gradient(ellipse at 50% 40%, #3b372f, #1a1814 70%); font: 15px/1.35 ui-monospace, "Cascadia Mono", Consolas, monospace; }
.ts-crt .bez { position: absolute; left: 90px; top: 34px; width: 1100px; height: 712px; border-radius: 44px; background: linear-gradient(170deg, #d9d1bd, #b8ae95 60%, #9b927b); box-shadow: inset 0 2px 0 #f2ecdc, inset 0 -6px 12px rgb(0 0 0 / .25), 0 30px 60px rgb(0 0 0 / .6); }
.ts-crt .scr { position: absolute; left: 48px; top: 40px; right: 48px; bottom: 74px; border-radius: 40px / 34px; overflow: hidden; background: radial-gradient(ellipse at 50% 45%, #0b2a14, #020a04 75%); box-shadow: inset 0 0 0 10px #1a1a16, inset 0 0 60px 20px rgb(0 0 0 / .85); color: #39ff6a; text-shadow: 0 0 2px #39ff6a, 0 0 10px rgb(57 255 106 / .65), 0 0 22px rgb(57 255 106 / .3); }
.ts-crt .in { position: absolute; inset: 34px 52px; animation: ts-flicker 4s infinite; }
.ts-crt pre { margin: 0; font: inherit; white-space: pre; }
.ts-crt .big { font-size: 11px; line-height: 1; letter-spacing: 1px; }
.ts-crt .inv { background: #39ff6a; color: #021006; text-shadow: none; box-shadow: 0 0 14px rgb(57 255 106 / .7); }
.ts-crt .dim { opacity: .55; } .ts-crt .amb { color: #ffb000; text-shadow: 0 0 8px rgb(255 176 0 / .7); }
.ts-crt .cur { display: inline-block; width: 10px; height: 18px; vertical-align: -3px; background: #39ff6a; box-shadow: 0 0 10px #39ff6a; animation: ts-blink 1s steps(1) infinite; }
.ts-crt .lines { position: absolute; inset: 0; background: repeating-linear-gradient(0deg, rgb(0 0 0 / .32) 0 1px, transparent 1px 3px); pointer-events: none; }
.ts-crt .roll { position: absolute; left: 0; right: 0; height: 120px; background: linear-gradient(180deg, transparent, rgb(120 255 160 / .07), transparent); animation: ts-roll 6s linear infinite; }
.ts-crt .glare { position: absolute; inset: 0; background: radial-gradient(ellipse at 30% 15%, rgb(255 255 255 / .09), transparent 40%); }
.ts-crt .badge { position: absolute; left: 70px; bottom: 26px; font: 700 15px "Trebuchet MS", sans-serif; letter-spacing: .3em; color: #6e6654; text-shadow: 0 1px 0 #f2ecdc; }
.ts-crt .led { position: absolute; right: 80px; bottom: 30px; width: 12px; height: 12px; border-radius: 50%; background: #50ff7a; box-shadow: 0 0 10px #50ff7a; }
.ts-crt .knob { position: absolute; bottom: 22px; width: 30px; height: 30px; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #cfc6ae, #6e6654); box-shadow: 0 2px 3px rgb(0 0 0 / .4); }
.ts-crt .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 40px; margin-top: 16px; }
.ts-crt .bar { display: inline-block; height: 12px; background: repeating-linear-gradient(90deg, #39ff6a 0 8px, transparent 8px 11px); box-shadow: 0 0 8px rgb(57 255 106 / .6); vertical-align: -1px; }
`,
    html: () => `
<div class="bez"><div class="scr"><div class="in">
<pre class="dim">LENS-80 BIOS v2.6   MEMORY TEST 640K OK   THEME ROM PHOSPHOR</pre>
<pre class="big">${blockText("LENS 80").join("\n")}</pre>
<pre class="dim">───────────────────────────────────────────────────────────</pre>
<div class="grid2"><pre>
 <span class="inv"> 1 THEMES     </span>
   2 FILES
   3 MUSIC
   4 SNIP
   5 SETTINGS
   6 SHUT DOWN</pre><pre>
 CPU  <span class="bar" style="width:150px"></span> 42%
 MEM  <span class="bar" style="width:90px"></span> 26%
 NET  <span class="bar" style="width:200px"></span> 58%

 <span class="amb">▲ NEW THEME RECEIVED</span>
 <span class="dim">phosphor.lenstheme  1.0 KB</span></pre></div>
<pre style="margin-top:18px">C:\\LENS&gt; THEME APPLY PHOSPHOR.LENSTHEME
CHECKING ........ OK   CLAMPING ........ OK
<span class="amb">*** LOOK APPLIED. ENJOY THE GLOW. ***</span>
C:\\LENS&gt; <span class="cur"></span></pre>
</div><div class="roll"></div><div class="lines"></div><div class="glare"></div></div>
<span class="badge">LENS · 80</span><i class="knob" style="right:170px"></i><i class="knob" style="right:124px"></i><i class="led"></i></div>
`,
  },

  // 11 ── Retro: 90s bevels ─────────────────────────────────────────────────────────────────────────────
  {
    id: "platinum", name: "Bevel 95", family: "retro", style: "90s bevels",
    blurb: "Teal desktop, grey bevelled windows, a navy title bar and a paint program full of pixels. Click anything and it clicks back.",
    pack: "look-bevel-95", dock: "taskbar", font: "'MS Sans Serif', Tahoma, sans-serif",
    palette: ["#008080", "#c0c0c0", "#000080", "#ffffff", "#808080"],
    remix: { base: "#C0C0C0", accent: "#000080", radius: 0, glass: 100, scheme: "light" },
    specs: [["Edges", "3D bevels"], ["Corners", "square"], ["Type", "bitmap sans"]],
    css: `
.ts-bevel { background: #008080; font: 12px "MS Sans Serif", "Microsoft Sans Serif", Tahoma, sans-serif; color: #000; }
.ts-bevel .dither { position: absolute; inset: 0; background-image: radial-gradient(rgb(0 0 0 / .12) 1px, transparent 1.2px); background-size: 4px 4px; }
.ts-bevel .bv { background: #c0c0c0; box-shadow: inset -1px -1px #0a0a0a, inset 1px 1px #fff, inset -2px -2px #808080, inset 2px 2px #dfdfdf; }
.ts-bevel .sunk { box-shadow: inset -1px -1px #fff, inset 1px 1px #808080, inset -2px -2px #dfdfdf, inset 2px 2px #0a0a0a; }
.ts-bevel .w { position: absolute; padding: 3px; }
.ts-bevel .ttl { height: 20px; display: flex; align-items: center; gap: 4px; padding: 0 3px 0 4px; color: #fff; font-weight: 700; background: linear-gradient(90deg, #000080, #1084d0); }
.ts-bevel .ttl.off { background: linear-gradient(90deg, #808080, #b5b5b5); color: #dcdcdc; }
.ts-bevel .ttl .b { margin-left: auto; display: flex; gap: 2px; } .ts-bevel .ttl .b i { width: 16px; height: 14px; display: grid; place-items: center; font: 700 10px/1 sans-serif; color: #000; font-style: normal; }
.ts-bevel .mbar { display: flex; gap: 14px; padding: 3px 6px; } .ts-bevel .mbar u { text-decoration: underline; }
.ts-bevel .tools { width: 56px; display: grid; grid-template-columns: 1fr 1fr; gap: 1px; padding: 3px; align-content: start; }
.ts-bevel .tools i { height: 24px; display: grid; place-items: center; font-style: normal; font-size: 13px; }
.ts-bevel .tools i.on { box-shadow: inset -1px -1px #fff, inset 1px 1px #808080, inset -2px -2px #dfdfdf, inset 2px 2px #0a0a0a; background: repeating-conic-gradient(#c0c0c0 0 25%, #fff 0 50%) 0 0/2px 2px; }
.ts-bevel .canvas { background: #fff; position: relative; overflow: hidden; }
.ts-bevel .pal { display: grid; grid-template-columns: 30px repeat(14, 16px); grid-template-rows: 14px 14px; gap: 1px; padding: 6px; }
.ts-bevel .pal i { box-shadow: inset -1px -1px #fff, inset 1px 1px #808080; } .ts-bevel .pal .cur { grid-row: 1 / 3; position: relative; }
.ts-bevel .tbar { position: absolute; left: 0; right: 0; bottom: 0; height: 30px; display: flex; align-items: center; gap: 4px; padding: 2px; border-top: 1px solid #fff; }
.ts-bevel .startb { height: 24px; display: flex; align-items: center; gap: 4px; padding: 0 6px; font-weight: 700; }
.ts-bevel .startb svg { width: 16px; height: 16px; }
.ts-bevel .tsk { height: 24px; width: 160px; display: flex; align-items: center; gap: 4px; padding: 0 6px; }
.ts-bevel .tsk.on { font-weight: 700; background: repeating-conic-gradient(#c0c0c0 0 25%, #fff 0 50%) 0 0/2px 2px; box-shadow: inset -1px -1px #fff, inset 1px 1px #0a0a0a, inset -2px -2px #dfdfdf, inset 2px 2px #808080; }
.ts-bevel .clock { margin-left: auto; height: 24px; padding: 0 10px; display: flex; align-items: center; gap: 6px; }
.ts-bevel .di { position: absolute; width: 76px; text-align: center; color: #fff; }
.ts-bevel .di svg { display: block; margin: 0 auto 4px; } .ts-bevel .di span { padding: 0 2px; } .ts-bevel .di.sel span { background: #000080; outline: 1px dotted #ff0; }
.ts-bevel .txt { font: 13px "Courier New", monospace; padding: 6px 8px; background: #fff; line-height: 1.45; white-space: pre-wrap; }
`,
    html: () => {
      // A small pixel painting: sky, sun, hills, a house, drawn as crisp rects.
      const r = rng(3);
      const px = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
      const paint = `<svg viewBox="0 0 120 80" width="100%" height="100%" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">
${px(0, 0, 120, 50, "#7fb6ff")}${px(0, 30, 120, 20, "#a8d0ff")}${range(14, (i) => px(Math.floor(r() * 118), Math.floor(r() * 26), 2, 1, "#fff"))}
${px(88, 8, 14, 14, "#ffde00")}${px(86, 11, 18, 8, "#ffde00")}${px(91, 6, 8, 18, "#ffde00")}${px(90, 10, 4, 4, "#fff27a")}
${px(14, 12, 18, 4, "#fff")}${px(10, 14, 28, 4, "#fff")}${px(48, 20, 14, 3, "#fff")}${px(45, 22, 22, 3, "#fff")}
${px(0, 50, 120, 30, "#3aa335")}${px(0, 46, 40, 6, "#3aa335")}${px(30, 44, 30, 8, "#2f8a2c")}${px(70, 48, 50, 6, "#2f8a2c")}
${px(52, 36, 24, 18, "#ff5a36")}${px(50, 32, 28, 6, "#a0241a")}${px(54, 28, 20, 6, "#a0241a")}${px(58, 24, 12, 6, "#a0241a")}${px(60, 44, 6, 10, "#5a3511")}${px(68, 40, 6, 6, "#bfe3ff")}${px(55, 40, 4, 4, "#bfe3ff")}
${px(20, 54, 2, 10, "#5a3511")}${px(15, 46, 12, 10, "#1d6e1a")}${px(17, 44, 8, 4, "#1d6e1a")}
${range(30, () => px(Math.floor(r() * 120), 56 + Math.floor(r() * 22), 1, 1, ["#ffef5a", "#fff", "#ff7ab8"][Math.floor(r() * 3)]))}
${px(96, 60, 10, 8, "#000")}${px(97, 61, 8, 6, "#ffde00")}</svg>`;
      const pc = (k) => {
        const icons = {
          pc: '<rect x="4" y="3" width="24" height="18" fill="#c0c0c0"/><rect x="6" y="5" width="20" height="14" fill="#000080"/><rect x="8" y="7" width="8" height="4" fill="#1084d0"/><rect x="10" y="21" width="12" height="3" fill="#808080"/><rect x="6" y="24" width="20" height="4" fill="#c0c0c0"/><rect x="6" y="27" width="20" height="1" fill="#808080"/>',
          fold: '<rect x="3" y="8" width="26" height="18" fill="#c8a400"/><rect x="3" y="6" width="10" height="4" fill="#c8a400"/><rect x="4" y="10" width="24" height="15" fill="#ffe06b"/><rect x="4" y="10" width="24" height="2" fill="#fff3b0"/>',
          bin: '<rect x="8" y="6" width="16" height="3" fill="#808080"/><rect x="9" y="9" width="14" height="18" fill="#c0c0c0"/><rect x="11" y="11" width="2" height="14" fill="#808080"/><rect x="15" y="11" width="2" height="14" fill="#808080"/><rect x="19" y="11" width="2" height="14" fill="#808080"/><rect x="13" y="4" width="6" height="2" fill="#808080"/>',
          doc: '<rect x="7" y="3" width="16" height="25" fill="#fff"/><rect x="7" y="3" width="16" height="25" fill="none" stroke="#000"/><rect x="10" y="8" width="10" height="1" fill="#000"/><rect x="10" y="11" width="10" height="1" fill="#000"/><rect x="10" y="14" width="8" height="1" fill="#000"/><rect x="10" y="17" width="10" height="1" fill="#000"/>',
        };
        return `<svg viewBox="0 0 32 32" width="40" height="40" shape-rendering="crispEdges" aria-hidden="true">${icons[k]}</svg>`;
      };
      const palette = ["#000", "#808080", "#800000", "#808000", "#008000", "#008080", "#000080", "#800080", "#808040", "#004040", "#0080ff", "#004080", "#8000ff", "#804000", "#fff", "#c0c0c0", "#f00", "#ff0", "#0f0", "#0ff", "#00f", "#f0f", "#ffff80", "#00ff80", "#80ffff", "#8080ff", "#ff0080", "#ff8040"];
      return `
<div class="dither"></div>
${[["pc", "My PC", 20, 18], ["fold", "Themes", 20, 104, 1], ["doc", "readme.txt", 20, 190], ["bin", "Bin", 20, 276]].map(([k, t, x, y, s]) => `<div class="di${s ? " sel" : ""}" style="left:${x}px;top:${y}px">${pc(k)}<span>${t}</span></div>`).join("")}
<div class="w bv" style="left:150px;top:40px;width:700px;height:520px"><div class="ttl">${pc("doc").replace('width="40" height="40"', 'width="16" height="16"')}untitled - Lens Paint<span class="b"><i class="bv">_</i><i class="bv">□</i><i class="bv" style="margin-left:2px">×</i></span></div>
<div class="mbar"><span><u>F</u>ile</span><span><u>E</u>dit</span><span><u>V</u>iew</span><span><u>I</u>mage</span><span><u>C</u>olours</span><span><u>H</u>elp</span></div>
<div style="display:flex;height:410px;gap:3px;padding:0 3px"><div class="tools bv">${["✎", "▭", "◯", "⌇", "A", "▦", "✂", "⬚", "◢", "∿", "⌖", "▣"].map((t, i) => `<i class="bv${i === 0 ? " on" : ""}">${t}</i>`).join("")}</div><div class="canvas sunk" style="flex:1;padding:2px"><div style="width:100%;height:100%">${paint}</div></div></div>
<div class="pal"><i class="cur sunk" style="background:#fff"><b style="position:absolute;left:4px;top:4px;width:14px;height:12px;background:#ff5a36;box-shadow:inset -1px -1px #fff, inset 1px 1px #808080"></b></i>${palette.map((c) => `<i style="background:${c}"></i>`).join("")}</div></div>
<div class="w bv" style="left:780px;top:330px;width:400px;height:250px"><div class="ttl off">readme.txt - Notepad<span class="b"><i class="bv">_</i><i class="bv">□</i><i class="bv" style="margin-left:2px">×</i></span></div>
<div class="mbar"><span><u>F</u>ile</span><span><u>E</u>dit</span><span><u>S</u>earch</span><span><u>H</u>elp</span></div>
<div class="txt sunk" style="height:186px;margin:0 3px">BEVEL 95.LENSTHEME
==================
Grey windows, navy titles,
teal desk. Corners: 0px.

To install: File &gt; Import.
Share it on a floppy if you
can still find one.</div></div>
<div class="tbar bv"><span class="startb bv">${lensMark("#000")}Lens</span><span class="tsk on">${pc("doc").replace('width="40" height="40"', 'width="16" height="16"')}Lens Paint</span><span class="tsk bv">${pc("doc").replace('width="40" height="40"', 'width="16" height="16"')}readme.txt</span><span class="clock sunk">🔈 4:20 PM</span></div>`;
    },
  },

  // 12 ── Retro: vaporwave ──────────────────────────────────────────────────────────────────────────
  {
    id: "vapor", name: "Vapor Sunset", family: "retro", style: "Vaporwave",
    blurb: "A striped sun sinking into a neon grid, chrome type, palm silhouettes and pastel windows. Always 1989, always golden hour.",
    pack: "look-vapor-sunset", dock: "split", font: "'Trebuchet MS', sans-serif",
    palette: ["#1a0b3d", "#ff71ce", "#01cdfe", "#b967ff", "#fffb96"],
    remix: { base: "#1A0B3D", accent: "#FF71CE", radius: 6, glass: 80, scheme: "dark" },
    specs: [["Grid", "scrolling neon"], ["Type", "chrome"], ["Corners", "6px"]],
    css: `
.ts-vapor { background: #1a0b3d; font-family: "Trebuchet MS", "Segoe UI", sans-serif; color: #fff; }
.ts-vapor .sky { position: absolute; inset: 0 0 42%; background: linear-gradient(180deg, #120634 0%, #3b0f6b 40%, #b0249b 75%, #ff71ce 100%); }
.ts-vapor .sun { position: absolute; left: 50%; top: 120px; width: 380px; height: 380px; margin-left: -190px; border-radius: 50%; background: linear-gradient(180deg, #fffb96 0%, #ffb86b 40%, #ff4fa8 75%); -webkit-mask: linear-gradient(180deg, #000 52%, transparent 52% 56%, #000 56% 63%, transparent 63% 68%, #000 68% 74%, transparent 74% 80%, #000 80% 85%, transparent 85% 91%, #000 91%); mask: linear-gradient(180deg, #000 52%, transparent 52% 56%, #000 56% 63%, transparent 63% 68%, #000 68% 74%, transparent 74% 80%, #000 80% 85%, transparent 85% 91%, #000 91%); filter: drop-shadow(0 0 40px #ff4fa8); }
.ts-vapor .floor { position: absolute; left: -50%; right: -50%; bottom: 0; height: 42%; background: linear-gradient(180deg, #2a0a55, #0d0221); overflow: hidden; perspective: 280px; }
.ts-vapor .gridp { position: absolute; left: 0; right: 0; top: 0; height: 200%; transform: rotateX(62deg); transform-origin: top; background-image: linear-gradient(#ff71ce 2px, transparent 2px), linear-gradient(90deg, #01cdfe 2px, transparent 2px); background-size: 60px 60px; animation: ts-grid 1.6s linear infinite; opacity: .85; filter: drop-shadow(0 0 4px #ff71ce); }
.ts-vapor .horizon { position: absolute; left: 0; right: 0; top: 58%; height: 3px; background: #ff71ce; box-shadow: 0 0 20px 4px #ff71ce; }
.ts-vapor .chrome { position: absolute; left: 0; right: 0; top: 46px; text-align: center; font: italic 900 92px/1 "Arial Black", "Trebuchet MS", sans-serif; letter-spacing: .12em; background: linear-gradient(180deg, #e8f7ff 0%, #8fd3ff 45%, #1b1b4a 50%, #ff9ee6 70%, #fff 100%); -webkit-background-clip: text; background-clip: text; color: transparent; -webkit-text-stroke: 1px rgb(255 255 255 / .6); filter: drop-shadow(0 4px 0 #b967ff) drop-shadow(0 0 18px rgb(1 205 254 / .6)); }
.ts-vapor .jp { position: absolute; right: 60px; top: 160px; writing-mode: vertical-rl; font-size: 28px; letter-spacing: .3em; color: #01cdfe; text-shadow: 0 0 12px #01cdfe; }
.ts-vapor .vw { position: absolute; border-radius: 6px; background: rgb(255 255 255 / .92); color: #3b0f6b; box-shadow: 6px 6px 0 #01cdfe, 0 20px 40px rgb(0 0 0 / .4); overflow: hidden; }
.ts-vapor .vt { height: 26px; display: flex; align-items: center; padding: 0 10px; gap: 6px; font-weight: 700; font-size: 13px; color: #fff; background: linear-gradient(90deg, #ff71ce, #b967ff, #01cdfe); }
.ts-vapor .vt .b { margin-left: auto; display: flex; gap: 4px; } .ts-vapor .vt .b i { width: 14px; height: 14px; border-radius: 3px; background: rgb(255 255 255 / .85); }
.ts-vapor .wave { display: flex; align-items: center; gap: 3px; height: 70px; } .ts-vapor .wave i { flex: 1; height: calc(var(--h) * 1%); border-radius: 2px; background: linear-gradient(#ff71ce, #01cdfe); animation: ts-eq calc(var(--s) * 1s) ease-in-out infinite alternate; }
.ts-vapor .cass { width: 200px; height: 120px; margin: 0 auto; border-radius: 10px; background: linear-gradient(180deg, #2a2a3a, #15151f); position: relative; box-shadow: inset 0 0 0 3px #b967ff; }
.ts-vapor .cass::before { content: ""; position: absolute; left: 18px; right: 18px; top: 14px; height: 30px; border-radius: 4px; background: linear-gradient(90deg, #ff71ce, #fffb96, #01cdfe); }
.ts-vapor .reel { position: absolute; top: 58px; width: 40px; height: 40px; border-radius: 50%; border: 6px dashed #e8e8f0; animation: ts-rot 3s linear infinite; }
.ts-vapor .bust { position: absolute; left: 70px; bottom: 120px; }
.ts-vapor .vbar { position: absolute; left: 0; right: 0; bottom: 0; height: 40px; display: flex; align-items: center; gap: 8px; padding: 0 12px; background: rgb(18 6 52 / .85); border-top: 2px solid #ff71ce; box-shadow: 0 -4px 20px rgb(255 113 206 / .4); font-size: 13px; }
.ts-vapor .vbar span { padding: 4px 12px; border-radius: 4px; border: 1px solid rgb(1 205 254 / .6); color: #01cdfe; } .ts-vapor .vbar span.on { background: #ff71ce; color: #1a0b3d; border-color: #ff71ce; font-weight: 700; }
.ts-vapor .vbar .r { margin-left: auto; border: 0; color: #fffb96; }
`,
    html: () => `
<div class="sky"></div><svg style="position:absolute;inset:0 0 42%" viewBox="0 0 1280 464" preserveAspectRatio="none" aria-hidden="true"><g fill="#fff">${stars(23, 80, 1280, 260, 1.2)}</g></svg>
<div class="sun"></div>
<svg style="position:absolute;left:0;right:0;top:300px" viewBox="0 0 1280 170" aria-hidden="true"><path d="M0 170 L140 70 L240 130 L380 30 L520 150 L600 110 L640 170Z M640 170 L720 100 L820 150 L940 40 L1060 130 L1160 80 L1280 170Z" fill="#1a0b3d" stroke="#01cdfe" stroke-width="2"/><g stroke="#01cdfe" stroke-opacity=".45" fill="none"><path d="M140 70 L200 170M380 30 L330 170M380 30 L450 170M940 40 L880 170M940 40 L1010 170M1160 80 L1120 170"/></g></svg>
<div class="floor"><div class="gridp"></div></div><div class="horizon"></div>
<svg style="position:absolute;left:0;bottom:40px" width="260" height="420" viewBox="0 0 260 420" aria-hidden="true"><g fill="#0d0221"><path d="M120 420 C 124 300, 132 200, 150 110 L158 112 C 144 200, 138 300, 136 420Z"/><path d="M152 112 C 110 80, 60 90, 20 120 C 70 100, 110 104, 150 118Z M152 112 C 190 70, 230 70, 260 90 C 220 84, 190 96, 156 120Z M152 112 C 140 60, 110 30, 70 20 C 110 44, 134 76, 148 116Z M152 112 C 180 60, 214 40, 250 40 C 214 56, 186 80, 158 118Z M150 114 C 120 120, 80 150, 60 190 C 96 156, 124 136, 152 122Z"/></g></svg>
<svg style="position:absolute;right:120px;bottom:40px" width="200" height="340" viewBox="0 0 260 420" aria-hidden="true"><g fill="#0d0221"><path d="M120 420 C 124 300, 132 200, 150 110 L158 112 C 144 200, 138 300, 136 420Z"/><path d="M152 112 C 110 80, 60 90, 20 120 C 70 100, 110 104, 150 118Z M152 112 C 190 70, 230 70, 260 90 C 220 84, 190 96, 156 120Z M152 112 C 140 60, 110 30, 70 20 C 110 44, 134 76, 148 116Z M152 112 C 180 60, 214 40, 250 40 C 214 56, 186 80, 158 118Z"/></g></svg>
<div class="chrome">ＬＥＮＳ ９９</div><div class="jp">夢の机</div>
<div class="vw" style="left:150px;top:470px;width:400px;height:220px"><div class="vt">♫ city_lights.wav<span class="b"><i></i><i></i></span></div><div style="padding:16px 18px"><b>Neon Boulevard</b> <span style="opacity:.6">· side A</span><div class="wave">${range(34, (i) => `<i style="--h:${25 + ((i * 41) % 70)};--s:${0.4 + ((i * 7) % 6) / 10}"></i>`)}</div><div style="display:flex;justify-content:space-between;font-size:12px;opacity:.7"><span>1:42</span><span>⏮ ⏸ ⏭</span><span>4:20</span></div></div></div>
<div class="vw" style="left:750px;top:440px;width:330px;height:250px"><div class="vt">tape_deck.exe<span class="b"><i></i><i></i></span></div><div style="padding:20px"><div class="cass"><i class="reel" style="left:34px"></i><i class="reel" style="right:34px"></i></div><p style="text-align:center;margin:14px 0 0;font-weight:700;letter-spacing:.2em;font-size:12px">ＡＥＳＴＨＥＴＩＣ ＭＩＸ</p></div></div>
<div class="vbar"><span class="on">✦ LENS</span><span>city_lights.wav</span><span>tape_deck.exe</span><span class="r">☀ 16:20 · 1989</span></div>
`,
  },

  // 13 ── Retro: pixel quest ───────────────────────────────────────────────────────────────────────────
  {
    id: "pixel-quest", name: "Pixel Quest", family: "retro", style: "Pixel art",
    blurb: "A desktop drawn one fat pixel at a time: a castle on the hill, RPG dialogue boxes and a hotbar for your apps. Press start.",
    pack: "look-pixel-quest", dock: "split", font: "pixel",
    palette: ["#1b1f3a", "#3a4ba8", "#f0cf52", "#57c84d", "#ffffff"],
    remix: { base: "#161A33", accent: "#F0CF52", radius: 0, glass: 100, scheme: "dark" },
    specs: [["Pixels", "4px grid"], ["Boxes", "RPG frames"], ["Corners", "square"]],
    css: `
.ts-pixel { background: #1b1f3a; color: #fff; image-rendering: pixelated; }
.ts-pixel svg.px { display: block; }
.ts-pixel .box { position: absolute; background: #1b1f6a; border: 4px solid #fff; box-shadow: 0 0 0 4px #1b1f3a, 0 0 0 8px #8c96ff, 8px 8px 0 8px rgb(0 0 0 / .35); padding: 18px 20px; }
.ts-pixel .menu-row { display: flex; align-items: center; gap: 12px; margin: 12px 0; }
.ts-pixel .arrow { animation: ts-nudge .6s steps(2) infinite; }
.ts-pixel .hp { display: flex; gap: 3px; } .ts-pixel .hp i { width: 14px; height: 16px; background: #57c84d; box-shadow: inset 0 -4px 0 #2f8a2c; } .ts-pixel .hp i.off { background: #3a3f6a; box-shadow: none; }
.ts-pixel .hot { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); display: flex; gap: 8px; padding: 8px; background: #1b1f3a; border: 4px solid #fff; box-shadow: 0 0 0 4px #000; }
.ts-pixel .slot { width: 56px; height: 56px; background: #3a4ba8; border: 4px solid #8c96ff; display: grid; place-items: center; position: relative; }
.ts-pixel .slot.on { border-color: #f0cf52; background: #5a6bd8; } .ts-pixel .slot b { position: absolute; left: 3px; top: 1px; }
.ts-pixel .coin { animation: ts-spinY 1s steps(4) infinite; }
.ts-pixel .cloud { animation: ts-pan 40s linear infinite; }
.ts-pixel .twinkle { animation: ts-blink 1.4s steps(1) infinite; }
`,
    html: () => {
      const P = 8; // one art pixel = 8 canvas px
      const r = rng(77);
      const rect = (x, y, w, h, c) => `<rect x="${x * P}" y="${y * P}" width="${w * P}" height="${h * P}" fill="${c}"/>`;
      // Banded sky (dithered between bands).
      const bands = ["#1b1f6a", "#24308a", "#3048a8", "#4767c8", "#6a8ee0", "#9ab8f0", "#f2c48a", "#f59a6a"];
      let sky = "";
      bands.forEach((c, i) => { sky += rect(0, i * 7, 160, 7, c); if (i) for (let x = 0; x < 160; x += 2) sky += rect(x + (i % 2), i * 7, 1, 1, bands[i - 1]); });
      const starsPx = range(40, () => rect(Math.floor(r() * 160), Math.floor(r() * 24), 1, 1, "#fff"));
      const cloud = (x, y) => `<g class="cloud">${rect(x, y, 14, 3, "#fff")}${rect(x + 3, y - 2, 7, 2, "#fff")}${rect(x + 2, y + 3, 12, 1, "#d6e2ff")}</g>`;
      // Far mountains, near hills (stepped).
      let mts = "";
      const ridge = (base, amp, col, seed) => { const rr = rng(seed); let h = base, s = ""; for (let x = 0; x < 160; x++) { h += Math.round((rr() - 0.5) * amp); h = Math.max(base - 14, Math.min(base + 4, h)); s += rect(x, h, 1, 100 - h, col); } return s; };
      mts += ridge(54, 3, "#5a5ab0", 4) + ridge(64, 2, "#3a8a3a", 8) + ridge(74, 1, "#2a6a2a", 12);
      // Castle.
      const cx = 100, cy = 44;
      const castle = rect(cx, cy, 24, 18, "#c8c8d8") + rect(cx - 4, cy - 6, 8, 24, "#b0b0c4") + rect(cx + 20, cy - 6, 8, 24, "#b0b0c4") + range(4, (i) => rect(cx - 4 + i * 2, cy - 8, 1, 2, "#b0b0c4")) + range(4, (i) => rect(cx + 20 + i * 2, cy - 8, 1, 2, "#b0b0c4")) + rect(cx + 9, cy + 8, 6, 10, "#3a2a1a") + rect(cx - 2, cy, 2, 3, "#f0cf52") + rect(cx + 23, cy, 2, 3, "#f0cf52") + rect(cx + 4, cy + 3, 2, 3, "#f0cf52") + rect(cx + 18, cy + 3, 2, 3, "#f0cf52") + rect(cx + 23, cy - 14, 1, 8, "#888") + rect(cx + 24, cy - 14, 5, 3, "#e8455b");
      const tree = (x, y) => rect(x + 2, y + 5, 2, 4, "#5a3511") + rect(x, y, 6, 5, "#1d6e1a") + rect(x + 1, y - 2, 4, 2, "#1d6e1a") + rect(x + 1, y + 1, 1, 1, "#57c84d");
      const trees = [10, 18, 30, 142, 150].map((x, i) => tree(x, 68 + (i % 2) * 2)).join("");
      const flowers = range(30, () => rect(Math.floor(r() * 160), 80 + Math.floor(r() * 18), 1, 1, ["#ffef5a", "#ff7ab8", "#fff"][Math.floor(r() * 3)]));
      const art = `<svg style="position:absolute;inset:0" viewBox="0 0 1280 800" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">${sky}<g class="twinkle">${starsPx}</g>${rect(130, 8, 8, 8, "#fff6c8")}${rect(129, 9, 10, 6, "#fff6c8")}${rect(131, 7, 6, 10, "#fff6c8")}${rect(132, 9, 2, 2, "#e8d89a")}${cloud(12, 14)}${cloud(70, 24)}${mts}${castle}${trees}${flowers}</svg>`;
      const slot = (n, glyph, col, on) => `<span class="slot${on ? " on" : ""}"><b>${pixText(String(n), 2, "#fff")}</b>${glyph(col)}</span>`;
      const g = {
        sword: (c) => `<svg viewBox="0 0 8 8" width="32" height="32" shape-rendering="crispEdges"><path d="M6 0h2v2h-1v1h-1v1h-1v1h-1v-1h-1v-1h1v-1h1v-1h1z" fill="${c}"/><path d="M1 5h1v1h1v1h-1v1h-2v-1h1z" fill="#a0522d"/></svg>`,
        heart: (c) => `<svg viewBox="0 0 8 8" width="32" height="32" shape-rendering="crispEdges"><path d="M1 1h2v1h2v-1h2v1h1v3h-1v1h-1v1h-1v1h-2v-1h-1v-1h-1v-1h-1v-3h1z" fill="${c}"/></svg>`,
        note: (c) => `<svg viewBox="0 0 8 8" width="32" height="32" shape-rendering="crispEdges"><path d="M3 0h5v6h-1v1h-2v-1h1v-1h1v-3h-3v4h-1v1h-2v-1h1v-1h1z" fill="${c}"/></svg>`,
        map: (c) => `<svg viewBox="0 0 8 8" width="32" height="32" shape-rendering="crispEdges"><path d="M0 1h8v6h-8z" fill="${c}"/><path d="M2 2h1v1h1v1h1v1h1v1h-1v-1h-1v-1h-1v-1h-1z" fill="#e8455b"/></svg>`,
        gem: (c) => `<svg viewBox="0 0 8 8" width="32" height="32" shape-rendering="crispEdges"><path d="M2 1h4v1h1v1h1v1h-1v1h-1v1h-1v1h-2v-1h-1v-1h-1v-1h-1v-1h1v-1h1z" fill="${c}"/><path d="M3 2h1v1h-1z" fill="#fff"/></svg>`,
        gear: (c) => `<svg viewBox="0 0 8 8" width="32" height="32" shape-rendering="crispEdges"><path d="M3 0h2v1h1v1h1v1h1v2h-1v1h-1v1h-1v1h-2v-1h-1v-1h-1v-1h-1v-2h1v-1h1v-1h1zM3 3v2h2v-2z" fill="${c}"/></svg>`,
      };
      return `${art}
<div class="box" style="left:56px;top:56px;width:380px">${pixText("LENS QUEST", 5, "#f0cf52")}<div style="height:10px"></div>
${[["THEMES", 1], ["FILES", 0], ["MUSIC", 0], ["SAVE LOOK", 0]].map(([t, on]) => `<div class="menu-row">${on ? `<span class="arrow">${pixText(">", 4, "#f0cf52")}</span>` : `<span style="width:20px"></span>`}${pixText(t, 4, on ? "#fff" : "#a8b0ff")}</div>`).join("")}</div>
<div class="box" style="left:56px;top:430px;width:300px">${pixText("CPU", 3, "#fff")}<div class="hp" style="margin:6px 0 12px">${range(10, (i) => `<i class="${i > 6 ? "off" : ""}"></i>`)}</div>${pixText("MEM", 3, "#fff")}<div class="hp" style="margin-top:6px">${range(10, (i) => `<i class="${i > 3 ? "off" : ""}" style="${i <= 3 ? "background:#8c96ff;box-shadow:inset 0 -4px 0 #4a56c8" : ""}"></i>`)}</div></div>
<div class="box" style="right:56px;top:56px;display:flex;gap:12px;align-items:center"><span class="coin">${g.gem("#f0cf52")}</span>${pixText("X 1280", 4, "#fff")}</div>
<div class="box" style="left:420px;top:560px;width:560px;padding:16px 20px">${pixText("A NEW THEME WAS FOUND!", 3, "#fff")}<div style="height:10px"></div>${pixText("PIXEL QUEST.LENSTHEME", 3, "#f0cf52")}<div style="height:10px"></div>${pixText("> EQUIP    SHARE", 3, "#a8b0ff")}</div>
<div class="hot">${[["sword", "#d6e2ff", 1], ["heart", "#e8455b"], ["note", "#f0cf52"], ["map", "#e8d0a0"], ["gem", "#57c8ff"], ["gear", "#c8c8d8"]].map(([k, c, on], i) => slot(i + 1, g[k], c, on)).join("")}</div>
`;
    },
  },

  // 14 ── Art: woodblock print ───────────────────────────────────────────────────────────────────────
  {
    id: "ukiyo", name: "Ink Wave", family: "art", style: "Woodblock print",
    blurb: "Washi paper, a great curling wave in Prussian blue, a red seal and windows framed like prints. A desk that feels carved.",
    pack: "look-ink-wave", dock: "minimal", font: "Georgia, serif",
    palette: ["#efe3c8", "#1f3a5f", "#3d6a8f", "#c0392b", "#2b2118"],
    remix: { base: "#1F1F28", accent: "#E46876", radius: 4, glass: 96, scheme: "dark" },
    specs: [["Paper", "washi grain"], ["Ink", "Prussian blue"], ["Corners", "4px"]],
    css: `
.ts-ukiyo { background: #efe3c8; font-family: Georgia, "Times New Roman", serif; color: #2b2118; }
.ts-ukiyo .pw { position: absolute; background: #f7eedb; border: 2px solid #2b2118; box-shadow: 6px 6px 0 rgb(43 33 24 / .18); }
.ts-ukiyo .pt { display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 12px; border-bottom: 2px solid #2b2118; background: #1f3a5f; color: #efe3c8; font-size: 14px; letter-spacing: .08em; }
.ts-ukiyo .pt .dots { margin-left: auto; display: flex; gap: 6px; } .ts-ukiyo .pt .dots i { width: 11px; height: 11px; border-radius: 50%; border: 1.5px solid #efe3c8; } .ts-ukiyo .pt .dots i:last-child { background: #c0392b; border-color: #c0392b; }
.ts-ukiyo .haiku { padding: 26px 30px; font-size: 22px; line-height: 1.7; font-style: italic; }
.ts-ukiyo .haiku small { display: block; margin-top: 14px; font-size: 13px; font-style: normal; letter-spacing: .2em; color: #7a6a52; }
.ts-ukiyo .seal { position: absolute; width: 74px; height: 74px; border-radius: 6px; background: #c0392b; color: #f7eedb; display: grid; place-items: center; font: 700 40px "Noto Serif CJK JP", "Yu Mincho", serif; box-shadow: inset 0 0 0 4px #c0392b, inset 0 0 0 6px #f7eedb; transform: rotate(-3deg); }
.ts-ukiyo .vert { position: absolute; writing-mode: vertical-rl; font: 600 30px "Noto Serif CJK JP", "Yu Mincho", serif; letter-spacing: .4em; color: #2b2118; }
.ts-ukiyo .dock { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); display: flex; gap: 14px; padding: 10px 16px; background: #6b4a2b; border: 2px solid #2b2118; box-shadow: 4px 4px 0 rgb(43 33 24 / .25); background-image: repeating-linear-gradient(90deg, rgb(0 0 0 / .08) 0 2px, transparent 2px 9px); }
.ts-ukiyo .dock i { width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; color: #efe3c8; background: #1f3a5f; border: 2px solid #efe3c8; } .ts-ukiyo .dock i:nth-child(3) { background: #c0392b; } .ts-ukiyo .dock svg { width: 22px; height: 22px; }
.ts-ukiyo .foam { animation: ts-bob 5s ease-in-out infinite alternate; transform-origin: center; }
.ts-ukiyo .list div { display: flex; justify-content: space-between; padding: 10px 16px; border-bottom: 1px dashed #b8a888; font-size: 15px; }
.ts-ukiyo .list div span:last-child { color: #7a6a52; font-size: 13px; }
`,
    html: () => {
      // Claw-like foam curls along the crest.
      const curls = range(12, (i) => { const x = 360 + i * 34 + (i % 2) * 6, y = 150 + Math.abs(5.5 - i) * 18; return `<path d="M${x} ${y} q 10 -18 22 -4 q -10 -2 -12 8 q 8 -6 14 2" fill="none" stroke="#f7eedb" stroke-width="5" stroke-linecap="round"/>`; });
      return `
<svg style="position:absolute;inset:0" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><filter id="uk-p"><feTurbulence type="fractalNoise" baseFrequency=".04 .9" numOctaves="2"/><feColorMatrix values="0 0 0 0 .55  0 0 0 0 .45  0 0 0 0 .3  0 0 0 .22 0"/></filter>
<pattern id="uk-l" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)"><path d="M0 7 q 3.5 -5 7 0 t 7 0" fill="none" stroke="#f7eedb" stroke-opacity=".55" stroke-width="1.4"/></pattern></defs>
<rect width="1280" height="800" fill="#efe3c8"/><rect width="1280" height="800" filter="url(#uk-p)"/>
<circle cx="1010" cy="170" r="84" fill="#d9573f" opacity=".92"/>
<path d="M780 560 L860 470 L900 500 L940 440 L1000 520 L1060 470 L1140 560Z" fill="#3d6a8f" opacity=".5"/><path d="M915 452 L940 440 L962 470 L948 466 L938 476Z" fill="#f7eedb"/>
<path d="M0 800 V560 C 120 520, 220 600, 300 520 C 360 300, 500 120, 640 130 C 760 140, 800 260, 720 300 C 680 320, 640 290, 660 260 C 600 280, 600 360, 680 380 C 820 420, 900 560, 1280 600 V800Z" fill="#1f3a5f"/>
<path d="M0 800 V560 C 120 520, 220 600, 300 520 C 360 300, 500 120, 640 130 C 760 140, 800 260, 720 300 C 680 320, 640 290, 660 260 C 600 280, 600 360, 680 380 C 820 420, 900 560, 1280 600 V800Z" fill="url(#uk-l)"/>
<path d="M0 800 V640 C 160 600, 260 680, 420 620 C 540 560, 620 520, 760 560 C 900 600, 1040 660, 1280 650 V800Z" fill="#3d6a8f"/>
<path d="M0 800 V700 C 200 660, 400 740, 640 700 S 1100 690, 1280 710 V800Z" fill="#26476b"/>
<path d="M300 520 C 360 300, 500 120, 640 130 C 760 140, 800 260, 720 300" fill="none" stroke="#f7eedb" stroke-width="10" stroke-linecap="round"/>
<g class="foam">${curls}</g>
<g fill="#f7eedb">${(() => { const r = rng(41); return range(40, () => `<circle cx="${(560 + r() * 260).toFixed(0)}" cy="${(120 + r() * 120).toFixed(0)}" r="${(2 + r() * 4).toFixed(1)}"/>`); })()}</g>
<g stroke="#f7eedb" stroke-width="3" fill="none" opacity=".8">${range(6, (i) => `<path d="M${80 + i * 170} ${660 + (i % 2) * 20} q 20 -16 40 0 q 20 16 40 0"/>`)}</g>
</svg>
<div class="vert" style="right:56px;top:300px">波 の 机</div>
<div class="seal" style="right:150px;top:300px">鏡</div>
<div class="pw" style="left:70px;top:60px;width:430px;height:250px"><div class="pt">一 &nbsp;Haiku<span class="dots"><i></i><i></i><i></i></span></div><div class="haiku">glass on the water,<br>a quiet dock of small boats,<br>my desk holds the sea<small>INK WAVE · SEASON OF FROST</small></div></div>
<div class="pw" style="left:860px;top:400px;width:340px;height:230px"><div class="pt">二 &nbsp;Prints<span class="dots"><i></i><i></i><i></i></span></div><div class="list">${[["Ink Wave", "applied"], ["Red Sun", "1 KB"], ["Pine Snow", "1 KB"], ["Night Ferry", "1 KB"]].map(([a, b]) => `<div><span>${a}</span><span>${b}</span></div>`).join("")}</div></div>
<div class="dock">${["folder", "globe", "music", "image", "doc"].map((i) => `<i>${ic(i)}</i>`).join("")}</div>
`;
    },
  },

  // 15 ── Art: risograph ────────────────────────────────────────────────────────────────────────────────
  {
    id: "riso", name: "Riso Bloom", family: "art", style: "Risograph print",
    blurb: "Fluorescent pink and blue overprinted on cream, halftone flowers, off-register type and sticker windows with hard shadows.",
    pack: "look-riso-bloom", dock: "islands", font: "'Arial Black', sans-serif",
    palette: ["#f4ecdc", "#ff48b0", "#0078bf", "#ffe800", "#1a1a1a"],
    remix: { base: "#F4ECDC", accent: "#E8338F", radius: 12, glass: 100, scheme: "light" },
    specs: [["Ink", "overprint pink + blue"], ["Shadows", "hard offset"], ["Corners", "12px"]],
    css: `
.ts-riso { background: #f4ecdc; font-family: "Segoe UI", system-ui, sans-serif; color: #1a1a1a; }
.ts-riso .ink { position: absolute; inset: 0; mix-blend-mode: multiply; }
.ts-riso .word { position: absolute; left: 40px; top: 24px; font: 900 200px/0.85 "Arial Black", "Helvetica Neue", sans-serif; letter-spacing: -.04em; mix-blend-mode: multiply; }
.ts-riso .st { position: absolute; border-radius: 14px; background: #fffaf0; border: 3px solid #1a1a1a; box-shadow: 8px 8px 0 #1a1a1a; overflow: hidden; }
.ts-riso .sth { height: 38px; display: flex; align-items: center; gap: 8px; padding: 0 14px; border-bottom: 3px solid #1a1a1a; font: 900 14px "Arial Black", sans-serif; letter-spacing: .02em; background: #ffe800; }
.ts-riso .sth i { width: 14px; height: 14px; border-radius: 50%; border: 3px solid #1a1a1a; } .ts-riso .sth i:first-child { background: #ff48b0; } .ts-riso .sth i:nth-child(2) { background: #0078bf; }
.ts-riso .sth span { margin-left: auto; }
.ts-riso .tag { display: inline-block; padding: 4px 12px; border-radius: 99px; border: 2.5px solid #1a1a1a; font: 800 12px "Arial Black", sans-serif; margin: 0 6px 6px 0; }
.ts-riso .rdock { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); display: flex; gap: 12px; }
.ts-riso .rdock i { width: 58px; height: 58px; border-radius: 16px; display: grid; place-items: center; border: 3px solid #1a1a1a; box-shadow: 4px 4px 0 #1a1a1a; background: var(--c); } .ts-riso .rdock svg { width: 26px; height: 26px; }
.ts-riso .rdock i:nth-child(3) { transform: translateY(-8px) rotate(-6deg); box-shadow: 6px 8px 0 #1a1a1a; }
.ts-riso .spin { animation: ts-rot 30s linear infinite; transform-origin: center; transform-box: fill-box; }
`,
    html: () => {
      // Halftone flowers: petals made of dots that shrink toward the edge.
      const flower = (cx, cy, R, col, id, rot = 0) => {
        let s = `<g class="spin" style="animation-duration:${40 + R / 4}s"><g transform="rotate(${rot} ${cx} ${cy})">`;
        for (let p = 0; p < 6; p++) {
          const a = (p / 6) * Math.PI * 2;
          for (let y = -R; y <= R; y += 11) for (let x = -R * 0.45; x <= R * 0.45; x += 11) {
            const d = Math.hypot(x / (R * 0.45), y / R); if (d > 1) continue;
            const px = cx + Math.cos(a) * (R + y) - Math.sin(a) * x, py = cy + Math.sin(a) * (R + y) + Math.cos(a) * x;
            s += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${(5.2 * (1 - d * 0.75)).toFixed(1)}" fill="${col}"/>`;
          }
        }
        return s + `</g></g>`;
      };
      const dotsField = (x0, y0, w, h, col, step = 12) => { let s = ""; for (let y = y0; y < y0 + h; y += step) for (let x = x0; x < x0 + w; x += step) { const t = (x - x0) / w; s += `<circle cx="${x}" cy="${y}" r="${(0.6 + t * 4.4).toFixed(2)}" fill="${col}"/>`; } return s; };
      return `
<svg class="ink" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
${dotsField(640, 0, 640, 300, "#0078bf", 16)}
<circle cx="980" cy="520" r="220" fill="#ff48b0" opacity=".85"/><circle cx="1000" cy="510" r="220" fill="none" stroke="#0078bf" stroke-width="3" opacity=".7"/>
${flower(960, 520, 120, "#0078bf", "a", 10)}${flower(300, 590, 90, "#ff48b0", "b", 0)}${flower(1180, 180, 70, "#ff48b0", "c", 20)}
<circle cx="300" cy="590" r="30" fill="#ffe800"/><circle cx="960" cy="520" r="40" fill="#ffe800"/>
<path d="M0 720 C 200 660, 420 760, 640 700 S 1000 660, 1280 720 V800 H0Z" fill="#0078bf" opacity=".8"/>
<path d="M0 740 C 220 690, 440 780, 660 720 S 1020 690, 1280 750 V800 H0Z" fill="#ff48b0" opacity=".7"/>
</svg>
<div class="word" style="color:#0078bf">BLOOM</div><div class="word" style="color:#ff48b0;transform:translate(9px,6px);opacity:.9">BLOOM</div>
${grain("rb-gr", 1.1, 0.35, "multiply")}
<div class="st" style="left:480px;top:250px;width:380px;height:220px;transform:rotate(-2deg)"><div class="sth"><i></i><i></i>NOW PRINTING<span>♫</span></div>
<div style="padding:16px 18px;display:flex;gap:16px"><div style="width:110px;height:110px;border-radius:10px;border:3px solid #1a1a1a;background:radial-gradient(circle,#ff48b0 2.5px,transparent 3px) 0 0/10px 10px,#0078bf"></div><div><b style="font:900 20px 'Arial Black',sans-serif">Spring Press</b><br><span>The Two Inks</span><br><br><span class="tag" style="background:#ff48b0">▶ PLAY</span><span class="tag">SAVE</span></div></div></div>
<div class="st" style="left:80px;top:300px;width:330px;height:180px;transform:rotate(1.5deg)"><div class="sth" style="background:#ff48b0;color:#fffaf0"><i style="background:#ffe800"></i><i></i>NOTES<span>✎</span></div>
<div style="padding:14px 18px;font-size:15px;line-height:1.6"><b>Print run</b> · Friday<br>Pink over blue, 2 passes.<br><span class="tag" style="background:#ffe800">#riso</span><span class="tag" style="background:#9fd3ff">#zine</span></div></div>
<div class="rdock">${[["folder", "#ffe800"], ["globe", "#9fd3ff"], ["music", "#ff48b0"], ["image", "#fffaf0"], ["heart", "#0078bf"]].map(([i, c]) => `<i style="--c:${c}">${ic(i, 2.4)}</i>`).join("")}</div>
`;
    },
  },

  // 16 ── Art: brutal noir, heavy graphics ─────────────────────────────────────────────────────────
  {
    id: "noir", name: "Night Signal", family: "art", style: "Graphic noir",
    blurb: "Signal yellow on black, giant condensed type, hazard stripes, a rain-soaked skyline and panels with cut corners. Loud and sharp.",
    pack: "look-night-signal", dock: "taskbar", font: "Impact, 'Arial Narrow', sans-serif",
    palette: ["#0a0a0a", "#1a1a1a", "#fcee0a", "#ff2a6d", "#05d9e8"],
    remix: { base: "#0A0A0A", accent: "#FCEE0A", radius: 0, glass: 100, scheme: "dark" },
    specs: [["Corners", "cut, 0px"], ["Type", "condensed, huge"], ["Accent", "signal yellow"]],
    css: `
.ts-noir { background: #0a0a0a; color: #fcee0a; font-family: "Bahnschrift", "Arial Narrow", "Segoe UI", sans-serif; }
.ts-noir .huge { position: absolute; left: 30px; top: -10px; font: 900 250px/0.84 Impact, "Arial Narrow Bold", "Bahnschrift", sans-serif; letter-spacing: -.02em; color: transparent; -webkit-text-stroke: 2px rgb(252 238 10 / .35); text-transform: uppercase; }
.ts-noir .huge.fill { color: #fcee0a; -webkit-text-stroke: 0; clip-path: inset(0 0 62% 0); animation: ts-glitch 3.2s steps(1) infinite; }
.ts-noir .haz { position: absolute; left: 0; right: 0; height: 26px; background: repeating-linear-gradient(-45deg, #fcee0a 0 18px, #0a0a0a 18px 36px); }
.ts-noir .panel { position: absolute; background: rgb(10 10 10 / .88); border: 2px solid #fcee0a; clip-path: polygon(0 0, calc(100% - 26px) 0, 100% 26px, 100% 100%, 26px 100%, 0 calc(100% - 26px)); padding: 16px 20px; }
.ts-noir .lbl { font: 700 12px ui-monospace, monospace; letter-spacing: .2em; color: #05d9e8; }
.ts-noir .big { font: 900 54px/1 Impact, "Arial Narrow", sans-serif; color: #fff; letter-spacing: .01em; }
.ts-noir .pink { color: #ff2a6d; }
.ts-noir .meter { height: 10px; margin: 6px 0 12px; background: repeating-linear-gradient(90deg, #fcee0a 0 6px, transparent 6px 9px); clip-path: inset(0 calc(100% - var(--v)) 0 0); }
.ts-noir .rain i { position: absolute; top: -40px; width: 1px; height: 60px; background: linear-gradient(transparent, rgb(5 217 232 / .7)); animation: ts-fall calc(var(--s) * 1s) linear infinite; animation-delay: calc(var(--d) * -1s); }
.ts-noir .barc { display: flex; gap: 2px; height: 46px; align-items: stretch; } .ts-noir .barc i { background: #fcee0a; }
.ts-noir .tb { position: absolute; left: 0; right: 0; bottom: 0; height: 44px; display: flex; align-items: center; background: #fcee0a; color: #0a0a0a; font: 900 15px Impact, "Arial Narrow", sans-serif; letter-spacing: .08em; }
.ts-noir .tb span { padding: 0 18px; height: 100%; display: flex; align-items: center; border-right: 2px solid #0a0a0a; } .ts-noir .tb span.on { background: #0a0a0a; color: #fcee0a; } .ts-noir .tb .r { margin-left: auto; border: 0; border-left: 2px solid #0a0a0a; }
.ts-noir .tb svg { width: 20px; height: 20px; }
.ts-noir .kj { position: absolute; writing-mode: vertical-rl; font: 900 44px "Noto Sans CJK JP", "Yu Gothic", sans-serif; color: #ff2a6d; letter-spacing: .1em; text-shadow: 3px 0 #05d9e8; }
`,
    html: () => {
      const r = rng(13);
      const sky = range(34, (i) => { const w = 30 + r() * 60, h = 120 + r() * 300, x = i * 38 - 20; const win = range(Math.floor(h / 22), (j) => (r() > 0.55 ? `<rect x="${(x + 6 + r() * (w - 14)).toFixed(0)}" y="${(800 - h + 10 + j * 22).toFixed(0)}" width="4" height="7" fill="${r() > 0.8 ? "#ff2a6d" : "#fcee0a"}" opacity="${(0.35 + r() * 0.6).toFixed(2)}"/>` : "")); return `<rect x="${x}" y="${800 - h}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="#141414"/>${win}`; });
      return `
<svg style="position:absolute;inset:0" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><linearGradient id="ns-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0a0a"/><stop offset="1" stop-color="#2a0a1a"/></linearGradient></defs>
<rect width="1280" height="800" fill="url(#ns-g)"/>${sky}
<circle cx="1050" cy="250" r="140" fill="none" stroke="#ff2a6d" stroke-width="2"/><circle cx="1050" cy="250" r="110" fill="#ff2a6d" opacity=".12"/>
<g fill="#fcee0a">${range(120, (i) => { const x = 820 + (i % 12) * 18, y = 120 + Math.floor(i / 12) * 18, d = Math.hypot(x - 1050, y - 250) / 140; return d < 1 ? `<circle cx="${x}" cy="${y}" r="${(3.6 * (1 - d)).toFixed(2)}"/>` : ""; })}</g>
</svg>
<div class="rain">${range(40, (i) => `<i style="left:${(i * 33 + (i % 3) * 11) % 1280}px;--s:${0.6 + (i % 5) * 0.15};--d:${(i % 7) * 0.3}"></i>`)}</div>
<div class="huge">Night<br>Signal</div><div class="huge fill">Night<br>Signal</div>
<div class="haz" style="top:520px;transform:rotate(-4deg) scaleX(1.1)"></div>
<div class="kj" style="right:40px;top:40px">夜の信号</div>
<div class="panel" style="left:60px;top:560px;width:380px;height:170px"><div class="lbl">// SYSTEM</div><div class="big">CPU <span class="pink">42%</span></div><div class="meter" style="--v:42%"></div><div class="lbl">MEM 5.1 / 16 GB</div><div class="meter" style="--v:32%"></div></div>
<div class="panel" style="left:780px;top:440px;width:420px;height:230px"><div class="lbl">// NOW PLAYING</div><div class="big" style="font-size:44px">NEON&nbsp;RAIN</div><div class="pink" style="font:700 15px ui-monospace,monospace;margin:4px 0 14px">THE SIGNAL CREW · 03:12 / 04:20</div><div class="barc">${range(48, () => `<i style="width:${1 + Math.floor(r() * 4)}px"></i>`)}</div></div>
<div class="tb"><span class="on">${lensMark("#fcee0a")}</span><span>FILES</span><span>WEB</span><span>MUSIC</span><span>SNIP</span><span class="r">16:20 // 01.12.2026</span></div>
`;
    },
  },
];

/** CSS shared by every scene: canvas, pausing off-stage, and the keyframes. */
export const SCENE_BASE_CSS = `
.tsc { position: absolute; left: 0; top: 0; width: 1280px; height: 800px; overflow: hidden; transform-origin: 0 0; transform: scale(var(--k, 1)); contain: strict; isolation: isolate; }
.tsc *, .tsc *::before, .tsc *::after { box-sizing: border-box; }
.tsc svg { display: block; }
.tsc .grain { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.tsc:not(.is-live) *, .tsc:not(.is-live) *::before, .tsc:not(.is-live) *::after { animation-play-state: paused !important; }
@media (prefers-reduced-motion: reduce) { .tsc *, .tsc *::before, .tsc *::after { animation: none !important; } }
@property --ang { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
@keyframes ts-spin { to { --ang: 360deg; } }
@keyframes ts-blink { 50% { opacity: 0; } }
@keyframes ts-eq { from { transform: scaleY(.35); } to { transform: scaleY(1); } }
@keyframes ts-drift { to { transform: translate(60px, 40px) scale(1.1); } }
@keyframes ts-sheen { 0%, 60% { transform: translateX(-60%); } 100% { transform: translateX(60%); } }
@keyframes ts-rot { to { transform: rotate(360deg); } }
@keyframes ts-rise { from { opacity: 0; transform: translate(-50%, 30px); } }
@keyframes ts-pulse { 50% { filter: brightness(1.18) saturate(1.2); } }
@keyframes ts-flicker { 0%, 100% { opacity: 1; } 47% { opacity: .96; } 48% { opacity: .86; } 49% { opacity: .98; } }
@keyframes ts-roll { from { top: -120px; } to { top: 100%; } }
@keyframes ts-grid { to { background-position: 0 60px; } }
@keyframes ts-nudge { 50% { transform: translateX(6px); } }
@keyframes ts-spinY { 25% { transform: scaleX(.5); } 50% { transform: scaleX(.1); } 75% { transform: scaleX(.5); } }
@keyframes ts-pan { to { transform: translateX(-200px); } }
@keyframes ts-bob { to { transform: translateY(-6px); } }
@keyframes ts-fall { to { transform: translateY(900px); } }
@keyframes ts-glitch { 0%, 88%, 100% { transform: none; clip-path: inset(0 0 62% 0); } 90% { transform: translateX(-12px); clip-path: inset(10% 0 70% 0); } 93% { transform: translateX(10px); clip-path: inset(30% 0 40% 0); } 96% { transform: translateX(-4px); clip-path: inset(0 0 62% 0); } }
`;

const CLS = { "neon-tiles": "neon", "ember-term": "ember", "frost-glass": "frost", "quiet-hills": "quiet", "aero-glass": "aero", "meadow-blue": "meadow", "fluent-bloom": "silk", "aqua-gel": "gel", "dune-studio": "dune", phosphor: "crt", platinum: "bevel", vapor: "vapor", "pixel-quest": "pixel", ukiyo: "ukiyo", riso: "riso", noir: "noir" };
let copies = 0;
/** One scene's markup, wrapped in its canvas. Decorative (inert), and each copy gets its own SVG ids. */
export const sceneHTML = (s) => {
  const n = ++copies;
  const html = s.html().replace(/\bid="([^"]+)"/g, `id="$1-${n}"`).replace(/url\(#([^)]+)\)/g, `url(#$1-${n})`);
  return `<div class="tsc ts-${CLS[s.id] ?? s.id}" aria-hidden="true" inert>${html}</div>`;
};
