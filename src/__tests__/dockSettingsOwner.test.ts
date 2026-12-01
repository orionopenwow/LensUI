import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { hidingDockClosesSettings } from "../dock/settingsOwner";

describe("which Dock may close Settings", () => {
  test("the main Dock hiding takes open Settings with it", () => {
    expect(hidingDockClosesSettings("dock", true, false, true)).toBe(true);
  });

  test("an extra Dock on another display never closes Settings", () => {
    expect(hidingDockClosesSettings("dock-1920_0", true, false, true)).toBe(false);
    expect(hidingDockClosesSettings("dock-m2560_m517", true, false, true)).toBe(false);
  });

  test("the watcher's re-send of 'still hidden' is not a hide", () => {
    expect(hidingDockClosesSettings("dock", false, false, true)).toBe(false);
  });

  test("nothing to close when Settings is shut or the Dock is showing", () => {
    expect(hidingDockClosesSettings("dock", true, false, false)).toBe(false);
    expect(hidingDockClosesSettings("dock", true, true, true)).toBe(false);
  });

  test("the Dock page asks the rule instead of closing Settings on every hidden event", () => {
    const src = readFileSync(new URL("../surfaces/DockSurface.tsx", import.meta.url), "utf8");
    const at = src.indexOf('me.listen<boolean>("lens://dock-visible"');
    expect(at).toBeGreaterThan(0);
    const handler = src.slice(at, src.indexOf("});", at));
    expect(handler).toContain("hidingDockClosesSettings(me.label");
  });
});
