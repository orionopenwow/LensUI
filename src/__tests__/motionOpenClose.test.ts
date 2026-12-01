// Open and close motion (DESIGN.md §5.0): things open on the gentle spring and close softly, from
// shared tokens, and every opening animation in the app uses them.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { springAt, springDuration } from "../ui/motion/spring";
import { DURATION_MS, EASE, OPEN_SPRING } from "../ui/motion/tokens";

const ROOT = join(import.meta.dir, "..", "..");
const MOTION = readFileSync(join(ROOT, "src", "styles", "motion.css"), "utf8");
const ROOT_BLOCK = MOTION.slice(MOTION.indexOf(":root {"), MOTION.indexOf("@media"));

function token(name: string): string {
  const m = ROOT_BLOCK.match(new RegExp(`--lens-${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`--lens-${name} missing`);
  return m[1].replace(/\s+/g, " ").trim();
}

describe("open and close tokens", () => {
  test("opening takes longer than closing, closing longer than a small exit", () => {
    expect(DURATION_MS.open).toBeGreaterThan(DURATION_MS.pop);
    expect(DURATION_MS.pop).toBeGreaterThan(DURATION_MS.close);
    expect(DURATION_MS.close).toBeGreaterThan(DURATION_MS.exit);
  });

  test("stays responsive: nothing opens slower than 400 ms or closes slower than 250 ms", () => {
    expect(DURATION_MS.open).toBeLessThanOrEqual(400);
    expect(DURATION_MS.close).toBeLessThanOrEqual(250);
  });

  test("--lens-ease-open is the sampled gentle spring, with a small overshoot and no bounce", () => {
    const v = token("ease-open");
    expect(v.startsWith("linear(")).toBe(true);
    const pts = v.slice(7, -1).split(",").map((p) => parseFloat(p));
    expect(pts[0]).toBe(0);
    expect(pts[pts.length - 1]).toBe(1);
    const seconds = springDuration(OPEN_SPRING);
    const n = pts.length - 1;
    for (let i = 1; i < n; i++) expect(Math.abs(pts[i] - springAt((i / n) * seconds, OPEN_SPRING))).toBeLessThan(0.002);
    const peak = Math.max(...pts);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThan(1.03);
    // One overshoot, then it settles: once falling, it never rises again.
    const top = pts.indexOf(peak);
    for (let i = top + 1; i < pts.length; i++) expect(pts[i]).toBeLessThanOrEqual(pts[i - 1] + 1e-9);
    // The spring's full settle is what --lens-dur-open is set to.
    expect(Math.abs(seconds * 1000 - DURATION_MS.open)).toBeLessThan(20);
  });

  test("closing and leaving land softly (no curve that ends at full speed)", () => {
    for (const name of ["ease-close", "ease-exit"]) {
      const m = token(name).match(/cubic-bezier\(([^)]+)\)/);
      expect(m).not.toBeNull();
      const [, , x2, y2] = m![1].split(",").map((p) => parseFloat(p));
      // The end tangent is flat enough when the last control point sits at y = 1 before x = 1.
      expect(y2).toBe(1);
      expect(x2).toBeLessThan(1);
    }
    expect(EASE.close).toBe(token("ease-close"));
    expect(EASE.exit).toBe(token("ease-exit"));
  });

  test("reduced motion collapses every open and close token", () => {
    const reduced = MOTION.slice(MOTION.indexOf("@media (prefers-reduced-motion: reduce)"));
    const blocks = [reduced.slice(0, reduced.indexOf("}\n}")), MOTION.slice(MOTION.indexOf(':root[data-motion="reduce"]'))];
    for (const b of blocks) for (const k of ["open", "pop", "close", "exit"]) expect({ k, ok: new RegExp(`--lens-dur-${k}:\\s*1ms`).test(b) }).toEqual({ k, ok: true });
  });
});

// Areas with their own, deliberate motion system: first-run setup and the tour (signature moments),
// the Cleaner (its own --cl-* tokens), the wallpaper's slow scene fades, Immersive lyrics, the
// Library's "done" spring, and the plain opacity fade helper.
const EXEMPT_DIRS = [["src", "setup"].join(sep), ["src", "cleaner"].join(sep)];
const EXEMPT_KEYFRAMES = new Set(["lens-fade-in", "wp-idle-in", "wp-scene-in", "lm-imm-line-in", "la-done-in"]);

function cssFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) cssFiles(p, out);
    else if (name.endsWith(".css")) out.push(p);
  }
  return out;
}

describe("every opening animation uses the open tokens", () => {
  test("keyframes named *-in, *-pop, *-rise, *-drop, *-grow or *-expand run on --lens-ease-open", () => {
    const offenders: string[] = [];
    for (const file of cssFiles(join(ROOT, "src"))) {
      const rel = relative(ROOT, file);
      if (EXEMPT_DIRS.some((d) => rel.startsWith(d))) continue;
      const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const m of css.matchAll(/(?<![\w-])animation\s*:\s*([\w-]+)\s+([^;}]*)/g)) {
        const name = m[1];
        if (!/-(in|pop|rise|drop|grow|expand)$/.test(name) || EXEMPT_KEYFRAMES.has(name)) continue;
        if (!/var\(--lens-ease-open\b/.test(m[2]) || !/var\(--lens-dur-(open|pop)\b/.test(m[2])) offenders.push(`${rel}: ${name} ${m[2].trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
