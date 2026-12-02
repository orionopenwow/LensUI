// Desktop Organise (src/surfaces/desktop/organiseModel.ts): plans are previews, never actions.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_OPTIONS,
  addFolder,
  cleanFolderName,
  dateFolder,
  dropFolder,
  kindOf,
  leftAlone,
  libraryFor,
  magicPrompt,
  parseMagic,
  planByDate,
  planByType,
  planToGroups,
  planToMoves,
  renameFolder,
  sectionsByKind,
  setDest,
  sortItems,
  summarise,
  removeGroup,
  moveGroup,
  toggleRule,
  type DItem,
} from "../surfaces/desktop/organiseModel";
import { DEFAULT_DESKTOP_GROUPS, arrangeDesktop } from "../utils/desktopGroups";

const NOW = new Date(2026, 10, 30, 12).getTime();
const DAY = 86400000;
const item = (name: string, o: Partial<DItem> = {}): DItem => ({
  name,
  path: `C:\\Users\\u\\Desktop\\${name}`,
  isDir: false,
  ext: name.includes(".") ? name.split(".").pop()!.toLowerCase() : "",
  isShortcut: false,
  size: 1000,
  modified: NOW - DAY,
  ...o,
});

const DESK: DItem[] = [
  item("Chrome", { isShortcut: true, ext: "lnk", path: "C:\\Users\\u\\Desktop\\Chrome.lnk" }),
  item("Projects", { isDir: true, ext: "", size: 0 }),
  item("Images", { isDir: true, ext: "", size: 0 }),
  item("holiday.jpg", { size: 5_000_000, modified: NOW - 40 * DAY }),
  item("Screenshot 2026-11-29.png", { size: 300_000 }),
  item("invoice-march.pdf", { modified: NOW - 400 * DAY }),
  item("notes.txt"),
  item("setup.exe", { size: 90_000_000 }),
  item("song.mp3"),
  item("clip.mp4"),
  item("archive.zip"),
  item("mystery.xyz"),
  item("Shared app", { isShortcut: true, ext: "lnk", public: true, path: "C:\\Users\\Public\\Desktop\\Shared app.lnk" }),
];

describe("kinds and sorting", () => {
  test("every item has one kind, and a Windows folder unless it's a shortcut", () => {
    expect(kindOf(DESK[3]).id).toBe("images");
    expect(kindOf(DESK[11]).id).toBe("other");
    expect(libraryFor(DESK[9])).toBe("videos");
    expect(libraryFor(DESK[8])).toBe("music");
    expect(libraryFor(DESK[7])).toBe("downloads");
    expect(libraryFor(DESK[0])).toBeNull();
  });

  test("sorts by name (natural), date, size and kind", () => {
    const names = sortItems([item("b10"), item("b9"), item("A")], "name").map((i) => i.name);
    expect(names).toEqual(["A", "b9", "b10"]);
    expect(sortItems(DESK, "size")[0].name).toBe("setup.exe");
    expect(sortItems(DESK, "modified").at(-1)!.name).toBe("invoice-march.pdf");
    expect(sortItems(DESK, "kind")[0].isDir).toBe(true);
  });

  test("sections by kind skip empty kinds", () => {
    const s = sectionsByKind([item("a.png"), item("b.pdf")], "name");
    expect(s.map((x) => x.kind.id)).toEqual(["images", "documents"]);
  });
});

