// Test double for @tauri-apps/api/core, used only by the parity harness (tools/parity).
// Every command the surfaces call at startup returns realistic sample data; unknown commands
// resolve to null, so a surface that crashes on null data shows up as a page error.
import { applyThemePack } from "../../../src/themes/packs";
import { applyFeaturedLook, isFeatured } from "../../../src/themes/featured";
import { wallpaperHandlers } from "./wallpapers";
import { emitLocal } from "./event";
import { shellIconFor } from "./shellIcons";
import { placeholderArt } from "../../../src/music/art";
import { applyPatch } from "../../../src/hooks/configPatch";
const params = new URLSearchParams(location.search);
const preset = params.get("preset") || "obsidian";
const W = (globalThis as any);
const base = {
  theme: { preset: "obsidian", accentMode: "custom", customAccent: "#FAFAFA", glassOpacity: 0.96, blurPx: 20, borderRadius: 8, accentTintStrength: 0, customCss: "", fontFamily: "rounded-arial", uiScale: 100, surfaceHex: "" },
  dock: { groundedMarginBottom: 0, iconSize: 40, hoverScale: 1.24, hoverLift: 8, autoHide: "never",
    pinnedApps: [
      { id: "explorer", name: "File Explorer", path: "C:\\Windows\\explorer.exe", iconHint: "folder" },
      { id: "terminal", name: "Terminal", path: "wt.exe", iconHint: "terminal" },
      { id: "notepad", name: "Notepad", path: "notepad.exe", iconHint: "file-text" },
      { id: "tb-chrome", name: "Google Chrome", path: "C:\\x\\Google Chrome.lnk", iconHint: null },
      { id: "tb-code", name: "Visual Studio Code", path: "C:\\x\\Visual Studio Code.lnk", iconHint: null },
      { id: "tb-spotify", name: "Spotify", path: "C:\\x\\Spotify.lnk", iconHint: null },
    ],
    pinnedFolders: [
      { id: "downloads", name: "Downloads", path: "C:\\Users\\u\\Downloads", theme: "accent", viewMode: "grid" },
      { id: "desktop", name: "Desktop", path: "C:\\Users\\u\\Desktop", theme: "obsidian", viewMode: "grid" },
    ] },
  topBar: { enabled: true, autoHide: "overlap", revealDelayMs: 100, hideDelayMs: 350, height: 34, floating: false, showMediaControls: true },
  func: { hideNativeTaskbar: true, runOnStartup: true, paletteHotkey: "Alt+Space", widgetsHotkey: "Alt+W", gamingPause: true, middleClickNewInstance: true, injectedHook: false, trayHost: false, tilingHotkeys: false, clipboardHistory: false, targetMonitor: "primary" },
  windowControls: { enabled: true, style: "traffic-classic", order: "green-yellow-red", position: "top-right", frameBorderEnabled: true, frameStyle: "obsidian-hairline", excludedProcesses: [] },
  iconStyle: { theme: "obsidian-squircle", shape: "squircle" },
  folderStyle: { theme: "accent", globalExplorerOverride: false },
  sessions: [ { id: "main", name: "Main", color: "#2D7D9A", apps: [] }, { id: "focus", name: "Focus", color: "#22C55E", apps: [] }, { id: "creative", name: "Creative", color: "#EAB308", apps: [] } ],
  activeSessionId: "main",
  widgets: { enabledWidgets: ["clock", "telemetry", "notes", "quick-actions"], notes: "Welcome" },
  styledFolders: [], onboardingCompleted: true, themeSchedule: null,
  // `?settingsMode=simple|advanced` shows Settings in that mode (docs/SETTINGS_SIMPLE.md).
  settingsMode: params.get("settingsMode") ?? "advanced",
};
// The hyper suite (tools/hyper) seeds a saved config before a reload, to check settings survive it.
let config: any = JSON.parse(JSON.stringify(W.__lensSeedConfig ?? base));
// ?livePreviews=1: the Dock's hover card shows window previews (the carousel with ?multi=1).
if (params.get("livePreviews")) config.dock.livePreviews = true;
const now = Date.now();
const note = (id: string, title: string, body: string, appName: string, mins: number) => ({ id, title, body, appName, category: "system", tsMs: now - mins * 60000, source: "lens" });
const notes = [
  note("n1", "Build finished", "Lens built in 2 min 14 s.", "Terminal", 2),
  note("n2", "Tests passed", "86 tests, 0 failures.", "Terminal", 5),
  note("n3", "Pushed", "feature/productivity-input", "Terminal", 9),
  note("n4", "Deploy queued", "Pages will update shortly.", "Terminal", 14),
  note("n5", "Theme switched", "Alabaster Daylight is on until sunset.", "Lens", 30),
];
config.theme.preset = preset;
// Community packs (cc-*): apply the whole pack, so the accent and surface match the gallery card.
if (preset.startsWith("cc-") || preset.startsWith("living-")) config = applyThemePack(config, preset);
// ?pack=1: apply any pack whole (accent, radius, icons), as picking it in Settings does.
if (params.get("pack")) config = applyThemePack(config, preset);
// ?look=1: the whole featured look (font, glass, Dock style and feel), as "Apply" does it.
if (params.get("look") && isFeatured(preset)) config = applyFeaturedLook(config, preset);
if (params.get("fileicons")) config = { ...config, func: { ...config.func, fileIcons: params.get("fileicons") } };
// ?shape=expressive|dotmatrix and ?dockStyle=islands: style-layer scenes (tools/parity/styles).
// ?accent=2563EB (a custom accent, no #) and ?accentStrength=subtle|balanced|vivid: accent scenes.
if (params.get("accent")) config.theme = { ...config.theme, accentMode: "custom", customAccent: `#${params.get("accent")}` };
if (params.get("accentStrength")) (config.theme as any).accentStrength = params.get("accentStrength");
if (params.get("shape")) config.theme.shapeStyle = params.get("shape");
if (params.get("dockStyle")) config.dock.style = params.get("dockStyle");
// ?magic=claude|cloud|local: Lens Magic on with that AI (the orb's engine label, Settings).
if (params.get("magic")) (config as any).ai = { ...((config as any).ai ?? {}), enabled: true, provider: params.get("magic"), cloud_preset: "openai", local_model: "llama3.2:3b" };
// ?dockFinish=brushed&dockEdge=chamfer: Dock finishes (src/dock/finishes.ts, tools/parity/finishes).
if (params.get("dockFinish")) config.dock.finish = params.get("dockFinish");
if (params.get("dockEdge")) config.dock.edge = params.get("dockEdge");
// ?magic=dashboard,studioV2,… turns on Magic preview flags (and Tester mode, which shows the
// Settings › About › Magic (preview) section) for the Magic scaffold scenes.
if (params.get("magic")) {
  const on = Object.fromEntries((params.get("magic") || "").split(",").filter(Boolean).map((f) => [f, true]));
  config.tester = { enabled: true };
  config.magicWaves = { dashboard: false, widgets: false, mouse: false, mouseHoldMs: 400, startButton: false, shelfNotes: false, studioV2: false, learn: false, ...on };
}
W.__lensConfig = () => config;
W.__lensSetConfig = (c: any) => { config = c; };
const win = (hwnd: number, title: string, proc: string, exe: string, focused = false) => ({ hwnd, title, processName: proc, exePath: exe, isFocused: focused, isMinimized: false, isMaximized: focused, iconDataUrl: null });
const running = [
  win(101, "Lens UI — Visual Studio Code", "Code.exe", "C:\\x\\Code.exe", true),
  win(102, "Google Chrome", "chrome.exe", "C:\\x\\chrome.exe"),
  win(103, "Spotify Premium", "Spotify.exe", "C:\\x\\Spotify.exe"),
  win(104, "Downloads - File Explorer", "explorer.exe", "C:\\Windows\\explorer.exe"),
];
// ?multi=1: Chrome has three windows (the Dock's window-count dots and window carousel).
if (params.get("multi")) running.push(win(105, "Lens docs — Google Chrome", "chrome.exe", "C:\\x\\chrome.exe"), win(106, "Pull request #120 — Google Chrome", "chrome.exe", "C:\\x\\chrome.exe"));
const apps = ["Blender 5.1", "Audacity", "Android Studio", "7-Zip File Manager", "Adobe Photoshop 2023", "Google Chrome", "Notepad", "Spotify", "Steam", "Visual Studio Code", "Discord", "OBS Studio"].map((n) => ({ name: n, path: `C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\${n}.lnk`, category: "App" }));
// ?ws=groups: Lens workspaces in groups mode, so the Overview shows its workspace strip.
const wsGroups = params.get("ws") === "groups";
const wsDefs = [
  { index: 0, id: "ws-1", name: "Main", color: "#60A5FA", layout: "", windowCount: 2 },
  { index: 1, id: "ws-2", name: "Work", color: "#34D399", layout: "", windowCount: 1 },
  { index: 2, id: "ws-3", name: "Play", color: "#FBBF24", layout: "", windowCount: 1 },
];
const wsStatus = () =>
  wsGroups
    ? { enabled: true, mode: "groups", active: 0, workspaces: wsDefs, desktopCount: 1, appRulesActive: false, note: "" }
    : { enabled: false, active: "1", workspaces: [] };
