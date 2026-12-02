// Sleep / Restart / Shut down in the Search panels and Quick Settings (src/ui/PowerButtons.tsx).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { POWER_ARM_MS, POWER_BUTTONS, needsConfirm } from "../ui/PowerButtons";

const root = join(import.meta.dir, "../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("power buttons", () => {
  test("offers Sleep, Restart and Shut down, in that order", () => {
    expect(POWER_BUTTONS.map((p) => p.id)).toEqual(["sleep", "restart", "shutdown"]);
    expect(POWER_BUTTONS.map((p) => p.label)).toEqual(["Sleep", "Restart", "Shut down"]);
  });

  test("Restart and Shut down need a second click; Sleep does not", () => {
    expect(needsConfirm("restart")).toBe(true);
    expect(needsConfirm("shutdown")).toBe(true);
    expect(needsConfirm("sleep")).toBe(false);
    expect(POWER_ARM_MS).toBeGreaterThanOrEqual(2000);
  });

  test("the component only calls power_action_cmd after the confirm check", () => {
    const src = read("src/ui/PowerButtons.tsx");
    const press = src.slice(src.indexOf("const press"), src.indexOf("return (", src.indexOf("const press")));
    expect(press.indexOf("needsConfirm(action) && armed !== action")).toBeGreaterThan(-1);
    expect(press.indexOf("needsConfirm")).toBeLessThan(press.indexOf('invoke("power_action_cmd"'));
    expect(src).not.toContain("title=");
  });

  test("the top bar Search, the Dock search, Quick Settings and the Dock gear's Settings all show them", () => {
    for (const f of ["src/surfaces/CommandPaletteSurface.tsx", "src/dock/DockSearchDrawer.tsx", "src/surfaces/QuickSettingsSurface.tsx", "src/settings/pages/QuickPage.tsx"]) {
      expect(read(f)).toContain("<PowerButtons");
    }
  });

  test("the backend uses Win32 calls, not shutdown.exe or rundll32", () => {
    const rs = read("src-tauri/src/commands/power.rs");
    const cmd = rs.slice(rs.indexOf("// ===== Power actions"), rs.indexOf("// ===== System modules"));
    expect(cmd).toContain("ExitWindowsEx");
    expect(cmd).toContain("SetSuspendState");
    expect(cmd).not.toMatch(/Command::new/);
    expect(cmd).not.toMatch(/EWX_FORCE/);
  });
});
