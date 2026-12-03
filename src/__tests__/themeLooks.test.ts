import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LOOK_PACKS } from "../themes/looks/packs";
import { BAR_INK, FONT_STACKS, LOOK_FONTS, lookRootState, lookTextTokens, validateLook } from "../themes/looks/look";
import { applyThemePack, contrastRatio, customPackDefinition, packById, validateCustomPack } from "../themes/packs";
import { exportLensTheme, exportLensThemeAsCustomPack, importLensTheme } from "../themes/lenstheme";
import { DOCK_EDGES, DOCK_FINISHES } from "../dock/finishes";
import { presetById } from "../studio/backdrop/engine/presets";
import { DOCK_STYLES } from "../dock/styles";
import { sampleConfig } from "./fixtures";

const opts = (p: (typeof LOOK_PACKS)[number]) => ({
  base: p.base,
  light: p.scheme === "light",
  finishes: DOCK_FINISHES.map((f) => f.id),
  edges: DOCK_EDGES.map((e) => e.id),
});

describe("theme looks: the built-in set", () => {
  test("sixteen looks, unique ids and labels, each in a family", () => {
    expect(LOOK_PACKS.length).toBe(16);
    expect(new Set(LOOK_PACKS.map((p) => p.id)).size).toBe(16);
    expect(new Set(LOOK_PACKS.map((p) => p.label)).size).toBe(16);
    for (const p of LOOK_PACKS) {
      expect(p.tier).toBe("Looks");
      expect(p.id.startsWith("look-")).toBe(true);
      expect(["Linux", "Windows", "Mac", "Retro", "Art"]).toContain(p.family!);
      expect(p.description?.length ?? 0).toBeGreaterThan(20);
      expect(packById(p.id)).toBe(p);
    }
  });

  test("every look survives its own validator unchanged (nothing in a built-in is dropped)", () => {
    for (const p of LOOK_PACKS) {
      expect(validateLook(p.look, opts(p))).toEqual(p.look!);
    }
  });

  test("every look names a real Backdrop Lab wallpaper and a real Dock style", () => {
    const styles = DOCK_STYLES.map((s) => s.id as string);
    for (const p of LOOK_PACKS) {
      const w = presetById(p.look?.wallpaper);
      expect(w, `${p.id} wallpaper`).toBeTruthy();
      expect(w!.group).toBe("Looks");
      if (p.dockStyle) expect(styles, p.id).toContain(p.dockStyle);
    }
  });

  test("text, title bars and bars all read at 4.5:1 or better", () => {
    for (const p of LOOK_PACKS) {
      const L = p.look!;
      const base = p.base!;
      if (L.text) expect(contrastRatio(L.text, base), `${p.id} text`).toBeGreaterThanOrEqual(4.5);
      const tok = lookTextTokens(L.text ?? (p.scheme === "light" ? "#18181B" : "#FAFAFA"), base);
      expect(contrastRatio(tok.secondary, base), `${p.id} secondary`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tok.muted, base), `${p.id} muted`).toBeGreaterThanOrEqual(3);
      if (L.chromeInk && L.chrome !== "stripes") {
        expect(contrastRatio(L.chromeInk, L.chromeFrom!), `${p.id} chrome from`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(L.chromeInk, L.chromeTo ?? L.chromeFrom!), `${p.id} chrome to`).toBeGreaterThanOrEqual(4.5);
      }
      if (L.bar && L.bar !== "theme" && L.barFrom) {
        const ink = BAR_INK[L.barInk ?? (p.scheme === "light" ? "dark" : "light")];
        expect(contrastRatio(ink, L.barFrom), `${p.id} bar`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink, L.barTo ?? L.barFrom), `${p.id} bar to`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test("looks keep within the safety ranges (roundness 0–20, glass 40–100%)", () => {
    for (const p of LOOK_PACKS) {
      expect(p.radius).toBeGreaterThanOrEqual(0);
      expect(p.radius).toBeLessThanOrEqual(20);
      if (p.glass !== undefined) {
        expect(p.glass).toBeGreaterThanOrEqual(0.4);
        expect(p.glass).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("theme looks: validation of untrusted looks", () => {
  test("non-objects are refused; unknown keys and ids are dropped", () => {
    expect(validateLook(null)).toBeNull();
    expect(validateLook("scanlines")).toBeNull();
    expect(validateLook([1, 2])).toBeNull();
    const out = validateLook({ texture: "lava", glow: "laser", edge: "zigzag", font: "Comic Sans", css: "body{}", style: "x" });
    expect(out).toEqual({});
  });

  test("CSS can't ride in through colours, fonts or the wallpaper id", () => {
    const out = validateLook({
      font: "x;}body{display:none",
      textureColor: "red;background:url(http://x)",
      edgeColor: "#fff",
      chromeFrom: "url(javascript:1)",
      glow: "neon",
      glowColors: ["#33CCFF", "expression(alert(1))", "#9D7BFF"],
      wallpaper: "../../etc/passwd",
    })!;
    expect(out.font).toBeUndefined();
    expect(out.textureColor).toBeUndefined();
    expect(out.edgeColor).toBeUndefined();
    expect(out.chromeFrom).toBeUndefined();
    expect(out.glowColors).toEqual(["#33CCFF", "#9D7BFF"]);
    expect(out.wallpaper).toBeUndefined();
  });

  test("numbers are clamped", () => {
    const out = validateLook({ texture: "grain", textureAmount: 9, glow: "soft", glowAmount: -3, edge: "solid", edgeWidth: 40, shadow: "hard", shadowOffset: 99, tracking: 2 })!;
    expect(out.textureAmount).toBe(1);
    expect(out.glowAmount).toBe(0);
    expect(out.edgeWidth).toBeLessThanOrEqual(4);
    expect(out.shadowOffset).toBeLessThanOrEqual(12);
    expect(out.tracking).toBeLessThanOrEqual(0.3);
  });

  test("unreadable pairs are left out rather than shipped", () => {
    const out = validateLook({ text: "#111111", chrome: "solid", chromeFrom: "#000000", chromeInk: "#222222", bar: "solid", barFrom: "#FAFAFA", barInk: "light" }, { base: "#09090B" })!;
    expect(out.text).toBeUndefined();
    expect(out.chromeInk).toBeUndefined();
    expect(out.barInk).toBeUndefined();
  });

  test("display-only faces never become the body font", () => {
    expect(validateLook({ font: "heavy" })!.font).toBeUndefined();
    expect(validateLook({ display: "heavy" })!.display).toBe("heavy");
  });

  test("dock finishes and edges must exist", () => {
    const o = { finishes: DOCK_FINISHES.map((f) => f.id), edges: DOCK_EDGES.map((e) => e.id) };
    expect(validateLook({ dock: { finish: "unobtainium", edge: "laser" } }, o)!.dock).toBeUndefined();
    const real = DOCK_FINISHES[1].id;
    expect(validateLook({ dock: { finish: real } }, o)!.dock?.finish).toBe(real);
  });

  test("every font id has a stack", () => {
    for (const f of LOOK_FONTS) expect(FONT_STACKS[f].length).toBeGreaterThan(4);
  });
});

describe("theme looks: what lands on <html>", () => {
  test("no look, no attributes", () => {
    const s = lookRootState(undefined, "#33CCFF");
    expect(Object.keys(s.attrs).length).toBe(0);
  });

  test("phosphor turns on scanlines, the glow and square corners", () => {
    const p = packById("look-phosphor")!;
    const s = lookRootState(p.look, p.accent, false, p.base);
    expect(s.attrs.look).toBe("on");
    expect(s.attrs.lookTexture).toBe("scanlines");
    expect(s.attrs.lookGlow).toBe("phosphor");
    expect(s.attrs.lookSquare).toBe("on");
    expect(s.vars["--look-tex"]).toContain("gradient");
  });

  test("values are only validated colours and generated gradients (no url() except inline SVG noise)", () => {
    for (const p of LOOK_PACKS) {
      const s = lookRootState(p.look, p.accent, p.scheme === "light", p.base);
      for (const [k, v] of Object.entries(s.vars)) {
        expect(v, `${p.id} ${k}`).not.toMatch(/[;{}]|javascript:|expression\(/i);
        const urls = v.match(/url\((?!"data:image\/svg\+xml|%23)/g);
        expect(urls, `${p.id} ${k}`).toBeNull();
      }
    }
  });
});

describe("theme looks: applying and leaving", () => {
  test("applying a look brings its font, glass and blur, and never touches the Dock", () => {
    const before = sampleConfig();
    const p = packById("look-phosphor")!;
    const after = applyThemePack(before, p.id);
    expect(after.theme.preset).toBe(p.id);
    expect(after.theme.fontFamily).toBe(p.look!.font!);
    expect(after.dock.style).toBe(before.dock.style);
    expect(after.dock.finish).toBe(before.dock.finish);
    if (p.glass !== undefined) expect(after.theme.glassOpacity).toBe(p.glass);
  });

  test("leaving a look for a plain pack puts back the Lens defaults it set", () => {
    const frost = packById("look-frost-glass")!;
    const on = applyThemePack(sampleConfig(), frost.id);
    expect(on.theme.blurPx).toBe(frost.blur!);
    const off = applyThemePack(on, "obsidian");
    expect(off.theme.fontFamily).toBe("rounded-arial");
    expect(off.theme.glassOpacity).toBe(0.96);
    expect(off.theme.blurPx).toBe(20);
  });

  test("a font the user picked after the look is kept when they switch away", () => {
    const on = applyThemePack(sampleConfig(), "look-ember-terminal");
    const mine = { ...on, theme: { ...on.theme, fontFamily: "editorial-serif" } };
    expect(applyThemePack(mine, "obsidian").theme.fontFamily).toBe("editorial-serif");
  });
});

describe("theme looks: .lenstheme", () => {
  test("a built-in look exports by id and imports back", () => {
    const on = applyThemePack(sampleConfig(), "look-bevel-95");
    const file = JSON.parse(JSON.stringify(exportLensTheme(on, "Mine")));
    expect(file.theme.preset).toBe("look-bevel-95");
    const back = importLensTheme(sampleConfig(), file);
    expect(back.theme.preset).toBe("look-bevel-95");
    expect(back.theme.fontFamily).toBe("classic-ui");
  });

  test("a custom pack carries its look, and it round-trips through validation", () => {
    const src = packById("look-riso-bloom")!;
    const def = customPackDefinition({ ...src, id: "riso copy", label: "Riso copy", tier: "Custom" });
    const v = validateCustomPack(def)!;
    expect(v.look).toEqual(src.look!);
    const file = JSON.parse(JSON.stringify(exportLensThemeAsCustomPack(sampleConfig(), "Riso copy", def)));
    expect(file.pack.look).toEqual(src.look);
    const back = importLensTheme(sampleConfig(), file);
    expect(packById(back.theme.preset)?.look).toEqual(src.look!);
  });

  test("a hostile look in a file is cleaned, not refused", () => {
    const def = { label: "Odd", base: "#101010", accent: "#33CCFF", look: { texture: "scanlines", css: "*{display:none}", chromeFrom: "url(x)", font: "<script>" } };
    const v = validateCustomPack(def)!;
    expect(v).toBeTruthy();
    expect(v.look).toEqual({ texture: "scanlines", textureAmount: 0.5 });
  });
});

describe("theme looks: stylesheet stays declarative", () => {
  const css = readFileSync(join(import.meta.dir, "../themes/looks/looks.css"), "utf8");
  test("no external urls, no imports, no scripts", () => {
    expect(css).not.toMatch(/@import|url\(\s*["']?https?:|javascript:|expression\(/i);
  });
  test("never filters Dock app icons to grey", () => {
    expect(css).not.toMatch(/grayscale|saturate\(0/);
  });
});
