import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { hidingDockClosesSettings, settingsHostedBy } from "../dock/settingsOwner";

describe("which Dock Settings belongs to", () => {
  test("Settings opened from the main Dock belongs to the main Dock only", () => {
    expect(settingsHostedBy("dock", "dock", true)).toBe(true);
    expect(settingsHostedBy("dock-1920_0", "dock", true)).toBe(false);
  });

  test("Settings opened from another display's Dock belongs to that Dock", () => {
    expect(settingsHostedBy("dock-1920_0", "dock-1920_0", true)).toBe(true);
    expect(settingsHostedBy("dock", "dock-1920_0", true)).toBe(false);
    expect(settingsHostedBy("dock-m2560_m517", "dock-1920_0", true)).toBe(false);
  });

  test("no host yet means the main Dock; shut Settings belongs to nobody", () => {
    expect(settingsHostedBy("dock", "", true)).toBe(true);
    expect(settingsHostedBy("dock", "dock", false)).toBe(false);
  });
});

describe("which Dock may close Settings", () => {
  test("the host Dock hiding takes open Settings with it", () => {
    expect(hidingDockClosesSettings("dock", "dock", true, false, true)).toBe(true);
    expect(hidingDockClosesSettings("dock-1920_0", "dock-1920_0", true, false, true)).toBe(true);
  });

  test("a Dock that is not the host never closes Settings", () => {
    expect(hidingDockClosesSettings("dock-1920_0", "dock", true, false, true)).toBe(false);
    expect(hidingDockClosesSettings("dock-m2560_m517", "dock", true, false, true)).toBe(false);
    expect(hidingDockClosesSettings("dock", "dock-1920_0", true, false, true)).toBe(false);
  });

  test("the watcher's re-send of 'still hidden' is not a hide", () => {
    expect(hidingDockClosesSettings("dock", "dock", false, false, true)).toBe(false);
    expect(hidingDockClosesSettings("dock-1920_0", "dock-1920_0", false, false, true)).toBe(false);
  });

  test("nothing to close when Settings is shut or the Dock is showing", () => {
    expect(hidingDockClosesSettings("dock", "dock", true, false, false)).toBe(false);
    expect(hidingDockClosesSettings("dock", "dock", true, true, true)).toBe(false);
  });

  test("the Dock page asks the rules instead of acting on the bare events", () => {
    const src = readFileSync(new URL("../surfaces/DockSurface.tsx", import.meta.url), "utf8");
    const at = src.indexOf('me.listen<boolean>("lens://dock-visible"');
    expect(at).toBeGreaterThan(0);
    const handler = src.slice(at, src.indexOf("});", at));
    expect(handler).toContain("hidingDockClosesSettings(me.label, settingsHostRef.current");
    expect(src).toContain('listen<string>("lens://settings-host"');
    expect(src).toContain("settingsHostedBy(myLabel, settingsHost, settingsOpen)");
  });
  test("Settings dragged off the Dock stays when the Dock hides", () => {
    expect(hidingDockClosesSettings("dock", "dock", true, false, true, false)).toBe(false);
    expect(hidingDockClosesSettings("dock", "dock", true, false, true, true)).toBe(true);
  });
});
