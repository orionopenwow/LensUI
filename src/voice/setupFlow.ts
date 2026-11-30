// "Turn on voice" in Settings › Voice: the steps from "voice off" to a working "Lens, open Notepad"
// without choosing a file (docs/plans/voice-setup.md, phase 1). Pure helpers; VoiceSetup.tsx draws them.

import type * as Gen from "../types/generated";

export type VoiceSetupFound = Gen.VoiceSetupFound;
export type DownloadPlan = Gen.DownloadPlan;

export type SetupStep = "look" | "offer" | "downloading" | "mic" | "start" | "try" | "done";

export const SETUP_STEPS: readonly { id: SetupStep; label: string }[] = [
  { id: "offer", label: "Speech engine" },
  { id: "mic", label: "Microphone" },
  { id: "start", label: "How to start" },
  { id: "try", label: "Try it" },
];

/** Commands worth trying first: each one is in the voice grammar, visible and easy to reverse. */
export const TRY_COMMANDS: readonly string[] = ["open Notepad", "close Notepad", "show all windows"];

/** After looking: download what's missing, or go straight to the microphone when nothing is. */
export function stepAfterLook(found: VoiceSetupFound): SetupStep {
  return found.downloadIds.length === 0 ? "mic" : "offer";
}

/** One line on what Lens found and what it will fetch, in the person's words. */
export function offerLine(found: VoiceSetupFound, plan: DownloadPlan | null): string {
  if (found.downloadIds.length === 0) return "whisper.cpp and a speech model are already on this PC. Lens will use them.";
  const mb = plan?.totalApproxMb;
  const size = typeof mb === "number" && mb > 0 ? ` (about ${mb} MB)` : "";
  const what =
    found.server == null && found.model == null
      ? "whisper.cpp and a speech model"
      : found.server == null
        ? "whisper.cpp"
        : "a speech model";
  return `Lens will download ${what}${size} into its own folder, checks each file against a pinned fingerprint, then works offline.`;
}

/** The microphone works when it has heard something louder than room hiss. */
export const HEARD_LEVEL = 0.08;

export function micHeard(peak: number): boolean {
  return Number.isFinite(peak) && peak >= HEARD_LEVEL;
}

/** The config change the "How to start" choice makes. Voice is turned on here, not before. */
export function startPatch(choice: "ptt" | "both"): Partial<Gen.VoiceConfig> {
  return { enabled: true, activation: choice };
}

/** "Hold Ctrl+Alt+V and say …" or "Say 'Lens, …'" for the try step. */
export function tryHint(cfg: Pick<Gen.VoiceConfig, "activation" | "wake_phrase">, holdKeys: string, command: string): string {
  if (cfg.activation === "ptt") return `Hold ${holdKeys} and say “${command}”.`;
  const wake = cfg.wake_phrase?.trim() || "Lens";
  return `Say “${wake}, ${command}”.`;
}