config.dndSchedule = { enabled: true, ranges: [{ startMin: 1320, endMin: 420, days: [0, 1, 2, 3, 4, 5, 6] }, { startMin: 540, endMin: 720, days: [1, 2, 3, 4, 5] }], autoFullscreen: true };
const handlers: Record<string, (a: any) => any> = {
  // ThumbDesk (Settings › Gaming › Use a controller). ?thumbdesk=off shows the "Get ThumbDesk" state.
  thumbdesk_info: () =>
    params.get("thumbdesk") === "off"
      ? { installed: false, path: null, running: false, status: null, pinned: false }
      : {
          installed: true,
          path: "C:\\Users\\you\\AppData\\Roaming\\LensUI\\apps\\portable\\thumbdesk\\ThumbDesk.exe",
          running: true,
          pinned: true,
          status: { version: "2.3.0", connected: true, controller: "DualSense Wireless Controller", runtimeEnabled: true, guardSuspended: false, voiceListening: false },
        },
  // Wave 4–6 cards (integration): enough realistic data for every Control Center tab.
  list_monitors_cmd: () => [
    { id: "\\\\.\\DISPLAY1", name: "DELL U2723QE", x: 0, y: 0, width: 2560, height: 1440, workX: 0, workY: 0, workWidth: 2560, workHeight: 1392, scale: 1.5, primary: true },
    { id: "\\\\.\\DISPLAY2", name: "LG 27GL850", x: 2560, y: 0, width: 2560, height: 1440, workX: 2560, workY: 0, workWidth: 2560, workHeight: 1440, scale: 1, primary: false },
  ],
  get_keyhook_status_cmd: () => ({ winLauncher: false, altTab: false, active: false, suspended: false, pausedForFullscreen: false, lastProblem: "" }),
  get_ui_scale_support_cmd: () => false,
  get_update_settings_cmd: () => ({ mode: "notify", lastCheckMs: Date.now() - 3600_000 }),
  // ?update=available|downloading|ready|installing shows a Lens update (Top Bar pill, Settings banner).
  get_update_state_cmd: () => {
    const state = params.get("update") || "up-to-date";
    const messages: Record<string, string> = {
      downloading: "Getting 0.6.1 from origin/main",
      installing: "Building the update (about 5 min)",
    };
    return {
      state,
      currentVersion: "0.6.0",
      newVersion: state === "up-to-date" ? null : "0.6.1",
      notes: state === "up-to-date" ? null : "## What's new\n- Restart to update in Settings",
      message: messages[state] ?? "",
      progress: state === "downloading" ? 42 : null,
    };
  },
  list_crash_reports_cmd: () => [],
  ai_status: () => ({
    providers: [
      { id: "script", kind: "script", label: "Offline helper", available: true, model: "", is_local: true, needs_key: false, has_key: false },
      { id: "local", kind: "local", label: "Ollama", available: true, model: "llama3.2:3b", is_local: true, needs_key: false, has_key: false },
      { id: "claude", kind: "claude", label: "Claude", available: true, model: "claude-sonnet-5-5", is_local: false, needs_key: true, has_key: params.get("magic") === "claude" },
      { id: "cloud", kind: "cloud", label: "OpenAI", available: params.get("magic") === "cloud", model: "gpt-4o-mini", is_local: false, needs_key: true, has_key: params.get("magic") === "cloud" },
    ],
    active: params.get("magic") ?? "off",
    privacy: "local_only",
  }),
  ai_usage_log: () => [],
  // Lens Magic (docs/LENS_MAGIC.md). ?magicstore=1 has a few routines and skills saved.
  ai_cloud_presets: () => [
    { id: "openai", label: "OpenAI", default_model: "gpt-4o-mini", key_url: "https://platform.openai.com/api-keys", has_key: params.get("magic") === "cloud" },
    { id: "gemini", label: "Google Gemini", default_model: "gemini-2.5-flash", key_url: "https://aistudio.google.com/apikey", has_key: false },
    { id: "openrouter", label: "OpenRouter", default_model: "openrouter/auto", key_url: "https://openrouter.ai/keys", has_key: false },
    { id: "groq", label: "Groq", default_model: "llama-3.3-70b-versatile", key_url: "https://console.groq.com/keys", has_key: false },
    { id: "mistral", label: "Mistral", default_model: "mistral-small-latest", key_url: "https://console.mistral.ai/api-keys", has_key: false },
  ],
  magic_get: () =>
    params.get("magicstore")
      ? {
          version: 1,
          routines: [
            { id: "r-1", name: "Focus", steps: ["do not disturb for 60 minutes", "volume 20", "open spotify"] },
            { id: "r-2", name: "Wind down", steps: ["night light on", "brightness 40", "make it cosy"] },
            { id: "r-3", name: "Present", steps: ["do not disturb for 2 hours", "show desktop"] },
          ],
          skills: [
            { id: "s-1", name: "Short answers", description: "Any question", instructions: "Answer in three sentences or fewer unless I ask for more. Lead with the answer.", enabled: true, source: "you" },
            { id: "s-2", name: "Release notes", description: "Writing release notes or changelogs", instructions: "Group changes under New, Improved and Fixed.", enabled: false, source: "imported" },
          ],
        }
      : { version: 1, routines: [], skills: [] },
  magic_save: (a: any) => a.store,
  magic_reset: () => null,
  magic_preview_steps: (a: any) =>
    (a.steps ?? []).map((t: string) => {
      const known: [RegExp, string, string][] = [
        [/do not disturb for (\d+) (minutes|hours?)/i, "set_dnd", "Turn on Do not disturb for $1 $2"],
        [/^volume (\d+)/i, "set_volume", "Set the volume to $1%"],
        [/^brightness (\d+)/i, "set_brightness", "Set brightness to $1%"],
        [/night light on/i, "set_night_light", "Turn on night light"],
        [/^open (\w+)/i, "launch_app", "Open $1"],
        [/show desktop/i, "show_desktop", "Show the desktop"],
      ];
      const hit = known.find(([re]) => re.test(t));
      return hit ? { text: t, summary: t.replace(hit[0], hit[2]), tool: hit[1], ok: true } : { text: t, summary: "", tool: null, ok: false };
    }),
  magic_run_routine: () => "ai-mock-routine",
  // The offline intent engine (ai/intent.rs) for a couple of common phrasings.
  ai_intent: (a: any) =>
    /dark mode/i.test(a.text ?? "")
      ? { action: "set_color_mode", args: { mode: "dark", _tool: "set_color_mode" }, confidence: 0.97, summary: "Switch to dark mode" }
      : null,
  ai_run_intent: () => "ai-mock-1",
  clip_status: () => ({ enabled: false, pausedUntilMs: 0, ignoreNext: false, count: 0, pinned: 0, settings: { enabled: false, maxItems: 500, maxDays: 30, maxTotalBytes: 67108864, maxItemBytes: 2097152, excludedApps: ["1password.exe", "bitwarden.exe", "keepassxc.exe"], captureImages: true, captureFiles: true, preferPlainPaste: false } }),
  clip_list: () => [],
  selection_policy_get: () => ({ bubble: false, readOnRequest: true, mode: "deny", apps: ["windowsterminal.exe", "cmd.exe", "powershell.exe", "mstsc.exe", "vmconnect.exe"], maxChars: 20000, version: 2 }),
  // The Magic selection bar and Magic Search (docs/plans/SELECTION_BAR.md).
  selection_bar_state: () => ({ seq: 1, chars: 86, app: "C:\\Program Files\\Microsoft Office\\WINWORD.EXE", category: "office", cut: true, copy: true, paste: true, pastePreview: true, editable: true, smart: { kind: "quantity", preview: "≈ 7.77 mi", value: "12.5 km in mi", action: "smart:convert" } }),
  selection_bar_fit: () => ({ shown: true, above: false }),
  selection_bar_paste_preview: () => "Ship it behind a setting",
  magic_search_last: () => ({ seq: 1, query: "calm technology", action: null, app: "C:\\x\\WINWORD.EXE", editable: true, origin: null, above: false, atMs: 0 }),
  magic_search_web: () => ({
    results: [
      { title: "Calm technology", url: "https://calmtech.com/", snippet: "Technology should require the smallest possible amount of attention.", site: "calmtech.com", favicon: "", sources: ["duckduckgo", "wikipedia"] },
      { title: "Calm technology — Wikipedia", url: "https://en.wikipedia.org/wiki/Calm_technology", snippet: "Interaction designed to occur in the user's periphery.", site: "en.wikipedia.org", favicon: "", sources: ["wikipedia"] },
      { title: "Designing Calm Technology", url: "https://people.csail.mit.edu/rudolph/Teaching/weiser.pdf", snippet: "Weiser and Brown, Xerox PARC, 1995.", site: "people.csail.mit.edu", favicon: "", sources: ["duckduckgo"] },
    ],
    sources: [
      { id: "duckduckgo", label: "DuckDuckGo", host: "html.duckduckgo.com", ok: true, count: 2, error: null },
      { id: "wikipedia", label: "Wikipedia", host: "en.wikipedia.org", ok: true, count: 2, error: null },
    ],
    engineUrl: "https://duckduckgo.com/?q=calm+technology",
    engineName: "DuckDuckGo",
    stub: true,
  }),
  command_templates: () => ({ templates: [], error: null, path: "C:\\Users\\u\\AppData\\Roaming\\LensUI\\commands.json" }),
  shelves_list: () => [{ id: "default", name: "Shelf", created_ms: Date.now(), item_count: 0, approx_tokens: 0 }],
  shelf_list: () => [],
  bridge_status: () => ({ enabled: false, running: false, port: 0, hosts: [{ browser: "chrome", installed: false }, { browser: "edge", installed: false }, { browser: "firefox", installed: false }], urlSchemeInstalled: false, explorerVerbsInstalled: false, chromiumExtensionId: "flioplocnjlfpjbgoekcbdmacpedkaej", firefoxExtensionId: "lens@lensui.app", extraExtensionIds: [], pending: 0, windowsOnly: false }),
  bridge_inbox: () => [],
  claude_code_command: () => "claude mcp add lens -- \"C:\\Program Files\\Lens UI\\lens-ui.exe\" --mcp-stdio",
  transcribe_status: () => [],
  get_mcp_status_cmd: () => ({ running: false, port: 0, connections: 0, command: "C:\\Program Files\\Lens UI\\lens-ui.exe", args: ["--mcp-stdio"], claudeDesktopSnippet: "{}", endpointFile: "" }),
  list_mcp_actions_cmd: () => [],
  get_mcp_audit_cmd: () => [],
  list_top_processes_cmd: () => [
    { pid: 4120, name: "chrome.exe", cpuUsage: 6.4, memoryMb: 812 },
    { pid: 8812, name: "Code.exe", cpuUsage: 3.1, memoryMb: 640 },
    { pid: 2244, name: "lens-ui.exe", cpuUsage: 0.8, memoryMb: 210 },
  ],
  transcribe_settings_get: () => ({
    settings: { whisperBin: null, modelPath: null, ffmpegPath: null, ytdlpPath: null, urlTranscription: false, urlTermsAcknowledged: false, nextToSource: false, defaultLanguage: "auto", threads: null, liveCaptionsExperimental: false },
    tools: { whisperBin: null, modelPath: null, ffmpegPath: null, ytdlpPath: null, ready: false, canDoVideo: false, canDoUrls: false, notes: ["whisper.cpp not found. Point Lens at whisper-cli.exe."] },
    transcriptsDir: "C:\\Users\\u\\AppData\\Roaming\\LensUI\\transcripts",
  }),
  ...wallpaperHandlers,
  get_config: () => config,
  // Several screens (tools/parity/screens): `?screens=3` is a three-screen desk (one up-left at
  // negative coordinates, the main one, a 4K at 175 % to the right); `&wpfile=<name>` picks a
  // picture from wp/, `&wpmode=same|span|each` how it covers the screens.
  wallpaper_screens_cmd: () => {
    const q = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
    const desk = [
      { key: "m2560_m517", number: 3, x: -2560, y: -517, width: 2560, height: 1440, scale: 1, main: false },
      { key: "0_0", number: 1, x: 0, y: 0, width: 1920, height: 1080, scale: 1, main: true },
      { key: "1920_0", number: 2, x: 1920, y: 0, width: 3840, height: 2160, scale: 1.75, main: false },
    ];
    return q.get("screens") === "3" ? desk : [desk[1]];
  },
  get_wallpaper_state_cmd: (args?: { label?: string }) => {
    const wq = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
    const wpfile = wq.get("wpfile");
    if (wpfile) {
      const mode = wq.get("wpmode") ?? "same";
      const kind = /\.(mp4|webm)$/.test(wpfile) ? "video" : "image";
      const perScreen = mode === "each" ? { "1920_0": { show: "file", file: "look-frost-bloom.webp", fit: "cover" }, m2560_m517: { show: "windows", file: "", fit: "cover" } } : {};
      const settings = { enabled: true, file: wpfile, fit: "cover", blur: 0, dim: 0, saturation: 100, pauseWhenCovered: true, pauseOnBattery: true, accentHex: "", followAccent: false, scene: "", sceneOptions: {}, fps: 30, calm: false, interactive: false, ripples: false, workspaceScenes: {}, idleEnabled: false, idleMinutes: 10, idleScene: "", screens: mode, perScreen };
      const slices: Record<string, { x: number; y: number; w: number; h: number }> = {
        "wallpaper-m2560_m517": { x: 0, y: 0, w: 2560, h: 1440 },
        wallpaper: { x: 2560, y: 517, w: 1920, h: 1080 },
        "wallpaper-1920_0": { x: 4480, y: 517, w: 3840, h: 2160 },
      };
      const sl = args?.label ? slices[args.label] : undefined;
      const span = mode === "span" && sl ? { ...sl, boxW: 8320, boxH: 2677 } : null;
      return { settings, path: `wp/${wpfile}`, kind, attached: true, folder: "C:\\Users\\u\\AppData\\Roaming\\LensUI\\wallpapers", screen: "", span };
    }
    // `?ambient=subtle|lively|still` shows the theme backdrop (docs/AMBIENT.md); `&ambientScene=<id>` overrides it.
    const q = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
    const amb = q.get("ambient");
    // `&scene=<id>` shows a Playground scene instead (a living theme's own wallpaper).
    const scene = q.get("scene") || (amb ? "ambient" : "");
    const sceneOptions = amb ? { ambient: { motion: amb, variant: q.get("ambientScene") ?? "auto" } } : {};
    return { settings: { enabled: !!amb || !!scene, file: "", fit: "cover", blur: 0, dim: 0, saturation: 100, pauseWhenCovered: true, pauseOnBattery: true, accentHex: "", followAccent: false, scene, sceneOptions, fps: 30, calm: false, interactive: false, ripples: false, workspaceScenes: {}, idleEnabled: false, idleMinutes: 10, idleScene: "" }, path: null, kind: null, attached: false, folder: "C:\\Users\\u\\AppData\\Roaming\\LensUI\\wallpapers" };
  },
  list_wallpapers_cmd: () => {
    const wq = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
    if (!wq.get("wpfile")) return [];
    return ["panorama.jpg", "look-dune-dusk.webp", "look-frost-bloom.webp", "look-aqua-swoosh.webp", "look-ember-coals.webp"].map((name) => ({ name, path: `wp/${name}`, kind: "image", bytes: 1 }));
  },
  get_battery_cmd: () => ({ hasBattery: true, percent: 76, charging: false, pluggedIn: false, secondsLeft: 12840, batterySaver: false, powerMode: "balanced", powerModeSupported: true, present: true, minutesRemaining: 214 }),
  get_keyboard_layouts_cmd: () => ({ activeId: "04090409", current: "04090409", layouts: [{ id: "04090409", short: "ENG", name: "English (United States)" }, { id: "08090809", short: "ENG", name: "English (United Kingdom)" }] }),
  // Settings hub (Windows pages)
  get_wifi_cmd: () => ({ available: true, reason: "", radioOn: true, adapter: "Intel Wi-Fi 6E AX211", connectedSsid: "Home 5G", networks: [
    { ssid: "Home 5G", signal: 92, bars: 4, secured: true, connected: true, hasProfile: true },
    { ssid: "Home", signal: 80, bars: 3, secured: true, connected: false, hasProfile: true },
    { ssid: "Cafe Guest", signal: 55, bars: 2, secured: false, connected: false, hasProfile: false },
    { ssid: "NETGEAR-7F", signal: 30, bars: 1, secured: true, connected: false, hasProfile: false },
  ] }),
  get_bluetooth_cmd: () => ({ available: true, reason: "", radioOn: true, devices: [
    { name: "WH-1000XM5", address: "AA:BB:CC:00:11:22", connected: true, kind: "audio" },
    { name: "MX Master 3S", address: "AA:BB:CC:00:11:33", connected: true, kind: "input" },
    { name: "Pixel 9", address: "AA:BB:CC:00:11:44", connected: false, kind: "phone" },
  ] }),
  list_audio_devices_cmd: (a: any) => a.flow === "capture"
    ? { flow: "capture", canSwitch: true, devices: [{ id: "in1", name: "Microphone (Yeti)", isDefault: true }, { id: "in2", name: "Headset mic (WH-1000XM5)", isDefault: false }] }
    : { flow: "render", canSwitch: true, devices: [{ id: "out1", name: "Speakers (Realtek)", isDefault: true }, { id: "out2", name: "Headphones (WH-1000XM5)", isDefault: false }] },
  sys_display_modes_cmd: () => [
    { device: "\\\\.\\DISPLAY1", width: 2560, height: 1440, refreshHz: 144, bitsPerPixel: 32 },
    { device: "\\\\.\\DISPLAY2", width: 2560, height: 1440, refreshHz: 60, bitsPerPixel: 32 },
  ],
  sys_startup_list_cmd: () => [
    { name: "Discord", command: "\"C:\\Users\\u\\AppData\\Local\\Discord\\Update.exe\" --processStart Discord.exe", enabled: true },
    { name: "Spotify", command: "C:\\Users\\u\\AppData\\Roaming\\Spotify\\Spotify.exe /minimized", enabled: false },
    { name: "OneDrive", command: "\"C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe\" /background", enabled: true },
  ],
  sys_startup_set_cmd: () => null,
  sys_drives_cmd: () => [
    { root: "C:\\", label: "Windows", kind: "fixed", totalBytes: 1_000_204_886_016, freeBytes: 212_000_000_000 },
    { root: "D:\\", label: "Games", kind: "fixed", totalBytes: 2_000_398_934_016, freeBytes: 120_000_000_000 },
    { root: "E:\\", label: "USB", kind: "removable", totalBytes: 64_000_000_000, freeBytes: 41_000_000_000 },
  ],
  sys_privacy_cmd: () => [
    { capability: "microphone", app: "Discord", inUse: true },
    { capability: "webcam", app: "Zoom", inUse: false },
    { capability: "location", app: "Weather", inUse: false },
  ],
  sys_access_cmd: () => ({ animations: true, highContrast: false, textScale: 100 }),
  sys_time_cmd: () => ({ timeZone: "US Mountain Standard Time", shortTime: "h:mm tt", clock24: false }),
  sys_gaming_cmd: () => ({ gameMode: true }),
  list_plugins_cmd: () => [],
  list_plugin_approvals_cmd: () => [],
  get_tiling_status_cmd: () => ({ enabled: false, layout: "master-stack", tiled: 0, floating: 0 }),
  get_workspaces_status_cmd: wsStatus,
  get_window_workspaces_cmd: () => (wsGroups ? [[101, 0], [102, 1], [103, 2], [104, 0]] : []),
  move_window_to_workspace_cmd: () => wsStatus(),
  get_alt_drag_status_cmd: () => ({ enabled: true, hookActive: true, reinstalls: 0, lastProblem: "" }),
  get_app_summon_status_cmd: () => {
    const b = config.appSummon?.bindings ?? [];
    return b.map((x: any, i: number) => ({ id: x.id, ok: i === 0, message: i === 0 ? "Ready" : "Lens already uses this shortcut." }));
  },
  get_dnd_status_cmd: () => ({ active: true, manual: false, scheduled: true, fullscreen: false, reason: "schedule", untilMin: 420 }),
  set_dnd_schedule_cmd: (a) => { config = { ...config, dndSchedule: a.schedule }; return { active: false, manual: false, scheduled: false, fullscreen: false, reason: "", untilMin: null }; },
  get_search_usage_cmd: () => ({ entries: {} }),
  search_files_cmd: () => [],
  list_user_scripts_cmd: () => [],
  save_config_cmd: (a) => { config = a.newConfig; emitLocal("lens://config-updated", config); return null; },
  save_config_patch_cmd: (a) => { config = applyPatch(config, a.patch); emitLocal("lens://config-updated", config); return config; },
  get_windows_theme: () => ({ accentHex: "#2D7D9A", accentR: 45, accentG: 125, accentB: 154, appsUseLightTheme: false, systemUsesLightTheme: false, transparencyEnabled: true }),
  get_running_windows: () => running,
  get_icon_for_path: () => null,
  // Real Windows file icons (src/icons/fileIcons.tsx): harness stand-ins, see mock/shellIcons.ts.
  get_shell_icon: (a) => shellIconFor(String(a?.path ?? "")),
  // A playing Spotify track with a timeline, for the Dock's music pop-out (DockMusicCard). `?musicArt=1`
  // adds generated artwork (src/music/art.ts, never real album art) so the sound glow takes its
  // colours; without it the glow falls back to the theme accent. `?musicPaused=1` pauses it.
  get_media_now_playing_cmd: () => ({
    hasSession: true, isPlaying: !params.get("musicPaused"), title: "Midnight City", artist: "M83", album: "", sourceApp: "Spotify",
    thumbnailDataUrl: params.get("musicArt") ? placeholderArt("Midnight City", 128) : null,
    positionMs: 74_000, durationMs: 243_000, updatedMs: Date.now(), canSeek: true,
  }),
  media_control_cmd: () => null,
  // Speaker peak for the sound glow and level meter (one number; the pop-out asks ~30×/s while open).
  music_glow_level: () => 0.45 + 0.35 * Math.abs(Math.sin(Date.now() / 260)),
  music_open_search: () => null,
  get_quick_state_cmd: () => ({ volume: 62, muted: false, brightness: 80, nightLightEnabled: false, nightLightWarmth: 40 }),
  list_audio_sessions_cmd: () => [
    { pid: 1, name: "Spotify", volume: 70, muted: false },
    { pid: 2, name: "Chrome", volume: 40, muted: false },
    { pid: 3, name: "Discord", volume: 85, muted: false },
    { pid: 4, name: "Steam", volume: 30, muted: true },
    { pid: 0, name: "System Sounds", volume: 50, muted: false },
  ],
  sys_audio_levels_cmd: () => ({
    masterPeak: 58,
    sessions: [{ pid: 1, active: true, peak: 64 }, { pid: 3, active: true, peak: 22 }, { pid: 2, active: false, peak: 0 }, { pid: 4, active: false, peak: 0 }, { pid: 0, active: false, peak: 0 }],
    mic: { available: true, volume: 72, muted: false, peak: 35 },
  }),
  sys_set_mic_cmd: () => null,
  get_telemetry_cmd: () => ({ cpuUsage: 14, memUsedGb: 9.2, memTotalGb: 32, memPercent: 29, uptimeMinutes: 312, cpuUsagePercent: 14, memoryUsedGb: 9.2, memoryTotalGb: 32, uptimeSeconds: 18720 }),
  scan_installed_apps_cmd: () => apps,
  get_launcher_home_cmd: () => ({ recentFiles: [{ name: "Q4 report.docx", path: "C:\\Users\\u\\Documents\\Q4 report.docx", extension: "docx", modifiedMinutesAgo: 12 }, { name: "logo.png", path: "C:\\Users\\u\\Pictures\\logo.png", extension: "png", modifiedMinutesAgo: 40 }], folders: [{ name: "Downloads", path: "C:\\Users\\u\\Downloads", color: "cobalt", itemCount: 42 }, { name: "Documents", path: "C:\\Users\\u\\Documents", color: "amber", itemCount: 18 }] }),
  list_theme_files_cmd: () => [],
  list_tray_icons_cmd: () => [],
  get_topbar_visible_cmd: () => true,
  // Tests set window.__lensVisible = { settings: true } to play the real window's state.
  is_surface_visible_cmd: (a: any) => !!((W as any).__lensVisible ?? {})[a?.label],
  hide_surface: (a: any) => { const v = ((W as any).__lensVisible ??= {}); v[a?.label] = false; return null; },
  get_dnd_cmd: () => false,
  list_desktop_items_cmd: () => [],
  get_desktop_icons_hidden_cmd: () => true,
  get_window_rules_cmd: () =>
    params.get("styling")
      ? [{ match: "windowsterminal", opacity: 90, inactiveOpacity: 70, frame: "default", corners: "default", exclude: false }]
      : [],
  // Window styling 2.0. `?styling=demo` shows the overlay border + dimming; `?styling=w10` a Windows 10 PC.
  get_window_styling_cmd: () => {
    const mode = params.get("styling");
    const caps = mode === "w10"
      ? { windowsBuild: 19045, nativeBorder: false, roundedCorners: false, overlays: true }
      : { windowsBuild: 26100, nativeBorder: true, roundedCorners: true, overlays: true };
    const settings = mode
      ? { dimInactive: 25, activeBorder: { mode: "overlay", style: "gradient", colors: ["#60A5FA", "#C084FC", "#F472B6"], widthPx: 3, glowPx: 12 }, skipFullscreen: true, exclusions: ["obs64", "steam"], peekDelayMs: 600 }
      : { dimInactive: 0, activeBorder: { mode: "off", style: "solid", colors: ["#60A5FA", "#C084FC"], widthPx: 2, glowPx: 0 }, skipFullscreen: true, exclusions: [], peekDelayMs: 600 };
    return { settings, caps };
  },
  set_window_styling_cmd: (a: any) => a.settings,
  list_pinned_windows_cmd: () => (params.get("styling") ? [{ hwnd: 102, process: "chrome", title: "Google Chrome" }] : []),
  get_shell_mode_status_cmd: () => ({ enabled: false, shellValue: "", exePath: "", explorerRunningAsShell: true, lastBootOk: true }),
  get_notification_center_cmd: () => ({ dnd: false, dndStatus: { active: true, manual: false, scheduled: true, fullscreen: false, reason: "schedule", untilMin: 420 }, items: notes, windows: { status: "unavailable", reason: "Test harness", items: [] } }),
  clipboard_list_cmd: () => ({ entries: [], paused: false }),
  get_training_stats_cmd: () => ({ pairCount: 0, filePath: "", fileSizeBytes: 0, recentPairs: [], macros: [] }),
  get_windhawk_status_cmd: () => ({ installed: false, exePath: null, modSourcePath: "", modInstalledInWindhawk: false }),
  // Lens setup scenes: ?setup=first shows the first-launch setup, ?setup=update the "What's new" path.
  setup_status_cmd: () =>
    params.get("setup") === "first"
      ? { version: "0.5.0", seenVersion: "", onboardingCompleted: false, forced: false }
      : params.get("setup") === "update"
        ? { version: "0.5.0", seenVersion: "0.4.0", onboardingCompleted: true, forced: false }
        : { version: "0.5.0", seenVersion: "0.5.0", onboardingCompleted: true, forced: false },
};
// Magic Dashboard (docs/plans/MAGIC_WAVES.md, wave M1): the window's commands, and with
// ?dashdata=1 a little clearly-invented local data for its lanes (Messages, Feeds, Shelf and
// today's calendar), so the parity scenes show filled lanes. Without it the lanes stay empty.
handlers.dashboard_available = () => !!(config as any).magicWaves?.dashboard;
handlers.open_dashboard = () => null;
handlers.toggle_dashboard = () => true;
handlers.dashboard_hide = () => null;
// Magic Mouse (wave M3): the pointer frames are drawn by Rust; the mock returns simple SVG
// stand-ins (a ring with a tip) so the card renders and animates in the harness.
handlers.magic_mouse_preview = (a: any) => {
  const hc = !!a?.highContrast;
  const frame = (i: number, tip: boolean) => {
    const r = 9 + Math.sin((i / 8) * Math.PI * 2);
    const rim = hc ? "#ffffff" : "#d4d4d8";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><circle cx="18" cy="18" r="${r.toFixed(2)}" fill="#18181b" stroke="${rim}" stroke-width="${hc ? 2 : 1}"/><circle cx="16" cy="16" r="3" fill="#f43f5e"/><circle cx="20" cy="17" r="3" fill="#22c55e"/><circle cx="18" cy="21" r="3" fill="#3b82f6"/>${tip ? `<path d="M2 2 L10 6 L6 10 Z" fill="#18181b" stroke="${rim}"/>` : ""}</svg>`;
    return `data:image/svg+xml;base64,${btoa(svg)}`;
  };
  return [
    { role: "Arrow", label: "Magic pointer", size: 64, hotX: 4, hotY: 4, frames: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => frame(i, true)) },
    { role: "Wait", label: "Busy", size: 64, hotX: 36, hotY: 36, frames: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => frame(i, false)) },
  ];
};
handlers.magic_mouse_status = () => ({ wanted: !!(config as any).magicWaves?.mouse, pointerApplied: !!(config as any).magicWaves?.mouse, gesturesOn: !!(config as any).magicWaves?.mouse, hookLive: false, steppedAside: false, holds: 0, grabs: 0, last: "" });
// Magic Start and Shelf → Notes (wave M4).
handlers.magic_start_available = () => !!(config as any).magicWaves?.startButton;
handlers.toggle_magic_start = () => {
  if (!(config as any).magicWaves?.startButton) throw new Error("The Magic button is off");
  return true;
};
handlers.magic_start_hide = () => null;
handlers.open_windows_start = () => null;
// Lens Magic (the Top Bar orb's flyout, docs/LENS_MAGIC.md): ?magicapp=browser|code|terminal|explorer|none
// picks the app that was "in front" (sample titles only).
{
  const apps: Record<string, [string, string, string]> = {
    browser: ["msedge", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "Sample: Weekend recipes - Microsoft Edge"],
    code: ["Code", "C:\\Users\\Sample\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe", "Sample: app.tsx - Visual Studio Code"],
    terminal: ["WindowsTerminal", "C:\\Program Files\\WindowsApps\\WindowsTerminal.exe", "Sample: PowerShell"],
    explorer: ["explorer", "C:\\Windows\\explorer.exe", "Downloads"],
  };
  const pick = params.get("magicapp") ?? "browser";
  const app = apps[pick];
  const cat: Record<string, string> = { browser: "browser", code: "code", terminal: "terminal", explorer: "explorer" };
  handlers.lens_magic_context = () =>
    app
      ? { hwnd: 4242, appName: app[0], process: app[1], title: app[2], category: cat[pick], fullscreen: false, monitors: 2 }
      : { hwnd: 0, appName: "", process: "", title: "", category: "other", fullscreen: false, monitors: 1 };
  handlers.toggle_lens_magic = () => true;
  handlers.lens_magic_hide = () => null;
  handlers.magic_window_action = () => "Done.";
}
handlers.save_note_export = (a: any) => {
  if (!(config as any).magicWaves?.shelfNotes) throw new Error("Shelf to Notes is off");
  return `C:\\Users\\Sample\\Downloads\\${a?.stem ?? "note"}.${a?.ext ?? "md"}`;
};
if (params.get("dashdata")) {
  const now = Date.now();
  const min = 60_000;
  handlers.messages_inbox = () => [
    { id: "c1", source: "matrix", app: "Matrix", title: "Sample: Design team", unread: 3, mentions: 1, lastPreview: "Sample: can you check the new icons?", lastTs: now - 6 * min, url: "", vip: false, canReply: true },
    { id: "c2", source: "space:discord", app: "Discord", title: "Sample: Lens testers", unread: 12, mentions: 0, lastPreview: null, lastTs: now - 40 * min, url: "", vip: false, canReply: false },
    { id: "c3", source: "space:slack", app: "Slack", title: "Sample: read thread", unread: 0, mentions: 0, lastPreview: null, lastTs: now - 90 * min, url: "", vip: false, canReply: false },
  ];
  handlers.feeds_timeline = () => ({
    items: [
      { key: "f1", source: "Bluesky", kind: "post", author: "Sample Author", authorHandle: null, title: null, text: "Sample: a post you follow about matte desktop design.", media: [], url: "https://example.com/post/1", ts: now - 20 * min, reply: false, replies: null, reposts: null, likes: null, repostedBy: [] },
      { key: "f2", source: "RSS · Sample Blog", kind: "article", author: "", authorHandle: null, title: "Sample: Release notes for a tool you use", text: "What changed this week.", media: [], url: "https://example.com/post/2", ts: now - 3 * 60 * min, reply: false, replies: null, reposts: null, likes: null, repostedBy: [] },
    ],
    hiddenByMutes: 0,
    quiet: false,
    sources: [],
  });
  handlers.shelf_list = () => [
    { id: "sh1", shelf: "default", kind: "selection", title: "Sample: clipped quote", text: "Sample: the quote you saved earlier.", tags: [], pinned: true, local_only: false, created_ms: now - 2 * 60 * min, updated_ms: now, order: 0, chars: 36, approx_tokens: 9, source_app: "Lens Browser" },
  ];
  try {
    const d = new Date();
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const later = new Date(now + 45 * min);
    const hhmm = `${String(later.getHours()).padStart(2, "0")}:${String(later.getMinutes()).padStart(2, "0")}`;
    if (later.getDate() === d.getDate()) localStorage.setItem("lens_calendar_events_v1", JSON.stringify([{ id: "e1", dateKey: key, time: hhmm, title: "Sample: Design review", done: false }]));
  } catch {
    /* no storage in this context */
  }
}
export const calls: string[] = [];
(W as any).__lensCalls = calls;
/** Commands with their arguments, for checks that care which window a call names. */
export const callLog: { cmd: string; args: any }[] = [];
(W as any).__lensCallLog = callLog;
export async function invoke<T = any>(cmd: string, args?: any): Promise<T> {
  calls.push(cmd);
  callLog.push({ cmd, args: args ?? {} });
  const h = handlers[cmd];
  return (h ? h(args ?? {}) : null) as T;
}
export function convertFileSrc(p: string) { return p; }
export function isTauri() { return false; }

// The Desktop tab suite (tools/robust/desktop-tab.mjs, ?dfitems=1): sample desktop items, the
// icons start shown, and the drawer answers with where its tab sits (the fly-out origin). Without
// the flag nothing changes, so the goldens stay as they are.
if (params.get("dfitems") === "1") {
  let hidden = false;
  const items = Array.from({ length: 14 }, (_, i) => {
    const kind = i % 3;
    const name = kind === 0 ? `Project ${i + 1}` : kind === 1 ? `notes-${i + 1}.md` : `App ${i + 1}.lnk`;
    return { name, path: `C:\\Users\\u\\Desktop\\${name}`, isDir: kind === 0, ext: kind === 1 ? "md" : kind === 2 ? "lnk" : "", isShortcut: kind === 2 };
  });
  Object.assign(handlers, {
    list_desktop_items_cmd: () => items,
    get_desktop_icons_hidden_cmd: () => hidden,
    set_desktop_icons_hidden_cmd: (a: any) => (hidden = !!a?.hide),
    set_desktop_folder_expanded_cmd: (a: any) => (a?.expanded ? [42, 230] : [42, 34]),
    desktop_folder_layout_cmd: () => ({ edge: "left" }),
    desktop_folder_drag_cmd: (a: any) => (a?.phase === "end" ? { edge: "left" } : null),
  });
}

// Lens Music for the Now Playing window and Immersive (tools/visual/run.mjs, ?music=1): Music on, a
// playing sample track with generated artwork and original placeholder lyrics. Without the flag the
// music commands answer null as before, so other surfaces' goldens are unchanged.
if (params.get("music") === "1") {
  const T0 = Date.now();
  const now = {
    hasSession: true, sessionId: "Spotify.exe", sourceLabel: "Spotify", title: "Harbour Lights", artist: "The Placeholders", album: "Lens Sessions, Vol. 1",
    artwork: placeholderArt("harbour-lights"), trackKey: "k-harbour", status: "playing", positionMs: 64_000, updatedMs: T0, durationMs: 224_000, rate: 1,
    controls: { play: true, pause: true, next: true, prev: true, seek: true, shuffle: true, repeat: true }, shuffle: false, repeat: "list",
    sessions: [{ id: "Spotify.exe", label: "Spotify", title: "Harbour Lights", playing: true, active: true }], sleepAtMs: null, sleepEndOfTrack: false,
  };
  const lines = ["Neon rain across the harbour", "Every window holds a light", "I keep the radio on low", "So I can hear the city breathe", "Turn the corner, find the morning", "Paper boats along the tide", "Every echo calls me home", "Harbour lights, harbour lights"]
    .map((text, i) => ({ startMs: 48_000 + i * 6_500, text }));
  Object.assign(handlers, {
    music_config_get: () => ({
      enabled: true, priority: ["spotify"], deny: [], allowOnly: [], miniPlayer: "dock", themeFollows: false, themeIntensity: 0.6, restoreDelayS: 20, lyrics: true, lyricsLrclib: true,
      lyricsFolder: null, lyricsOffsetMs: 0, desktopLyrics: false, windowStyle: "expanded", dither: true, sceneReactive: false, history: true, lastfm: false, soundGlow: true, levelMeter: true,
      artTint: true, immersiveIdleS: 3, immersiveGlow: false, immersiveLyrics: true, lyricsTranslate: false, lyricsTranslateTo: "", lyricsView: "original", discord: false, discordAppId: "",
      discordPrivate: false, discordShowProgress: true, setupDone: true,
    }),
    music_now: () => now,
    music_lyrics: () => ({ found: true, synced: true, instrumental: false, lines, source: "lrclib", sourceUrl: null, note: null }),
    music_history: () => [],
    music_lyrics_offset: () => ({ songMs: 0, key: "0123456789abcdef0123456789abcdef" }),
    music_translation_get: () => null,
    music_spotify_status: () => ({ connected: false, clientId: null, redirectUri: "http://127.0.0.1:43117/callback", redirectUris: [], scopes: [] }),
    music_immersive_open: () => null,
    music_immersive_close: () => null,
  });
}

// Dashboard widgets (docs/plans/MAGIC_WAVES.md, wave M2). An in-memory widget store and a mocked
// fetch: nothing here touches the network. ?widgets=sample starts with one widget of each kind
// (clearly invented data); without it the Widgets lane starts empty.
{
  type W = { id: string; galleryId: string; title: string; params: Record<string, string>; hosts: string[]; addedMs: number };
  const store: { fetchOff: boolean; widgets: W[] } = { fetchOff: false, widgets: [] };
  let n = 0;
  const add = (galleryId: string, title: string, params: Record<string, string>, hosts: string[]) => {
    store.widgets.push({ id: `w${++n}`, galleryId, title, params, hosts, addedMs: Date.now() });
  };
  if (params.get("widgets") === "sample") {
    add("weather", "Weather", { place: "Sample City", lat: "33.45", lon: "-112.07", units: "c" }, ["api.open-meteo.com"]);
    add("rss", "News feed", { url: "https://example.com/feed.xml" }, ["example.com"]);
    add("crypto", "Crypto prices", { ids: "bitcoin,ethereum", currency: "usd" }, ["api.coingecko.com"]);
    add("clocks", "World clocks", { zones: "UTC,Europe/London,Asia/Tokyo" }, []);
    add("system", "This PC", {}, []);
  }
  const snap = () => {
    const s = JSON.parse(JSON.stringify(store));
    emitLocal("lens://widgets-changed", s);
    return s;
  };
  const SAMPLE: Record<string, string> = {
    "api.open-meteo.com": JSON.stringify({ current: { temperature_2m: 21.4, weather_code: 2, wind_speed_10m: 9.3 }, daily: { temperature_2m_max: [26.1], temperature_2m_min: [14.8] } }),
    "example.com": `<?xml version="1.0"?><rss><channel><title>Sample Blog</title><item><title>Sample: Release notes for a tool you use</title><link>https://example.com/post/1</link></item><item><title>Sample: Matte desktops are back</title><link>https://example.com/post/2</link></item></channel></rss>`,
    "api.coingecko.com": JSON.stringify({ bitcoin: { usd: 12345.67, usd_24h_change: 1.8 }, ethereum: { usd: 1234.5, usd_24h_change: -0.6 } }),
    "api.github.com": JSON.stringify({ tag_name: "v0.0.0-sample", name: "Sample release", published_at: "2026-01-01T00:00:00Z", html_url: "https://github.com/orionopenwow/LensUI/releases" }),
  };
  handlers.widgets_state = () => JSON.parse(JSON.stringify(store));
  handlers.widgets_add = (a) => (add(a.galleryId, a.title, a.params ?? {}, a.hosts ?? []), snap());
  handlers.widgets_remove = (a) => ((store.widgets = store.widgets.filter((w) => w.id !== a.id)), snap());
  handlers.widgets_move = (a) => {
    const i = store.widgets.findIndex((w) => w.id === a.id);
    const j = i + Math.sign(a.delta);
    if (i >= 0 && j >= 0 && j < store.widgets.length) [store.widgets[i], store.widgets[j]] = [store.widgets[j], store.widgets[i]];
    return snap();
  };
  handlers.widgets_set_params = (a) => (store.widgets.forEach((w) => w.id === a.id && (w.params = a.params)), snap());
  handlers.widgets_revoke_host = (a) => (store.widgets.forEach((w) => w.id === a.id && (w.hosts = w.hosts.filter((h) => h !== a.host))), snap());
  handlers.widgets_set_fetch_off = (a) => ((store.fetchOff = !!a.off), snap());
  handlers.widgets_fetch = (a) => {
    const w = store.widgets.find((x) => x.id === a.id);
    const host = (() => { try { return new URL(a.url).hostname; } catch { return ""; } })();
    if (store.fetchOff) return Promise.reject("Widget fetching is turned off.");
    if (!w || !w.hosts.includes(host)) return Promise.reject(`${host || "That site"} isn't approved for this widget.`);
    return { body: SAMPLE[host] ?? "", contentType: "text/plain", fetchedMs: Date.now(), fromCache: false };
  };
}

