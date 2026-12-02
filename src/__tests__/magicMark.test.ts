// Lens Magic's face is the Lens orb (src/presence/LensOrb.tsx, DESIGN.md §2.4), never the stock
// "coloured bubble with a white sparkle in it" every AI product uses.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Glob } from "bun";

const root = `${import.meta.dir}/../..`;
const read = (p: string) => readFileSync(`${root}/${p}`, "utf8");
// Not icon bubbles: the Guide's lesson progress ring (a conic fill showing how far you are).
const ALLOW = new Set([".guide-ring"]);

describe("Lens Magic mark", () => {
  test("no round, gradient-filled icon bubble anywhere in the app's CSS", () => {
    const bad: string[] = [];
    for (const file of new Glob("src/**/*.css").scanSync(root)) {
      if (file.endsWith("lens-cloud.css")) continue;
      const css = read(file);
      for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const body = m[2];
        const round = /border-radius:\s*(50%|9{2,}px)/.test(body);
        const gradient = /background(-image)?:[^;]*gradient\(/.test(body);
        const centresAnIcon = /place-items:\s*center|justify-content:\s*center/.test(body);
        const selector = m[1].trim().split("\n").pop()!.trim();
        if (round && gradient && centresAnIcon && !ALLOW.has(selector)) bad.push(`${file}: ${selector}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test("the places that say 'this is Lens Magic' wear the orb", () => {
    const spots: [string, RegExp][] = [
      ["src/surfaces/desktop/OrganisePanel.tsx", /<LensOrb size=\{46\}[^>]*dfo-magic-orb/],
      ["src/surfaces/desktop/OrganisePanel.tsx", /id: "magic"[^\n]*icon: <LensOrb/],
      ["src/magic/search/MagicSearch.tsx", /<LensOrb[^>]*ms-mark/],
      ["src/ai/AskPanel.tsx", /<LensOrb[^>]*ai-head-icon/],
      ["src/components/AiCard.tsx", /<LensOrb[^>]*ai-card-orb/],
    ];
    for (const [file, re] of spots) expect({ file, ok: re.test(read(file)) }).toEqual({ file, ok: true });
  });

  test("LensOrb is the shared orb, sized inline so the small pose applies at 24 px and under", () => {
    const src = read("src/presence/LensOrb.tsx");
    expect(src).toContain("<LensCloud />");
    expect(src).toMatch(/"--lens-orb-size": `\$\{size\}px`/);
    expect(read("src/presence/lensOrb.css")).toMatch(/width: var\(--lens-orb-size/);
  });
});
