import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DOCK_ICON_FETCH_SIZES, iconArtPx, iconFetchBucket, iconFetchPx } from "../dock/iconArt";

const root = join(import.meta.dir, "../..");

describe("Dock icon art (small icons never look squeezed)", () => {
  test("the picture is a whole, even number of pixels near 74 % of the tile's inside", () => {
    for (let tile = 20; tile <= 96; tile++) {
      const art = iconArtPx(tile);
      expect(Number.isInteger(art)).toBe(true);
      expect(art % 2).toBe(0);
      expect(Math.abs(art - (tile - 2) * 0.74)).toBeLessThanOrEqual(1);
    }
    expect(iconArtPx(34)).toBe(24);
    expect(iconArtPx(22)).toBe(14);
    expect(iconArtPx(52)).toBe(38);
    expect(iconArtPx(NaN)).toBe(28);
  });

  test("icons are fetched at least as big as they are drawn, on a small set of sizes", () => {
    for (const dpr of [1, 1.25, 1.5, 1.75, 2, 3]) {
      for (let tile = 22; tile <= 54; tile += 2) {
        const art = iconArtPx(tile);
        const px = iconFetchPx(art, dpr);
        expect(DOCK_ICON_FETCH_SIZES).toContain(px as (typeof DOCK_ICON_FETCH_SIZES)[number]);
        expect(px).toBeGreaterThanOrEqual(Math.min(128, Math.ceil(art * dpr)));
      }
    }
    expect(iconFetchPx(24, 1, 1.6)).toBe(40);
    expect(iconFetchBucket(500)).toBe(128);
    expect(iconFetchPx(24, NaN)).toBe(24);
  });

  test("the sizes match the Rust side", () => {
    const rs = readFileSync(join(root, "src-tauri/src/win_windows.rs"), "utf8");
    const m = rs.match(/DOCK_ICON_SIZES: \[u32; \d+\] = \[([^\]]+)\]/);
    expect(m).not.toBeNull();
    expect(m![1].split(",").map((s) => Number(s.trim()))).toEqual([...DOCK_ICON_FETCH_SIZES]);
  });

  test("the Dock draws pictures at --dock-icon-art and asks for sized icons", () => {
    const css = readFileSync(join(root, "src/surfaces/DockSurface.css"), "utf8");
    expect(css).toMatch(/\.dock-item img \{[^}]*width: var\(--dock-icon-art/);
    const tsx = readFileSync(join(root, "src/surfaces/DockSurface.tsx"), "utf8");
    expect(tsx).toMatch(/"get_icon_for_path", \{ path, size \}/);
    expect(tsx).toMatch(/"--dock-icon-art"/);
  });
});
