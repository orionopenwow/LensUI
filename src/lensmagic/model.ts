// Lens Magic (docs/LENS_MAGIC.md): what the Top Bar's orb flyout offers, worked out from what was
// on screen when it opened. Pure, so it is unit-tested (src/__tests__/lensMagic.test.ts).
//
// Rules:
//   * Commands for the app are Lens Command's own commands (the same ids as Lens Mini's tiles), so
//     running one goes through Command: the person's chosen AI, the safety check and approvals.
//   * Window actions only appear when there is an app window to act on, and never for Lens itself.
//   * Nothing here reads the screen or the clipboard; the backend only reports the front app's
//     program name and window title.
import { CATEGORY_LABEL, DEFAULT_TILES, type AppCategory } from "../command/contextProviders";

export interface LensMagicContext {
  hwnd: number;
  process: string;
  appName: string;
  title: string;
  category: string;
  fullscreen: boolean;
  monitors: number;
}

export const NO_CONTEXT: LensMagicContext = { hwnd: 0, process: "", appName: "", title: "", category: "other", fullscreen: false, monitors: 1 };

const CATEGORIES = new Set<AppCategory>(["code", "explorer", "browser", "office", "notes", "terminal", "chat", "lens", "other"]);

export function categoryOf(ctx: LensMagicContext): AppCategory {
  return CATEGORIES.has(ctx.category as AppCategory) ? (ctx.category as AppCategory) : "other";
}

/** Friendly names for well-known programs; otherwise the program name, tidied. */
const APP_NAMES: Record<string, string> = {
  code: "VS Code",
  "code - insiders": "VS Code Insiders",
  msedge: "Edge",
  chrome: "Chrome",
  firefox: "Firefox",
  brave: "Brave",
  explorer: "File Explorer",
  winword: "Word",
  excel: "Excel",
  powerpnt: "PowerPoint",
  outlook: "Outlook",
  olk: "Outlook",
  onenote: "OneNote",
  notepad: "Notepad",
  windowsterminal: "Terminal",
  wt: "Terminal",
  powershell: "PowerShell",
  pwsh: "PowerShell",
  cmd: "Command Prompt",
  "ms-teams": "Teams",
  teams: "Teams",
  devenv: "Visual Studio",
  "lens-ui": "Lens",
  lensui: "Lens",
};