// Lens Browser (visual rig: tab modes and the setup). A small, invented sample: no real data.
// `window.__lensBrowserAppearance` / `__lensBrowserSetup` pick the look before the surface loads.
{
  const NOW = Date.UTC(2026, 0, 15, 10, 30);
  const tab = (id: string, url: string, title: string, o: any = {}) => ({ id, spaceId: "s1", folderId: null, url, title, favicon: null, pinned: false, muted: false, audible: false, life: "live", lastActiveMs: NOW - 60_000, order: 0, zoom: 1, scrollY: 0, badge: null, ...o });
  const view = () => ({
    bookmarked: false,
    live: ["t1", "t3"],
    downloads: [],
    unlocked: [],
    glance: null,
    state: {
      version: 1,
      spaces: [{ id: "s1", name: "Work", profile: "space-s1" }, { id: "s2", name: "Home", profile: "space-s2" }],
      folders: [{ id: "f1", spaceId: "s1", name: "Errands", collapsed: false }],
      tabs: [
        tab("t1", "https://mail.example/inbox", "Inbox – Mail", { pinned: true, order: 0 }),
        tab("t2", "https://news.example/", "Morning news", { order: 1 }),
        tab("t3", "https://docs.example/plan", "Q1 plan – Docs", { order: 2 }),
        tab("t4", "https://code.example/lens", "Lens – Code", { order: 3, life: "sleeping" }),
        tab("t5", "https://shop.example/returns", "Returns", { order: 4, folderId: "f1" }),
      ],
      activeSpace: "s1",
      activeTab: "t3",
      bookmarks: [],
      settings: {
        sleepAfterMin: 15, maxLiveTabs: 6, searchUrl: "https://duckduckgo.com/?q={q}", blockTrackers: true, lensContextMenu: true, defaultZoom: 1,
        appearance: { scheme: "auto", accent: null, dither: 40, grain: 20, tabsLayout: "vertical", tabStyle: "dynamic", density: "comfortable", typeface: "lens", ...(W.__lensBrowserAppearance ?? {}) },
        setupSeen: !W.__lensBrowserSetup,
      },
      nextId: 9,
      closed: [],
      splits: [],
    },
  });
  Object.assign(handlers, {
    browser_state: () => view(),
    browser_set_viewport: () => null,
    browser_set_overlay: () => null,
    browser_events: () => [],
    browser_page: () => ({ canBack: true, canForward: false, ready: "complete", error: "", hasVideo: false }),
    browser_history_search: () => [],
    browser_downloads: () => [],
    browser_permissions_waiting: () => [],
    browser_permissions_list: () => ({}),
    browser_shield: () => ({ on: true, site: "docs.example", allowed: false, blocked: 12 }),
    browser_favicons: () => ({}),
    browser_archived: () => [],
    browser_import_detect: () => [{ browser: "chrome", label: "Google Chrome", engine: "chromium", profiles: [{ id: "Default", label: "Default" }] }],
    browser_import_receipts: () => [],
  });
}

