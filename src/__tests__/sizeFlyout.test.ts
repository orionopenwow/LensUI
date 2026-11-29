import { describe, expect, test } from "bun:test";
import { choices, customTarget, miniRect, moveFocus, sizeLabel } from "../sizeflyout/model";
import type { SizeFlyoutOpen } from "../types/generated";

const open = (monitors = 1): SizeFlyoutOpen => ({
  seq: 1,
  hwnd: 42,
  title: "Notes",
  app: "notepad",
  aspect: 16 / 9,
  layouts: [
    { id: "left", label: "Left half", frac: [0, 0, 0.5, 1] },
    { id: "right", label: "Right half", frac: [0.5, 0, 0.5, 1] },
  ],
  sizes: [
    [1280, 720],
    [1920, 1080],
  ],
  monitors: Array.from({ length: monitors }, (_, i) => ({ number: i + 1, x: i * 1920, y: 0, w: 1920, h: 1080, current: i === 0 })),
});

describe("size flyout", () => {
  test("choices: layouts, sizes, other monitors, then Restore and Windows snap", () => {
    expect(choices(null)).toEqual([]);
    expect(choices(open()).map((c) => c.target)).toEqual(["layout:left", "layout:right", "size:1280x720", "size:1920x1080", "restore", "windows-snap"]);
    expect(choices(open(3)).map((c) => c.target)).toContain("monitor:3");
    expect(choices(open(3)).map((c) => c.target)).not.toContain("monitor:1");
  });

  test("custom sizes are checked before anything moves", () => {
    expect(customTarget("1366", "768")).toEqual({ target: "size:1366x768" });
    expect("error" in customTarget("abc", "768")).toBe(true);
    expect("error" in customTarget("100", "100")).toBe(true);
    expect("error" in customTarget("20000", "768")).toBe(true);
    expect(sizeLabel(1920, 1080)).toBe("1920 × 1080 (1080p)");
  });

  test("arrows walk the grid, then the rows below it", () => {
    // 10 layouts in a 5-wide grid, then 4 single choices.
    expect(moveFocus(0, "ArrowRight", 14, 5, 10)).toBe(1);
    expect(moveFocus(0, "ArrowDown", 14, 5, 10)).toBe(5);
    expect(moveFocus(6, "ArrowDown", 14, 5, 10)).toBe(10);
    expect(moveFocus(10, "ArrowUp", 14, 5, 10)).toBe(9);
    expect(moveFocus(0, "ArrowLeft", 14, 5, 10)).toBe(0);
    expect(moveFocus(3, "End", 14, 5, 10)).toBe(13);
  });

  test("miniatures stay inside their screen", () => {
    const r = miniRect([0.5, 0, 0.5, 1], 16 / 9);
    expect(r.x).toBeGreaterThan(49);
    expect(r.x + r.w).toBeLessThanOrEqual(97);
    expect(r.y + r.h).toBeLessThanOrEqual(100 / (16 / 9));
  });
});
