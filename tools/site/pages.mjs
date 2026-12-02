// HTML for the hand-designed pages: Home (hero desk, one section per idea with a real exhibit) and
// Download. Text lives here and in content/features.mjs; theme values come from the real packs.
import { miniDemo } from "./lib/minidemos.mjs";
import { esc } from "./lib/markdown.mjs";
import { WORKS_ON } from "./content/features.mjs";
import { THUMBDESK } from "./content/thumbdesk.mjs";
import { REPO } from "./lib/layout.mjs";


// The big hero demo desk (js/showcases.js tours) is off for now: the page opens on the Dock widget.
// Set to true to bring it back; the code stays.
export const HERO_DESK = false;
// The Magic Mouse section (hold for Magic, drag to grab) is off the home page for now (Campton, 2026-12-01).
// Set to true to bring it back; the section, its exhibit (js/exhibits.js) and its styles stay.
export const MAGIC_MOUSE_SECTION = false;
// Each exhibit plays three steps, slowly and on repeat: [step id, step label, caption].
/** A tiny real Dock plate wearing a finish or rim: the app's own finishes.css paints it (media/dock-finishes.css). */
const finChip = (cls, kind = "fin") => `<span class="dw-chip dfp ${cls}${kind === "rim" ? " dw-chip-rim" : ""}" aria-hidden="true"><span class="dfp-plate"><span class="dfp-tile"><span class="dfp-app dfp-app-1"></span></span><span class="dfp-tile"><span class="dfp-app dfp-app-3"></span></span></span></span>`;
const MAGIC_STEPS = [
  ["hold", "Hold", "Hold the pointer still on anything, a link here: Magic opens right at the pointer, and knows what it is."],
  ["drag", "Hold, then drag", "Hold the left button a moment, then drag: you grab an area of the screen, once, only when you do."],
  ["grab", "Into Snip", "Let go: the area opens in Snip, ready to copy, copy its text, save, put on the Shelf or ask Claude."],
];
// The Magic Dock's section mark: a little dock in glass, its apps in the logo's nebula colours, magnified
// under the pointer like the real one. Fixed colours, so it reads the same in every accent.
const DOCK_MARK = `<svg viewBox="0 22 48 22" aria-hidden="true"><defs><linearGradient id="kd-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5f8f"/><stop offset="1" stop-color="#ff9a4d"/></linearGradient><linearGradient id="kd-b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9a4d"/><stop offset="1" stop-color="#ffd25e"/></linearGradient><linearGradient id="kd-c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5fe3a6"/><stop offset="1" stop-color="#4cc9f0"/></linearGradient><linearGradient id="kd-d" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4cc9f0"/><stop offset="1" stop-color="#7d86ff"/></linearGradient><linearGradient id="kd-e" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d86ff"/><stop offset="1" stop-color="#c77dff"/></linearGradient></defs><rect x="0.50" y="30" width="47.00" height="11" rx="5.5" fill="rgb(255 255 255 / .12)" stroke="rgb(255 255 255 / .32)" stroke-width="1"/><rect x="3.50" y="33" width="5" height="5" rx="1.4" fill="url(#kd-a)"/><rect x="10.00" y="31" width="7" height="7" rx="2.0" fill="url(#kd-b)"/><rect x="18.50" y="27" width="11" height="11" rx="3.1" fill="url(#kd-c)"/><rect x="31.00" y="31" width="7" height="7" rx="2.0" fill="url(#kd-d)"/><rect x="39.50" y="33" width="5" height="5" rx="1.4" fill="url(#kd-e)"/><circle cx="24" cy="39.6" r="0.8" fill="#fff"/></svg>`;
// Lens Mobile's section mark: a phone in glass, its screen the nebula, a touch ripple on it.
const MOBILE_MARK = `<svg viewBox="0 0 24 32" aria-hidden="true"><defs><linearGradient id="km-s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5f8f"/><stop offset=".35" stop-color="#ffd25e"/><stop offset=".65" stop-color="#4cc9f0"/><stop offset="1" stop-color="#c77dff"/></linearGradient></defs><rect x="3" y="1" width="18" height="30" rx="4.2" fill="rgb(255 255 255 / .12)" stroke="rgb(255 255 255 / .38)" stroke-width="1"/><rect x="5" y="4" width="14" height="22" rx="2.4" fill="url(#km-s)" opacity=".92"/><circle cx="13.5" cy="16" r="3.4" fill="none" stroke="#fff" stroke-width="1" opacity=".75"/><circle cx="13.5" cy="16" r="1.4" fill="#fff"/><rect x="10" y="28" width="4" height="1.2" rx=".6" fill="rgb(255 255 255 / .6)"/></svg>`;
// The agentic desktop: [step id, step label, caption].
const AGENT_STEPS = [
  ["voice", "You say it", "Hold the voice key and say what you want: “Lens, book Friday dinner for four near me.”"],
  ["dock", "It opens the app", "The Lens cursor goes to the dock and opens Lens Browser, on its own, where you can see it."],
  ["type", "It types", "It clicks into the one box and types the search. Every click and word lands in the trail."],
  ["pick", "It reads and picks", "It reads the results and picks Harbor & Vine: plant mains for Maya, free at 8:00. Reading needs no OK."],
  ["ask", "Big steps wait for you", "Booking has a $25 no-show fee, so it stops on the real “Needs your OK” card until you say yes."],
];
// The Dock widget's pickers, drawn here so the section has its full height before js/home.js runs
// (no layout shift); js/home.js wires them from the cards' data attributes. The styles are the app's
// own list (src/dock/styles.ts via lib/dockstyles.mjs), each drawn with the app's DockStylePreview,
// so a new style gets a card here with no site change. Accents follow the lab's ACCENTS.
const DOCK_EDGES = [["bottom", "Bottom", "Along the bottom, under your windows."], ["top", "Top", "Across the top of the screen."], ["left", "Left", "Up the left side of the screen."], ["right", "Right", "Up the right side of the screen."]];
/** A tiny screen with the dock on one edge, in the same drawing language as the style cards. */
function edgeSvg(edge) {
  const W = 112, H = 64, T = 0, side = edge === "left" || edge === "right";
  let dock;
  if (side) {
    const h = 6 * 6 + 5 * 2 + 8, y = T + (H - T - h) / 2, x = edge === "left" ? 3 : W - 3 - 11;
    dock = `<rect class="dsp-pill" x="${x}" y="${y}" width="11" height="${h}" rx="3"/>` + Array.from({ length: 6 }, (_, i) => `<rect class="dsp-icon" x="${x + 2.5}" y="${y + 4 + i * 8}" width="6" height="6" rx="1.5"/>`).join("");
  } else {
    const w = 6 * 6 + 5 * 2 + 8, x = (W - w) / 2, y = edge === "top" ? T + 3 : H - 11 - 3;
    dock = `<rect class="dsp-pill" x="${x}" y="${y}" width="${w}" height="11" rx="3"/>` + Array.from({ length: 6 }, (_, i) => `<rect class="dsp-icon" x="${x + 4 + i * 8}" y="${y + 2.5}" width="6" height="6" rx="1.5"/>`).join("");
  }
  const arrow = { bottom: "M56 40v8m-3-3 3 3 3-3", top: "M56 32v-8m-3 3 3-3 3 3", left: "M42 34.5h-8m3-3-3 3 3 3", right: "M70 34.5h8m-3-3 3 3-3 3" }[edge];
  return `<svg class="dsp dsp-edge" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false"><rect class="dsp-screen" x="0.5" y="0.5" width="111" height="63" rx="3"/><path class="dsp-arrow" d="${arrow}"/>${dock}</svg>`;
}
// The Dock flow's steps: [tab name, panel heading]. One step shows at a time, under the live dock.
const DK_STEPS = [["Type", "Pick a dock type"], ["Finish", "Choose a finish"], ["Size", "Size and place"], ["Feel", "How it feels"]];
const DK_SIZES = [["s", "Small", "Smaller icons, a slimmer dock."], ["m", "Medium", "The type's own size."], ["l", "Large", "Bigger icons, easy to hit."]];
const DK_SPACING = [["compact", "Compact", "Icons close together."], ["normal", "Normal", "The usual room between icons."], ["roomy", "Roomy", "More air between icons."]];
const DK_MAG = [["off", "Off", "A gentle lift on hover, no zoom."], ["subtle", "Subtle", "Icons grow a little under the pointer."], ["classic", "Big", "Icons swell under the pointer, neighbours too."]];
const DK_LAUNCH = [["lift", "Lift", "The icon rises as the app opens."], ["bounce", "Bounce", "The icon bounces as the app opens."], ["jelly", "Jelly", "The icon wobbles as the app opens."]];
const DK_MARKS = [["line", "Line", "A short line under running apps."], ["dot", "Dot", "A dot under running apps."], ["none", "None", "No mark under running apps."]];
/** A row of text options (one radio group with a sliding ring): [value, name, line] each. */
const seg = (id, label, opts, pick, key = "v") => `<div class="dk-row"><p class="dk-rl" id="${id}-l">${esc(label)}</p><div class="dk-seg" id="${id}" role="radiogroup" aria-labelledby="${id}-l"><span class="dw-ind" aria-hidden="true"></span>${opts.map(([v, n, line]) => `<button type="button" role="radio" class="dk-opt" data-${key}="${v}" data-label="${esc(n)}" data-line="${esc(line)}" aria-checked="${v === pick}" tabindex="${v === pick ? 0 : -1}">${esc(n)}</button>`).join("")}</div></div>`;
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];
const word = (n) => WORDS[n] ?? String(n);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const PICK_ACCENTS = [["", "Theme's own"], ["#FAFAFA", "Snow"], ["#818CF8", "Iris"], ["#38BDF8", "Sky"], ["#34D399", "Mint"], ["#FBBF24", "Amber"], ["#FB923C", "Tangerine"], ["#FB7185", "Coral"], ["#C084FC", "Violet"]];
const CHECK_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const inkOn = (h) => { const n = parseInt(h.slice(1, 7), 16); return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? "#09090b" : "#fafafa"; };
const radio = (i, inner, cls, extra = "") => `<button type="button" role="radio" class="${cls}" aria-checked="${i === 0}" tabindex="${i ? -1 : 0}"${extra}>${inner}</button>`;
// The Dock widget's capabilities, as one short line of chips.
const DOCK_CHIPS = (n) => [`${cap(word(n))} styles`, "Any edge", "Live window previews", "Calm attention", "Magic from the dock", "Settings joined to the dock"];
// Scenes of the real BrowserSurface (tools/parity/browser/entry.tsx).
// The Lens Browser exhibit: one real browser (the "results" scene) and two tours the visitor steps
// through. Each stop is [target selector(s) in the browser frame, title, one or two sentences]; an
// optional 4th item is { nth, scroll } (which match, and whether to scroll it into view first).
// Keep every line true on main (docs/LENS_BROWSER.md, src/lensmagic/brand.ts, the snip PR 180).
const BROWSER_TOURS = {
  magic: {
    label: "Lens Magic tour",
    intro: "Ask, and Lens works beside the page.",
    stops: [
      [".lb-lens", "Lens, in the sidebar", "Tidy your tabs, group them or ask about them. Tidy shows its plan first, and nothing moves until you press Apply."],
      [".lb-msg-user", "Ask in plain words", "Say what you want, like seafood on Friday for four. Lens Magic works next to the page, on the model you picked."],
      [".lb-run-head, .lb-tl-step, .lb-tl-say", "Every step, listed", "Each search, page and click shows up here as it happens. Press Esc and it stops."],
      [".lb-result", "Its pick, with why", "It shows what it found as a map and a table, marks its pick and says why: nine plant mains, and free at 8:00.", { nth: 1, scroll: true }],
      [".lb-can", "Big steps stay yours", "You can see what this task may do. Booking, paying, sending and submitting wait for your OK. Passwords, never."],
      [".lb-page", "Magic snip", "Hold right-click on a page and drag over anything. Magic offers what fits, like copying a table, translating text or saving a link."],
      [".lb-compose", "Any model. Your PC.", "Type or use the mic. Lens Magic runs on the model you choose, local by default, with no telemetry, ever."],
    ],
  },
  features: {
    label: "Feature tour",
    intro: "A light browser that keeps out of the way.",
    stops: [
      [".lb-find, .lb-tabs-zone", "Tabs down the side", "Vertical tabs and folders, with a search box on top. Rather have tabs across the top? There are five styles."],
      [".lb-addr", "One box", "Type a search, an address or a question. Suggestions come from your own history as you type."],
      ["[aria-label^='Site permissions']", "You decide what sites get", "Camera, mic, location and notifications ask under the address bar, once or for good."],
      ["[aria-label='Reader view'], [aria-label='Picture in picture']", "Reader and picture in picture", "Reader view keeps just the words of a page. Picture in picture pops a video out to watch while you work."],
      [".lb-panel-head", "One side panel", "Ask, a video's transcript, bookmarks, notes, history and downloads, each one click away."],
      [".lb-side-foot", "Spaces", "Work, Home, a side project: each space has its own tabs and its own sign-ins. Sleeping tabs cost no memory."],
    ],
  },
};
const S = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// What Lens Browser does differently, true on main today (docs/BROWSER_AAA.md, docs/LENS_BROWSER.md,
// docs/BROWSER_RESEARCH.md for what other AI browsers do).
const WHY_MOBILE = [
  [S('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>'), "Scan, and you're in", "No app and no account. Point your camera at the QR code and the page opens in your phone's browser."],
  [S('<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>'), "Trackpad, keys and remote", "Multi-finger gestures, typing into any app, music and slides, your apps and windows."],
  [S('<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>'), "Sealed and local", "Home Wi-Fi only. Every message is encrypted with a key that never crosses the network."],
  [S('<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.4L2.4 16a2 2 0 0 1 2.8-2.8L7 15"/>'), "Or just wave", "Camera gestures (preview, off by default): open palm to wake, then swipe or pinch. Recognised on your PC."],
  [S('<rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01"/>'), "Lens Arcade", "Star Catcher, Paddle Duel and Lens Says, for phones, hands or the keyboard."],
];
const WHY_BROWSER = [
  [S('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/>'), "AI beside the page", "The page stays yours. The panel lists every click and word, and Esc stops it."],
  [S('<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>'), "Big steps stay yours", "Booking, paying, sending and submitting wait for you. Passwords: never."],
  [S('<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'), "Hidden instructions get flagged", "Text on a page that tries to steer the AI is shown to you, not obeyed."],
  [S('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'), "You decide what sites get", "Camera, mic, location and notifications ask under the address bar, once or per site."],
  [S('<path d="M12 4v10M8 10l4 4 4-4M5 19h14"/>'), "Light, and easy to move to", "Bring bookmarks and tabs from Chrome, Edge, Arc and more, item by item, never passwords."],
];
// The Dock: what it does (docs/brain/FEATURES.md › Desktop shell and docks). Shown as tiles when the
// hero desk is on; the Dock widget shows DOCK_CHIPS instead.
export const DOCK_CAPS = [
  [S('<rect x="3" y="15" width="18" height="5" rx="2.5"/><rect x="6" y="5" width="12" height="6" rx="2"/>'), "Ten styles", "Floating by default; Taskbar, Slim, Studio, Minimal, Split, Islands, Unified and two with their own packs."],
  [S('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 21v-3h10v3M3 7h3v10H3"/>'), "Any edge", "Bottom, top, left or right, with auto-hide that always comes back."],
  [S('<rect x="4" y="4" width="16" height="10" rx="2"/><path d="M9 18h6M12 14v4"/>'), "Live window previews", "Hover a running app to see its windows, anchored to the icon."],
  [S('<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4"/>'), "Attention, calmly", "An app that needs you flashes once, bounces once, and stays highlighted until you look."],
  [S('<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/>'), "Magic from the dock", "Right-click any icon: a new window, run as admin, window controls, and the Lens menu."],
  [S('<rect x="5" y="4" width="14" height="11" rx="2"/><rect x="8" y="16" width="8" height="4" rx="2"/>'), "Settings and Search, joined", "They open from the dock as one shape, each at its own size, with a × and Esc to close."],
];
// The agentic exhibit's action trail: what the Lens cursor does, and which steps wait for you.
const AGENT_PLAN = [
  ["Heard: “book Friday dinner for four near me”", "Voice", "runs"],
  ["Open Lens Browser from the dock", "Click", "runs"],
  ["Type the search in the one box", "Type", "runs"],
  ["Pick Harbor & Vine: free at 8:00", "Reads only", "runs"],
  ["Book the table ($25 no-show fee)", "Asks first", "ask"],
];
// The small apps, all real Lens surfaces: [id, name, line, picture, opens on the desk?].
const SMALL = [
  ["music", "Lens Music", "Now Playing for any app", "surface-music", true],
  ["cleaner", "Lens Cleaner", "Free space safely, undo in one click", "surface-cleaner", true],
  ["notes", "Notes", "Checklists and stickies", "core-notes", true],
  ["feeds", "Lens Feeds", "Your feeds in calm columns", "surface-feeds", false],
  ["messages", "Lens Messages", "Every inbox, one list", "surface-messages", false],
  ["thumbdesk", "ThumbDesk", "The PC from a controller", "shot-thumbdesk-studio", false],
];
const CORE = [["monitor", "Monitor", "What's slowing your PC"], ["timer", "Timer", "Timers, pomodoro, alarms"], ["notes", "Notes", "Checklists and stickies"], ["calculator", "Calculator", "Units and history"], ["color", "Color", "Pick any pixel"], ["power", "Power", "Battery health"], ["network", "Network", "Who's using the network"], ["clipboard", "Clipboard", "History, pins"], ["startup", "Startup", "What runs at sign-in"]];
// What a card's pop-out says under its picture: three short descriptors each.
const POP = {
  music: ["Now Playing for Spotify, browsers and any app that reports media", "Play, skip and scrub from the dock, the top bar or the music card", "Album colours tint the card; lyrics when the app shares them"],
  cleaner: ["Finds caches, temp files and leftovers worth removing", "Shows what each item is before anything goes", "One click undoes a clean-up"],
  notes: ["Checklists, notes and stickies on the desktop", "Pin a note above your windows", "Saved on your PC, no account"],
  feeds: ["RSS, YouTube and news in calm columns", "No algorithm: newest first, your sources only", "Read later and offline"],
  messages: ["Your inboxes in one list", "Reply from Lens, open in the real app when you need it", "Quiet hours and per-chat mutes"],
  thumbdesk: ["Drive the whole PC with a game controller", "On-screen keyboard, mouse and app launcher", "From the makers of Lens"],
  monitor: ["CPU, memory, disk and network at a glance", "Names what is slowing your PC right now", "End or pause a busy app in one click"],
  timer: ["Timers, a pomodoro and alarms", "Shows its countdown in the top bar", "Rings even when its window is closed"],
  calculator: ["Maths, unit and currency conversions", "Keeps a history you can copy from", "Type sums straight into Lens Command too"],
  color: ["Pick any pixel on any screen", "Copy as HEX, RGB or HSL", "Keeps the colours you picked"],
  power: ["Battery health and wear", "What used the most power today", "Power plans in one switch"],
  network: ["Which apps are using the network", "Live speed and data used", "Wi-Fi details and a quick speed check"],
  clipboard: ["Everything you copied, searchable", "Pin the snippets you reuse", "Clear it any time; never leaves your PC"],
  startup: ["What runs when you sign in", "How much each one slows start-up", "Turn one off, and back on, in a click"],
  "backdrop-lab": ["Animated gradient wallpapers", "Set it live or save it into a theme", "Light on power, pauses for games"],
  snip: ["Capture a window, an area or the screen", "Blur what's private, mark it up", "Copy, save or send it on"],
  shelf: ["A clipboard for everything you collect", "Drop files, links, text and images on it", "Drag them back out where you need them"],
  arcade: ["Star Catcher, Paddle Duel and Lens Says on the PC screen", "Phones join from Lens Mobile's Play tab; your hand works with camera gestures", "The arrow keys always work, and one player gets a fair computer opponent"],
  voice: ["Hold a key and speak", "“Lens, tile my windows”, “open Music”, “dark mode”", "Speech stays on your PC unless you pick a cloud model"],
};
const SUITE = ["artcraft", "wordcraft", "deckcraft", "gridcraft"];
const PICKS = ["thumbdesk", "concat", "degenview", "ollama", "obs-studio", "krita", "blender", "affine"];
const LINES = {
  artcraft: "Image and video, with controllable AI", wordcraft: "Documents", deckcraft: "Slides", gridcraft: "Spreadsheets",
  thumbdesk: "The whole PC from a controller. From the makers of Lens",
  concat: "A local-first video editor with AI captions", degenview: "Charting in Rust. Charts and paper trading only", ollama: "Run AI models on your PC", "obs-studio": "Record and stream",
  krita: "Digital painting", blender: "3D, animation, video", affine: "Notes, docs and whiteboards", excalidraw: "Hand-drawn diagrams",
};
const GH = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.93.36.31.68.92.68 1.86v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z"/></svg>`;
// Original OS glyphs (not the vendors' logos): a four-pane window, the ⌘ key, a penguin.
export const OS_ICON = {
  windows: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><rect x="3" y="3" width="8.4" height="8.4" rx="1.4"/><rect x="12.6" y="3" width="8.4" height="8.4" rx="1.4"/><rect x="3" y="12.6" width="8.4" height="8.4" rx="1.4"/><rect x="12.6" y="12.6" width="8.4" height="8.4" rx="1.4"/></svg>`,
  mac: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 9V6.5A2.5 2.5 0 1 0 6.5 9H9zm0 0h6m-6 0v6m6-6V6.5A2.5 2.5 0 1 1 17.5 9H15zm0 0v6m0 0h2.5a2.5 2.5 0 1 1-2.5 2.5V15zm0 0H9m0 0v2.5A2.5 2.5 0 1 1 6.5 15H9z"/></svg>`,
  linux: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2.5c-2.6 0-4 2.2-4 5 0 1.3.3 2.3-.6 3.7C6.2 13 5 14.8 5 17c0 1 .3 1.8.8 2.4-.9.4-1.3 1-1 1.6.4.8 2 .7 3.4.4.9.4 2.2.6 3.8.6s2.9-.2 3.8-.6c1.4.3 3 .4 3.4-.4.3-.6-.1-1.2-1-1.6.5-.6.8-1.4.8-2.4 0-2.2-1.2-4-2.4-5.8-.9-1.4-.6-2.4-.6-3.7 0-2.8-1.4-5-4-5zm-1.6 4.2c.5 0 .8.5.8 1.1s-.3 1.1-.8 1.1-.8-.5-.8-1.1.3-1.1.8-1.1zm3.2 0c.5 0 .8.5.8 1.1s-.3 1.1-.8 1.1-.8-.5-.8-1.1.3-1.1.8-1.1zM12 9.6c.9 0 1.9.5 1.9.9 0 .5-1 1.1-1.9 1.1s-1.9-.6-1.9-1.1c0-.4 1-.9 1.9-.9zM9.3 13.5c.8.7 1.7 1 2.7 1s1.9-.3 2.7-1c.8 1.2 1.3 2.4 1.3 3.6 0 2-1.7 2.8-4 2.8s-4-.8-4-2.8c0-1.2.5-2.4 1.3-3.6z"/></svg>`,
};
export const fmtStars = (n) => (n == null ? "" : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

export function home(o) {
  // A stage reserves its room before its frames load (no layout shift).
  return homeHtml(o).replace(/data-w="(\d+)" data-h="(\d+)"/g, (m, w, h) => `${m} style="aspect-ratio:${w}/${h}"`);
}
function homeHtml({ visionHref, apps = {}, catalog = [], packs = [], stars = null, dockStyles = [], dockFinishes = { families: [], finishes: [], edges: [] } }) {
  void packs;
  const PAUSE = `<button type="button" class="sb-btn x-pause" data-xpause aria-pressed="false"><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"/></svg><span class="sr">Pause</span></button>`;
  // The caption strip under each exhibit: a solid matte bar, the step's label and one clear sentence.
  const xbar = (label, [step, first]) => `<div class="xbar"><p class="xcap" aria-live="off"><span class="xcap-n"><span class="xcap-k">1 of 3</span><span class="xcap-l">${esc(step)}</span></span><span class="xcap-t">${esc(first)}</span></p><span class="xdots" aria-hidden="true"><i class="on"></i><i></i><i></i></span>${PAUSE.replace('<span class="sr">Pause</span>', `<span class="sr">Pause ${esc(label)}</span>`)}</div>`;
  return `
<section class="hero" aria-labelledby="hero-h">
  <div class="inner hero-copy">
    <span class="hero-logo hero-mark" data-logo data-speed="0.8" data-site="./"><img class="poster" src="brand/lens-logo.svg" alt="The Lens logo: a silver lens holding a rainbow nebula" width="144" height="144" fetchpriority="high"></span>
    <h1 id="hero-h">The <span class="lens-rainbow">everything</span> desktop.</h1>
    <p class="lede">An open-source desktop where look, apps and AI finally work as one.</p>
    <div class="actions">
      <a class="btn primary hero-dl" data-dl href="download.html">${OS_ICON.windows}<span class="lbl">Download for Windows</span></a>
      <a class="btn ghost hero-gh" href="${REPO}">${GH}<span>View on GitHub</span>${stars != null ? `<span class="stars" aria-label="${stars} stars">★ ${fmtStars(stars)}</span>` : ""}</a>
    </div>
    <p class="dl-more" aria-label="Other ways to install"><a href="${REPO}/releases">Installer .exe &amp; .msi</a><a href="download.html#platforms">Build from source</a></p>
    <p class="dl-fine">Windows 10 &amp; 11 · free and open source · <a href="download.html#platforms">winget, .zip, macOS and Linux are coming</a></p>
  </div>
  ${HERO_DESK ? `<div class="stage-wrap">
    <div class="stage" id="stage">
      <div id="desk-host" class="desk-host"></div>
      <div class="sc-bar" id="sc-bar">
        <div class="sc-cap" aria-live="off"><span class="sc-n">The Dock</span><span class="sc-t">Every window here is the real Lens app on sample data.</span></div>
        <div class="sc-ctl">
          <span class="sc-dots" aria-hidden="true"></span>
          <button type="button" class="sb-btn sc-play" data-play aria-pressed="false"><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"/></svg><span class="lbl">Pause</span></button>
          <button type="button" class="sb-btn sb-fs" data-fs aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 15v5h-5M15 4h5v5M9 20H4v-5"/></svg><span class="lbl">Fullscreen</span></button>
        </div>
      </div>
    </div>
    <div class="sc-tabs" id="sc-tabs" role="tablist" aria-label="What the demo shows"></div>
  </div>` : ""}
</section>

<link rel="stylesheet" href="media/dock-finishes.css">
<section id="f-dock" class="sec xsec feature dockw-sec" aria-labelledby="f-dock-h">
  <div class="inner">
    <div class="head center"><p class="kicker kicker-lg"><span class="k-ic k-mark k-dock">${DOCK_MARK}</span>The Magic Dock</p><h2 id="f-dock-h">Make the dock yours.</h2><p>Pick a type, then a finish, a size and how it feels. This is the real Lens dock, live.</p></div>
    <div class="dk" id="dockw">
      <div class="dk-stage"><div id="dock-desk" class="desk-host"></div></div>
      <div class="dk-flow">
        <div class="dk-steps" role="tablist" aria-label="Dock steps">${DK_STEPS.map(([n], i) => `<button type="button" role="tab" class="dk-st" id="dk-t-${i}" aria-controls="dk-p-${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}"><span class="dk-sn" aria-hidden="true"><b>${i + 1}</b>${CHECK_SVG}</span><span class="dk-sl">${esc(n)}</span></button>`).join("")}</div>
        <div class="dk-panels">
          <div class="dk-p" role="tabpanel" id="dk-p-0" aria-labelledby="dk-t-0" data-step="0">
            <div class="dk-ph"><h3 id="dw-style-l">${esc(DK_STEPS[0][1])}</h3><p class="dw-hint" id="dw-style-hint" aria-hidden="true">${esc(dockStyles[0]?.description ?? "")}</p></div>
            <div class="dw-cards dw-styles" id="dw-styles" role="radiogroup" aria-labelledby="dw-style-l"><span class="dw-ind" aria-hidden="true"></span>${dockStyles.map((d, i) => radio(i, `<span class="dw-pic">${d.svg}</span><span class="dw-name">${esc(d.label)}</span><span class="dw-mark" aria-hidden="true">${CHECK_SVG}</span>`, "dw-card dw-style", ` data-id="${d.id}" data-style="${d.style}" data-label="${esc(d.label)}" data-line="${esc(d.description)}" data-rec="${d.recommendedIconSize ?? 40}"${d.shape ? ` data-shape="${d.shape}"` : ""}${d.pack ? ` data-pack="${d.pack}"` : ""} aria-describedby="dw-d-${d.id}" data-weight="medium"`)).join("")}</div>
            <div hidden>${dockStyles.map((d) => `<span id="dw-d-${d.id}">${esc(d.description)}</span>`).join("")}</div>
          </div>
          <div class="dk-p" role="tabpanel" id="dk-p-1" aria-labelledby="dk-t-1" data-step="1" hidden>
            <div class="dk-ph"><h3>${esc(DK_STEPS[1][1])}</h3><p class="dw-hint" id="dw-fin-hint" aria-hidden="true">${dockFinishes.finishes.length} materials, on any type</p></div>
            <div class="dw-tabs" id="dw-fin-tabs" role="tablist" aria-label="Finish families">${dockFinishes.families.map((fam, i) => `<button type="button" role="tab" class="dw-tab" id="dw-tab-${fam.id}" aria-controls="dw-fam-${fam.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-fam="${fam.id}">${esc(fam.label)}<span class="dw-tab-dot" aria-hidden="true"></span></button>`).join("")}</div>
            <div class="dw-fins" id="dw-fins">${dockFinishes.families.map((fam, i) => `<div class="dw-tiles" role="radiogroup" id="dw-fam-${fam.id}" aria-labelledby="dw-tab-${fam.id}" data-fam="${fam.id}"${i === 0 ? "" : " hidden"}>${dockFinishes.finishes.filter((f) => f.family === fam.id).map((f) => `<button type="button" role="radio" class="dw-tile" data-finish="${f.id}" data-label="${esc(f.label)}" data-line="${esc(f.description)}" aria-checked="${f.id === "matte"}" tabindex="${f.id === "matte" ? 0 : -1}">${finChip(f.id === "classic" ? "df-classic" : `df-on df-${f.id}${f.ink && f.ink !== "theme" ? ` df-ink-${f.ink}` : ""}`)}<span class="dw-tile-l">${esc(f.label)}</span></button>`).join("")}</div>`).join("")}</div>
            ${seg("dw-rims", "Rim", dockFinishes.edges.map((e) => [e.id, e.id === "none" ? "None" : e.label, e.id === "none" ? "No extra rim." : e.description]), "none", "rim")}
          </div>
          <div class="dk-p" role="tabpanel" id="dk-p-2" aria-labelledby="dk-t-2" data-step="2" hidden>
            <div class="dk-ph"><h3>${esc(DK_STEPS[2][1])}</h3></div>
            ${seg("dw-size", "Icons", DK_SIZES, "m")}
            ${seg("dw-space", "Spacing", DK_SPACING, "normal")}
            <div class="dk-row"><p class="dk-rl" id="dw-edge-l">Edge</p><div class="dw-cards dw-edges" id="dw-edges" role="radiogroup" aria-labelledby="dw-edge-l"><span class="dw-ind" aria-hidden="true"></span>${DOCK_EDGES.map(([id, n, line], i) => radio(i, `<span class="dw-pic">${edgeSvg(id)}</span><span class="dw-name">${esc(n)}</span>`, "dw-card dw-edge", ` data-edge="${id}" data-label="${esc(n)}" data-line="${esc(line)}" data-weight="medium"`)).join("")}</div></div>
          </div>
          <div class="dk-p" role="tabpanel" id="dk-p-3" aria-labelledby="dk-t-3" data-step="3" hidden>
            <div class="dk-ph"><h3>${esc(DK_STEPS[3][1])}</h3><p class="dw-hint">Every change shows on the dock above.</p></div>
            ${seg("dw-mag", "Magnify", DK_MAG, "subtle")}
            ${seg("dw-launch", "On click", DK_LAUNCH, "bounce")}
            ${seg("dw-run", "Running", DK_MARKS, "line")}
            <div class="dk-row"><p class="dk-rl" id="dw-acc-l">Accent</p><div class="dw-acc" id="dw-acc" role="radiogroup" aria-labelledby="dw-acc-l">${PICK_ACCENTS.map(([h, n], i) => radio(i, CHECK_SVG, h ? "" : "auto", ` data-acc="${h}" data-name="${esc(n)}" aria-label="${esc(n)}" style="--c:${h || "#fafafa"};--on:${inkOn(h || "#fafafa")}"`)).join("")}</div></div>
          </div>
          <div class="dk-p dk-done" id="dk-p-4" data-step="4" role="region" aria-labelledby="dk-done-h" hidden>
            <div class="dk-ph"><h3 id="dk-done-h">That's your dock.</h3><p class="dw-hint">Every pick here is a setting in Lens, under Dock &amp; Bar.</p></div>
            <ul class="dk-sum" id="dk-sum" aria-label="Your picks"></ul>
            <div class="dk-done-go"><a class="btn primary" href="download.html">Get Lens</a><button type="button" class="btn ghost" id="dk-again">Start over</button></div>
          </div>
        </div>
        <div class="dk-foot">
          <p class="dw-info" id="dock-info" aria-live="polite"><span class="dw-info-t"><b>${esc(dockStyles[0]?.label ?? "Floating")}</b>. ${esc(dockStyles[0]?.description ?? "")}</span></p>
          <div class="dk-nav"><button type="button" class="btn ghost dk-back" disabled>Back</button><button type="button" class="btn primary dk-next">Next: ${esc(DK_STEPS[1][0])}</button></div>
        </div>
      </div>
    </div>
    <ul class="dw-chips" aria-label="What the dock does">${DOCK_CHIPS(dockStyles.length).map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
  </div>
</section>

<section id="f-browser" class="sec xsec feature" aria-labelledby="f-browser-h">
  <div class="inner">
    <div class="head center"><p class="kicker"><span class="k-ic">${IC.browser}</span>Lens Browser</p><h2 id="f-browser-h">A light browser, with AI beside the page.</h2><p>Ask in the one box. The AI works next to the page and lists every step it takes.</p></div>
    <div class="bx xmain" data-exhibit="browser">
      <div class="xstage" data-w="1180" data-h="660"><div class="xf" data-xf="browser.html?site=1&scene=results" data-marker=".lb-root" role="img" aria-label="Lens Browser, the real app: a restaurant page with the Ask panel beside it, showing the steps it took and its pick"></div></div>
      <div class="bt-layer" aria-hidden="true"><div class="bt-spot"></div></div>
      <div class="bt-orb" aria-hidden="true"><span class="lens-cloud"><i></i><i></i><i></i><i></i><i></i><i></i></span></div>
      <div class="bt-start" role="group" aria-labelledby="bt-start-h">
        <p class="bt-start-h" id="bt-start-h">Take a quick tour</p>
        <p class="bt-start-p">Lens shows you around this browser, one part at a time.</p>
        <div class="bt-start-b">${Object.entries(BROWSER_TOURS).map(([id, t], i) => `<button type="button" class="bt-btn${i === 0 ? " is-primary" : ""}" data-tour="${id}"><b>${esc(t.label)}</b><span>${esc(t.intro)}</span></button>`).join("")}</div>
      </div>
      <button type="button" class="bt-again" hidden>Take a tour</button>
      <div class="bt-pop" role="dialog" aria-modal="false" aria-labelledby="bt-pop-h" aria-describedby="bt-pop-p" hidden>
        <p class="bt-pop-k"><span class="bt-pop-tour"></span><span class="bt-pop-n"></span></p>
        <h3 class="bt-pop-h" id="bt-pop-h"></h3>
        <p class="bt-pop-p" id="bt-pop-p"></p>
        <div class="bt-pop-b"><button type="button" class="bt-skip">Skip tour</button><span class="bt-dots" aria-hidden="true"></span><button type="button" class="bt-next">Next</button></div>
      </div>
      <p class="sr bt-live" aria-live="polite"></p>
      <script type="application/json" class="xdata">${JSON.stringify(BROWSER_TOURS)}</script>
    </div>
    <ul class="why">
      ${WHY_BROWSER.map(([ic, t, d]) => `<li><span class="why-ic">${ic}</span><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("")}
    </ul>
  </div>
</section>

${MAGIC_MOUSE_SECTION ? `<section id="f-magic" class="sec xsec" aria-labelledby="f-magic-h">
  <div class="inner">
    <div class="head center"><p class="kicker"><span class="k-ic">${IC.magic}</span>Magic Mouse</p><h2 id="f-magic-h">Hold for Magic. Drag to grab.</h2><p>An optional pointer that works like your normal one, plus two moves: hold to open Magic where you point, or hold and drag to grab any area into Snip. It's off by default, and Lens asks before it turns on.</p></div>
    <div class="mx xmain" id="mx" data-exhibit="magic">
      <div class="xstage" data-w="1180" data-h="640">
        <div class="xf mx-target" data-xf="browser.html?site=1&scene=frame" data-marker=".lb-root" role="img" aria-label="Lens Browser, the real app, with a page open"></div>
        <div class="mx-dim" aria-hidden="true" hidden></div>
        <div class="mm-grab" aria-hidden="true" hidden></div>
        <div class="mm-ptr" aria-hidden="true"><span class="mm-cloud"><span class="lens-cloud"><i></i><i></i><i></i><i></i><i></i><i></i></span></span><svg class="mm-ring" viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/></svg></div>
        <div class="mx-menu" hidden><div class="xf" data-xf="magic.html?scene=link&amp;drag=0&amp;magic=0" data-marker="[class^=&#39;magic-&#39;]" data-eager="1" role="img" aria-label="The Lens Magic window"></div></div>
      </div>
      ${xbar("Magic Mouse", MAGIC_STEPS[0].slice(1))}
      <script type="application/json" class="xdata">${JSON.stringify(MAGIC_STEPS)}</script>
    </div>
    <p class="fine center-fine">Today, Ctrl + Alt + right-click opens the same Magic window, and every Lens menu ends with a “Lens ›” row.</p>
  </div>
</section>` : ""}

<section id="f-mobile" class="sec xsec" aria-labelledby="f-mobile-h">
  <div class="inner">
    <div class="head center"><p class="kicker kicker-lg"><span class="k-ic k-mark k-mobile">${MOBILE_MARK}</span>Lens Mobile</p><h2 id="f-mobile-h">Run your PC from the sofa.</h2><p>Scan once and your phone is a trackpad, keyboard, music remote and game controller, with no app to install. Off until you turn it on in Settings&nbsp;›&nbsp;Lens&nbsp;Mobile.</p></div>
    <div class="mob" data-exhibit="phone">
      <figure class="mphone">
        <div class="mphone-body">
          <div class="mphone-screen" data-src="mobile/index.html"></div>
        </div>
        <figcaption class="mphone-cap" aria-live="polite"><b>Trackpad</b> <span>Glide to move, tap to click.</span></figcaption>
      </figure>
      <ul class="why mob-why">
        ${WHY_MOBILE.map(([ic, t, d]) => `<li><span class="why-ic">${ic}</span><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("")}
      </ul>
    </div>
  </div>
</section>

<section id="themes" class="sec extras-start" aria-labelledby="themes-h">
  <div class="inner">
    <div class="head center"><p class="kicker"><span class="k-ic">${IC.theme}</span>Themes</p><h2 id="themes-h">Every theme, live.</h2><p>${packs.length || 89} looks for the whole desktop. Point to preview, click to keep, or press <kbd>T</kbd> to shuffle.</p></div>
    <div class="lab">
      <div id="lab-desk" class="desk-host"></div>
      <aside class="lab-side" aria-label="Theme controls">
        <div class="lab-picks" role="group" aria-label="Themes"></div>
        <div class="lab-row"><button type="button" class="btn small" data-all aria-expanded="false" aria-controls="lab-pop">All ${packs.length || 80} themes…</button><button type="button" class="btn small" data-shuffle>Shuffle <kbd>T</kbd></button></div>
        <div class="lab-pop" id="lab-pop" role="dialog" aria-label="All themes" hidden><label class="sr" for="lab-q">Search themes</label><input id="lab-q" type="search" placeholder="Search ${packs.length || 89} themes…"><div class="grid"></div></div>
        <p class="lab-label" id="acc-l">Accent <span>click a colour, or drag one onto the desk</span></p>
        <div class="lab-acc" role="radiogroup" aria-labelledby="acc-l"></div>
        <p class="lab-acc-now" aria-live="polite"></p>
        <div class="lab-row"><button type="button" class="btn small" data-export>Download .lenstheme</button></div>
        <p class="lab-now" aria-live="polite"></p>
      </aside>
    </div>
    <link rel="stylesheet" href="css/themeshow.css">
    <div class="tg" id="theme-gallery" data-offscreen-still aria-labelledby="tg-h">
      <div class="tg-head">
        <div><h3 id="tg-h">Looks people build</h3><p>From tiling rices to CRT glow. Try one on the demo desk, or remix it into your own.</p></div>
        <div class="tg-filters" role="group" aria-label="Show styles">${TG_FAMILIES.map(([id, t], i) => `<button type="button" data-fam="${id}" aria-pressed="${i ? "false" : "true"}">${esc(t)}</button>`).join("")}</div>
      </div>
      <div class="tg-main">
        <div class="tg-stage" tabindex="0" role="region" aria-roledescription="carousel" aria-label="Theme looks. Use the arrow keys to move.">
          <div class="tg-slides" aria-live="off"></div>
          <button type="button" class="tg-nav prev" data-step="-1" aria-label="Previous look"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
          <button type="button" class="tg-nav next" data-step="1" aria-label="Next look"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
          <div class="tg-prog" aria-hidden="true"><i></i></div>
        </div>
        <aside class="tg-side" aria-live="polite">
          <p class="tg-count"><span class="tg-n">01</span> / <span class="tg-of">${TG_COUNT}</span> <span class="tg-fam"></span></p>
          <h4 class="tg-name">Neon Tiles</h4>
          <p class="tg-style"></p>
          <p class="tg-blurb"></p>
          <div class="tg-pal" role="img" aria-label="The look\u2019s palette"></div>
          <dl class="tg-specs"></dl>
          <div class="tg-acts"><button type="button" class="btn small primary" data-try>Try on the demo desk</button><button type="button" class="btn small ghost" data-remix>Remix it</button><button type="button" class="tg-pause" data-pause aria-pressed="false" aria-label="Pause the slideshow"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="pz" d="M8 5v14M16 5v14"/><path class="pl" d="M7 4l13 8-13 8z"/></svg></button></div>
          <p class="tg-near"></p>
        </aside>
      </div>
      <div class="tg-strip" role="tablist" aria-label="All looks"></div>
      <p class="fine tg-fine">Every look here ships in Lens as a built-in theme, with its own fonts, materials, title bars and a Backdrop Lab wallpaper. Try it puts the real theme, its Dock and its wallpaper on the demo desk. Original names and artwork, no OS logos or wallpapers. A <code>.lenstheme</code> carries the whole look, checked field by field when it is imported.</p>
    </div>

    <div class="tw" id="how-themes" aria-labelledby="tw-h">
      <div class="tw-head"><p class="kicker">Theme packs</p><h3 id="tw-h">Make a look. Pass it on.</h3><p>A whole look fits in one small <code>.lenstheme</code> file. Here's the round trip, for real.</p></div>
      <div class="tw-steps" role="tablist" aria-label="Make, export, share, import">
        ${TW_STEPS.map(([id, t, d], i) => `<button type="button" role="tab" id="tw-t-${id}" aria-controls="tw-p-${id}" aria-selected="${i ? "false" : "true"}" tabindex="${i ? -1 : 0}" data-tw="${id}"><span class="tw-num">0${i + 1}</span><b>${esc(t)}</b><span>${d}</span></button>`).join("")}
        <i class="tw-rail" aria-hidden="true"><i></i></i>
      </div>
      <div class="tw-panels">
        <div class="tw-panel" role="tabpanel" id="tw-p-make" aria-labelledby="tw-t-make">
          <div class="tw-make">
            <div class="tw-ctl">
              <label class="tw-l" for="tw-name">Name</label><input id="tw-name" class="tw-in" maxlength="32" value="My look" autocomplete="off" spellcheck="false">
              <p class="tw-l" id="tw-base-l">Surface</p><div class="tw-sw" role="radiogroup" aria-labelledby="tw-base-l" data-k="base"></div>
              <p class="tw-l" id="tw-acc-l">Accent</p><div class="tw-sw" role="radiogroup" aria-labelledby="tw-acc-l" data-k="accent"></div>
              <label class="tw-l" for="tw-r">Corners <output for="tw-r" data-o="radius">10px</output></label><input id="tw-r" type="range" min="0" max="20" value="10" data-k="radius">
              <label class="tw-l" for="tw-g">Glass <output for="tw-g" data-o="glass">88%</output></label><input id="tw-g" type="range" min="40" max="100" value="88" data-k="glass">
            </div>
            <div class="tw-prev" aria-label="Preview of your look" role="img"><div class="tw-pv"><i class="pv-top"></i><div class="pv-win"><i class="pv-bar"><b></b><b></b><b></b></i><i class="pv-l w1"></i><i class="pv-l w2"></i><i class="pv-l w3"></i><i class="pv-btn"></i></div><div class="pv-win pv-w2"><i class="pv-bar"><b></b><b></b><b></b></i><i class="pv-art"></i></div><div class="pv-dock"><i></i><i></i><i class="on"></i><i></i><i></i></div></div><p class="tw-prev-n"></p></div>
          </div>
        </div>
        <div class="tw-panel" role="tabpanel" id="tw-p-export" aria-labelledby="tw-t-export" hidden>
          <div class="tw-exp">
            <div class="tw-file"><div class="tw-file-h"><span class="tw-fn">my-look.lenstheme</span><span class="tw-fs"></span></div><pre class="tw-code" tabindex="0" aria-label="The file, line by line"></pre></div>
            <ul class="tw-anat" aria-label="What each part does">
              ${TW_ANATOMY.map(([g, t, d]) => `<li data-g="${g}" tabindex="0"><i></i><b>${esc(t)}</b><span>${d}</span></li>`).join("")}
            </ul>
          </div>
          <div class="tw-row"><button type="button" class="btn small primary" data-dl>Download it</button><button type="button" class="btn small ghost" data-copy>Copy the text</button><span class="tw-msg" aria-live="polite"></span></div>
        </div>
        <div class="tw-panel" role="tabpanel" id="tw-p-share" aria-labelledby="tw-t-share" hidden>
          <div class="tw-share">
            <div class="tw-orbit" aria-hidden="true">
              <svg class="tw-paths" viewBox="0 0 600 340" preserveAspectRatio="none"><path d="M300 170 C 220 120, 160 80, 90 70"/><path d="M300 170 C 380 110, 450 80, 515 70"/><path d="M300 170 C 300 230, 300 260, 300 300"/></svg>
              <div class="tw-ticket"><i class="tk-sw"></i><b class="tk-n">My look</b><span class="tk-f">.lenstheme · <span class="tk-s">1 KB</span></span></div>
              ${TW_SHARE.map(([c, t]) => `<span class="tw-dest ${c}">${t}</span>`).join("")}
            </div>
            <ul class="tw-facts">
              <li><b>Small and plain.</b><span>About a kilobyte of readable text, so it fits in a chat message, a gist or your dotfiles.</span></li>
              <li><b>Safe to open.</b><span>Lens checks every value on import and clamps it to safe ranges. A theme can't run code or carry custom CSS.</span></li>
              <li><b>Works anywhere.</b><span>Your custom surface travels inside the file, and it can carry a living backdrop from Backdrop Lab too.</span></li>
            </ul>
          </div>
        </div>
        <div class="tw-panel" role="tabpanel" id="tw-p-import" aria-labelledby="tw-t-import" hidden>
          <div class="tw-imp">
            <label class="tw-drop" for="tw-file"><input id="tw-file" type="file" accept=".lenstheme,application/json" class="sr"><span class="tw-drop-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 19h14"/></svg></span><b>Drop a .lenstheme here</b><span>or click to choose one. It goes on the demo desk above, checked exactly as Lens checks it.</span></label>
            <div class="tw-imp-side">
              <button type="button" class="btn primary" data-wear>Wear the one you made</button>
              <p class="tw-imp-msg" aria-live="polite"></p>
              <p class="fine">In Lens: Settings › Appearance › Import. The look applies at once.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>

<section id="byo" class="sec xsec" aria-labelledby="byo-h">
  <div class="inner">
    <div class="head center"><p class="kicker"><span class="k-ic">${IC.agent}</span>Agentic desktop</p><h2 id="byo-h">Say it. Lens does it, where you can see.</h2><p>Speak, or connect Claude Code, Claude Desktop, a local model or any MCP agent. The Lens cursor works the desktop on its own, in plain sight, and leaves a trail of every step.</p></div>
    <div class="agent-x xmain" data-exhibit="agent">
      <div class="agent-main">
        <div class="ag-desk-wrap"><div id="agent-desk" class="desk-host"></div></div>
        <div class="ag-card" hidden><div class="xstage" data-w="470" data-h="660"><div class="xf" data-xf="approval.html?scene=dinner&amp;drag=0&amp;magic=0" data-eager="1" data-marker="[class^=&#39;ap-&#39;]" role="img" aria-label="The real “Needs your OK” card for the booking step: the reservation form and its $25 no-show fee, Deny and hold to Book"></div></div></div>
      </div>
      <aside class="ag-side">
        <p class="ag-ask"><span class="ag-who">You, by voice</span>“Lens, book Friday dinner for four near me.”</p>
        <ol class="ag-plan" aria-label="The action trail, step by step">
          ${AGENT_PLAN.map(([t, r, k], i) => `<li class="is-${k}" data-i="${i}"><span class="ag-n">${i + 1}</span><span class="ag-t">${esc(t)}</span><span class="ag-r">${esc(r)}</span></li>`).join("")}
        </ol>
        <p class="ag-note">Reading and clicking run on their own. Anything that books, sends or pays waits on the real “Needs your OK” card.</p>
      </aside>
      ${xbar("Agentic desktop", AGENT_STEPS[0].slice(1))}
      <script type="application/json" class="xdata">${JSON.stringify(AGENT_STEPS)}</script>
    </div>
    <div class="learn">
      <span class="learn-ic" aria-hidden="true">${IC.learn}</span>
      <div><h3>Learns as you go <span class="tag">Coming</span></h3><p>Opt in, and Lens learns your habits on this PC: which apps you open when, how you lay out your windows. Each suggestion says why it's there, and one click forgets it. Nothing leaves your PC.</p></div>
    </div>
  </div>
</section>

<section id="apps" class="sec xsec" aria-labelledby="apps-h">
  <div class="inner">
    <div class="head center"><p class="kicker"><span class="k-ic">${IC.apps}</span>Lens Apps</p><h2 id="apps-h">Free and open-source apps, one click away.</h2><p>Official releases, checked before they install.</p></div>
    <div class="app-grid">${[...SUITE, ...PICKS].map((id) => appTile(id, catalog.find((a) => a.id === id), apps[id])).join("")}</div>
    <p class="fine apps-fine">Names, screenshots and trademarks belong to each project; Lens isn't affiliated with any of them. Each screenshot comes from the project's own repository; where a repository has none, the tile is Lens's own drawing.</p>
  </div>
</section>

<link rel="stylesheet" href="css/minidemos.css">
<section id="overlays" class="sec xsec" aria-labelledby="ov-h">
  <div class="inner">
    <div class="head center"><p class="kicker"><span class="k-ic">${IC.layers}</span>Also in Lens</p><h2 id="ov-h">Small apps, already there.</h2><p>Themed tools for the jobs Windows makes awkward. Click one to see what it does.</p></div>
    <div class="mini-grid" id="core-grid" data-cycle data-offscreen-still>
      ${SMALL.map(([id, t, d, img, live]) => miniTile(id, t, d, img, live)).join("")}
      ${CORE.filter(([id]) => id !== "notes").map(([id, t, d]) => miniTile(id, t, d, `core-${id}`, true)).join("")}
    </div>
  </div>
</section>

<section id="more" class="sec" aria-labelledby="more-h">
  <div class="inner">
    <div class="head center"><h2 id="more-h">And the extras.</h2></div>
    <div class="ex-grid">
      ${extra("backdrop-lab", "Backdrop Lab", "Animated gradient wallpapers, set live or saved as a theme.", { img: "shot-backdrop-lab.webp", alt: "Backdrop Lab with a gradient preview and its controls" })}
      ${extra("snip", "Snip", "Capture, blur what's private, mark it up, send it.", { clip: "snip" })}
      ${extra("shelf", "The Shelf", "A clipboard for everything you collect.", { clip: "shelf-packs" })}
      ${extra("voice", "Voice", "Hold a key and say “Lens, tile my windows”.", { clip: "voice" })}
      ${extra("arcade", "Lens Arcade", "Party games for phones, hands or the keyboard.", { img: "shot-lens-arcade.webp", alt: "The Lens Arcade with Star Catcher, Paddle Duel and Lens Says" })}
    </div>
  </div>
</section>
<dialog class="pop" id="pop" aria-labelledby="pop-t">
  <figure class="pop-pic"></figure>
  <div class="pop-body">
    <h3 id="pop-t"></h3><p class="pop-line"></p>
    <ul class="pop-pts"></ul>
    <div class="pop-acts"><a class="btn small primary pop-go" hidden></a><button type="button" class="btn small primary pop-open" hidden>Open it on the theme desk</button></div>
  </div>
  <button type="button" class="pop-x" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
</dialog>
`;
}
/** A small app in the compact grid: a live mini demo of it (or a small real picture), its name, one line. */
function miniTile(id, t, d, img, live) {
  const demo = miniDemo(id);
  const pic = `<span class="mini-pic">${demo || `<img src="media/${img}.webp" alt="" loading="lazy" width="320" height="200">`}</span><span class="mini-cap"><b>${esc(t)}</b><span>${esc(d)}</span></span>`;
  const act = id === "thumbdesk" ? { href: THUMBDESK.home } : live ? { open: id } : {};
  return `<button type="button" class="mini" ${popAttrs(id, t, d, `media/${img}.webp`, act)}>${pic}</button>`;
}
/** A short clip that plays only when asked (click, or hover with a mouse). */
const clip = (id, label) => `<figure class="clip" data-clip><video preload="none" muted playsinline loop poster="media/poster-${id}.webp" aria-label="${esc(label)}"><source src="media/${id}.mp4" type="video/mp4"></video><button type="button" class="clip-play" aria-label="Play: ${esc(label)}"><span aria-hidden="true">▶</span></button></figure>`;
// Themes: the gallery's style filters (js/themescenes.js FAMILIES), and the theme-pack story.
const TG_FAMILIES = [["all", "All"], ["linux", "Linux"], ["windows", "Windows"], ["mac", "Mac"], ["retro", "Retro"], ["art", "Art"]];
const TG_COUNT = 16;
const TW_STEPS = [
  ["make", "Make", "Pick a surface, an accent, corners and glass."],
  ["export", "Export", "Lens writes one small file. See what's inside."],
  ["share", "Share", "Plain text, about a kilobyte. Send it anywhere."],
  ["import", "Import", "Drop it in and the look is yours."],
];
const TW_ANATOMY = [
  ["name", "Name", "What it's called in the theme picker."],
  ["accent", "Accent", "The colour for focus, toggles and highlights."],
  ["glass", "Glass", "How see-through surfaces are, and how much blur."],
  ["corners", "Corners", "One radius for windows, menus and the dock."],
  ["type", "Type and size", "The font, and how big everything is."],
  ["chrome", "Window buttons", "The style, order and frame of title-bar buttons."],
  ["pack", "Surface", "Your own base colour, carried inside so it works on any PC."],
];
const TW_SHARE = [["d1", "a chat"], ["d2", "a post"], ["d3", "your dotfiles"]];

const IC = {
  magic: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>`,
  browser: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M7 6.5h.01M10 6.5h.01"/></svg>`,
  agent: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9.5 16h5"/></svg>`,
  layers: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/></svg>`,
  apps: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><path d="M16.5 13v7M13 16.5h7"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  dock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="15" width="18" height="5" rx="2.5"/><path d="M7 17.5h.01M10.5 17.5h.01M14 17.5h.01M17.5 17.5h.01"/><rect x="5" y="4" width="14" height="8" rx="2"/></svg>`,
  theme: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.8 1.7-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z"/><path d="M7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01"/></svg>`,
  learn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 18c3-1 5-4 8-4s5 3 8 4"/><path d="M4 12c3-1 5-4 8-4s5 3 8 4" opacity=".55"/><circle cx="12" cy="5" r="1.4" fill="currentColor"/></svg>`,
};
// Lens Apps: one icon set drawn for Lens (not the projects' logos), a monochrome glyph on a matte tile
// with a single accent mark. [glyph in currentColor, accent mark in var(--a), accent colour].
const G = (main, acc, a) => ({ main, acc, a });
const APP_GLYPH = {
  artcraft: G('<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M4 16l4.5-4.5 3.5 3.5 2.5-2.5L20 17.5"/>', '<circle cx="15.5" cy="9" r="1.7"/>', "#f59e0b"),
  wordcraft: G('<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5A.5.5 0 0 1 6.5 20V4a.5.5 0 0 1 .5-.5z"/><path d="M9.5 12h5M9.5 15h5"/>', '<path d="M9.5 9h3"/>', "#60a5fa"),
  deckcraft: G('<rect x="3.5" y="4.5" width="17" height="11" rx="2"/><path d="M12 15.5v4M8.5 20h7"/>', '<path d="M8 12l2.5-3 2 2 3-3.5"/>', "#f97316"),
  gridcraft: G('<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M4 9.5h16M4 14.5h16M10 4v16"/>', '<path d="M13 12h4"/>', "#34d399"),
  thumbdesk: G('<path d="M7 8.5h10a4 4 0 0 1 3.9 4.9l-.8 3.3a2.2 2.2 0 0 1-3.8 1L14.6 15.5H9.4l-1.7 2.2a2.2 2.2 0 0 1-3.8-1l-.8-3.3A4 4 0 0 1 7 8.5z"/><path d="M8 11.5v2.5M6.8 12.75h2.4"/>', '<circle cx="16" cy="12.5" r="1"/>', "#a78bfa"),
  concat: G('<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 9h17M3.5 15h17M8 5v4M12 5v4M16 5v4M8 15v4M12 15v4M16 15v4"/>', '<path d="M10.5 10.6v2.8l2.6-1.4z"/>', "#f43f5e"),
  degenview: G('<path d="M4 4v16h16"/><path d="M8 10v5M12 7v9M16 11v4"/>', '<path d="M7 14l4-4 3 2 5-5"/>', "#22d3ee"),
  ollama: G('<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3"/>', '<circle cx="12" cy="12" r="1.8"/>', "#e5e7eb"),
  "obs-studio": G('<circle cx="12" cy="12" r="8"/>', '<circle cx="12" cy="12" r="3"/>', "#ef4444"),
  krita: G('<path d="M14.5 4.5l5 5-9.5 9.5H5v-5z"/><path d="M12.5 6.5l5 5"/>', '<path d="M5 19l3-3"/>', "#ec4899"),
  blender: G('<path d="M12 3.5l7.5 4.25v8.5L12 20.5l-7.5-4.25v-8.5z"/><path d="M4.5 7.75L12 12l7.5-4.25M12 12v8.5"/>', '<circle cx="12" cy="12" r="1.2"/>', "#fb923c"),
  affine: G('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M7 9h6M7 12.5h4"/>', '<rect x="13.5" y="11" width="4" height="4" rx="1"/>', "#818cf8"),
};
export const appGlyph = (id) => {
  const g = APP_GLYPH[id];
  if (!g) return "";
  return `<span class="app-ic" style="--a:${g.a}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><g>${g.main}</g><g class="acc">${g.acc}</g></svg></span>`;
};
const extra = (id, t, line, { clip: c, img, alt } = {}) => `<article class="ex">${c ? clip(c, t) : img ? `<figure class="clip still"><img src="media/${img}" alt="${esc(alt ?? t)}" loading="lazy" width="1100" height="619"></figure>` : ""}<h3><button type="button" class="ex-more" ${popAttrs(id, t, line, c ? `media/poster-${c}.webp` : `media/${img}`, { clip: c ? `media/${c}.mp4` : "" })}>${esc(t)}<span class="sr">: more about it</span></button></h3><p>${esc(line)}</p></article>`;
/** The data a card's pop-out shows: its picture on top, the name and line, three descriptors, an action. */
const popAttrs = (id, t, line, img, { clip: v = "", open = "", href = "" } = {}) => `data-pop="${esc(id)}" data-pop-t="${esc(t)}" data-pop-line="${esc(line)}" data-pop-img="${esc(img)}"${v ? ` data-pop-clip="${esc(v)}"` : ""}${open ? ` data-pop-open="${esc(open)}"` : ""}${href ? ` data-pop-href="${esc(href)}"` : ""} data-pop-points="${esc(JSON.stringify(POP[id] ?? []))}" aria-haspopup="dialog"`;

/** One app, once: a real screenshot from its own repository (or Lens's drawn tile when the repo has
 *  none), its name and line, who makes it (linked to the source), its licence, the credit, and Get. */
function appTile(id, c, m = {}) {
  if (!c && !m.name) return "";
  const name = c?.name ?? m.name, license = c?.license ?? m.license, repo = c?.repo ?? m.repo ?? c?.homepage ?? m.homepage;
  const author = c?.author ?? c?.publisher ?? "";
  const thumb = c?.thumb?.site ? c.thumb.site.replace(/^docs\//, "") : null;
  const shot = thumb
    ? `<figure class="apt-shot"><img src="${esc(thumb)}" alt="Screenshot of ${esc(name)}" loading="lazy" decoding="async" width="640" height="400"></figure>`
    : `<div class="apt-shot is-glyph">${appGlyph(id)}</div>`;
  return `<article class="apt" data-app-card="${esc(id)}">
  ${shot}
  <div class="apt-body">
    <div class="apt-t"><h3><a href="${esc(c?.homepage ?? repo)}">${esc(name)}</a></h3><span class="apt-line">${esc(LINES[id] ?? "")}</span>
      <span class="apt-by">${author ? `by <a href="${esc(repo)}" aria-label="${esc(author)}: ${esc(name)} source code">${esc(author)}</a> · ` : ""}<span class="apt-lic">${esc(license)}</span></span>
    </div>
    <button class="get-pill" type="button" data-get="${esc(name)}" aria-live="polite">Get</button>
  </div>
  ${thumb ? `<p class="apt-credit">Screenshot: ${esc(c?.thumb?.credit ?? name)}, ${esc(license)}</p>` : ""}
</article>`;
}

export function download({ log, stars = null }) {
  return `
<section class="hero dl-hero" aria-labelledby="dl-h">
  <div class="inner">
    <h1 id="dl-h">Get the <span class="lens-rainbow">everything</span> desktop.</h1>
    <p class="lede">Lens is a shell for Windows 10 and 11. It's in beta. Starting with 0.3.0, download the installer from GitHub Releases, or build it from source in a few minutes.</p>
  </div>
</section>
<section id="platforms" class="sec tight" aria-labelledby="pl-h">
  <div class="inner">
    <h2 id="pl-h" class="sr">Platforms</h2>
    <div class="platforms">
      <article class="plat on">
        <div class="plat-h">${OS_ICON.windows}<h3>Windows 10 &amp; 11</h3><span class="tag ok">Beta</span></div>
        <p>Windows 10 (1809 or newer) or 11. <a class="btn small" href="${REPO}/releases">Installer on GitHub Releases</a> (from 0.3.0). The installers are not yet code-signed, so SmartScreen warns the first time: choose <b>More info › Run anyway</b>. Updates are signed.</p>
        <p>To build from source you need <a href="https://www.rust-lang.org/tools/install">Rust</a> and <a href="https://bun.sh">Bun</a>.</p>
        <pre><code>git clone ${REPO.toLowerCase()}
cd lensui
bun install
bun run tauri dev</code></pre>
        <p class="fine">Or double-click <code>Build-Lens-UI.bat</code> for a standalone build. If anything looks wrong, run <code>Restore-Windows-Taskbar.bat</code>. A winget package comes later.</p>
      </article>
      <article class="plat">
        <div class="plat-h">${OS_ICON.mac}<h3>macOS</h3><span class="tag">On the roadmap</span></div>
        <p>Not available yet. Lens's dock, windows and system features are built on Windows APIs. The code compiles on macOS in CI, but there's no Mac shell to run.</p>
        <p><a class="btn small" href="${REPO}/releases">${"Watch releases on GitHub"}</a></p>
      </article>
      <article class="plat">
        <div class="plat-h">${OS_ICON.linux}<h3>Linux</h3><span class="tag">On the roadmap</span></div>
        <p>Not available yet, for the same reason. The code compiles on Ubuntu in CI; a Linux shell (GNOME or KDE) would be a separate port.</p>
        <p><a class="btn small" href="${REPO}/releases">${"Watch releases on GitHub"}</a></p>
      </article>
    </div>
    <h3 class="sub-h">What works where today</h3>
    <div class="table"><table><thead><tr><th scope="col">Part</th><th scope="col">Windows</th><th scope="col">macOS</th><th scope="col">Linux</th></tr></thead><tbody>
      <tr><td>Lens app: dock, top bar, Command, browser, apps, AI</td><td>Beta</td><td>Not yet</td><td>Not yet</td></tr>
      <tr><td>Theme files (<code>.lenstheme</code>)</td><td>Import and export</td><td colspan="2">Plain JSON you can keep and share; nothing reads them there yet</td></tr>
      <tr><td>This website's live demo and Theme lab</td><td colspan="3">Any modern browser</td></tr>
    </tbody></table></div>
  </div>
</section>
<section id="releases" class="sec tight" aria-labelledby="rel-h">
  <div class="inner split">
    <div><h2 id="rel-h">Releases</h2><p class="muted">Signed builds will appear on GitHub, with an updater that checks Lens's signing key.</p><p><a class="btn small" href="${REPO}/releases">GitHub Releases</a>${stars != null ? ` <span class="fine">★ ${fmtStars(stars)} on GitHub</span>` : ""}</p></div>
    <div><p class="label">Recent changes</p><ul class="search-results">${log.slice(0, 8).map(([h, d, s]) => `<li><a href="${REPO}/commit/${h}">${esc(s.replace(/\s*\(#?\d+\)$/, ""))}<span>${esc(d)} · ${h}</span></a></li>`).join("")}</ul></div>
  </div>
</section>
<section id="works-on" class="sec tight" aria-labelledby="wo-h">
  <div class="inner">
    <div class="head"><h2 id="wo-h">Windows 10 or 11</h2><p>Expected support, based on the Windows features each part uses. Testing on real machines is ongoing.</p></div>
    <div class="table"><table><thead><tr><th scope="col">Feature</th><th scope="col">Windows 10</th><th scope="col">Windows 11</th></tr></thead><tbody>${WORKS_ON.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join("")}</tbody></table></div>
  </div>
</section>`;
}
