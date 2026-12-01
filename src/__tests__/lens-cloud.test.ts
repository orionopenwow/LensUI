import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..");
const css = readFileSync(join(root, "src/styles/lens-cloud.css"), "utf8").trim();

describe("lens-cloud orb", () => {
  test("the website carries an exact copy of the shared cloud CSS", () => {
    const site = readFileSync(join(root, "docs/site/css/site.css"), "utf8");
    const m = site.match(/\/\* LENS-CLOUD:BEGIN[^*]*\*\/\n([\s\S]*?)\n\/\* LENS-CLOUD:END \*\//);
    expect(m).not.toBeNull();
    expect(m![1].trim()).toBe(css);
  });
  test("no orb spins any more", () => {
    for (const f of ["docs/site/css/site.css", "src/presence/presence.css", "src/styles/lens-cloud.css"]) {
      expect(readFileSync(join(root, f), "utf8")).not.toMatch(/orb-spin|rotate:\s*360deg/);
    }
  });
  test("the cloud only animates transform, opacity and filter, and stills for reduced motion", () => {
    const frames = [...css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\}\s*\}/g)].map((m) => m[1]);
    for (const f of frames) for (const prop of f.matchAll(/([a-z-]+):/g)) expect(["transform", "border-radius", "filter"]).toContain(prop[1]);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.lens-cloud, \.lens-cloud i \{ animation: none/);
  });
  test("the orb stays crisp at 16 px and any display scale", () => {
    // The rim is an anti-aliased mask (a border-radius clip on the GPU-composited blobs stair-steps).
    expect(css).toMatch(/\.lens-cloud \{[^}]*-webkit-mask-image: radial-gradient\(circle closest-side, #000 calc\(100% - [\d.]+px\), transparent 100%\)/);
    expect(css).toMatch(/\.lens-cloud \{[^}]*[^-]mask-image: radial-gradient\(circle closest-side/);
    const after = css.match(/\.lens-cloud::after \{([^}]*)\}/)![1];
    // No hairline box-shadow bezel, and no sparkle smaller than a device pixel.
    expect(after).not.toMatch(/box-shadow/);
    expect(after).toMatch(/--lc-star: max\([\d.]+px, [\d.]+%\)/);
    expect(after).not.toMatch(/#fff 0 [\d.]+%/);
  });
  test("small orbs (Top Bar size) fill the disc with colour instead of a dark lens", () => {
    // The cloud is its own size container, so every orb of 24 px and under takes the small pose.
    expect(css).toMatch(/\.lens-cloud \{[^}]*container-type: size/);
    const small = css.match(/@container \(max-width: 24px\) \{([\s\S]*?)\n\}/)![1];
    const blobs = small.match(/\.lens-cloud i \{([^}]*)\}/)![1];
    // Bigger blobs, no blur: at 16 px a 1 px blur and 50 % blobs left a smudge in a black ring.
    expect(Number(blobs.match(/width: (\d+)%/)![1])).toBeGreaterThanOrEqual(60);
    expect(blobs).toMatch(/filter: none/);
    // One glint instead of three sub-2px sparkles, and the inner shading only at the very rim.
    const after = small.match(/\.lens-cloud::after \{([^}]*)\}/)![1];
    expect(after.match(/rgb\(255 255 255 \/ 0\.95\)/g)).toHaveLength(1);
    expect(Number(after.match(/rgb\(5 5 7 \/ 0\) (\d+)%/)![1])).toBeGreaterThanOrEqual(65);
  });
  test("mid-size orbs (the Lens Magic header) fill the disc with colour and keep crisp sparkles", () => {
    // At 25-48 px the big pose's dark lens took half the disc and read as a low-resolution smudge.
    const mid = css.match(/@container \(min-width: 25px\) and \(max-width: 48px\) \{([\s\S]*?)\n\}/)![1];
    const blobs = mid.match(/\.lens-cloud i \{([^}]*)\}/)![1];
    expect(Number(blobs.match(/width: (\d+)%/)![1])).toBeGreaterThanOrEqual(58);
    expect(Number(blobs.match(/blur\(([\d.]+)px\)/)![1])).toBeLessThanOrEqual(0.5);
    const after = mid.match(/\.lens-cloud::after \{([^}]*)\}/)![1];
    expect(after).toMatch(/--lc-star: max\(2px, [\d.]+%\)/);
    expect(Number(after.match(/rgb\(5 5 7 \/ 0\) (\d+)%/)![1])).toBeGreaterThanOrEqual(60);
    // The header orb is a whole number of device pixels at 100/125/150/200 %, with no second clip.
    const lmg = readFileSync(join(root, "src/lensmagic/lensMagic.css"), "utf8");
    const orb = lmg.match(/\.lmg-orb \{([^}]*)\}/)![1];
    expect(orb).toMatch(/width: 32px; height: 32px/);
    expect(orb).not.toMatch(/overflow: hidden/);
    expect(readFileSync(join(root, "src/presence/OrbSheetSurface.tsx"), "utf8")).toMatch(/SIZES = \[[^\]]*\b32\b/);
  });
  test("the visual suite records the orb sheet at 100, 125, 150 and 200 % scaling", () => {
    const visual = readFileSync(join(root, "tools/visual/run.mjs"), "utf8");
    expect(visual).toMatch(/id: "orbsheet", surface: "orbsheet", scales: \[1, 1\.25, 1\.5, 2\]/);
    expect(readFileSync(join(root, "src/main.tsx"), "utf8")).toMatch(/orbsheet: lazy/);
  });
});

describe("Lens Cloud backdrop preset", () => {
  test("Backdrop Lab has a Lens Cloud preset built from the cloud's own six hues", async () => {
    const { PRESETS } = await import("../studio/backdrop/engine/presets");
    const { hexToRgb } = await import("../studio/backdrop/engine/color");
    const preset = PRESETS.find((p) => p.id === "lens-cloud")!;
    expect(preset).toBeDefined();
    expect(preset.name).toBe("Lens Cloud");
    expect(preset.group).toBe("Lens");
    // The hues in lens-cloud.css, as hex.
    const hsl = [...css.matchAll(/hsl\((\d+) (\d+)% (\d+)%\)/g)].map((m) => [Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100]);
    expect(hsl).toHaveLength(6);
    const toRgb = ([h, s, l]: number[]) => {
      const f = (n: number) => {
        const k = (n + h / 30) % 12;
        return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      };
      return [f(0), f(8), f(4)];
    };
    const stops = preset.state.stops.map((stop) => hexToRgb(stop.color));
    for (const hue of hsl.map(toRgb)) {
      const close = stops.some((c) => Math.hypot(c[0] - hue[0], c[1] - hue[1], c[2] - hue[2]) < 0.02);
      expect(close).toBe(true);
    }
    // It starts from the cloud's own near-black and moves slowly.
    expect(preset.state.stops[0].color.toUpperCase()).toBe("#050507");
    expect(preset.state.speed).toBeLessThanOrEqual(0.12);
  });
});
