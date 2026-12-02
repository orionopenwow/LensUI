// Search bubble: apps (and open windows, settings, Lens actions) come before files.
// Campton typed "Claude" and got Claude files instead of the Claude app (2026-12-02).
import { describe, expect, test } from "bun:test";
import { rankItems, resultTier, STRONG_MATCH, type SearchItem, type SearchKind } from "../search/engine";

const run = () => {};
const nowSec = 1_800_000_000;
const empty = { items: {}, queries: {} };
const item = (kind: SearchKind, title: string, extra: Partial<SearchItem> = {}): SearchItem => ({
  key: `${kind}:${title}`,
  kind,
  title,
  run,
  ...extra,
});
const fresh = { modified: nowSec - 3600 };

const claudeFiles: SearchItem[] = [
  item("file", "Claude", { ...fresh, ext: "txt" }),
  item("file", "claude.md", fresh),
  item("file", "Claude notes.docx", fresh),
  item("file", "claude-export.json", fresh),
  item("folder", "Claude"),
  item("folder", "Claude Projects"),
];
const claudeApp = item("app", "Claude", { path: "shell:AppsFolder\\Claude_pzs8sxrjxfjjc!Claude" });
const kinds = (q: string, items: SearchItem[], usage = empty) => rankItems(q, items, { usage, nowSec }).map((r) => r.kind);

describe("apps before files", () => {
  test('"Claude" puts the Claude app first, above same-named and recent files', () => {
    const ranked = rankItems("Claude", [...claudeFiles, claudeApp], { usage: empty, nowSec });
    expect(ranked[0].key).toBe(claudeApp.key);
    expect(ranked.slice(1).every((r) => r.kind === "file" || r.kind === "folder")).toBe(true);
  });

  test("every partial spelling of the name finds the app first", () => {
    for (const q of ["c", "cl", "cla", "clau", "claud", "claude", "CLAUDE"]) {
      expect(rankItems(q, [...claudeFiles, claudeApp], { usage: empty, nowSec })[0]?.key).toBe(claudeApp.key);
    }
  });

  test("a file picked often for the same query still stays below the app", () => {
    const learned = {
      items: { "file:claude.md": { c: 40, t: nowSec - 60 } },
      queries: { claude: { "file:claude.md": 40 } },
    };
    const ranked = rankItems("claude", [...claudeFiles, claudeApp], { usage: learned, nowSec });
    expect(ranked[0].key).toBe(claudeApp.key);
    // Learning still orders the files among themselves.
    expect(ranked[1].key).toBe("file:claude.md");
  });

  test("open windows, settings and Lens actions also beat files", () => {
    const items = [
      item("file", "Display settings.png", fresh),
      item("file", "Display", fresh),
      item("setting", "Display", { keywords: "screen resolution scale" }),
      item("window", "Display test - Notepad", { keywords: "notepad" }),
      item("action", "Display arrangement", { keywords: "monitors" }),
    ];
    const ks = kinds("display", items);
    expect(ks.slice(0, 3).sort()).toEqual(["action", "setting", "window"]);
    expect(ks.slice(3)).toEqual(["file", "file"]);
  });

  test("an app matched by its Start-menu folder (keywords) is still placed first", () => {
    const app = item("app", "Claude", { keywords: "Anthropic" });
    expect(rankItems("anthropic", [item("file", "anthropic-invoice.pdf", fresh), app], { usage: empty, nowSec })[0].key).toBe(app.key);
  });

  test("files still show when no app matches", () => {
    const items = [item("app", "Spotify"), item("app", "Steam"), item("file", "Budget 2026.xlsx", fresh), item("folder", "Budgets")];
    expect(kinds("budget", items)).toEqual(["file", "folder"]);
  });

  test("a weak, fuzzy app match does not jump above a file that names the query", () => {
    // "chorme" is a typo of Chrome (typo band, below STRONG_MATCH); the file contains the exact word.
    const items = [item("app", "Google Chrome"), item("file", "chorme-notes.txt", fresh)];
    expect(kinds("chorme", items)).toEqual(["file", "app"]);
  });

  test("specials keep their places around the groups", () => {
    const items = [
      { ...item("web", 'Search the web for "claude"'), special: "bottom" as const },
      ...claudeFiles,
      claudeApp,
      { ...item("calc", "42"), special: "top" as const },
    ];
    const ranked = rankItems("claude", items, { usage: empty, nowSec });
    expect(ranked[0].kind).toBe("calc");
    expect(ranked[1].key).toBe(claudeApp.key);
    expect(ranked[ranked.length - 1].kind).toBe("web");
  });

  test("a full list of files never pushes the app out of the limit", () => {
    const many = Array.from({ length: 200 }, (_, i) => item("file", `claude log ${i}.txt`, fresh));
    const ranked = rankItems("claude", [...many, claudeApp], { usage: empty, nowSec, limit: 30 });
    expect(ranked.length).toBe(30);
    expect(ranked[0].key).toBe(claudeApp.key);
  });

  test("tiers: only launchable kinds with a strong match are lifted", () => {
    expect(resultTier("app", STRONG_MATCH)).toBe(0);
    expect(resultTier("app", STRONG_MATCH - 1)).toBe(1);
    expect(resultTier("window", 1000)).toBe(0);
    expect(resultTier("setting", 900)).toBe(0);
    expect(resultTier("action", 800)).toBe(0);
    expect(resultTier("script", 800)).toBe(0);
    expect(resultTier("file", 1000)).toBe(1);
    expect(resultTier("folder", 1000)).toBe(1);
  });
});
