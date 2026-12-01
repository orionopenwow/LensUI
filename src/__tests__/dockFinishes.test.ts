import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DOCK_EDGES,
  DOCK_FINISHES,
  DOCK_FINISH_FAMILIES,
  DEFAULT_DOCK_FINISH,
  RETIRED_DOCK_EDGES,
  RETIRED_DOCK_FINISHES,
  dockEdgeClasses,
  dockFinishClasses,
  findDockFinish,
  normalizeDockEdge,
  normalizeDockFinish,
  withDockEdge,
  withDockFinish,
} from "../dock/finishes";

const css = readFileSync(join(import.meta.dir, "../dock/finishes.css"), "utf8");

/** The token block `.df-<id> { ... }` (the dark / default one). */
function block(id: string): string | null {
  const m = css.match(new RegExp(`\\n\\.df-${id} \\{([\\s\\S]*?)\\n\\}`));
  return m ? m[1] : null;
}

function lum(hex: string): number {
  const n = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe("Dock finishes", () => {
  test("ids are unique, Classic comes first, every family is used", () => {
    const ids = DOCK_FINISHES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Matte, the default (Campton, 2026-12-01), comes first; Classic, the original look, stays.
    expect(ids[0]).toBe("matte");
    expect(DEFAULT_DOCK_FINISH).toBe("matte");
    expect(ids).toContain("classic");
    // Four even families of six: every family fills the pickers' 3 x 2 grid exactly (Classic included).
    expect(DOCK_FINISH_FAMILIES.length).toBe(4);
    for (const fam of DOCK_FINISH_FAMILIES) expect({ fam: fam.id, n: DOCK_FINISHES.filter((f) => f.family === fam.id).length }).toEqual({ fam: fam.id, n: 6 });
  });

  test("every finish but Classic has a token block in finishes.css", () => {
    for (const f of DOCK_FINISHES.filter((x) => x.id !== "classic")) {
      expect({ id: f.id, has: block(f.id) !== null }).toEqual({ id: f.id, has: true });
    }
  });

  test("no orphan token blocks", () => {
    const ids = new Set(DOCK_FINISHES.map((f) => f.id));
    for (const m of css.matchAll(/\n\.df-([a-z]+) \{/g)) if (m[1] !== "on") expect(ids.has(m[1])).toBe(true);
  });

  test("materials that keep their colour give clock text and glyphs at least 4.5:1", () => {
    for (const f of DOCK_FINISHES.filter((x) => x.ink !== "theme")) {
      const b = block(f.id)!;
      const sample = b.match(/--df-sample:\s*(#[0-9a-fA-F]{6})/)?.[1];
      expect({ id: f.id, sample: !!sample }).toEqual({ id: f.id, sample: true });
      const ink = f.ink === "dark" ? "#18181b" : "#fafafa";
      const ratio = contrast(ink, sample!);
      expect({ id: f.id, ok: ratio >= 4.5 }).toEqual({ id: f.id, ok: true });
    }
  });

  test("lightweight and never recolours app icons: no images, no grayscale, nothing animates", () => {
    const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(code).not.toMatch(/url\(/);
    expect(code).not.toMatch(/grayscale|saturate\(0|hue-rotate|sepia|invert/);
    expect(code).not.toMatch(/animation|@keyframes/);
  });

  test("classes: Classic adds nothing, others carry their ink", () => {
    expect(dockFinishClasses("classic")).toBe("df-classic");
    expect(dockFinishClasses(undefined)).toBe("df-on df-matte");
    expect(dockFinishClasses("porcelain")).toBe("df-on df-porcelain df-ink-dark");
    expect(dockFinishClasses("tint")).toBe("df-on df-tint");
    expect(dockFinishClasses("nope")).toBe("df-on df-matte");
  });

  test("look-alikes were folded: a retired finish or edge moves to the closest one left", () => {
    for (const [old, now] of Object.entries(RETIRED_DOCK_FINISHES)) {
      expect(DOCK_FINISHES.some((f) => f.id === old)).toBe(false);
      expect(DOCK_FINISHES.some((f) => f.id === now)).toBe(true);
      expect(normalizeDockFinish(old)).toBe(now);
    }
    expect(normalizeDockFinish("matte")).toBe("matte");
    expect(normalizeDockFinish("flat")).toBe("matte");
    expect(normalizeDockFinish("beige")).toBe("paper");
    expect(normalizeDockFinish("halo")).toBe("tint");
    expect(normalizeDockFinish("glare")).toBe("frost");
    expect(withDockFinish({ dock: { finish: "classic" } }, "gunmetal").dock.finish).toBe("charcoal");
    for (const [old, now] of Object.entries(RETIRED_DOCK_EDGES)) {
      expect(DOCK_EDGES.some((e) => e.id === old)).toBe(false);
      expect(normalizeDockEdge(old)).toBe(now);
    }
    expect(normalizeDockFinish("constructor")).toBe("matte");
    expect(normalizeDockEdge("__proto__")).toBe("none");
    // Searching an old name still finds where it went ("flat" -> Matte, "mesh" -> Carbon).
    expect(findDockFinish("flat")?.id).toBe("matte");
    expect(findDockFinish("mesh")?.id).toBe("carbon");
  });

  test("every finish keeps its own look: no two token blocks are the same", () => {
    const seen = new Map<string, string>();
    for (const f of DOCK_FINISHES.filter((x) => x.id !== "classic")) {
      const look = ["plate-bg", "plate-border", "tile-bg", "tile-border"].map((t) => block(f.id)!.match(new RegExp(`--df-${t}:([^;]*);`))?.[1].replace(/\s+/g, " ").trim() ?? "").join(" | ");
      const bg = look;
      expect({ id: f.id, dup: seen.get(bg) ?? null }).toEqual({ id: f.id, dup: null });
      seen.set(bg, f.id);
    }
  });

  test("normalise, find and set", () => {
    expect(normalizeDockFinish("brushed")).toBe("brushed");
    expect(normalizeDockFinish("<script>")).toBe("matte");
    expect(normalizeDockFinish(undefined)).toBe("matte");
    expect(normalizeDockFinish("classic")).toBe("classic");
    expect(findDockFinish("leather")?.id).toBe("saddle");
    expect(findDockFinish("Wood")?.id).toBe("grove");
    expect(findDockFinish("cyberpunk")?.id).toBe("neon");
    expect(findDockFinish("")).toBeNull();
    const c = { dock: { style: "taskbar", finish: "classic", iconSize: 36 } };
    expect(withDockFinish(c, "neon").dock).toEqual({ style: "taskbar", finish: "neon", iconSize: 36 });
    expect(withDockFinish(c, "bogus").dock.finish).toBe("matte");
  });

  test("edges: every edge has a rule and classes", () => {
    for (const e of DOCK_EDGES.filter((x) => x.id !== "none")) {
      expect(css).toContain(`.de-${e.id} {`);
      expect(dockEdgeClasses(e.id)).toBe(`de-on de-${e.id}`);
    }
    expect(dockEdgeClasses("none")).toBe("");
    expect(normalizeDockEdge("x")).toBe("none");
    expect(withDockEdge({ dock: {} as { edge?: string } }, "groove").dock.edge).toBe("groove");
    // Six edges: one even row in the pickers.
    expect(DOCK_EDGES.length).toBe(6);
  });

  test("the finish reaches every Dock flyout, on a solid base, and Dock-anchored Quick Settings", () => {
    const flyouts = css.match(/:root \.dock-stage\.df-on:not\(\.df-bare\) :is\(([^)]*)\) \{([^}]*)\}/);
    expect(flyouts).not.toBeNull();
    for (const sel of [".dock-tooltip", ".dock-ctx-menu", ".dock-hover-card", ".dock-notice", ".dock-find-chip", ".ai-drop-menu", ".vdk-flyout", ".vdk-approve"]) {
      expect(flyouts![1]).toContain(sel);
    }
    // Readable over any wallpaper: an opaque base under the material, no see-through blur.
    expect(flyouts![2]).toContain("background-color: var(--df-flyout-base)");
    expect(flyouts![2]).toContain("backdrop-filter: none");
    expect(flyouts![2]).toContain("var(--de-shadow");
    // Menus and preview cards live outside the plate, so the ink blocks must name them.
    for (const ink of ["dark", "light"]) {
      expect(css).toContain(`:root .dock-stage.df-ink-${ink} :is(.dock-pill:not(.is-fused-top), .dock-split-pill, .dock-ctx-menu, .dock-hover-card)`);
      expect(css).toContain(`.qs-shell.is-bottom-right.df-ink-${ink} .qs-panel`);
    }
    const qs = readFileSync(join(import.meta.dir, "../surfaces/QuickSettingsSurface.tsx"), "utf8");
    expect(qs).toContain("dockFinishClasses(config?.dock?.finish)");
  });
});

describe("Dock icon spacing and running-app marks", () => {
  test("defaults add no stage class, so today's Dock is unchanged", async () => {
    const { dockSpacingClasses, normalizeIconSpacing, normalizeIndicator } = await import("../dock/styles");
    expect(dockSpacingClasses(undefined)).toBe("");
    expect(dockSpacingClasses({ iconSpacing: "normal", indicator: "line" })).toBe("");
    expect(dockSpacingClasses({ iconSpacing: "roomy", indicator: "dot" })).toBe("space-roomy ind-dot");
    expect(dockSpacingClasses({ iconSpacing: "compact", indicator: "none" })).toBe("space-compact ind-none");
    expect(normalizeIconSpacing("huge")).toBe("normal");
    expect(normalizeIndicator("bar")).toBe("line");
  });

  test("Settings writes exactly the config change", async () => {
    const { setIconSpacing, setIndicator, dockAdvancedView } = await import("../dock/advanced");
    const { sampleConfig } = await import("./fixtures");
    const c = sampleConfig();
    expect(dockAdvancedView(c).iconSpacing).toBe("normal");
    expect(dockAdvancedView(c).indicator).toBe("line");
    expect(setIconSpacing(c, "roomy").dock.iconSpacing).toBe("roomy");
    expect(setIndicator(c, "dot").dock.indicator).toBe("dot");
    expect(setIndicator(c, "nonsense").dock.indicator).toBe("line");
  });
});
