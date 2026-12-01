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
// Source glyphs (generic shapes, not the services' logos).
const src = {
  at: `<svg class="fe-g" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.6"/><path d="M15.6 12v1.4a2.4 2.4 0 0 0 4.8 0V12a8.4 8.4 0 1 0-3.3 6.7"/></svg>`,
  yt: `<svg class="fe-g fe-yg" viewBox="0 0 24 24"><rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9v6l5-3z"/></svg>`,
  rss: `<svg class="fe-g" viewBox="0 0 24 24"><path d="M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8"/><circle cx="6" cy="18" r="1.4"/></svg>`,
};
const initials = (n) => n.split(" ").map((w) => w[0]).join("").slice(0, 2);
const post = (name, handle, ago, av, text, { media = "", stats = [], fresh = false } = {}) => `<div class="fe-post fe-tw${fresh ? " fe-new" : ""}"><span class="fe-av" style="--av:linear-gradient(135deg,${av})">${initials(name)}</span><span class="fe-body"><span class="fe-who"><b>${name}</b><span>${handle} · ${ago}</span></span><span class="fe-txt">${text}</span>${media ? `<span class="fe-media ${media}"><i></i></span>` : ""}<span class="fe-stats"><span>💬 ${stats[0]}</span><span>⟲ ${stats[1]}</span><span>♥ ${stats[2]}</span></span></span></div>`;
const video = (title, ch, meta, dur, art, word) => `<div class="fe-vid"><span class="fe-thumb ${art}"><b>${word}</b><em>${dur}</em></span><b class="fe-vt">${title}</b><span class="fe-meta">${ch} · ${meta}</span></div>`;
const news = (source, ago, title, art) => `<div class="fe-news"><span class="fe-nart ${art}"></span><span><span class="fe-meta">${source} · ${ago}</span><b>${title}</b></span></div>`;
const BADGES = {
  wa: ["#25d366", `<path d="M12 4a8 8 0 0 0-6.9 12l-1.1 4 4.1-1.1A8 8 0 1 0 12 4z"/><path d="M9.5 9.5c.3 2 2 3.8 4 4.4l1-1"/>`],
  dc: ["#5865f2", `<path d="M7 8.5c3-1.4 7-1.4 10 0l1.5 7c-1.6 1.2-3.2 1.8-4.5 2l-.8-1.4M7 8.5l-1.5 7c1.6 1.2 3.2 1.8 4.5 2l.8-1.4M8 15.5c2.6 1 5.4 1 8 0"/><circle cx="9.7" cy="12.3" r=".8"/><circle cx="14.3" cy="12.3" r=".8"/>`],
  sl: ["#611f69", `<path d="M9.5 4.5l-2 15M16.5 4.5l-2 15M5 9h14.5M4.5 15H19"/>`],
  sms: ["#34c759", `<path d="M5 6h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 17h-8l-4 3v-3H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 6z"/>`],
  tg: ["#2aabee", `<path d="M20 5L3.5 11.5l5 2 2 5.5 3-3.5 4.5 3.5z"/><path d="M8.5 13.5l9-6.5"/>`],
};
const badge = (k) => `<i class="me-src" style="--s:${BADGES[k][0]}"><svg viewBox="0 0 24 24">${BADGES[k][1]}</svg></i>`;
// ThumbDesk: a binding pill (button name and what it does); n = its turn in the press sequence (-1: none).
const bind = (btn, act, n, cls = "") => `<div class="td-bind ${cls}"${n >= 0 ? ` style="--n:${n}" data-hit` : ""}><span class="td-bn">${btn}</span><span class="td-key">${act}</span></div>`;
// A generic controller (not any vendor's): white shell, two sticks, a d-pad and four face buttons.
const PAD_SVG = `<svg viewBox="0 0 200 132"><path class="td-shell" d="M52 18h96c20 0 32 12 38 36l9 40c4 20-14 34-30 20l-20-20H55l-20 20c-16 14-34 0-30-20l9-40c6-24 18-36 38-36z"/>
<path class="td-light" d="M80 30h40"/>
<rect class="td-bump td-b-l" x="40" y="10" width="34" height="9" rx="4.5" style="--n:3"/><rect class="td-bump" x="126" y="10" width="34" height="9" rx="4.5"/>
<g class="td-dpad" style="--n:2"><path d="M44 42h8v8h8v8h-8v8h-8v-8h-8v-8h8z"/><path class="td-up" d="M44 42h8v8h-8z"/></g>
<circle class="td-fb" cx="152" cy="40" r="6"/><circle class="td-fb td-fb-o" cx="164" cy="52" r="6" style="--n:1"/><circle class="td-fb td-fb-x" cx="152" cy="64" r="6" style="--n:0"/><circle class="td-fb" cx="140" cy="52" r="6"/>
<circle class="td-stick" cx="76" cy="82" r="13"/><circle class="td-stick td-stick-l" cx="76" cy="82" r="7"/><circle class="td-stick" cx="124" cy="82" r="13"/><circle class="td-stick" cx="124" cy="82" r="7"/>
</svg>`;
const row = (cls, html) => `<div class="${cls}">${html}</div>`;
// (Divs are written for readability; miniDemo() turns them into spans, since a card is a <button>.)