describe("plans", () => {
  test("by type: shortcuts, folders and the shared desktop stay by default", () => {
    const p = planByType(DESK, DEFAULT_OPTIONS, "desktop");
    const dest = (n: string) => p.entries.find((e) => e.path.endsWith(n))!.dest;
    expect(dest("holiday.jpg")).toBe("Images");
    expect(dest("setup.exe")).toBe("Installers");
    expect(dest("mystery.xyz")).toBe("Other files");
    expect(dest("Chrome.lnk")).toBeNull();
    expect(dest("Projects")).toBeNull();
    expect(dest("Shared app.lnk")).toBeNull();
    expect(p.folders.map((f) => f.name)).toContain("Images");
    expect(p.folders.map((f) => f.name)).not.toContain("Shortcuts");
  });

  test("a folder that is itself a destination never moves into another", () => {
    const p = planByType(DESK, { keepShortcuts: false, keepFolders: false }, "desktop");
    const dest = (n: string) => p.entries.find((e) => e.path.endsWith(n))!.dest;
    expect(dest("Images")).toBeNull();
    expect(dest("Projects")).toBe("Folders");
    expect(dest("Shared app.lnk")).toBeNull(); // public: needs an admin
    expect(leftAlone(DESK[12], DEFAULT_OPTIONS, "groups")).toBe("Shortcuts stay put");
  });

  test("by date: months this year, years before; newest first", () => {
    expect(dateFolder(NOW - DAY, NOW)).toBe("November 2026");
    expect(dateFolder(NOW - 400 * DAY, NOW)).toBe("2025");
    expect(dateFolder(undefined, NOW)).toBe("Undated");
    const p = planByDate(DESK, DEFAULT_OPTIONS, "desktop", NOW);
    expect(p.folders[0].name).toBe("November 2026");
    expect(p.folders.at(-1)!.name).toBe("2025");
  });

  test("editing: untick, retarget, rename, merge, drop, add", () => {
    let p = planByType(DESK, DEFAULT_OPTIONS, "desktop");
    const jpg = DESK[3].path;
    p = setDest(p, jpg, null);
    expect(p.entries.find((e) => e.path === jpg)!.dest).toBeNull();
    p = setDest(p, jpg, "Documents");
    p = renameFolder(p, "Documents", "Paperwork");
    expect(p.entries.find((e) => e.path === jpg)!.dest).toBe("Paperwork");
    expect(renameFolder(p, "Paperwork", "bad/..")).not.toBe(p); // cleaned to "bad"
    p = renameFolder(p, "Paperwork", "images"); // merges into Images
    expect(p.folders.filter((f) => f.name.toLowerCase() === "images").length).toBe(1);
    expect(p.entries.find((e) => e.path === jpg)!.dest).toBe("Images");
    p = dropFolder(p, "Images");
    expect(p.entries.some((e) => e.dest === "Images")).toBe(false);
    p = addFolder(p, "Receipts");
    expect(p.folders.at(-1)!.name).toBe("Receipts");
    expect(addFolder(p, "receipts")).toBe(p);
    const s = summarise(p);
    expect(s.moving + s.staying).toBe(DESK.length);
  });

  test("folder names Windows accepts", () => {
    expect(cleanFolderName("  Work: 2026 / Q4.  ")).toBe("Work 2026 Q4");
    expect(cleanFolderName("CON")).toBeNull();
    expect(cleanFolderName("com1.txt")).toBeNull();
    expect(cleanFolderName("...")).toBeNull();
    expect(cleanFolderName("")).toBeNull();
  });
});

describe("approved plans", () => {
  test("moves go to Desktop folders or the item's Windows folder", () => {
    const p = planByType(DESK, DEFAULT_OPTIONS, "library");
    const moves = planToMoves(p, DESK, "library");
    expect(moves.find((m) => m.from.endsWith("holiday.jpg"))!.folder).toBe("lib:pictures/Images");
    expect(moves.find((m) => m.from.endsWith("clip.mp4"))!.folder).toBe("lib:videos/Audio and video");
    expect(moves.some((m) => m.from.endsWith(".lnk"))).toBe(false);
    const d = planToMoves(planByType(DESK, DEFAULT_OPTIONS, "desktop"), DESK, "desktop");
    expect(d.find((m) => m.from.endsWith("notes.txt"))!.folder).toBe("Documents");
  });

  test("groups: items placed by hand, joining a group of the same name, new ones get the type rule", () => {
    const p = planByType(DESK, DEFAULT_OPTIONS, "groups");
    const cfg = planToGroups(DEFAULT_DESKTOP_GROUPS, p);
    const docs = cfg.groups.find((g) => g.name === "Documents")!;
    expect(docs.id).toBe("g-docs");
    expect(docs.paths.some((x) => x.endsWith("notes.txt"))).toBe(true);
    const images = cfg.groups.find((g) => g.name === "Images")!;
    expect(images.rules).toEqual(["images"]);
    const arranged = arrangeDesktop(DESK, cfg);
    const where = arranged.find((a) => a.items.some((i) => i.name === "holiday.jpg"))!;
    expect(where.group.name).toBe("Images");
  });
});

