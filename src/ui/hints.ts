// First-time hints (docs/LENS_MAGIC.md "Help along the way"). A hint shows once, where the thing it
// explains is, until the person closes it or uses the thing; then it never comes back. One switch
// turns every hint off. Kept in the Guide's local progress file (src/guide/progress.ts) as
// "hint:<id>" entries in dismissedTips, so nothing new is stored and nothing leaves this PC.
import { emit, listen } from "@tauri-apps/api/event";
import { updateProgress } from "../guide/progress";
import { quiet } from "../failsafe/calls";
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

/** Closed in this window since it opened. A closed hint stays closed even if the save fails. */
const closedHere = new Set<string>();
/** Hints closed in this window, and whether "Hide all tips" was pressed here (hint:off). */
export const closedThisSession = (id: string) => closedHere.has(hintKey(id)) || closedHere.has(HINTS_OFF);

/** Every window hears a change, so "Hide all tips" in Settings also clears Command and Lens Magic. */
export const HINTS_EVENT = "lens://hints/changed";

/** Listeners in this window, so every hint updates when one is closed or hints are turned off. */
const listeners = new Set<() => void>();
let crossWindow: Promise<() => void> | null = null;
export function onHintsChanged(fn: () => void): () => void {
  listeners.add(fn);
  if (!crossWindow) {
    crossWindow = listen(HINTS_EVENT, () => listeners.forEach((f) => f())).catch(() => () => {});
  }
  return () => listeners.delete(fn);
}

async function update(key: string, on: boolean): Promise<void> {
  if (on) closedHere.add(key);
  else closedHere.delete(key);
  // Tell this window straight away; the file write follows.
  listeners.forEach((f) => f());
  try {
    await updateProgress((p) => withTip(p, key, on));
  } finally {
    listeners.forEach((f) => f());
    // Other windows also look again when focused (Hint.tsx), so a lost broadcast heals itself.
    await emit(HINTS_EVENT, null).catch(quiet);
  }
}

export const dismissHint = (id: string) => update(hintKey(id), true);
export const setHintsOn = (on: boolean) => update(HINTS_OFF, !on);
