// First-time hints (docs/LENS_MAGIC.md "Help along the way"). A hint shows once, where the thing it
// explains is, until the person closes it or uses the thing; then it never comes back. One switch
// turns every hint off. Kept in the Guide's local progress file (src/guide/progress.ts) as
// "hint:<id>" entries in dismissedTips, so nothing new is stored and nothing leaves this PC.
import { loadProgress, saveProgress } from "../guide/progress";
import type { GuideProgress } from "../guide/types";

export const HINTS_OFF = "hint:off";
export const hintKey = (id: string) => `hint:${id}`;

/** Whether a hint should show, given the saved progress. Pure (tested). */
export function hintVisible(p: Pick<GuideProgress, "dismissedTips">, id: string): boolean {
  return !p.dismissedTips.includes(HINTS_OFF) && !p.dismissedTips.includes(hintKey(id));
}

/** Whether hints are on at all. */
export function hintsOn(p: Pick<GuideProgress, "dismissedTips">): boolean {
  return !p.dismissedTips.includes(HINTS_OFF);
}

/** The progress with one more entry in dismissedTips (or one removed). Pure (tested). */
export function withTip(p: GuideProgress, key: string, on: boolean): GuideProgress {
  const rest = p.dismissedTips.filter((k) => k !== key);
  return { ...p, dismissedTips: on ? [...rest, key] : rest };
}

/** Listeners in this window, so every hint updates when one is closed or hints are turned off. */
const listeners = new Set<() => void>();
export function onHintsChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function update(key: string, on: boolean): Promise<void> {
  // Read just before writing: other windows write the same file.
  const fresh = await loadProgress();
  await saveProgress(withTip(fresh, key, on));
  listeners.forEach((f) => f());
}

export const dismissHint = (id: string) => update(hintKey(id), true);
export const setHintsOn = (on: boolean) => update(HINTS_OFF, !on);