// Desktop widgets (docs/features/desktop-widgets.md). An in-memory layout for the `deskwidgets`
// surface. ?desk=sample starts with one widget of each local kind (and a Weather widget from the
// Dashboard sample when ?widgets=sample is set too); ?desk=edit opens edit mode as well. Notes and
// today's calendar get clearly invented sample data. Nothing here touches the network.
{
  // The host window only exists while the flag is on, so opening it bare (the hyper suite) turns
  // the flag on and shows the sample layout.
  if (params.get("surface") === "deskwidgets" && !params.get("magic")) (config as any).magicWaves = { ...((config as any).magicWaves ?? {}), desktopWidgets: true };
  const desk = params.get("desk") ?? (params.get("surface") === "deskwidgets" ? "sample" : null);
  const sample = [
    { id: "clock-1", kind: "clock", size: "small", col: -1, row: -1, params: {} },
    { id: "today-1", kind: "today", size: "medium", col: -1, row: -1, params: {} },
    { id: "music-1", kind: "music", size: "medium", col: -1, row: -1, params: {} },
    { id: "batteries-1", kind: "batteries", size: "small", col: -1, row: -1, params: {} },
    { id: "notes-1", kind: "notes", size: "small", col: -1, row: -1, params: {} },
    { id: "clock-2", kind: "clock", size: "medium", col: -1, row: -1, params: { zones: "local,America/New_York,Europe/London,Asia/Tokyo" } },
    ...(params.get("widgets") === "sample" ? [{ id: "weather-1", kind: "weather", size: "small", col: -1, row: -1, params: { ref: "w1" } }] : []),
  ];
  const state = {
    key: "DISPLAY1@1920x1080",
    items: desk === "sample" || desk === "edit" ? sample : [{ id: "clock-1", kind: "clock", size: "small", col: -1, row: -1, params: {} }],
    editing: desk === "edit",
  };
  const on = () => !!(config as any).magicWaves?.desktopWidgets;
  handlers.desktop_widgets_available = () => on();
  handlers.desktop_widgets_state = () => {
    if (!on()) return Promise.reject("Turn on desktop widgets first.");
    return { key: state.key, items: JSON.parse(JSON.stringify(state.items)), editing: state.editing, shown: true, covered: false };
  };
  handlers.desktop_widgets_save = (a) => {
    if (!on()) return Promise.reject("Turn on desktop widgets first.");
    state.items = JSON.parse(JSON.stringify(a.items ?? []));
    return state.items;
  };
  handlers.desktop_widgets_hits = (a) => {
    (W as any).__deskHits = a;
    return null;
  };
  handlers.desktop_widgets_edit = (a) => {
    if (!on()) return Promise.reject("Turn on desktop widgets first.");
    state.editing = a.on === null || a.on === undefined ? !state.editing : !!a.on;
    emitLocal("lens://deskwidgets-edit", state.editing);
    return state.editing;
  };
  handlers.desktop_widgets_status = () => ({ running: on(), shown: on(), editing: state.editing, covered: false, clickThrough: true, hiddenReason: null, key: state.key, rect: [0, 0, 1920, 1040], hwnd: 0, widgets: state.items.length });
  if (desk) {
    const now = Date.now();
    handlers.shelves_list = () => [
      { id: "default", name: "Shelf", created_ms: now, item_count: 0, approx_tokens: 0 },
      { id: "notes", name: "Notes", created_ms: now, item_count: 2, approx_tokens: 20 },
    ];
    handlers.shelf_list = (a) =>
      a?.shelf === "notes"
        ? [
            { id: "n1", shelf: "notes", kind: "text", title: "Sample: Groceries", text: "Sample: Groceries\nOat milk, lemons, coffee", tags: ["lens-note"], pinned: false, local_only: false, created_ms: now - 3_600_000, updated_ms: now - 60_000, order: 0, chars: 40, approx_tokens: 10 },
            { id: "n2", shelf: "notes", kind: "text", title: "Sample: Design review", text: "Sample: Design review\nBring the new Dock sketches", tags: ["lens-note"], pinned: false, local_only: false, created_ms: now - 7_200_000, updated_ms: now - 600_000, order: 1, chars: 44, approx_tokens: 11 },
          ]
        : [];
    try {
      const d = new Date();
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      localStorage.setItem(
        "lens_calendar_events_v1",
        JSON.stringify([
          { id: "e1", dateKey: key, time: "09:30", title: "Sample: Stand-up", done: false },
          { id: "e2", dateKey: key, time: "13:00", title: "Sample: Design review", done: false },
          { id: "e3", dateKey: key, time: "", title: "Sample: Water the plants", done: false },
        ]),
      );
    } catch {
      /* no storage in this context */
    }
  }
}

