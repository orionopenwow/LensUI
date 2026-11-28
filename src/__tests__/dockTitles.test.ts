import { describe, expect, test } from "bun:test";
import { cleanWindowTitle, shortenFileName, truncateWords } from "../dock/titles";

describe("window titles in recent rows", () => {
  test("browser, profile and site suffixes go", () => {
    expect(cleanWindowTitle("Inbox (3) - Gmail - Google Chrome", "chrome")).toBe("Inbox (3) - Gmail");
    expect(cleanWindowTitle("Docs and 3 more pages - Personal - Microsoft​ Edge", "msedge")).toBe("Docs");
    expect(cleanWindowTitle("main.rs - LensUI - Visual Studio Code", "Visual Studio Code")).toBe("main.rs - LensUI");
    expect(cleanWindowTitle('Emil on X: "Hello world" / X - Google Chrome', "chrome")).toBe('Emil on X: "Hello world"');
  });

  test("notification counters, raw links and invisible characters go", () => {
    expect(cleanWindowTitle("(12) Home / X", "chrome")).toBe("Home");
    expect(cleanWindowTitle('Ken on X: "https://t.co/6Yv4INLJim ​Custom launcher"', "chrome")).toBe('Ken on X: "Custom launcher"');
  });

  test("long titles cut at a word and close the quote they opened", () => {
    const t = cleanWindowTitle(
      'Emil on X: "Introducing Orbit Browser I couldn\'t find a new browser that felt fast and quiet so I built one" / X - Google Chrome',
      "chrome",
    );
    expect(t).toBe('Emil on X: "Introducing Orbit Browser I couldn\'t find a new…"');
    expect(Array.from(t).length).toBeLessThanOrEqual(66);
  });

  test("an empty or all-suffix title falls back to the app name", () => {
    expect(cleanWindowTitle("", "Code")).toBe("Code");
    expect(cleanWindowTitle("https://example.com", "chrome")).toBe("chrome");
  });

  test("short titles pass through untouched", () => {
    expect(cleanWindowTitle("Claude", "claude")).toBe("Claude");
  });
});

describe("word-safe truncation", () => {
  test("never splits an emoji or leaves trailing punctuation", () => {
    const s = truncateWords("Party time 🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉, everyone welcome", 16);
    expect(s.endsWith("…")).toBe(true);
    expect(s).not.toMatch(/[\uD800-\uDBFF]…/);
    expect(truncateWords("one, two, three, four, five", 12)).toBe("one, two…");
  });
});

describe("long file names", () => {
  test("keep their extension visible", () => {
    const n = "A really very long quarterly finance report for the board meeting final v3.xlsx";
    const s = shortenFileName(n, 40);
    expect(s.endsWith("….xlsx")).toBe(true);
    expect(Array.from(s).length).toBeLessThanOrEqual(40);
    expect(shortenFileName("plan.md")).toBe("plan.md");
  });
});
