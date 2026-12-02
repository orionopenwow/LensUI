import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { FINISH_SURFACES, flyoutFinishClasses } from "../shell/flyoutFinish";
import { DEFAULT_DOCK_FINISH, DOCK_FINISHES, dockFinishClasses } from "../dock/finishes";

const src = join(import.meta.dir, "..");
const css = readFileSync(join(src, "styles/flyoutFinish.css"), "utf8");
const main = readFileSync(join(src, "main.tsx"), "utf8");

/**
 * Every flyout list in flyoutFinish.css, as sorted selector lists: the selectors of one rule that
 * share a `:root body.lens-fx…` prefix. (Spelled out one per line, never as a trailing `:is()`,
 * which Chromium can't bucket by class: with <body> matching, every element would test it.)
 */
function isLists(): string[][] {
  const out: string[][] = [];
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of bare.matchAll(/(?:^|[{}])([^{}]+)\{/g)) {
    const groups = new Map<string, string[]>();
    for (const sel of m[1].split(",").map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean)) {
      const p = sel.match(/^(:root body\.lens-fx\S*) (.+)$/);
      if (!p || p[2].startsWith(".topbar.df-on [role=")) continue; // the Top Bar's own menus ride along
      groups.set(p[1], [...(groups.get(p[1]) ?? []), p[2]]);
    }
    for (const items of groups.values()) if (items.length > 3) out.push([...items].sort());
  }
  return out;
}

function walkCss(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walkCss(p) : p.endsWith(".css") ? [p] : [];
  });
}

describe("Flyouts in the Dock's style", () => {
  test("Classic with no rim adds only the marker class, so flyouts keep the theme's look", () => {
    expect(flyoutFinishClasses("classic", "none")).toBe("lens-fx df-classic");
  });

  test("no finish saved means the default finish, on the flyouts as on the Dock", () => {
    expect(flyoutFinishClasses(undefined, undefined)).toBe(`lens-fx ${dockFinishClasses(DEFAULT_DOCK_FINISH)}`);
    expect(flyoutFinishClasses("nonsense", "nonsense")).toBe(`lens-fx ${dockFinishClasses(DEFAULT_DOCK_FINISH)}`);
  });

  test("a finish and a rim give the same classes as the Dock itself", () => {
    expect(flyoutFinishClasses("paper", "chamfer")).toBe("lens-fx df-on df-paper df-ink-dark de-on de-chamfer");
    expect(flyoutFinishClasses("saddle", "none")).toBe("lens-fx df-on df-saddle df-ink-light");
    expect(flyoutFinishClasses("frost", "razor")).toBe("lens-fx df-on df-frost de-on de-razor");
    expect(flyoutFinishClasses("classic", "groove")).toBe("lens-fx df-classic de-on de-groove");
  });

  test("under a theme look the default Matte keeps the look's panels; a picked material still wins", () => {
    expect(flyoutFinishClasses("matte", "none", true)).toBe("lens-fx df-classic");
    expect(flyoutFinishClasses("matte", "groove", true)).toBe("lens-fx df-classic de-on de-groove");
    expect(flyoutFinishClasses("paper", "none", true)).toBe("lens-fx df-on df-paper df-ink-dark");
    expect(flyoutFinishClasses("matte", "none", false)).toBe(`lens-fx ${dockFinishClasses("matte")}`);
  });

  test("every finish surface is a real window that applies the theme (else it never gets the finish)", () => {
    for (const s of FINISH_SURFACES) {
      const m = main.match(new RegExp(`\\n\\s*${s}: lazy\\(\\(\\) =>\\s*import\\("([^"]+)"\\)`));
      expect(m, `${s} is a surface in main.tsx`).toBeTruthy();
      const base = join(src, m![1].replace(/^\.\//, ""));
      const file = [".tsx", ".ts"].map((e) => base + e).find(existsSync);
      expect(file, `${s} source`).toBeTruthy();
      expect(readFileSync(file!, "utf8"), `${s} calls useLensState`).toMatch(/useLensState\(/);
    }
  });

  test("Settings and the Lens apps wear it; setup and full-screen overlays never do", () => {
    for (const s of ["settings", "apps", "coreapp", "browser", "studio", "dashboard", "cleaner", "testerhub"]) expect(FINISH_SURFACES.has(s)).toBe(true);
    for (const s of ["setup", "snip", "nowplaying", "arcade", "deskwidgets"]) expect(FINISH_SURFACES.has(s)).toBe(false);
  });

  test("a finish preview inside a dressed window shows its own finish on the theme", () => {
    const finishCss = readFileSync(join(src, "dock/finishes.css"), "utf8");
    // Preview rules are scoped to the preview itself, never to an ancestor such as <body>.
    expect(finishCss).not.toMatch(/(^|[\s,])\.d[fe]-[a-z-]+(:is\([^)]*\))? \.dfp-/m);
    // Every token a dressed surface re-inks is restored on a preview.
    const reinked = new Set([...css.matchAll(/^\s+(--lens-[a-z0-9-]+):/gm)].map((m) => m[1]));
    const restore = css.match(/body\.lens-fx \.dfp \{([\s\S]*?)\}/)?.[1] ?? "";
    for (const t of reinked) expect(restore, t).toContain(`${t}: var(--fxt-${t.slice(2)})`);
  });

  test("every rule paints the same list of flyouts", () => {
    const lists = isLists();
    expect(lists.length).toBeGreaterThanOrEqual(6);
    const panels = lists.reduce((a, b) => (b.length > a.length ? b : a));
    const menus = lists.reduce((a, b) => (b.length < a.length ? b : a));
    for (const l of lists) expect([panels.join(" "), menus.join(" ")]).toContain(l.join(" "));
    // Menus are a subset of the full list.
    for (const m of menus) expect(panels).toContain(m);
  });

  test("every flyout class in the list exists in Lens's CSS", () => {
    const all = walkCss(src).filter((p) => !p.endsWith("flyoutFinish.css")).map((p) => readFileSync(p, "utf8")).join("\n");
    const lists = isLists();
    const classes = new Set(lists.flat().flatMap((s) => s.match(/\.[a-z][a-z0-9-]*/g) ?? []));
    // .lens-app-shell is only a hook: the root of the Apps and Tester windows carries it.
    const hooks: Record<string, string> = { ".lens-app-shell": "apps/AppsSurface.tsx" };
    for (const c of classes) {
      if (hooks[c]) expect(readFileSync(join(src, hooks[c]), "utf8")).toContain(c.slice(1));
      else expect(all.includes(c), `${c} is styled somewhere`).toBe(true);
    }
  });

  test("materials with their own colour have a sample to build cards and accents on", () => {
    const finishCss = readFileSync(join(src, "dock/finishes.css"), "utf8");
    for (const f of DOCK_FINISHES.filter((x) => x.ink !== "theme")) {
      const block = finishCss.match(new RegExp(`\\n\\.df-${f.id} \\{([\\s\\S]*?)\\n\\}`));
      expect(block?.[1] ?? "", f.id).toMatch(/--df-sample:\s*#[0-9a-f]{6}/i);
    }
  });

  test("no rule ends in :is() (Chromium would test it on every element of the window)", () => {
    expect(css.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/ :is\([^)]*\)\s*[,{]/);
  });

  test("no blur behind a finished flyout (solid base, readable over any wallpaper)", () => {
    for (const m of css.matchAll(/backdrop-filter:\s*([^;]+);/g)) expect(m[1].trim()).toBe("none");
  });
});
