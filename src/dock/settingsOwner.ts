/**
 * Which Dock may close Settings when it hides.
 *
 * Settings sits on the main Dock (window label "dock"). With a Dock on every display, each extra
 * Dock page (dock-<x>_<y>) also hears that Settings is open, and the watcher re-sends every hidden
 * extra Dock "dock-visible: false" every ~2 s. Those pages used to close Settings on that re-send,
 * so Settings shut a moment after it opened, usually while the pointer was moving over it.
 * Only the main Dock, going from shown to hidden, takes Settings with it.
 */
export const MAIN_DOCK_LABEL = "dock";

export function hidingDockClosesSettings(label: string, wasVisible: boolean, nowVisible: boolean, settingsOpen: boolean): boolean {
  return label === MAIN_DOCK_LABEL && wasVisible && !nowVisible && settingsOpen;
}
