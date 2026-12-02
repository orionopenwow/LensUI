import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DOCK_PRESETS, activeDockPreset, applyDockPreset } from "../dock/presets";
import { DOCK_FINISHES, DOCK_EDGES } from "../dock/finishes";
import { DOCK_STYLES } from "../dock/styles";
import { sampleConfig } from "./fixtures";

describe("Dock quick looks", () => {
  test("a few curated looks, each naming a real style, finish and rim", () => {
    expect(DOCK_PRESETS.length).toBe(4);
    for (const p of DOCK_PRESETS) {
      expect(DOCK_STYLES.some((s) => s.id === p.style)).toBe(true);
      expect(DOCK_FINISHES.some((f) => f.id === p.finish)).toBe(true);
      expect(DOCK_EDGES.some((e) => e.id === p.edge)).toBe(true);
    }
  });

  test("applying one sets the style, its icon size, finish and rim, and nothing else", () => {
    const c = sampleConfig();
    const next = applyDockPreset(c, "glass");
    expect(next.dock.style).toBe("floating");
    expect(next.dock.finish).toBe("frost");
    expect(next.dock.edge).toBe("none");
    expect(next.dock.position).toBe(c.dock.position);
    expect(next.dock.autoHide).toBe(c.dock.autoHide);
    expect(next.topBar).toEqual(c.topBar);
    expect(activeDockPreset(next)).toBe("glass");
    expect(activeDockPreset({ ...next, dock: { ...next.dock, finish: "grove" } })).toBe(null);
    expect(applyDockPreset(c, "nope")).toBe(c);
  });

  test("Dock & Bar leads with the quick looks, then Look open and Layout and Behaviour folded", () => {
    const src = readFileSync(join(import.meta.dir, "../themeux/DockTab.tsx"), "utf8");
    const order = ['data-dock-section="presets"', 'id="look"', 'id="layout"', 'id="behaviour"', "<DockAdvanced"].map((k) => src.indexOf(k));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(src).toMatch(/id="layout"[\s\S]*?defaultOpen=\{false\}/);
    expect(src).toMatch(/id="behaviour"[\s\S]*?defaultOpen=\{false\}/);
  });
});
