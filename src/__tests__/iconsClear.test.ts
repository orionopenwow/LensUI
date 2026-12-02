import { describe, expect, test } from "bun:test";
import { iconsClearDesc } from "../surfaces/desktop/IconsClear";

const s = (p: Partial<{ on: boolean; moved: number; stuck: number; autoArrange: boolean; problem: string }>) => ({ on: true, moved: 0, stuck: 0, autoArrange: false, problem: "", ...p });

describe("Keep desktop icons clear: the Settings line", () => {
  test("off, or nothing to say, explains what it does", () => {
    expect(iconsClearDesc(false, s({ moved: 3 }))).toContain("stay exactly where you put them");
    expect(iconsClearDesc(true, null)).toContain("nearest free spot");
    expect(iconsClearDesc(true, s({}))).toContain("nearest free spot");
  });
  test("says how many moved, and that they go back", () => {
    const d = iconsClearDesc(true, s({ moved: 1 }));
    expect(d).toContain("1 icon moved");
    expect(d).toContain("go back");
  });
  test("a packed desktop points to Organise, never a silent failure", () => {
    expect(iconsClearDesc(true, s({ moved: 2, stuck: 5 }))).toContain("5 icons still covered");
    expect(iconsClearDesc(true, s({ stuck: 5 }))).toContain("Organise your desktop");
  });
  test("Auto arrange and read problems are said plainly", () => {
    expect(iconsClearDesc(true, s({ autoArrange: true }))).toContain("Auto arrange icons");
    expect(iconsClearDesc(true, s({ problem: "Lens could not read the desktop icons just now." }))).toBe("Lens could not read the desktop icons just now.");
  });
});
