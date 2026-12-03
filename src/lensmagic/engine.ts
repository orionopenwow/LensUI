// Which AI answers Lens Magic, in two or three words, from the saved config (no probing). Shown
// beside the name in the orb flyout and in Meet Lens Magic. Tested in lensMagicBrand.test.ts.
import type { AiConfig } from "../ai/contract";

const CLOUD_LABELS: Record<string, string> = {
  openai: "OpenAI",
  gemini: "Gemini",
  openrouter: "OpenRouter",
  groq: "Groq",
  mistral: "Mistral",
};

export function engineLabel(ai: Partial<AiConfig> | null | undefined): string {
  if (!ai?.enabled) return "Off";
  switch (ai.provider) {
    case "local":
      return ai.local_model ? `Local · ${ai.local_model.split(":")[0]}` : "Local model";
    case "claude":
      return ai.claude_via === "app" ? "Claude app" : ai.claude_via === "code" ? "Claude Code" : "Claude";
    case "cloud":
      return CLOUD_LABELS[ai.cloud_preset ?? ""] ?? "Cloud AI";
    default:
      return "Built in";
  }
}

/** True when what Lens Magic uses stays on this PC (as far as the saved config tells). */
export function engineIsLocal(ai: Partial<AiConfig> | null | undefined): boolean {
  if (!ai?.enabled) return true;
  return ai.provider === "script" || (ai.provider === "local" && !(ai.local_allowed_hosts ?? []).length);
}
