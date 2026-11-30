/**
 * Search quick wins shared by every search box (docs/plans/search-0.6.md): filter chips typed as
 * "Files: budget", Tab to complete, and searching settings by meaning ("make text bigger").
 * Pure; useUnifiedSearch applies them, the surfaces only draw the ghost text and handle Tab.
 */
import type { SearchItem, SearchKind } from "./engine";

// ---------------------------------------------------------------------------------------------
// A2: filter chips. A chip is a category name and a colon at the start of the box.
// ---------------------------------------------------------------------------------------------

export interface Category {
  id: string;
  label: string;
  kinds: readonly SearchKind[];
  /** File kinds: only these extensions (lower case, no dot). */
  exts?: readonly string[];
}

export const CATEGORIES: readonly Category[] = [
  { id: "apps", label: "Apps", kinds: ["app"] },
  { id: "windows", label: "Windows", kinds: ["window"] },
  { id: "files", label: "Files", kinds: ["file"] },
  { id: "folders", label: "Folders", kinds: ["folder"] },
  { id: "settings", label: "Settings", kinds: ["setting"] },
  { id: "commands", label: "Commands", kinds: ["action", "script"] },
  { id: "documents", label: "Documents", kinds: ["file"], exts: ["pdf", "doc", "docx", "odt", "rtf", "txt", "md"] },
  { id: "presentations", label: "Presentations", kinds: ["file"], exts: ["ppt", "pptx", "odp", "key"] },
  { id: "spreadsheets", label: "Spreadsheets", kinds: ["file"], exts: ["xls", "xlsx", "xlsm", "ods", "csv"] },
  { id: "images", label: "Images", kinds: ["file"], exts: ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "heic", "tif", "tiff"] },
  { id: "video", label: "Video", kinds: ["file"], exts: ["mp4", "mkv", "mov", "avi", "webm", "wmv", "m4v"] },
  { id: "code", label: "Code", kinds: ["file"], exts: ["ts", "tsx", "js", "jsx", "py", "rs", "cs", "cpp", "c", "h", "java", "go", "json", "html", "css", "ps1", "sh"] },
];

export interface ParsedQuery {
  category: Category | null;
  /** What's left to search for after the chip. */
  text: string;
}

/** "Files: budget" → Files + "budget". Case doesn't matter; an unknown "word:" is just text. */
export function parseChip(query: string): ParsedQuery {
  const m = query.match(/^\s*([a-z]+):\s?(.*)$/is);
  if (m) {
    const name = m[1].toLowerCase();
    const category = CATEGORIES.find((c) => c.id === name || c.label.toLowerCase() === name) ?? null;
    if (category) return { category, text: m[2] };
  }
  return { category: null, text: query };
}

export function chipText(c: Category): string {
  return `${c.label}: `;
}

function extOf(item: SearchItem): string {
  const e = (item.ext || item.path?.match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();
  return e.replace(/^\./, "");
}

/** Keeps items of the chip's category. Specials (calculator, web, shell) stay out of a filtered list. */
export function inCategory(item: SearchItem, c: Category | null): boolean {
  if (!c) return true;
  if (item.special) return false;
  if (!c.kinds.includes(item.kind)) return false;
  return !c.exts || c.exts.includes(extOf(item));
}

/** C2: a chip with nothing typed lists everything in it, A to Z. */
export function browseCategory(items: SearchItem[], c: Category, limit = 200): SearchItem[] {
  const seen = new Set<string>();
  return items
    .filter((i) => inCategory(i, c) && !seen.has(i.key) && (seen.add(i.key), true))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }))
    .slice(0, limit);
}

// ---------------------------------------------------------------------------------------------
// A1: Tab to complete.
// ---------------------------------------------------------------------------------------------

/**
 * What Tab would turn the box into, or null. A category name becomes its chip ("fil" → "Files: ");
 * otherwise the best result whose title starts with what you typed completes it.
 */
export function tabCompletion(query: string, results: readonly SearchItem[]): string | null {
  const { category, text } = parseChip(query);
  const typed = text.trimStart();
  if (!category && typed.length >= 2 && !/\s/.test(typed)) {
    const c = CATEGORIES.find((x) => x.label.toLowerCase().startsWith(typed.toLowerCase()));
    if (c) return chipText(c);
  }
  if (typed.length < 1) return null;
  const best = results.find((r) => !r.special);
  if (!best || best.title.length <= typed.length) return null;
  if (!best.title.toLowerCase().startsWith(typed.toLowerCase())) return null;
  const prefix = category ? chipText(category) : "";
  return prefix + typed + best.title.slice(typed.length);
}

/** The quiet text drawn after the cursor: only the part Tab would add. */
export function ghostSuffix(query: string, completion: string | null): string {
  if (!completion) return "";
  return completion.toLowerCase().startsWith(query.toLowerCase()) ? completion.slice(query.length) : "";
}

