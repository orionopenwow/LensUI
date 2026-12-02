// Lens Browser's Dock pin (DESIGN.md §3.8): pinned by default so the browser is one click away
// after install, and added once to existing Docks by the config v6 migration
// (src-tauri/src/win_backup.rs). `launch_app_cmd` knows the "lens-surface:browser" path and opens
// Lens Browser. It is an ordinary pin: it can be moved or unpinned like any other.
import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import type { PinnedApp } from "../types/lens";

export const BROWSER_PIN_PATH = "lens-surface:browser";
export const BROWSER_PIN: PinnedApp = { id: "lens-browser", name: "Lens Browser", path: BROWSER_PIN_PATH, iconHint: null };

export const isBrowserPin = (path: string): boolean => path.trim().toLowerCase() === BROWSER_PIN_PATH;

/** Lens Browser's state event (src-tauri/src/browser/host.rs EVT_STATE). */
export const BROWSER_STATE_EVENT = "lens://browser/state";

/** Whether the Lens Browser window is open, from its state event (false until it says so). */
export function useBrowserOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const un = listen<{ open?: boolean }>(BROWSER_STATE_EVENT, (e) => setOpen(e.payload?.open === true));
    return () => {
      void un.then((f) => f());
    };
  }, []);
  return open;
}
