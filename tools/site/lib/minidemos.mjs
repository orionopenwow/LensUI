// The small apps' live mini demos (home page › "Small apps, already there"): each card shows a tiny,
// legible HTML/CSS model of the real Lens app doing its one key thing, instead of a cropped screenshot.
// The pop-out clones the same demo at a larger size (docs/site/js/home.js). Styling and motion live in
// docs/site/css/minidemos.css; the few live numbers tick in docs/site/js/minidemos.js.
//
// Rules: true to the app (same names, layout and sample data as its real screen), big type, one
// interaction per demo, theme tokens only (follows the site's dark/light and accent), decorative
// (aria-hidden: the card's caption and the pop-out's text say what it is). Motion plays on the card the
// grid highlights, on hover, and in the pop-out; reduced motion shows a still frame.

const svgPath = (pts, w, h) => pts.map((v, i) => `${i ? "L" : "M"}${((i / (pts.length - 1)) * w).toFixed(1)} ${(h - v * h).toFixed(1)}`).join(" ");
/** A sparkline that scrolls forever: the same wave twice, slid left by half its width. */
const spark = (seed, { area = false } = {}) => {
  const n = 24, pts = [];
  let v = 0.5;
  for (let i = 0; i < n; i++) { v = Math.min(0.92, Math.max(0.12, v + Math.sin(i * 1.7 + seed) * 0.22 + Math.cos(i * 0.6 + seed * 2) * 0.1)); pts.push(v); }
  pts[n - 1] = pts[0];
  const twice = [...pts, ...pts.slice(1)];
  const line = svgPath(twice, 200, 40);
  return `<svg class="md-spark" viewBox="0 0 100 40" preserveAspectRatio="none"><g class="md-scroll">${area ? `<path class="md-area" d="${line} L200 40 L0 40 Z"/>` : ""}<path class="md-line" d="${line}"/></g></svg>`;
};
const check = `<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg>`;
const ic = {
  prev: `<svg viewBox="0 0 24 24"><path d="M7 6v12M18 6l-8 6 8 6z"/></svg>`,
  next: `<svg viewBox="0 0 24 24"><path d="M17 6v12M6 6l8 6-8 6z"/></svg>`,
  play: `<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10-6.5z"/></svg>`,
  pause: `<svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg>`,
  pin: `<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>`,
  search: `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>`,
  link: `<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>`,
  text: `<svg viewBox="0 0 24 24"><path d="M5 6h14M12 6v13M9 19h6"/></svg>`,
  image: `<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l5-5 4 4 2-2 5 5"/></svg>`,
  down: `<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>`,
  up: `<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>`,
  undo: `<svg viewBox="0 0 24 24"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2"/></svg>`,
};
const row = (cls, html) => `<div class="${cls}">${html}</div>`;
// (Divs are written for readability; miniDemo() turns them into spans, since a card is a <button>.)