// Lens Mobile (?mobile=on | pair), camera gestures (?gestures=on), the Lens Arcade (docs/MOBILE.md).
{
  const mobileOn = params.get("mobile");
  if (mobileOn) (config as any).mobile = { enabled: true, level: "full" };
  if (params.get("gestures")) (config as any).gestures = { enabled: true, when: "media", sensitivity: 3, off: [] };
  const now = Date.now();
  const info = () => ({
    on: !!mobileOn,
    pairUrl: mobileOn === "pair" ? `http://192.168.1.20:43121/#p=0123456789abcdef.${"Q".repeat(43)}` : null,
    pairExpiresMs: mobileOn === "pair" ? now + 4.6 * 60_000 : null,
    address: "192.168.1.20:43121",
    level: "full",
    devices: mobileOn
      ? [
          { id: "a1", name: "iPhone", addedMs: now - 3 * 864e5, lastSeenMs: now, connected: true },
          { id: "b2", name: "Pixel 8", addedMs: now - 10 * 864e5, lastSeenMs: now - 2 * 3600e3, connected: false },
        ]
      : [],
    connected: mobileOn ? 1 : 0,
    note: null,
  });
  for (const k of ["mobile_status", "mobile_set_on", "mobile_pair", "mobile_cancel_pair", "mobile_remove_device", "mobile_set_level"]) handlers[k] = info;
  handlers.mobile_players = () => (mobileOn ? [{ player: 1, name: "iPhone" }, { player: 2, name: "Pixel 8" }] : []);
  for (const k of ["mobile_game_push", "open_arcade_cmd", "arcade_close", "gestures_apply", "gestures_practice", "gestures_state", "gestures_hand", "gestures_points"]) handlers[k] = () => null;
  handlers.gestures_should_watch = () => ({ watch: false, games: false, sensitivity: 3 });
}