// ---------------------------------------------------------------------------------------------
// A3 phase 1: search by meaning, with a hand-written table. Never leaves this PC.
// ---------------------------------------------------------------------------------------------

/** [words in what people type, the title of the setting they mean]. First match wins; more specific first. */
export const MEANINGS: readonly [RegExp, string][] = [
  [/\b(text|font|words?|letters?)\b.*\b(bigger|larger|smaller|size|tiny|small|big|read)\b|\b(bigger|larger|smaller)\b.*\b(text|font|words?)\b/, "Accessibility"],
  [/\b(everything|screen|icons?|things)\b.*\b(bigger|larger|smaller|zoom)\b|\bzoom\b|\bscal(e|ing)\b/, "Display"],
  [/\b(dim|darker|brighter|brightness|too bright)\b/, "Display"],
  [/\b(dark|light)\s*(mode|theme)?\b|\bnight theme\b/, "Colors"],
  [/\b(warm|yellow|blue light|eyes? hurt|eye strain)\b/, "Night light"],
  [/\b(stop|turn off|silence|mute|quiet|disable|fewer)\b.*\b(notifications?|alerts?|pop ?ups?|toasts?)\b|\bdo not disturb\b|\bdnd\b/, "Notifications"],
  [/\b(louder|quieter|volume|speakers?|headphones?|no sound|can'?t hear)\b/, "Sound"],
  [/\b(mic|microphone)\b.*\b(work|hear|not|broken)\b|\bnobody can hear me\b/, "Microphone permissions"],
  [/\b(camera|webcam)\b/, "Camera permissions"],
  [/\b(internet|wifi|wi-fi|online|offline|connect(ion)?)\b/, "Wi-Fi"],
  [/\b(battery|charge|charging|power saving|last longer)\b/, "Power & battery"],
  [/\b(sleep|stay awake|turn off screen|screen off)\b|\bscreen\b.*\b(turn(s|ing)?|going|goes) off\b/, "Power & battery"],
  [/\b(disk|space|storage|full|free up|clean ?up)\b/, "Storage"],
  [/\b(uninstall|remove (an )?app|delete (a )?program)\b/, "Installed apps"],
  [/\b(default browser|open with|always opens? in)\b/, "Default apps"],
  [/\b(starts? (with|at|on) (windows|boot|login)|launch at (startup|login)|slow boot)\b/, "Startup apps"],
  [/\b(password|pin|fingerprint|face unlock|hello)\b/, "Sign-in options"],
  [/\b(wallpaper|desktop picture|background)\b/, "Background"],
  [/\b(accent|highlight colou?r|colou?rs?)\b/, "Colors"],
  [/\b(clock|timezone|time zone|wrong time)\b/, "Date & time"],
  [/\b(language|region|locale)\b/, "Language & region"],
  [/\b(keyboard|typing|autocorrect|spell)\b/, "Typing & keyboard"],
  [/\b(mouse|pointer|cursor) (speed|faster|slower|size)\b|\bscroll (speed|direction)\b/, "Mouse"],
  [/\b(touchpad|trackpad|gestures?)\b/, "Touchpad"],
  [/\b(printer|print(ing)?|scanner)\b/, "Printers & scanners"],
  [/\b(bluetooth|pair|earbuds|airpods)\b/, "Bluetooth & devices"],
  [/\b(updates?|upgrade|patch(es)?)\b/, "Windows Update"],
  [/\b(virus|antivirus|firewall|malware)\b/, "Windows Security"],
  [/\b(copy history|clipboard)\b/, "Clipboard"],
  [/\b(snap|side by side|split screen|alt ?tab)\b/, "Multitasking"],
  [/\b(reset|factory|start over|reinstall windows)\b/, "Recovery"],
  [/\b(specs|what pc|which windows|rename (my )?pc|computer name)\b/, "About this PC"],
  [/\b(narrator|screen reader|magnif(y|ier)|high contrast|colou?r ?blind)\b/, "Accessibility"],
  [/\b(location|gps|where i am)\b/, "Location"],
  [/\b(privacy|permissions?|tracking)\b/, "Privacy & security"],
  [/\b(game mode|gaming|fps)\b/, "Gaming"],
  [/\b(vpn)\b/, "VPN"],
  [/\b(flight|airplane|aeroplane)\b/, "Airplane mode"],
  [/\b(lock screen)\b/, "Lock screen"],
  [/\b(taskbar|tray)\b/, "Taskbar"],
];

/** The title of the setting the person meant, or null. Only applied to settings and commands. */
export function meaningQuery(query: string): string | null {
  const q = query.toLowerCase().trim();
  if (q.length < 3) return null;
  for (const [re, meant] of MEANINGS) if (re.test(q)) return meant;
  return null;
}

/** Kinds that the meaning table can lift. */
export const MEANING_KINDS: ReadonlySet<SearchKind> = new Set<SearchKind>(["setting", "action"]);
