// Lens Magic as Lens's headline: one set of words everywhere (brand.ts, the docs page, the
// website), the engine label, routines and skills helpers, and the wiring that keeps routines
// offline and gated.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MAGIC_NAME, MAGIC_PLACES, MAGIC_PROMISES, MAGIC_SUBLINE, MAGIC_TAGLINE } from "../lensmagic/brand";
import * as site from "../../tools/site/content/lensmagic.mjs";
import { engineIsLocal, engineLabel } from "../lensmagic/engine";
import { matchRoutine, newId, skillFileName, STARTER_ROUTINES, STARTER_SKILLS, type MagicRoutine } from "../lensmagic/magicApi";
import { resolveTarget } from "../settings/registry";
import { DEFAULT_AI_CONFIG } from "../ai/contract";

const ROOT = join(import.meta.dir, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

describe("Lens Magic: one voice", () => {
  test("the website says exactly what the app says", () => {
    expect(site.MAGIC_TAGLINE).toBe(MAGIC_TAGLINE);
    expect(site.MAGIC_SUBLINE).toBe(MAGIC_SUBLINE);
    expect(site.MAGIC_PROMISES).toEqual(MAGIC_PROMISES.map((p) => [p.title, p.text]));
  });

  test("the docs page leads with the line and names every promise and place", () => {
    const doc = read("docs/LENS_MAGIC.md");
    expect(doc.startsWith(`# ${MAGIC_NAME}`)).toBe(true);
    expect(doc).toContain(`${MAGIC_TAGLINE} ${MAGIC_SUBLINE}`);
    for (const p of MAGIC_PROMISES) expect(doc).toContain(`**${p.title}**`);
    for (const pl of MAGIC_PLACES) expect(doc).toContain(`**${pl.name}**`);
  });

  test("the README and the feature tour carry the line", () => {
    expect(read("README.md")).toContain("### Lens Magic");
    expect(read("tools/site/content/features.mjs")).toContain(`${MAGIC_TAGLINE} ${MAGIC_SUBLINE}`);
  });

  test("four promises, each with a proof", () => {
    expect(MAGIC_PROMISES.map((p) => p.id)).toEqual(["everywhere", "any-model", "local", "no-telemetry"]);
    for (const p of MAGIC_PROMISES) expect(p.proof.length).toBeGreaterThan(20);
  });

  test("every place links to a real Settings section", () => {
    for (const pl of MAGIC_PLACES) expect(resolveTarget(pl.settings)).not.toBeNull();
    expect(resolveTarget("ai#meet")).not.toBeNull();
    expect(resolveTarget("ai#make")).not.toBeNull();
  });

  test("Lens Magic doesn't learn from you: no memory in the brain or the copy", () => {
    const rust = read("src-tauri/src/ai/magic.rs");
    expect(rust).not.toMatch(/pub struct Memory|memories/);
    for (const p of MAGIC_PROMISES) expect(p.text).not.toMatch(/learns? (from )?you(?! or)/i);
  });
});

describe("Lens Magic: engine label", () => {
  test("names the AI in a word or two", () => {
    expect(engineLabel(undefined)).toBe("Off");
    expect(engineLabel(DEFAULT_AI_CONFIG)).toBe("Off");
    const on = { ...DEFAULT_AI_CONFIG, enabled: true };
    expect(engineLabel(on)).toBe("Built in");
    expect(engineLabel({ ...on, provider: "claude" })).toBe("Claude");
    expect(engineLabel({ ...on, provider: "claude", claude_via: "app" })).toBe("Claude app");
    expect(engineLabel({ ...on, provider: "local" })).toBe("Local model");
    expect(engineLabel({ ...on, provider: "local", local_model: "llama3.2:3b" })).toBe("Local · llama3.2");
    expect(engineLabel({ ...on, provider: "cloud", cloud_preset: "gemini" })).toBe("Gemini");
    expect(engineLabel({ ...on, provider: "cloud", cloud_preset: "??" })).toBe("Cloud AI");
  });
  test("knows what stays on this PC", () => {
    const on = { ...DEFAULT_AI_CONFIG, enabled: true };
    expect(engineIsLocal(on)).toBe(true);
    expect(engineIsLocal({ ...on, provider: "local" })).toBe(true);
    expect(engineIsLocal({ ...on, provider: "local", local_allowed_hosts: ["lan-box"] })).toBe(false);
    expect(engineIsLocal({ ...on, provider: "claude" })).toBe(false);
    expect(engineIsLocal({ ...on, provider: "cloud" })).toBe(false);
  });
});

describe("Lens Magic: routines and skills", () => {
  const rs: MagicRoutine[] = [
    { id: "r-1", name: "Focus", steps: ["volume 20"] },
    { id: "r-2", name: "Wind down", steps: ["night light on"] },
  ];
  test("a routine is found by its name, with or without run/start", () => {
    expect(matchRoutine("focus", rs)?.id).toBe("r-1");
    expect(matchRoutine("Run Focus", rs)?.id).toBe("r-1");
    expect(matchRoutine("start wind down", rs)?.id).toBe("r-2");
    expect(matchRoutine("wind-down routine", rs)?.id).toBe("r-2");
    expect(matchRoutine("focus mode on", rs)).toBeNull();
    expect(matchRoutine("", rs)).toBeNull();
  });
  test("ids, file names and starters", () => {
    expect(newId("r", ["r-1", "r-3"])).toBe("r-4");
    expect(newId("s", ["r-1", "s-2"])).toBe("s-3");
    expect(skillFileName({ name: "Release notes!" })).toBe("release-notes.SKILL.md");
    expect(skillFileName({ name: "" })).toBe("skill.SKILL.md");
    expect(STARTER_ROUTINES.length).toBeGreaterThanOrEqual(3);
    // Starter skills are instructions, never facts about the person, and start off.
    for (const k of STARTER_SKILLS) {
      expect(k.enabled).toBe(false);
      expect(k.instructions).not.toMatch(/\bmy name\b|\bI live\b|\bI work at\b/i);
    }
  });
});

describe("Lens Magic: wiring", () => {
  test("routines run through the offline engine, never an AI", () => {
    const hook = read("src/lensmagic/useRoutineRun.ts");
    expect(hook).toContain("magicRunRoutine");
    expect(hook).not.toContain("aiAsk");
    const rust = read("src-tauri/src/commands/ai.rs");
    const fn = rust.slice(rust.indexOf("pub(crate) fn magic_run_routine"));
    expect(fn.slice(0, 2000)).toContain("provider: &ScriptProvider");
  });
  test("the flyout and Command offer routines", () => {
    expect(read("src/lensmagic/LensMagicSurface.tsx")).toContain("useRoutineRun");
    expect(read("src/command/CommandSurface.tsx")).toContain("matchRoutine(typed");
  });
  test("Settings › Lens Magic opens on Meet Lens Magic, then Make it yours", () => {
    const page = read("src/settings/pages/AiCommandPage.tsx");
    const meet = page.indexOf('id="meet"');
    const make = page.indexOf('id="make"');
    expect(meet).toBeGreaterThan(-1);
    expect(make).toBeGreaterThan(meet);
  });
  test("other cloud AIs are in the network inventory and the privacy policy", () => {
    const hosts = JSON.parse(read("tools/privacy/hosts.json")).hosts as Record<string, { kind: string }>;
    const privacy = read("PRIVACY.md");
    for (const h of ["api.openai.com", "generativelanguage.googleapis.com", "openrouter.ai", "api.groq.com", "api.mistral.ai"]) {
      expect(hosts[h]?.kind).toBe("connects");
      expect(privacy).toContain(h);
    }
  });
});
