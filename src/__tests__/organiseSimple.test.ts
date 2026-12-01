// Simple cleanup (src/surfaces/desktop/organiseModel.ts): the one-tap default and its preview.
import { describe, expect, test } from "bun:test";
import { simplePlan, simpleView, withoutFolders, files, type DItem } from "../surfaces/desktop/organiseModel";

const item = (name: string, extra: Partial<DItem> = {}): DItem => ({ name, path: `C:\\Users\\a\\Desktop\\${name}`, isDir: false, isShortcut: false, ext: name.includes(".") ? name.split(".").pop()!.toLowerCase() : "", ...extra }) as DItem;
const desk: DItem[] = [
  item("a.png"),
  item("b.jpg"),
  item("c.png"),
  item("d.png"),
  item("tax.pdf"),
  item("song.mp3"),
  item("Steam.lnk", { isShortcut: true }),
  item("Projects", { isDir: true }),
  item("Images", { isDir: true }),
];

describe("Simple cleanup", () => {
  test("defaults: loose files by type into Desktop folders; shortcuts and folders stay", () => {
    const p = simplePlan(desk);
    const dest = new Map(p.entries.map((e) => [e.path.split("\\").pop(), e.dest]));
    expect(dest.get("a.png")).toBe("Images");
    expect(dest.get("tax.pdf")).toBe("Documents");
    expect(dest.get("Steam.lnk")).toBeNull();
    expect(dest.get("Projects")).toBeNull();
    expect(dest.get("Images")).toBeNull();
  });

  test("the before/after counts what the Desktop will show", () => {
    const p = simplePlan(desk);
    const v = simpleView(p, desk, new Set());
    expect(v.before).toBe(9);
    expect(v.moving).toBe(6);
    // Images already exists, so only Documents and Audio and video are new.
    expect(v.newFolders).toBe(2);
    expect(v.after).toBe(9 - 6 + 2);
    const images = v.tiles.find((t) => t.name === "Images")!;
    expect(images.exists).toBe(true);
    expect(images.count).toBe(4);
    expect(images.sample.length).toBe(3);
  });

  test("skipping a folder keeps its files where they are, in the view and in what is applied", () => {
    const p = simplePlan(desk);
    const skip = new Set(["Images"]);
    const v = simpleView(p, desk, skip);
    expect(v.moving).toBe(2);
    expect(v.tiles.find((t) => t.name === "Images")!.skipped).toBe(true);
    const applied = withoutFolders(p, skip);
    expect(applied.entries.filter((e) => e.dest === "Images")).toEqual([]);
    expect(withoutFolders(p, new Set())).toBe(p);
  });

  test("a tidy desktop has nothing to move", () => {
    const tidy = [item("Steam.lnk", { isShortcut: true }), item("Work", { isDir: true })];
    const v = simpleView(simplePlan(tidy), tidy, new Set());
    expect(v.moving).toBe(0);
    expect(v.tiles).toEqual([]);
  });

  test("words", () => {
    expect(files(1)).toBe("1 file");
    expect(files(17)).toBe("17 files");
  });
});
