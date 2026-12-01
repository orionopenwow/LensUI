// Settings saves carry only what a window changed (src/hooks/configPatch.ts), so one window can't
// undo another window's change by saving its older copy of the settings.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyPatch, diffConfig, mergePatch } from "../hooks/configPatch";

const base = {
  dock: { autoHide: "never", iconSize: 48, pinnedApps: [{ id: "a" }, { id: "b" }] },
  theme: { preset: "obsidian", glassOpacity: 0.7 },
  topBar: { enabled: true },
};

describe("config patches", () => {
  test("a diff holds only the changed fields", () => {
    const next = { ...base, dock: { ...base.dock, iconSize: 56 } };
    expect(diffConfig(base, next)).toEqual({ dock: { iconSize: 56 } });
    expect(diffConfig(base, structuredClone(base))).toBeNull();
  });

  test("arrays are sent whole when they differ, and not at all when equal", () => {
    const reordered = { ...base, dock: { ...base.dock, pinnedApps: [{ id: "b" }, { id: "a" }] } };
    expect(diffConfig(base, reordered)).toEqual({ dock: { pinnedApps: [{ id: "b" }, { id: "a" }] } });
    const copied = { ...base, dock: { ...base.dock, pinnedApps: [{ id: "a" }, { id: "b" }] } };
    expect(diffConfig(base, copied)).toBeNull();
  });

  test("with nothing to compare against, the whole settings are sent", () => {
    expect(diffConfig(null, base)).toEqual(base);
  });

  test("an older window's save no longer undoes another window's change", () => {
    // Settings turns the Dock's auto-hide on...
    const fromSettings = diffConfig(base, { ...base, dock: { ...base.dock, autoHide: "always" } });
    const server1 = applyPatch(base, fromSettings);
    // ...while the Dock, still holding the old copy, saves a new icon size.
    const fromDock = diffConfig(base, { ...base, dock: { ...base.dock, iconSize: 60 } });
    const server2 = applyPatch(server1, fromDock);
    expect(server2.dock.autoHide).toBe("always");
    expect(server2.dock.iconSize).toBe(60);
  });

  test("patches queued in a row merge, the later one winning", () => {
    const merged = mergePatch({ dock: { iconSize: 50, autoHide: "smart" } }, { dock: { iconSize: 52 }, theme: { preset: "x" } });
    expect(merged).toEqual({ dock: { iconSize: 52, autoHide: "smart" }, theme: { preset: "x" } });
    expect(mergePatch(null, null)).toBeNull();
  });

  test("applying a patch never changes the object it is applied to", () => {
    const before = structuredClone(base);
    const out = applyPatch(base, { theme: { preset: "alabaster-daylight" } });
    expect(base).toEqual(before);
    expect(out.theme).toEqual({ preset: "alabaster-daylight", glassOpacity: 0.7 });
    expect(out.dock).toBe(base.dock);
  });
});

describe("the settings hook", () => {
  const src = readFileSync("src/hooks/useLensState.ts", "utf8");
  test("saves patches, not the whole settings", () => {
    expect(src).toContain('invoke("save_config_patch_cmd"');
    expect(src).not.toContain('invoke("save_config_cmd"');
  });
  test("never drops another window's change while saving its own", () => {
    // The old listener returned early while a save was pending, then overwrote that change.
    expect(src).not.toMatch(/config-updated[\s\S]{0,200}if \(saveLatest\) return/);
    expect(src).toContain("withLocalChanges(");
  });
});
