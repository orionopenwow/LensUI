// Lens updates as every window sees them (backend: src-tauri/src/win_update.rs). Pure, so the
// state rules are unit-tested (src/__tests__/update.test.ts).
import type { UpdateStatus } from "../types/generated";

export type { UpdateStatus };

export type UpdateState =
  | "idle"
  | "not-configured"
  | "up-to-date"
  | "available"
  | "downloading"
  | "ready"
  | "installing"
  | "error";

export const IDLE: UpdateStatus = { state: "idle", currentVersion: "", newVersion: null, notes: null, message: "", progress: null };

/** Same rule as `win_update::may_replace`: a ready update is never hidden by a later check. */
export function mayReplace(prev: string, next: string): boolean {
  if (prev === "ready") return next === "ready" || next === "installing" || next === "error";
  if (prev === "installing") return next === "error";
  return true;
}

/** Applies an incoming status (event or command result) to the one a window holds. */
export function applyStatus(prev: UpdateStatus, next: UpdateStatus): UpdateStatus {
  return mayReplace(prev.state, next.state) ? next : prev;
}

export interface UpdateView {
  /** Top Bar pill text, or null when there is nothing to say. */
  pill: string | null;
  /** What clicking the pill (or Enter on `/update`) does. */
  action: "restart" | "download" | "open" | "none";
  busy: boolean;
  /** 0-100 while an update is fetched or built: the pill draws a ring. Null otherwise. */
  progress: number | null;
}

/** Clamps the backend's percentage for the ring; null when there is none. */
export function progressOf(s: UpdateStatus): number | null {
  const p = s.progress;
  return typeof p === "number" && Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : null;
}

export function viewOf(s: UpdateStatus): UpdateView {
  const quiet: UpdateView = { pill: null, action: "open", busy: false, progress: null };
  switch (s.state) {
    case "available":
      // One click gets it in the background; nothing restarts until "Update ready" is clicked.
      return { pill: "Update available", action: "download", busy: false, progress: null };
    case "downloading": {
      const p = progressOf(s);
      return { pill: p === null ? "Getting the update…" : `Updating ${p}%`, action: "open", busy: true, progress: p ?? 0 };
    }
    case "ready":
      return { pill: "Update ready", action: "restart", busy: false, progress: null };
    case "installing":
      return { pill: installingPill(s.message), action: "none", busy: true, progress: null };
    case "error":
      // Only an update that was under way gets a pill; a failed background check stays quiet.
      return s.newVersion ? { pill: "Update didn't finish", action: "open", busy: false, progress: null } : quiet;
    default:
      return quiet;
  }
}

/** The short pill text for a running update (the full step is in the Updates card and tooltip).
 *  A source build reports its steps (src-tauri/src/source_update.rs) while Lens keeps running. */
export function installingPill(message: string): string {
  const m = message.toLowerCase();
  if (m.startsWith("getting") || m.startsWith("making room") || m.startsWith("moving")) return "Getting the update…";
  if (m.startsWith("installing changed dependencies")) return "Installing dependencies…";
  if (m.startsWith("building")) return "Building the update…";
  if (m.includes("restarting") || m.startsWith("switching")) return "Switching…";
  return "Updating…";
}

/** Every release; the in-app updater reads the newest one (`win_update::RELEASES_URL`). */
export const RELEASES_URL = "https://github.com/orionopenwow/LensUI/releases";

export interface UpdateNotice {
  /** Why updates can't run in this build, in plain words. */
  text: string;
  /** Where to get builds by hand meanwhile. */
  releasesUrl: string;
}

/** The notice the Updates card shows instead of its normal status when this build has no update
 *  key: Lens won't check or download what it can't verify, and the card says so plainly rather
 *  than offering buttons that can't work. Null in every other state. */
export function updateNotice(s: UpdateStatus): UpdateNotice | null {
  if (s.state !== "not-configured") return null;
  const text =
    s.message.trim() ||
    "Lens releases aren't signed yet, so this build can't verify an update and won't download one. Until signing is switched on, new builds are on the Releases page.";
  return { text, releasesUrl: RELEASES_URL };
}

/** The release notes as short paragraphs and bullet lines for the "What's new" sheet. */
export function notesLines(notes: string | null | undefined, max = 40): string[] {
  if (!notes) return [];
  return notes
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s*/, "").replace(/\*\*/g, "").trimEnd())
    .filter((l, i, all) => l.trim() !== "" || (i > 0 && all[i - 1].trim() !== ""))
    .slice(0, max);
}
