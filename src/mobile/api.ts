// Lens Mobile and camera gestures: the commands Settings and the Top Bar use (docs/MOBILE.md).
import { invoke } from "@tauri-apps/api/core";
import type { MobileInfo } from "../types/generated";

export type { MobileInfo };
export const EVENT_MOBILE = "lens://mobile";
export const EVENT_GESTURE_STATE = "lens://gestures/state";

export interface GestureState {
  watching: boolean;
  awake: boolean;
  label?: string | null;
  note?: string | null;
}

export const mobile = {
  status: () => invoke<MobileInfo>("mobile_status"),
  setOn: (on: boolean) => invoke<MobileInfo>("mobile_set_on", { on }),
  pair: () => invoke<MobileInfo>("mobile_pair"),
  cancelPair: () => invoke<MobileInfo>("mobile_cancel_pair"),
  remove: (id: string) => invoke<MobileInfo>("mobile_remove_device", { id }),
  setLevel: (level: string) => invoke<MobileInfo>("mobile_set_level", { level }),
  openArcade: (game?: string) => invoke<void>("open_arcade_cmd", { game: game ?? null }),
};

export const gestures = {
  apply: () => invoke<void>("gestures_apply"),
  practice: (on: boolean) => invoke<void>("gestures_practice", { on }),
};

/** "Connected now", "Seen 5 minutes ago", ... */
export function seenLine(lastSeenMs: number, connected: boolean, now = Date.now()): string {
  if (connected) return "Connected now";
  if (!lastSeenMs) return "Not connected yet";
  const m = Math.round((now - lastSeenMs) / 60000);
  if (m < 1) return "Seen just now";
  if (m < 60) return `Seen ${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `Seen ${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `Seen ${d} day${d === 1 ? "" : "s"} ago`;
}