export function friendlyAppName(ctx: LensMagicContext): string {
  const raw = (ctx.appName || ctx.process.split(/[\\/]/).pop() || "").replace(/\.exe$/i, "").trim();
  if (!raw) return "";
  const known = APP_NAMES[raw.toLowerCase()];
  if (known) return known;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Whether there's an app window the flyout can talk about and act on. */
export function hasApp(ctx: LensMagicContext): boolean {
  return ctx.hwnd !== 0 && !!friendlyAppName(ctx) && categoryOf(ctx) !== "lens";
}

export interface MagicCommand {
  /** Lens Command id ("summarise", "ask-page" …), run as "/<id>". */
  id: string;
  label: string;
  /** One line on what it does here. */
  hint: string;
}

const COMMAND_TEXT: Record<string, { label: string; hint: string }> = {
  summarise: { label: "Summarise", hint: "The gist of what you copied or selected" },
  "ask-page": { label: "Ask about this page", hint: "Uses the page from the Lens extension" },
  explain: { label: "Explain", hint: "In plain words" },
  translate: { label: "Translate", hint: "Into your language" },
  extract: { label: "Pull out the facts", hint: "Names, dates, numbers, links" },
  rewrite: { label: "Rewrite", hint: "Clearer, same meaning" },
  fix: { label: "Fix it", hint: "Spelling, grammar or the bug" },
  todo: { label: "Make a to-do list", hint: "Steps from the text" },
  review: { label: "Review code", hint: "Bugs first, then edge cases" },
  "explain-error": { label: "Explain this error", hint: "What failed and how to fix it" },
  transcribe: { label: "Transcribe", hint: "Audio or video files to text" },
  compare: { label: "Compare", hint: "What's different between files" },
};

/** Up to `limit` commands for the app (Lens Mini's tiles for its kind, minus the built-in "ask" and "shelf-add"). */
export function commandsFor(ctx: LensMagicContext, limit = 4): MagicCommand[] {
  const cat = hasApp(ctx) ? categoryOf(ctx) : "other";
  return DEFAULT_TILES[cat]
    .filter((id) => id !== "ask" && id !== "shelf-add" && COMMAND_TEXT[id])
    .slice(0, limit)
    .map((id) => ({ id, ...COMMAND_TEXT[id] }));
}

export interface WindowAction {
  /** magic_window_action verb ("snap:left", "maximize", "pin"…), or "snip" for a window snip. */
  action: string;
  label: string;
  /** One or two words shown under the icon (the full label is its tooltip and accessible name). */
  short: string;
}

/** Window actions for the front app. Moving to another display only with more than one. */
export function windowActionsFor(ctx: LensMagicContext): WindowAction[] {
  if (!hasApp(ctx)) return [];
  const out: WindowAction[] = [
    { action: "snap:left", label: "Snap left", short: "Left" },
    { action: "snap:right", label: "Snap right", short: "Right" },
    { action: "maximize", label: ctx.fullscreen ? "Restore" : "Maximise", short: ctx.fullscreen ? "Restore" : "Maximise" },
    { action: "pin", label: "Keep on top", short: "On top" },
    { action: "snip", label: "Snip this window", short: "Snip" },
  ];
  if (ctx.monitors > 1) out.splice(3, 0, { action: "monitor:next", label: "Move to the next display", short: "Move" });
  return out;
}

/** The line under the title: what Lens Magic is looking at. */
export function contextLine(ctx: LensMagicContext): string {
  if (!hasApp(ctx)) return "Your desktop";
  const name = friendlyAppName(ctx);
  const kind = CATEGORY_LABEL[categoryOf(ctx)];
  return kind && kind !== "App" && kind !== name ? `${name} · ${kind}` : name;
}

/** Questions to start from, for the app in front ("What can I do here?"). */
export function startersFor(ctx: LensMagicContext): string[] {
  const cat = hasApp(ctx) ? categoryOf(ctx) : "other";
  const byCat: Partial<Record<AppCategory, string[]>> = {
    browser: ["Summarise this page", "What does this page say about prices?", "Save this page for later"],
    code: ["Explain the code I copied", "Write a test for this function", "Why might this be slow?"],
    explorer: ["How do I tidy my Downloads?", "Find big files I don't need", "Make a folder for this project"],
    office: ["Make this paragraph shorter", "Turn my notes into an email", "Check my spelling"],
    notes: ["Turn these notes into a to-do list", "Make this sound friendlier", "Summarise what I wrote"],
    terminal: ["What does this error mean?", "How do I undo my last git commit?", "List the biggest folders"],
    chat: ["Help me reply politely", "Summarise this conversation", "Translate this message"],
  };
  return byCat[cat] ?? ["How do I change my wallpaper?", "Put the Dock on the left", "What can Lens do?"];
}

export type QuickId = "snip" | "search" | "command" | "clipboard" | "shelf" | "overview" | "customise" | "dnd";

export interface QuickAction {
  id: QuickId;
  label: string;
  /** Which entry of the shortcuts list (src/keys/shortcuts.ts) teaches its keys, if any. */
  shortcut?: "palette" | "command" | "snip";
}

export const QUICK_ACTIONS: readonly QuickAction[] = [
  { id: "snip", label: "Snip", shortcut: "snip" },
  { id: "search", label: "Search", shortcut: "palette" },
  { id: "command", label: "Command", shortcut: "command" },
  { id: "clipboard", label: "Clipboard" },
  { id: "shelf", label: "Shelf" },
  { id: "overview", label: "Overview" },
  { id: "customise", label: "Customise" },
  { id: "dnd", label: "Quiet" },
];

/** Windows' own keys people ask about most, shown under Lens's in the shortcuts sheet. */
export const WINDOWS_KEYS: readonly { keys: string; what: string }[] = [
  { keys: "Win+Tab", what: "See all your windows and desktops" },
  { keys: "Win+← / Win+→", what: "Snap a window to half the screen" },
  { keys: "Win+V", what: "Clipboard history" },
  { keys: "Win+D", what: "Show the desktop" },
];

/** The text Command runs for a command, with what the person typed (if anything) after it. */
export function commandText(id: string, extra = ""): string {
  const t = extra.trim();
  return `/${id}${t ? " " + t : ""}`;
}

/**
 * What Enter does with the box's text: a "/command" runs as typed; anything else is a question for
 * Lens. Empty text does nothing.
 */
export function askText(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  return t.length > 4000 ? t.slice(0, 4000) : t;
}
