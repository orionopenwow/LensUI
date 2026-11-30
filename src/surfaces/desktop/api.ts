// Lens Core calls for the Desktop drawer and its Organise view (commands/desktop_organise.rs).
import { invoke } from "@tauri-apps/api/core";
import type { DItem, OrganiseMove } from "./organiseModel";

export interface MovedItem {
  from: string;
  to: string;
}
export interface SkippedItem {
  path: string;
  reason: string;
}
export interface OrganiseRun {
  id: string;
  label: string;
  at: number;
  moves: MovedItem[];
  created: string[];
  undone: boolean;
}
export interface OrganiseOutcome {
  run: OrganiseRun | null;
  skipped: SkippedItem[];
}
export interface UndoOutcome {
  restored: number;
  skipped: SkippedItem[];
}

export const listDesktopItems = () => invoke<DItem[]>("list_desktop_items_cmd");
/** Moves exactly the approved items. Lens Core checks every one again and journals the run. */
export const organiseApply = (moves: OrganiseMove[], label: string) => invoke<OrganiseOutcome>("desktop_organise_apply", { moves, label });
export const organiseHistory = () => invoke<OrganiseRun[]>("desktop_organise_history");
export const organiseUndo = (id: string) => invoke<UndoOutcome>("desktop_organise_undo", { id });
export const revealDesktopItem = (path: string) => invoke<void>("desktop_reveal_cmd", { path });
export const openDesktopItem = (path: string) => invoke<void>("launch_app_cmd", { path });
