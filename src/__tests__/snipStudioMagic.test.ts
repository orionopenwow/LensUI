// Magic in the Snip editor (src/snip/studioMagic.ts): the right moves for what's in the snip.
import { describe, expect, test } from "bun:test";
import { classifySnipText, linksIn, magicChips, tableIn } from "../snip/studioMagic";

const ids = (text: string, aiOn = true) => magicChips(text, "en-GB", aiOn).map((c) => c.id);

describe("what the snip's text is", () => {
  test("plain text, code, links, tables and nothing", () => {
    expect(classifySnipText("")).toBe("none");
    expect(classifySnipText("The meeting moved to Thursday at 3pm in room 4.")).toBe("text");
    expect(classifySnipText("const a = 1;\nfunction f() {\n  return a;\n}")).toBe("code");
    expect(classifySnipText("def run():\n    print('hi')\nimport os")).toBe("code");
    expect(classifySnipText("https://example.com/a\nhttps://example.com/b")).toBe("links");
    expect(classifySnipText("Name    Score    City\nAda    10    London\nBo    7    Paris\nCy    9    Rome")).toBe("table");
  });

  test("links are cleaned and get a scheme", () => {
    expect(linksIn("see www.lens.dev/docs, and https://x.io/a.")).toEqual(["https://www.lens.dev/docs", "https://x.io/a"]);
    expect(linksIn("https://a.b https://a.b")).toEqual(["https://a.b"]);
  });

  test("tables need three rows of the same columns", () => {
    expect(tableIn("a | b\nc | d")).toBeNull();
    expect(tableIn("| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |")).toEqual([["a", "b"], ["1", "2"], ["3", "4"]]);
    expect(tableIn("one line of words\nanother line\nand a third")).toBeNull();
  });
});

describe("the Magic chips", () => {
  test("text: copy first, then the Lens Magic moves", () => {
    expect(ids("The meeting moved to Thursday.")).toEqual(["copy_text", "summarize", "translate", "explain"]);
    const t = magicChips("Hallo Welt", "de-DE", true).find((c) => c.id === "translate");
    expect(t?.label).toBe("Translate to German");
  });

  test("code, links and tables get their own moves", () => {
    expect(ids("const a = 1;\nlet b = 2;")).toEqual(["copy_code", "explain_code", "review_code"]);
    expect(ids("https://a.io/x https://b.io/y")).toEqual(["open_link", "copy_links", "summarize"]);
    const csv = magicChips("a\tb\n1\t2\n3\t4", "en", true)[0];
    expect(csv).toMatchObject({ id: "copy_csv", type: "copy", text: "a,b\r\n1,2\r\n3,4" });
  });

  test("without a model only the local moves show", () => {
    expect(ids("The meeting moved to Thursday.", false)).toEqual(["copy_text"]);
    expect(ids("", false)).toEqual([]);
    expect(ids("")).toEqual(["describe_image"]);
  });

  test("only web links are offered to open", () => {
    for (const c of magicChips("go to https://ok.dev now, javascript:alert(1)", "en", true)) {
      if (c.type === "open") expect(c.url.startsWith("https://")).toBe(true);
    }
  });
});
