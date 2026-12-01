/**
 * Which Dock Settings belongs to, and which Dock may close it when it hides.
 *
 * Settings opens on the display it was invoked from (DESIGN.md, "Many displays") and belongs to
 * that display's Dock: the main Dock (window label "dock") or another display's own Dock
 * (dock-<x>_<y>). Lens says which with `lens://settings-host`. Every Dock page also hears that
 * Settings is open (`lens://settings-open` is global), so each page asks these rules instead of
 * acting on the bare event:
 *
 * - Only the host Dock lights its gear, joins Settings to its pill and treats Settings as its own
 *   pop-out. The other Docks carry on as if Settings were shut.
 * - Only the host Dock, going from shown to hidden, takes Settings with it. The watcher re-sends
 *   every hidden extra Dock "dock-visible: false" every ~2 s; those pages used to close Settings
 *   on that re-send, so Settings shut a moment after it opened (PR 228).
 */
export const MAIN_DOCK_LABEL = "dock";

/** Settings is open and belongs to this Dock. */
export function settingsHostedBy(label: string, host: string, settingsOpen: boolean): boolean {
  return settingsOpen && label === (host || MAIN_DOCK_LABEL);
}

/**
 * `docked`: Settings still sits on the Dock as a pop-out. Dragged off, it is a window of its own
 * and a hiding Dock leaves it be.
 */
export function hidingDockClosesSettings(label: string, host: string, wasVisible: boolean, nowVisible: boolean, settingsOpen: boolean, docked = true): boolean {
  return settingsHostedBy(label, host, settingsOpen) && docked && wasVisible && !nowVisible;
}
