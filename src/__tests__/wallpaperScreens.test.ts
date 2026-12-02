import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { screensBox, screenShows, spanHint } from "../wallpapers/ScreensPicker";
import { spanBox } from "../surfaces/WallpaperSurface";
import type { WallpaperFile, WallpaperScreen, WallpaperSettings } from "../surfaces/wallpaperTypes";

// Campton's kind of desk: one screen up-left at negative coordinates, the main one, and a 4K
// screen at 175 % to the right (physical px, as Rust reports them).
const screens: WallpaperScreen[] = [
  { key: "m2560_m517", number: 3, x: -2560, y: -517, width: 2560, height: 1440, scale: 1, main: false },
  { key: "0_0", number: 1, x: 0, y: 0, width: 1920, height: 1080, scale: 1, main: true },
  { key: "1920_0", number: 2, x: 1920, y: 0, width: 3840, height: 2160, scale: 1.75, main: false },
];
const files: WallpaperFile[] = [
  { name: "dune.jpg", path: "C:/w/dune.jpg", kind: "image", bytes: 1 },
  { name: "beach.mp4", path: "C:/w/beach.mp4", kind: "video", bytes: 1 },
];
const base = { enabled: true, file: "dune.jpg", scene: "", screens: "same", perScreen: {} } as unknown as WallpaperSettings;

describe("wallpaper on every screen", () => {
  test("the box around every screen", () => {
    expect(screensBox(screens)).toEqual({ x: -2560, y: -517, w: 8320, h: 2677 });
    expect(screensBox([])).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });

  test("each screen says what it shows", () => {
    expect(screenShows(base, screens[2], "C:/w/dune.jpg", files).path).toBe("C:/w/dune.jpg");
    const each = {
      ...base,
      screens: "each",
      perScreen: {
        "1920_0": { show: "file", file: "beach.mp4", fit: "cover" },
        m2560_m517: { show: "windows", file: "", fit: "cover" },
      },
    } as WallpaperSettings;
    expect(screenShows(each, screens[2], "C:/w/dune.jpg", files)).toMatchObject({ kind: "video", label: "beach.mp4" });
    expect(screenShows(each, screens[0], "C:/w/dune.jpg", files)).toMatchObject({ kind: "windows", label: "Windows wallpaper" });
    expect(screenShows(each, screens[1], "C:/w/dune.jpg", files)).toMatchObject({ kind: "image", label: "dune.jpg" });
    const scene = { ...base, scene: "backdrop" } as WallpaperSettings;
    expect(screenShows(scene, screens[2], null, files).kind).toBe("scene");
  });

  test("the span hint asks for a picture as big as the screens together", () => {
    const box = { w: 8320, h: 2677 };
    expect(spanHint(box, null)).toContain("8,320 × 2,677");
    expect(spanHint(box, { w: 3840, h: 2160 })).toContain("look soft");
    expect(spanHint(box, { w: 8640, h: 2800 })).toContain("big enough");
  });

  test("a screen's window shows its own part of the one picture, at any scaling", () => {
    // The 4K screen at 175 %: its window is 2194×1234 CSS px for 3840×2160 physical.
    const st = spanBox({ x: 4480, y: 517, w: 3840, h: 2160, boxW: 8320, boxH: 2677 }, 3840 / 1.75, 2160 / 1.75);
    expect(Math.round(Number(st.left))).toBe(Math.round(-4480 / 1.75));
    expect(Math.round(Number(st.width))).toBe(Math.round(8320 / 1.75));
    // The box's right edge lines up with the window's right edge.
    expect(Math.round(Number(st.left) + Number(st.width))).toBe(Math.round(3840 / 1.75));
  });

  test("other screens' windows never report the accent or run the auto-change clock", () => {
    const src = readFileSync(join(import.meta.dir, "../surfaces/WallpaperSurface.tsx"), "utf8");
    expect(src).toContain('label === "wallpaper"');
    expect(src).toMatch(/if \(!isMain\) return;/);
    expect(src).toMatch(/if \(IDLE_MODE \|\| !isMain\) return;/);
  });
});
