import { describe, expect, test } from "bun:test";
import { GROUPS, summary, type RowId } from "../themeux/customise";
import { sampleConfig } from "./fixtures";

const JARGON = /\b[A-Z]-[A-Z]-[A-Z]\b|\.lenstheme|squircle|hairline|obsidian|traffic-|accent-duotone/i;
const ROWS = GROUPS.flatMap((g) => g.rows);

describe("Customise rows", () => {
  test("three groups, eight rows, each with a title and a description", () => {
    expect(GROUPS.map((g) => g.title)).toEqual(["Lens itself", "Your desktop", "Your theme"]);
    expect(ROWS).toHaveLength(8);
    expect(new Set(ROWS.map((r) => r.id)).size).toBe(8);
    for (const r of ROWS) {
      expect(r.title.length).toBeGreaterThan(3);
      expect(r.description.endsWith(".")).toBe(true);
      expect(r.title + r.description).not.toMatch(JARGON);
    }
  });

  test("summaries use plain words for the default config", () => {
    const c = sampleConfig();
    for (const r of ROWS) {
      const s = summary(r.id as RowId, c);
      expect(s.length).toBeGreaterThan(0);
      expect(s).not.toMatch(JARGON);
    }
  });

  test("summaries stay plain for unusual choices", () => {
    const c = sampleConfig();
    c.windowControls = { ...c.windowControls, enabled: true, style: "minimal-dots", order: "red-yellow-green", frameStyle: "neon" };
    c.iconStyle = { ...(c.iconStyle ?? {}), theme: "accent-duotone", shape: "circle" } as typeof c.iconStyle;
    c.theme = { ...c.theme, uiScale: 106, fontFamily: "tech-mono" };
    expect(summary("frames", c)).toBe("Small dots buttons: close first, Mac style · neon border");
    expect(summary("icons", c)).toMatch(/^Two-tone circle tiles · /);
    expect(summary("fonts", c)).toBe("Monospace font · roomy");
    for (const r of ROWS) expect(summary(r.id as RowId, c)).not.toMatch(JARGON);
  });

  test("Dock finish summary names the finish and a rim only when one is chosen", () => {
    const c = sampleConfig();
    c.dock = { ...c.dock, finish: undefined, edge: undefined };
    expect(summary("dockFinish", c)).toBe("Classic");
    c.dock = { ...c.dock, finish: "grove", edge: "chamfer" };
    expect(summary("dockFinish", c)).toBe("Grove · chamfer rim");
    c.dock = { ...c.dock, edge: "none" };
    expect(summary("dockFinish", c)).toBe("Grove");
  });

  test("wallpaper summary names Backdrop Lab presets and pictures", () => {
    const c = sampleConfig();
    expect(summary("wallpaper", c, null)).toMatch(/Windows wallpaper/);
    expect(summary("wallpaper", c, { enabled: false, scene: "", file: null })).toBe("Your Windows wallpaper");
    expect(summary("wallpaper", c, { enabled: true, scene: "backdrop", file: null, presetName: "Lagoon" })).toBe("Backdrop Lab: Lagoon");
    expect(summary("wallpaper", c, { enabled: true, scene: "", file: "beach.jpg" })).toBe("Your picture: beach.jpg");
  });
});

import { GUIDE_INDEX } from "../guide/indexData";
import { searchFor } from "../guide/search";

describe("Customise rows in search", () => {
  const cases: [string, string][] = [
    ["other apps windows", "setting.theme.customise.frames"],
    ["window frames buttons", "setting.theme.customise.frames"],
    ["shape of lens", "setting.theme.customise.shapes"],
    ["dock and app icons", "setting.theme.customise.icons"],
    ["dock finish", "setting.theme.themetab.dock-finish"],
    ["saved shared themes", "setting.theme.customise.saved"],
    ["light and dark through the day", "setting.theme.customise.schedule"],
  ];
  for (const [q, id] of cases) {
    test(`"${q}" finds its row`, () => {
      const hits = searchFor(GUIDE_INDEX).search(q, { limit: 5 }).map((h) => h.entry.id);
      expect(hits).toContain(id);
    });
  }
});
