import { describe, expect, test } from "bun:test";
import { rankItems, type SearchItem } from "../search/engine";
import { SETTINGS_PAGES } from "../search/settingsIndex";
import { CATEGORIES, MEANINGS, browseCategory, ghostSuffix, inCategory, meaningQuery, parseChip, tabCompletion } from "../search/quick";

const empty = { items: {}, queries: {} };
const settings: SearchItem[] = SETTINGS_PAGES.map((s) => ({ key: `setting:${s.uri}`, kind: "setting", title: s.title, keywords: s.keywords, run: () => {} }));
const top = (q: string) => rankItems(q, settings, { usage: empty, nowSec: 0 })[0]?.title;

// 40 natural phrases → the Windows Settings page that should come first.
const PHRASES: [string, string][] = [
  ["make text bigger", "Accessibility"],
  ["the words are too small", "Accessibility"],
  ["make everything bigger", "Display"],
  ["zoom the screen", "Display"],
  ["screen is too bright", "Display"],
  ["turn on dark mode", "Colors"],
  ["my eyes hurt at night", "Night light"],
  ["turn off notifications", "Notifications"],
  ["stop pop ups", "Notifications"],
  ["make it louder", "Sound"],
  ["i can't hear anything", "Sound"],
  ["nobody can hear me", "Microphone permissions"],
  ["webcam not working", "Camera permissions"],
  ["no internet", "Wi-Fi"],
  ["make battery last longer", "Power & battery"],
  ["stop the screen turning off", "Power & battery"],
  ["free up space", "Storage"],
  ["disk is full", "Storage"],
  ["uninstall an app", "Installed apps"],
  ["change default browser", "Default apps"],
  ["apps that start with windows", "Startup apps"],
  ["change my password", "Sign-in options"],
  ["set up fingerprint", "Sign-in options"],
  ["change wallpaper", "Background"],
  ["change accent colour", "Colors"],
  ["wrong time on clock", "Date & time"],
  ["change language", "Language & region"],
  ["turn off autocorrect", "Typing & keyboard"],
  ["mouse speed faster", "Mouse"],
  ["trackpad gestures", "Touchpad"],
  ["add a printer", "Printers & scanners"],
  ["pair earbuds", "Bluetooth & devices"],
  ["check for updates", "Windows Update"],
  ["scan for virus", "Windows Security"],
  ["copy history", "Clipboard"],
  ["split screen", "Multitasking"],
  ["factory reset", "Recovery"],
  ["what specs does my pc have", "About this PC"],
  ["turn on airplane", "Airplane mode"],
  ["hide the taskbar", "Taskbar"],
];

describe("search by meaning", () => {
  test.each(PHRASES)("%s → %s", (q, want) => {
    expect(top(q)).toBe(want);
  });
  test("every meaning points at a real settings page", () => {
    const titles = new Set(SETTINGS_PAGES.map((p) => p.title));
    for (const [, t] of MEANINGS) expect(titles.has(t)).toBe(true);
  });
  test("a typed name still beats a meaning", () => {
    const app: SearchItem = { key: "app:dark", kind: "app", title: "Darktable", run: () => {} };
    expect(rankItems("dark", [...settings, app], { usage: empty, nowSec: 0 })[0].title).toBe("Darktable");
  });
  test("short or plain queries are left alone", () => {
    expect(meaningQuery("ab")).toBeNull();
    expect(meaningQuery("spotify")).toBeNull();
  });
});

describe("filter chips", () => {
  test("parse", () => {
    expect(parseChip("Files: budget").category?.id).toBe("files");
    expect(parseChip("files:budget").text).toBe("budget");
    expect(parseChip("http://x").category).toBeNull();
    expect(parseChip("note: hi")).toEqual({ category: null, text: "note: hi" });
  });
  test("file kinds filter by extension; specials drop out", () => {
    const docs = CATEGORIES.find((c) => c.id === "documents")!;
    expect(inCategory({ key: "a", kind: "file", title: "a", ext: ".PDF", run: () => {} }, docs)).toBe(true);
    expect(inCategory({ key: "b", kind: "file", title: "b", path: "C:\\x\\y.png", run: () => {} }, docs)).toBe(false);
    expect(inCategory({ key: "w", kind: "web", title: "w", special: "bottom", run: () => {} }, null)).toBe(true);
    expect(inCategory({ key: "w", kind: "web", title: "w", special: "bottom", run: () => {} }, docs)).toBe(false);
  });
  test("a chip alone browses A to Z", () => {
    const settingsCat = CATEGORIES.find((c) => c.id === "settings")!;
    const list = browseCategory(settings, settingsCat);
    expect(list.length).toBe(SETTINGS_PAGES.length);
    expect(list[0].title).toBe("About this PC");
  });
});

describe("Tab to complete", () => {
  const r = (title: string, special?: "top"): SearchItem => ({ key: title, kind: "app", title, special, run: () => {} });
  test("category names become chips", () => {
    expect(tabCompletion("fil", [])).toBe("Files: ");
    expect(tabCompletion("Set", [r("Settings app")])).toBe("Settings: ");
  });
  test("completes the best result's title, keeping what was typed", () => {
    expect(tabCompletion("lens m", [r("calc", "top"), r("Lens Music")])).toBe("lens music".slice(0, 6) + "usic");
    expect(tabCompletion("Apps: spo", [r("Spotify")])).toBe("Apps: spotify".slice(0, 9) + "tify");
    expect(tabCompletion("xyz", [r("Spotify")])).toBeNull();
    expect(ghostSuffix("lens m", "lens music")).toBe("usic");
    expect(ghostSuffix("abc", null)).toBe("");
  });
});