const DEMOS = {
  // Now Playing: the album tints the card, the track plays, play/skip sit under it.
  music: [`#f472b6`, `
    <div class="mu-top">
      <div class="mu-art"><i></i></div>
      <div class="mu-meta"><b>Harbour Lights</b><span>Lumen Bay · Tidelines</span>
        <span class="mu-eq"><i></i><i></i><i></i><i></i><i></i></span></div>
    </div>
    <div class="mu-bar"><span class="mu-t">1:12</span><div class="md-track"><i class="mu-fill"></i></div><span class="mu-t">3:40</span></div>
    <div class="mu-ctl"><span class="mu-b">${ic.prev}</span><span class="mu-b mu-play">${ic.pause}</span><span class="mu-b">${ic.next}</span></div>`],

  // Finds what's safe to remove, cleans it, offers Undo.
  cleaner: [`#34d399`, `
    <div class="cl-a">
      <div class="md-head"><span class="md-big">32.5 GB</span><span class="md-sub">safe to clean</span></div>
      ${[["Browser caches", "12.4 GB"], ["Temp files", "8.1 GB"], ["Old Windows updates", "12.0 GB"]].map(([n, s], i) => row(`cl-row md-li" style="--i:${i}`, `<span class="md-box">${check}</span><span class="md-name">${n}</span><span class="md-val">${s}</span>`)).join("")}
      <span class="md-btn cl-go">Clean up</span>
    </div>
    <div class="cl-b">
      <span class="cl-done">${check}</span>
      <span class="md-big">32.5 GB</span><span class="md-sub">freed</span>
      <span class="md-btn md-ghost">${ic.undo}Undo</span>
    </div>`],

  // A checklist ticking itself off, with a sticky pinned beside it.
  notes: [`#fbbf24`, `
    <div class="no-card">
      <b class="no-h">Launch checklist</b>
      ${["Write the release notes", "Record the demo", "Ping the testers", "Ship it"].map((t, i) => row(`no-row" style="--i:${i}`, `<span class="md-box">${check}</span><span class="no-t">${t}</span>`)).join("")}
    </div>
    <div class="no-sticky"><span class="no-pin"></span>Call Sam<br>at 3 pm</div>`],

  // Calm columns, newest first: a new post slides into the top of a column.
  feeds: [`#fb923c`, `
    ${[
      ["The Daily Teapot", "#fb923c", [["Garden tool library gets the green light", "18m"], ["Canal path reopens this weekend", "1h"]], ["Night market returns to the square", "now"]],
      ["Woodshop · YouTube", "#ef4444", [["A dovetail jig in ten minutes", "2h"], ["Finishing oak without blotches", "1d"]], null],
      ["@pip.example", "#a78bfa", [["Shipped the tiny kettle-timer app today", "4m"], ["Search box for every settings page?", "2h"]], null],
    ].map(([src, c, posts, fresh], k) => `<div class="fe-col${k === 2 ? " md-wide" : ""}" style="--c:${c}"><div class="fe-src"><i></i><b>${src}</b></div><div class="fe-list${fresh ? " fe-live" : ""}">${fresh ? `<div class="fe-post fe-new"><b>${fresh[0]}</b><span><em>New</em>${fresh[1]}</span></div>` : ""}${posts.map(([t, a]) => `<div class="fe-post"><b>${t}</b><span>${a}</span></div>`).join("")}</div></div>`).join("")}`],

  // Every inbox in one list: a new message lifts its chat to the top.
  messages: [`#38bdf8`, `
    <div class="me-list">
      ${[
        ["Mum", "M", "#f472b6", "#22c55e", "Dinner on Sunday? 🍝", "now", 1, 3],
        ["Design team", "D", "#818cf8", "#6366f1", "Ava: new mocks are up", "9:41", 0, 1],
        ["Jordan", "J", "#fb923c", "#38bdf8", "See you at 6!", "9:12", 0, 2],
        ["Book club", "B", "#34d399", "#22c55e", "Chapter 7 tonight", "Mon", 0, 3],
      ].map(([n, l, av, src, msg, t, unread, pos]) => row(`me-row${unread ? " me-hot" : ""}" style="--p:${pos}`, `<span class="me-av" style="--av:${av}">${l}<i style="--s:${src}"></i></span><span class="me-tx"><b>${n}</b><span>${msg}</span></span><span class="me-r"><span>${t}</span>${unread ? `<em>1</em>` : ""}</span>`)).join("")}
    </div>`],

  // The PC from a controller: the focus ring walks the launcher, A opens.
  thumbdesk: [`#a78bfa`, `
    <div class="th-grid">${["#f472b6", "#38bdf8", "#fbbf24", "#34d399", "#818cf8", "#fb923c", "#22d3ee", "#c084fc"].map((c, i) => `<span class="th-app" style="--c:${c}"><i></i>${["Music", "Browser", "Notes", "Files", "Store", "Photos", "Mail", "Games"][i]}</span>`).join("")}<span class="th-ring"></span></div>
    <div class="th-pad"><span class="th-btn th-a">A</span><span class="th-l">Open</span><span class="th-btn th-b">B</span><span class="th-l">Back</span></div>`],

  // What's slowing the PC: live meters, and the app to blame with an End button.
  monitor: [`#818cf8`, `
    <div class="mo-top"><span class="md-k">Health</span><span class="md-big mo-score" data-seq="68|66|69|71|67|68" data-ms="1500">68</span><span class="mo-tag">Busy</span></div>
    <div class="mo-tiles">
      <div class="md-tile"><span class="md-k">CPU</span><b data-seq="67%|72%|64%|70%|61%|67%" data-ms="900">67%</b>${spark(1)}</div>
      <div class="md-tile"><span class="md-k">Memory</span><b>13.4 GB</b>${spark(4)}</div>
      <div class="md-tile md-wide"><span class="md-k">Network</span><b data-seq="21.6 MB/s|19.8 MB/s|23.1 MB/s|20.4 MB/s" data-ms="1100">21.6 MB/s</b>${spark(7)}</div>
    </div>
    <div class="mo-who"><span class="mo-dot"></span><span class="md-name"><b>Lens Browser</b> · 34% CPU</span><span class="md-btn mo-end">End</span></div>`],

  // A focus countdown with its ring, a pomodoro round and the controls.
  timer: [`#f87171`, `
    <div class="ti-ring"><svg viewBox="0 0 100 100"><circle class="ti-bg" cx="50" cy="50" r="44"/><circle class="ti-fg" cx="50" cy="50" r="44" pathLength="100"/></svg>
      <div class="ti-c"><b data-clock="434">7:14</b><span>Focus</span></div></div>
    <div class="ti-side">
      <span class="md-k">Round 3 of 4</span>
      <span class="ti-dots"><i class="on"></i><i class="on"></i><i class="ti-now"></i><i></i></span>
      <span class="ti-btns"><span class="md-btn">Pause</span><span class="md-btn md-ghost">Reset</span></span>
      <span class="ti-bar md-wide">Shows in the top bar</span>
    </div>`],

  // Sums typed in plain words, the answer, and a unit conversion in the history.
  calculator: [`#22d3ee`, `
    <div class="ca-disp"><span class="ca-q"><span>12% of 340 + 18</span></span><b class="ca-a">= 58.8</b></div>
    <div class="ca-hist">
      ${[["5 km in miles", "3.11 mi"], ["72 °F in °C", "22.2 °C"], ["2 h 45 m in minutes", "165 min"]].map(([q, a], i) => row(`ca-row${i === 2 ? " md-wide" : ""}`, `<span>${q}</span><b>${a}</b>`)).join("")}
    </div>`],

  // The loupe picks pixels off the screen; the colour lands with copy formats.
  color: [`#7c5cff`, `
    <div class="co-scr"><i class="co-a"></i><i class="co-b"></i><i class="co-c"></i><span class="co-loupe"><i></i></span></div>
    <div class="co-side">
      <div class="co-sw"></div>
      <div class="co-hex"><b>#7C5CFF</b><b>#38BDF8</b><b>#F59E0B</b></div>
      <div class="co-fmt"><span>HEX</span><span>RGB</span><span>HSL</span></div>
      <div class="co-saved"><i style="--c:#f472b6"></i><i style="--c:#34d399"></i><i style="--c:#fbbf24"></i><i class="md-wide" style="--c:#fb7185"></i></div>
    </div>`],

  // Battery health, what used the power today, and the plan switch.
  power: [`#4ade80`, `
    <div class="po-top"><span class="po-bat"><i></i><span>${ic.bolt}</span></span><span class="md-big">87%</span><span class="md-sub">Health 92%<br>2 h 40 m left</span></div>
    <div class="po-use">
      ${[["Lens Browser", 64], ["Music", 38], ["Teams", 26]].map(([n, w], i) => row(`po-row" style="--w:${w}%;--i:${i}`, `<span class="md-name">${n}</span><span class="md-track"><i></i></span>`)).join("")}
    </div>
    <div class="po-plan"><span>Saver</span><span>Balanced</span><span>Best</span><i></i></div>`],

  // Who's using the network, live.
  network: [`#38bdf8`, `
    <div class="ne-top"><span class="ne-sp">${ic.down}<b data-seq="21.6|23.4|19.9|22.8|20.7" data-ms="1000">21.6</b><small>MB/s</small></span><span class="ne-sp ne-up">${ic.up}<b data-seq="2.1|1.8|2.6|2.2|1.9" data-ms="1000">2.1</b><small>MB/s</small></span></div>
    <div class="ne-graph">${spark(3, { area: true })}</div>
    <div class="ne-apps">
      ${[["Steam", "14.2 MB/s", 82], ["Lens Browser", "5.1 MB/s", 34], ["OneDrive", "2.3 MB/s", 16]].map(([n, v, w], i) => row(`ne-row${i === 2 ? " md-wide" : ""}" style="--w:${w}%;--i:${i}`, `<span class="md-name">${n}</span><span class="md-track"><i></i></span><span class="md-val">${v}</span>`)).join("")}
    </div>`],

  // Everything copied, newest on top; a pinned snippet stays put.
  clipboard: [`#c084fc`, `
    <div class="cb-search">${ic.search}<span>Search clips</span></div>
    <div class="cb-pin md-li">${ic.pin}<b>Reply template</b><span class="md-val">Pinned</span></div>
    <div class="cb-list">
      <div class="cb-row cb-new md-li"><span class="cb-ic">${ic.link}</span><span class="md-name">lens.example/notes/launch</span><span class="md-val">now</span></div>
      <div class="cb-row md-li"><span class="cb-ic">${ic.text}</span><span class="md-name">Meeting moved to 3:30</span><span class="md-val">2m</span></div>
      <div class="cb-row md-li"><span class="cb-ic cb-img">${ic.image}</span><span class="md-name">Screenshot 14:02</span><span class="md-val">9m</span></div>
    </div>`],

  // What runs at sign-in and what each one costs; one switch saves seconds.
  startup: [`#fb7185`, `
    <div class="md-head st-head"><span class="md-big"><span class="st-x"><span>18 s</span><span>12 s</span></span></span><span class="md-sub">to start up</span><span class="st-save">Saves 6 s</span></div>
    ${[["Teams", "High", "hi", 1], ["Spotify", "Medium", "mid", 0], ["OneDrive", "Low", "lo", 0]].map(([n, imp, k, flip]) => row(`st-row md-li${flip ? " st-flip" : ""}`, `<span class="md-name">${n}</span><span class="st-imp st-${k}">${imp}</span><span class="md-sw"><i></i></span>`)).join("")}`],
};

export const MINI_DEMOS = Object.keys(DEMOS);
/** The demo for a small app, or "" when it has none (the card keeps its picture). */
export function miniDemo(id) {
  const d = DEMOS[id];
  if (!d) return "";
  const [accent, body] = d;
  return `<span class="md md-${id}" style="--a:${accent}" aria-hidden="true"><span class="md-in">${body.replace(/\n\s*/g, "").replace(/<(\/?)div\b/g, "<$1span")}</span></span>`;
}
