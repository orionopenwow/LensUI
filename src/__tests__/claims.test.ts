import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// docs/claims.md: every strong claim in the README, the privacy policy and the website is listed
// with what makes it true, and the ones a source scan can prove are proved here.
const root = join(import.meta.dir, "..", "..");
const read = (f: string) => readFileSync(join(root, f), "utf8");
const ABSOLUTE = /\b(never|nothing|always|no telemetry)\b/i;
const SCANNED = ["README.md", "PRIVACY.md", "tools/site/content/features.mjs", "src/lensmagic/brand.ts"];

const fragments = [...read("docs/claims.md").matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1].toLowerCase());

describe("claims register", () => {
  test("lists a good number of claims", () => {
    expect(fragments.length).toBeGreaterThanOrEqual(15);
  });

  for (const file of SCANNED) {
    test(`every never/nothing/always in ${file} is in docs/claims.md`, () => {
      const unlisted: string[] = [];
      for (const sentence of read(file).split(/(?<=[.!?])\s+|\n/)) {
        if (!ABSOLUTE.test(sentence)) continue;
        const s = sentence.toLowerCase();
        if (!fragments.some((f) => s.includes(f))) unlisted.push(sentence.trim().slice(0, 140));
      }
      expect(unlisted).toEqual([]);
    });
  }

  test("every listed fragment still appears where the register says (no stale rows)", () => {
    const all = SCANNED.map(read).join("\n").toLowerCase();
    expect(fragments.filter((f) => !all.includes(f))).toEqual([]);
  });
});

describe("claims proved by reading the source", () => {
  test("voice writes no files except its own settings (audio is never saved)", () => {
    const dir = join(root, "src-tauri/src/voice");
    const writers: string[] = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".rs") && n !== "config.rs")) {
      const code = readFileSync(join(dir, f), "utf8").split("#[cfg(test)]")[0];
      if (/fs::write|File::create|OpenOptions/.test(code)) writers.push(f);
    }
    expect(writers).toEqual([]);
    expect(read("src-tauri/src/voice/whisper.rs")).toContain('"http://127.0.0.1:{}/inference"');
  });

  test("the in-app styling hook (the only thing Lens loads into other apps) is off by default", () => {
    expect(read("src-tauri/src/config.rs")).toMatch(/injected_hook: false/);
  });

  test("AI is off by default", () => {
    const ai = read("src-tauri/src/ai/mod.rs");
    const def = ai.slice(ai.indexOf("impl Default for AiConfig"));
    expect(def.slice(0, 600)).toMatch(/enabled: false/);
  });

  test("the camera window keeps video to itself (frames are never saved or sent anywhere)", () => {
    const dir = join(root, "src/gestures");
    for (const f of readdirSync(dir).filter((n) => /\.tsx?$/.test(n))) {
      const code = read(`src/gestures/${f}`).replace(/^\s*\/\/.*$/gm, "");
      expect(code).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|localStorage|indexedDB|https?:\/\//);
      for (const m of code.matchAll(/invoke(?:<[^>]+>)?\("([a-z_]+)"/g)) expect(m[1]).toMatch(/^gestures_/);
    }
    expect(read("src/gestures/GesturesSurface.tsx")).toContain('const BASE = "/mediapipe"');
    const g = read("src-tauri/src/gestures.rs");
    expect(g.slice(g.indexOf("impl Default for GesturesConfig")).slice(0, 300)).toMatch(/enabled: false/);
  });

  test("Lens Mobile is off by default and the pairing key rides in the URL fragment", () => {
    const m = read("src-tauri/src/mobile/mod.rs");
    expect(m).toContain('format!("http://{}:{}/#p={}.{}"');
    expect(m.slice(m.indexOf("impl Default for MobileConfig")).slice(0, 300)).toMatch(/enabled: false/);
  });
});
