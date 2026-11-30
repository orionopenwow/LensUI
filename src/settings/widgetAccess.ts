// Widget access (Settings › Desktop): which widgets the Widget Drawer offers.

/** The drawer's widgets, as the settings rows list them. */
export const DRAWER_WIDGETS: { id: string; label: string }[] = [
  { id: "clock", label: "Clock & Date" },
  { id: "telemetry", label: "Live System Telemetry (CPU / RAM / Uptime)" },
  { id: "quick-actions", label: "Quick Actions" },
  { id: "notes", label: "Persistent Quick Notes" },
];

/** The default enabled order (config.rs `enabled_widgets`). */
export const DEFAULT_WIDGET_ORDER = ["clock", "telemetry", "notes", "quick-actions"];

const RANK = new Map(DEFAULT_WIDGET_ORDER.map((id, i) => [id, i]));

/**
 * Pure: the enabled list with `id` switched on or off. Switching a widget back on puts it where it
 * was in the default order, not at the end, so off then on leaves the settings exactly as they were.
 */
export function toggleWidget(enabled: readonly string[], id: string, on: boolean): string[] {
  const rest = enabled.filter((x) => x !== id);
  if (!on) return rest;
  const rank = RANK.get(id) ?? Number.POSITIVE_INFINITY;
  const at = rest.findIndex((x) => (RANK.get(x) ?? Number.POSITIVE_INFINITY) > rank);
  return at < 0 ? [...rest, id] : [...rest.slice(0, at), id, ...rest.slice(at)];
}
