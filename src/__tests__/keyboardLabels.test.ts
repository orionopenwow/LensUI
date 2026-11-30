import { describe, expect, test } from "bun:test";
import { layoutLabels } from "../components/KeyboardLayoutModule";

describe("keyboard layout chip labels", () => {
  test("unique short names stay as they are", () => {
    expect(layoutLabels([{ id: "a", short: "ENG", name: "English (United States)" }, { id: "b", short: "DEU", name: "German (Germany)" }])).toEqual({ a: "ENG", b: "DEU" });
  });
  test("a repeated short name gets its region", () => {
    expect(layoutLabels([
      { id: "a", short: "ENG", name: "English (United States)" },
      { id: "b", short: "ENG", name: "English (United Kingdom)" },
      { id: "c", short: "ENG", name: "English (Canada)" },
    ])).toEqual({ a: "ENG US", b: "ENG UK", c: "ENG CA" });
  });
  test("no region in the name falls back to a number", () => {
    expect(layoutLabels([{ id: "a", short: "X", name: "X" }, { id: "b", short: "X", name: "X" }])).toEqual({ a: "X 1", b: "X 2" });
  });
});