// Desktop drawer and Organise (src/surfaces/desktop). The `desktopfolder` surface gets a cluttered
// sample desktop; Organise moves happen in memory with a journal, so undo works in the harness.
// ?ai=on makes Lens Magic available (Ollama on this PC) and answers with a fixed suggestion.
{
  const D = "C:\\Users\\u\\Desktop\\";
  const now = Date.now();
  const day = 86400000;
  const f = (name: string, o: Record<string, unknown> = {}) => ({
    name, path: D + name, isDir: false, ext: name.includes(".") ? name.split(".").pop()!.toLowerCase() : "", isShortcut: false, size: 240_000, modified: now - 2 * day, public: false, ...o,
  });
  const lnk = (name: string, pub = false) => f(name, { path: (pub ? "C:\\Users\\Public\\Desktop\\" : D) + name + ".lnk", ext: "lnk", isShortcut: true, size: 2_000, public: pub });
  let desk = params.get("surface") === "desktopfolder" && params.get("desk") !== "empty" ? [
    lnk("Google Chrome"), lnk("Spotify"), lnk("Visual Studio Code"), lnk("Steam", true),
    f("Projects", { isDir: true, ext: "", size: 0, modified: now - 1 * day }),
    f("Lens screenshots", { isDir: true, ext: "", size: 0, modified: now - 6 * day }),
    f("Screenshot 2026-11-29 211403.png", { size: 1_400_000, modified: now - 1 * day }),
    f("Screenshot 2026-11-28 090211.png", { size: 1_250_000, modified: now - 2 * day }),
    f("holiday-lisbon-04.jpg", { size: 4_800_000, modified: now - 60 * day }),
    f("logo-final-v3.svg", { size: 18_000, modified: now - 9 * day }),
    f("Invoice 2026-10.pdf", { size: 210_000, modified: now - 35 * day }),
    f("Tax return 2025.pdf", { size: 880_000, modified: now - 300 * day }),
    f("Essay draft - history.docx", { size: 54_000, modified: now - 3 * day }),
    f("Budget.xlsx", { size: 31_000, modified: now - 12 * day }),
    f("notes.txt", { size: 2_100, modified: now }),
    f("dock-theme.json", { size: 3_400, modified: now - 4 * day }),
    f("build.ps1", { size: 1_800, modified: now - 4 * day }),
    f("SteamSetup.exe", { size: 2_300_000, modified: now - 20 * day }),
    f("OBS-Studio-31-Installer.exe", { size: 140_000_000, modified: now - 18 * day }),
    f("photos-backup.zip", { size: 920_000_000, modified: now - 90 * day }),
    f("podcast-ep12.mp3", { size: 48_000_000, modified: now - 7 * day }),
    f("clip-2026-11-21.mp4", { size: 310_000_000, modified: now - 9 * day }),
    f("random.bin", { size: 64_000, modified: now - 400 * day }),
  ] : [];
  const runs: any[] = [];
  handlers.list_desktop_items_cmd = () => JSON.parse(JSON.stringify(desk));
  handlers.get_desktop_icons_hidden_cmd = () => params.get("icons") !== "shown";
  handlers.desktop_organise_history = () => [...runs].reverse();
  handlers.desktop_reveal_cmd = () => null;
  // Keep desktop icons clear (icon_room): ?iconroom=stuck shows a packed desktop.
  handlers.icon_room_status = () =>
    params.get("iconroom") === "stuck"
      ? { on: true, moved: 2, stuck: 5, autoArrange: false, problem: "" }
      : { on: config.func?.iconsClearOfBars !== false, moved: 3, stuck: 0, autoArrange: false, problem: "" };
  handlers.desktop_organise_apply = (a: any) => {
    const moves = (a?.moves ?? []) as { from: string; folder: string }[];
    const done = moves.map((m) => ({ from: m.from, to: D + m.folder.replace(/^lib:/, "").replace(/\//g, "\\") + "\\" + m.from.split("\\").pop() }));
    desk = desk.filter((i) => !moves.some((m) => m.from === i.path));
    for (const name of new Set(moves.filter((m) => !m.folder.startsWith("lib:")).map((m) => m.folder.split("/")[0]))) {
      if (!desk.some((i) => i.name === name)) desk.push(f(name, { isDir: true, ext: "", size: 0, modified: Date.now() }));
    }
    const run = { id: `run-${runs.length + 1}`, label: a?.label ?? "", at: Date.now(), moves: done, created: [], undone: false };
    if (done.length) runs.push(run);
    return { run: done.length ? run : null, skipped: [] };
  };
  handlers.desktop_organise_undo = () => {
    const r = runs.at(-1);
    if (r) r.undone = true;
    return { restored: r?.moves.length ?? 0, skipped: [] };
  };
  if (params.get("ai") === "on") {
    const base = handlers.ai_status;
    handlers.ai_status = () => ({ ...base(), active: "local" });
    handlers.ai_ask = () => {
      const id = "ai-desk-1";
      const answer = JSON.stringify({
        folders: [
          { name: "Lens work", why: "Screenshots, theme and build files for Lens", items: ["Screenshot 2026-11-29 211403.png", "Screenshot 2026-11-28 090211.png", "dock-theme.json", "build.ps1", "logo-final-v3.svg"] },
          { name: "Money", why: "Invoices, taxes and the budget", items: ["Invoice 2026-10.pdf", "Tax return 2025.pdf", "Budget.xlsx"] },
          { name: "School", why: "Coursework", items: ["Essay draft - history.docx"] },
          { name: "Installers", why: "Setup files you can delete once installed", items: ["SteamSetup.exe", "OBS-Studio-31-Installer.exe"] },
          { name: "Memories", why: "Trips and backups", items: ["holiday-lisbon-04.jpg", "photos-backup.zip"] },
        ],
      });
      setTimeout(() => {
        emitLocal("lens://ai/delta", { id, text: answer });
        emitLocal("lens://ai/done", { id, provider: "local", model: "llama3.2:3b" });
      }, Number(params.get("aiDelay") ?? 300));
      return id;
    };
  }
}
