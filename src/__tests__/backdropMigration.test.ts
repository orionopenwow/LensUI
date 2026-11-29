import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PACK_MAP, noticeText, swapLivingPacks } from "../studio/backdrop/migration";
import { packById } from "../themes/packs";
import type { LensConfig } from "../types/lens";
import { sampleConfig } from "./fixtures";

const RUST = readFileSync(join(import.meta.dir, "..", "..", "src-tauri", "src", "backdrop_migration.rs"), "utf8");

describe("0.6 Backdrop Lab migration (frontend half)", () => {
  test("the pack table matches Lens Core's and every target is a real pack", () => {
    const rust = Object.fromEntries([...RUST.matchAll(/\("(living-[a-z-]+)", "([a-z0-9-]+)"\)/g)].map((m) => [m[1], m[2]]));
    expect(rust).toEqual(PACK_MAP);
    for (const to of Object.values(PACK_MAP)) expect(packById(to)?.id).toBe(to);
  });

  test("every retired scene maps to a preset Backdrop Lab has", async () => {
    const { presetById } = await import("../studio/backdrop/engine/presets");
    for (const m of RUST.matchAll(/\("([a-z-]+)", "([a-z-]+)", "([^"]+)", (true|false)\)/g)) expect(presetById(m[2])?.id).toBe(m[2]);
  });

  test("notice says what it became, with the pack's name", () => {
    expect(noticeText({ fromScene: "aurora", presetName: "Polar Curtain", packFrom: null, packTo: null })).toBe("Live wallpapers now come from Backdrop Lab. Yours is now Polar Curtain.");
    expect(noticeText({ fromScene: "", presetName: "", packFrom: "living-sky", packTo: "tokyo-night" })).toContain(packById("tokyo-night")!.label);
  });

  test("living packs swap in the theme and the day/night schedule; others stay", () => {
    const base = sampleConfig();
    const cfg = { ...base, theme: { ...base.theme, preset: "living-sky" }, themeSchedule: { enabled: true, dayPack: "living-golden-hour", nightPack: "graphite" } } as LensConfig;
    const next = swapLivingPacks(cfg);
    expect(next.theme.preset).toBe("tokyo-night");
    expect(next.themeSchedule?.dayPack).toBe("gruvbox-warm");
    expect(next.themeSchedule?.nightPack).toBe("graphite");
    const plain = { ...base, theme: { ...base.theme, preset: "graphite" }, themeSchedule: null } as LensConfig;
    expect(swapLivingPacks(plain)).toBe(plain);
  });
});