const DEMOS = {
  // Now Playing: the album tints the card, the track plays, play/skip sit under it.
  music: [`#f472b6`, `
    <div class="mu-top">
      <div class="mu-art"><i></i></div>
      <div class="mu-meta"><b>Harbour Lights</b><span>Lumen Bay · Tidelines</span><span class="mu-from">Playing in Spotify</span>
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

  // Calm columns, newest first: the people you follow, your YouTube subscriptions and news, side by side.
  feeds: [`#fb923c`, `
    <div class="fe-col fe-social" style="--c:#38bdf8"><div class="fe-src">${src.at}<b>Following</b></div><div class="fe-list">
      ${post("Nova Labs", "@novalabs", "now", "#38bdf8,#6366f1", "We just open-sourced our tiny weather-station firmware. Runs for a year on two AA batteries.", { media: "fe-sky", stats: ["18", "64", "412"], fresh: true })}
      ${post("Pip Thistlewood", "@pip", "4m", "#f472b6,#fb923c", "Shipped my kettle-timer app today. Local-first, no accounts, works offline.", { stats: ["12", "31", "204"] })}
      ${post("Wren Halloway", "@wren", "2h", "#34d399,#0ea5e9", "Hot take: every settings page should have a search box.", { stats: ["40", "9", "133"] })}
    </div></div>
    <div class="fe-col fe-yt" style="--c:#ef4444"><div class="fe-src">${src.yt}<b>YouTube</b></div><div class="fe-list">
      ${video("A dovetail jig in ten minutes", "Woodshop Weekly", "48K views · 2h", "10:42", "fe-wood", "DOVETAIL<br>JIG")}
      ${video("I shot on a 1-bit camera for a week", "Pixel &amp; Grain", "210K views · 1d", "14:05", "fe-bit", "1-BIT<br>WEEK")}
    </div></div>
    <div class="fe-col fe-rss md-wide" style="--c:#fb923c"><div class="fe-src">${src.rss}<b>News</b></div><div class="fe-list">
      ${news("The Daily Teapot", "18m", "Garden tool library gets the green light", "fe-n1")}
      ${news("Orbit Weekly", "1h", "Second test flight for the quiet electric seaplane", "fe-n2")}
      ${news("Field Notes", "3h", "Why the canal path closes every November", "fe-n3")}
    </div></div>`],

  // Every app's messages in one inbox: WhatsApp, Discord, Slack, SMS, Telegram. A new message lifts its
  // chat to the top; the pop-out also shows that chat open, with a reply going back through WhatsApp.
  messages: [`#38bdf8`, `
    <div class="me-wrap">
      <div class="me-list">
        ${[
          ["Mum", "M", "#f472b6,#fb7185", "wa", "Dinner on Sunday? 🍝", "now", 2, 3],
          ["#design-team", "#", "#a78bfa,#6366f1", "sl", "Ava: new mocks are up 🎨", "9:41", 0, 1],
          ["Pixel Raiders", "PR", "#818cf8,#4f46e5", "dc", "Kai: raid at 9, who's in?", "9:20", 0, 2],
          ["Jordan", "J", "#fb923c,#f59e0b", "sms", "Running 5 min late!", "9:12", 0, 3],
        ].map(([n, l, av, s, msg, t, unread, pos]) => row(`me-row${unread ? " me-hot" : ""}" style="--p:${pos}`, `<span class="me-av" style="--av:linear-gradient(135deg,${av})">${l}${badge(s)}</span><span class="me-tx"><b>${n}</b><span>${msg}</span></span><span class="me-r"><span>${t}</span>${unread ? `<em>${unread}</em>` : ""}</span>`)).join("")}
      </div>
      <div class="me-chat md-wide">
        <div class="me-ch"><b>Mum</b>${badge("wa")}<span>WhatsApp</span></div>
        <div class="me-bub in">Are you still coming Sunday?</div>
        <div class="me-bub out">Yes! Bringing dessert 🍰</div>
        <div class="me-bub in me-late">Dinner on Sunday? 🍝 Grandad's coming too</div>
        <div class="me-reply"><span>Reply on WhatsApp…</span><i class="me-dots"><i></i><i></i><i></i></i></div>
      </div>
    </div>`],

  // ThumbDesk's real Controller map: every button's binding around the controller; presses light up.
  thumbdesk: [`#a78bfa`, `
    <div class="td-head md-wide"><b class="td-brand">thumbdesk<em>.</em></b><span class="td-title">Controller map</span><span class="td-on">Active</span><span class="md-sw"><i></i></span></div>
    <div class="td-map">
      <div class="td-side td-l">
        ${bind("L1", "Esc", 3)}${bind("D-Up", "Scroll ↑", 2, "td-dp")}${bind("D-Left", "Desk ←", -1, "td-dp md-wide")}${bind("L3", "Speed", -1, "md-wide")}
      </div>
      <div class="td-pad">${PAD_SVG}</div>
      <div class="td-side td-r">
        ${bind("R1", "Tab", -1, "md-wide")}${bind("Cross", "L-Click", 0, "td-x")}${bind("Circle", "R-Click", 1, "td-o")}${bind("Options", "Run: wt.exe", -1, "md-wide")}
      </div>
    </div>
    <div class="td-sticks"><span><i></i><b>Left stick</b> · Primary cursor</span><span class="md-wide"><i></i><b>Right stick</b> · Precision cursor</span></div>`],

  // What's slowing the PC: live meters, and the app to blame with an End button.
  monitor: [`#818cf8`, `
    <div class="mo-top"><span class="md-k">Health</span><span class="md-big mo-score" data-seq="68|66|69|71|67|68" data-ms="1500">68</span><span class="mo-tag">Busy</span></div>
    <div class="mo-tiles">
      <div class="md-tile"><span class="md-k">CPU</span><b data-seq="67%|72%|64%|70%|61%|67%" data-ms="900">67%</b>${spark(1)}</div>
      <div class="md-tile"><span class="md-k">Memory</span><b>13.4 GB</b>${spark(4)}</div>
      <div class="md-tile md-wide"><span class="md-k">Network</span><b data-seq="21.6 MB/s|19.8 MB/s|23.1 MB/s|20.4 MB/s" data-ms="1100">21.6 MB/s</b>${spark(7)}</div>
    </div>
    <div class="mo-top-apps md-wide">${[["Lens Browser", "34%"], ["Steam", "12%"], ["Teams", "8%"], ["Explorer", "3%"]].map(([n, v]) => `<span><b>${n}</b>${v}</span>`).join("")}</div>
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
      ${[["5 km in miles", "3.11 mi"], ["72 °F in °C", "22.2 °C"], ["15% tip on 64.20", "9.63"], ["2 h 45 m in minutes", "165 min"]].map(([q, a], i) => row(`ca-row${i >= 2 ? " md-wide" : ""}`, `<span>${q}</span><b>${a}</b>`)).join("")}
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
      <div class="cb-row md-li"><span class="cb-ic cb-img">${ic.image}</span><span class="md-name">Screenshot 14:02</span><span class="md-val">9m</span></div><div class="cb-row md-li md-wide"><span class="cb-ic cb-hex"></span><span class="md-name">#7C5CFF</span><span class="md-val">12m</span></div><div class="cb-row md-li md-wide"><span class="cb-ic">${ic.text}</span><span class="md-name">Order #48213 ships Thursday</span><span class="md-val">1h</span></div>
    </div>`],

  // What runs at sign-in and what each one costs; one switch saves seconds.
  startup: [`#fb7185`, `
    <div class="md-head st-head"><span class="md-big"><span class="st-x"><span>18 s</span><span>12 s</span></span></span><span class="md-sub">to start up</span><span class="st-save">Saves 6 s</span></div>
    ${[["Teams", "High", "hi", 1], ["Spotify", "Medium", "mid", 0], ["OneDrive", "Low", "lo", 0], ["Discord", "Medium", "mid", 0], ["Steam", "Low", "lo", 0]].map(([n, imp, k, flip], i) => row(`st-row md-li${flip ? " st-flip" : ""}${i > 2 ? " md-wide" : ""}`, `<span class="md-name">${n}</span><span class="st-imp st-${k}">${imp}</span><span class="md-sw"><i></i></span>`)).join("")}`],
};

export const MINI_DEMOS = Object.keys(DEMOS);
/** The demo for a small app, or "" when it has none (the card keeps its picture). */
export function miniDemo(id) {
  const d = DEMOS[id];
  if (!d) return "";
  const [accent, body] = d;
  return `<span class="md md-${id}" style="--a:${accent}" aria-hidden="true"><span class="md-in">${body.replace(/\n\s*/g, "").replace(/<(\/?)div\b/g, "<$1span")}</span></span>`;
}
