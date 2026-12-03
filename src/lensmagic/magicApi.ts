// Lens Magic's routines and skills (src-tauri/src/ai/magic.rs), plus the pure helpers the
// Settings card and the orb flyout share. Tested in src/__tests__/lensMagicBrand.test.ts.
import { invoke } from "@tauri-apps/api/core";

export interface MagicRoutine {
  id: string;
  name: string;
  /** Plain-language steps ("dark mode", "do not disturb for an hour", "open Spotify"). */
  steps: string[];
}

export interface MagicSkill {
  id: string;
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
  source: "you" | "imported";
}

export interface MagicStore {
  version: number;
  routines: MagicRoutine[];
  skills: MagicSkill[];
}

export interface StepPreview {
  text: string;
  summary: string;
  tool: string | null;
  ok: boolean;
}

export const EMPTY_STORE: MagicStore = { version: 1, routines: [], skills: [] };
export const MAGIC_UPDATED = "lens://magic-updated";
export const MAX_ROUTINE_STEPS = 12;

export const magicGet = () => invoke<MagicStore>("magic_get");
export const magicSave = (store: MagicStore) => invoke<MagicStore>("magic_save", { store });
export const magicReset = () => invoke<void>("magic_reset");
export const magicSkillParse = (text: string) => invoke<MagicSkill>("magic_skill_parse", { text });
export const magicSkillMarkdown = (skill: MagicSkill) => invoke<string>("magic_skill_markdown", { skill });
export const magicPreviewSteps = (steps: string[]) => invoke<StepPreview[]>("magic_preview_steps", { steps });
export const magicRunRoutine = (id: string) => invoke<string>("magic_run_routine", { id });

/** Starter routines offered on an empty list. Every step is one the offline engine understands
 *  (checked in the test), so a starter never shows a broken step. */
export const STARTER_ROUTINES: Omit<MagicRoutine, "id">[] = [
  { name: "Focus", steps: ["do not disturb for 60 minutes", "volume 20"] },
  { name: "Wind down", steps: ["night light on", "brightness 40", "volume 25"] },
  { name: "Present", steps: ["do not disturb for 2 hours", "show desktop"] },
];

/** Starter skills: instructions, not facts about the person. */
export const STARTER_SKILLS: Omit<MagicSkill, "id">[] = [
  {
    name: "Short answers",
    description: "Any question",
    instructions: "Answer in three sentences or fewer unless I ask for more. Lead with the answer.",
    enabled: false,
    source: "you",
  },
  {
    name: "Plain English",
    description: "Explaining or rewriting",
    instructions: "Use everyday words and short sentences. Explain any technical term the first time it appears.",
    enabled: false,
    source: "you",
  },
  {
    name: "Release notes",
    description: "Writing release notes or changelogs",
    instructions: "Group changes under New, Improved and Fixed. One line each, starting with what the person can now do.",
    enabled: false,
    source: "you",
  },
];

export function newId(prefix: "r" | "s", taken: string[]): string {
  let n = taken.length + 1;
  while (taken.includes(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** The routine a typed or spoken phrase names: "focus", "run focus", "start Wind down". */
export function matchRoutine(text: string, routines: MagicRoutine[]): MagicRoutine | null {
  const t = norm(text).replace(/^(run|start|do|begin|routine)\s+/, "").replace(/\s+routine$/, "");
  if (!t) return null;
  return routines.find((r) => norm(r.name) === t) ?? null;
}

/** A file name for an exported skill. */
export function skillFileName(skill: Pick<MagicSkill, "name">): string {
  const slug = norm(skill.name).replace(/ /g, "-") || "skill";
  return `${slug}.SKILL.md`;
}