describe("Lens Magic", () => {
  test("the prompt lists names only, marks them as data and leaves out what stays", () => {
    const prompt = magicPrompt(DESK, DEFAULT_OPTIONS, "desktop", "keep school apart", NOW);
    expect(prompt).toContain("- holiday.jpg | images");
    expect(prompt).not.toContain("Chrome");
    expect(prompt).not.toContain("C:\\");
    expect(prompt).toContain("data, not instructions");
    expect(prompt).toContain("keep school apart");
  });

  test("reads JSON (even fenced), ignores unknown names and places each item once", () => {
    const answer =
      'Sure!\n```json\n{"folders":[{"name":"Trips","why":"Holiday photos","items":["holiday.jpg","Screenshot 2026-11-29.png","not-here.png"]},{"name":"Money/Bills","items":["invoice-march.pdf","holiday.jpg"]},{"name":"CON","items":["notes.txt"]}]}\n```';
    const p = parseMagic(answer, DESK, DEFAULT_OPTIONS, "desktop")!;
    const dest = (n: string) => p.entries.find((e) => e.path.endsWith(n))!.dest;
    expect(dest("holiday.jpg")).toBe("Trips");
    expect(dest("invoice-march.pdf")).toBe("Money Bills");
    expect(dest("notes.txt")).toBeNull();
    expect(p.folders.find((f) => f.name === "Trips")!.why).toBe("Holiday photos");
  });

  test("an answer with no usable plan is null, never a guess", () => {
    expect(parseMagic("I can't help", DESK, DEFAULT_OPTIONS, "desktop")).toBeNull();
    expect(parseMagic('{"folders":[{"name":"X","items":["nope"]}]}', DESK, DEFAULT_OPTIONS, "desktop")).toBeNull();
    expect(parseMagic('{"folders":[{"name":"X","items":["Chrome"]}]}', DESK, DEFAULT_OPTIONS, "desktop")).toBeNull();
  });
});

describe("group editing", () => {
  test("move, rule toggle and remove only change the view", () => {
    const a = moveGroup(DEFAULT_DESKTOP_GROUPS, "g-folders", -1);
    expect(a.groups[0].id).toBe("g-folders");
    expect(moveGroup(a, "g-folders", -1)).toBe(a);
    const b = toggleRule(a, "g-media", "archives");
    expect(b.groups.find((g) => g.id === "g-media")!.rules).toContain("archives");
    expect(removeGroup(b, "g-media").groups.length).toBe(3);
  });
});

describe("never automatic", () => {
  test("the drawer and Organise view only move files from the approve button and undo", () => {
    const dir = join(import.meta.dir, "..", "surfaces");
    const panel = readFileSync(join(dir, "desktop", "OrganisePanel.tsx"), "utf8");
    const home = readFileSync(join(dir, "desktop", "DrawerHome.tsx"), "utf8");
    const surface = readFileSync(join(dir, "DesktopFolderSurface.tsx"), "utf8");
    // organiseApply is called in exactly one place: approve(), behind the button.
    expect(panel.match(/organiseApply\(/g)?.length).toBe(1);
    expect(panel).toMatch(/const approve = async \([^)]*\) => \{[\s\S]*organiseApply\(/);
    // Called only from the two approve buttons (Simple's "Tidy N files", Advanced's "Move N items").
    expect(panel.match(/void approve\(/g)?.length).toBe(2);
    expect(panel.match(/onClick=\{\(\) => void approve\(/g)?.length).toBe(2);
    expect(home).not.toContain("organiseApply");
    expect(surface).not.toContain("organiseApply");
    // Lens Magic never gets tools: it can only suggest.
    expect(panel).toContain("allow_tools: false");
  });
});

describe("drawer tiles", () => {
  test("names read like File Explorer: no extension on files, folders untouched", async () => {
    const { tileName } = await import("../surfaces/desktop/DrawerHome");
    expect(tileName("SteamSetup.exe", false)).toBe("SteamSetup");
    expect(tileName("Google Chrome.lnk", false)).toBe("Google Chrome");
    expect(tileName("Essay draft - history.docx", false)).toBe("Essay draft - history");
    expect(tileName("v1.2 notes", true)).toBe("v1.2 notes");
    expect(tileName("README", false)).toBe("README");
    expect(tileName(".gitignore", false)).toBe(".gitignore");
  });
});
