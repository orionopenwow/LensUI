// Follows one Lens Magic routine run (magic_run_routine): its step lines, and any step that waits
// for Allow. Routines never ask an AI: each step is parsed by the offline engine and runs through
// the tool registry with the usual risk gating (src-tauri/src/ai/mod.rs run_routine).
import { useAiRequest } from "../ai/surfaceApi";
import { magicRunRoutine } from "./magicApi";

export function useRoutineRun() {
  const r = useAiRequest();
  const asks = r.state.tools.filter((t) => !t.decision && !t.result && t.risk !== "low");
  return {
    state: r.state,
    /** Steps waiting for the person's Allow or Skip. */
    asks,
    run: (id: string) => r.track(() => magicRunRoutine(id)),
    decide: r.decide,
    reset: r.reset,
  };
}
