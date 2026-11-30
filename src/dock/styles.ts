/**
 * Dock styles: one setting (`dock.style`) that changes the Dock's shape while keeping the same
 * click physics, search, context menus and auto-hide. The Control Center picker reads
 * `DOCK_STYLES` and draws a `DockStylePreview` for each entry.
 */

export type DockStyleId = "floating" | "taskbar" | "minimal" | "split" | "islands" | "unified";
export type DockAlignment = "center" | "left";
export type DockSystemAreaMode = "auto" | "dock" | "topbar";

export interface DockStyleInfo {
  id: DockStyleId;
  label: string;
  description: string;
  /** Icon size (px at 100% UI scale) the style is designed around. */
  recommendedIconSize: number;
  /** True when the Dock spans the whole monitor edge (full width, or full height on left/right). */
  fullWidth: boolean;
  /** True when `systemArea: "auto"` puts the clock and system icons in the Dock for this style. */
  systemInDockByDefault: boolean;
}

export const DOCK_STYLES: readonly DockStyleInfo[] = [
  {
    id: "floating",
    label: "Floating",
    description: "The centred Lens Dock. Smaller icons make it slim and thinner.",
    recommendedIconSize: 40,
    fullWidth: false,
    systemInDockByDefault: false,
  },
  {
    id: "taskbar",
    label: "Taskbar",
    description: "Full-width bar with the Launcher first, apps centred or on the left, and the clock and system icons on the right.",
    recommendedIconSize: 36,
    fullWidth: true,
    systemInDockByDefault: true,
  },
  {
    id: "minimal",
    label: "Minimal",
    description: "Just the icons. The Dock background appears only while you point at it.",
    recommendedIconSize: 40,
    fullWidth: false,
    systemInDockByDefault: false,
  },
  {
    id: "split",
    label: "Split",
    description: "Centred app Dock plus a small separate pill on the right for Quick Settings, clock and notifications.",
    recommendedIconSize: 40,
    fullWidth: false,
    systemInDockByDefault: true,
  },
  {
    id: "islands",
    label: "Islands",
    description: "Full-width row of separate rounded islands: launcher and workspaces, apps, then tray and clock.",
    recommendedIconSize: 34,
    fullWidth: true,
    systemInDockByDefault: true,
  },
  {
    id: "unified",
    label: "Unified",
    description: "One floating pill: Launcher, apps, then tray, notifications and the clock with the date.",
    recommendedIconSize: 38,
    fullWidth: false,
    systemInDockByDefault: true,
  },
] as const;

const STYLE_IDS = new Set<string>(DOCK_STYLES.map((s) => s.id));

/**
 * Styles that were folded into another one in 0.6 (the config migration rewrites saved ones; this
 * catches anything else that still names them: theme packs, AI, MCP, an old backup).
 * Slim is Floating with small icons, Studio is Taskbar with apps on the left, and the Expressive
 * and Dot Matrix islands are Islands with that pack's shapes.
 */
export const LEGACY_DOCK_STYLES: Readonly<Record<string, DockStyleId>> = {
  slim: "floating",
  studio: "taskbar",
  expressive: "islands",
  dotmatrix: "islands",
  "dot-matrix": "islands",
};

export function normalizeDockStyle(raw?: string | null): DockStyleId {
  if (raw && STYLE_IDS.has(raw)) return raw as DockStyleId;
  return (raw && LEGACY_DOCK_STYLES[raw]) || "floating";
}

/** What a removed style asks of the style it became: Slim's small icons, Studio's left alignment. */
export function legacyDockStylePatch(raw?: string | null): { iconSize?: number; alignment?: DockAlignment } {
  if (raw === "slim") return { iconSize: 32 };
  if (raw === "studio") return { alignment: "left" };
  return {};
}

export function dockStyleInfo(raw?: string | null): DockStyleInfo {
  const id = normalizeDockStyle(raw);
  return DOCK_STYLES.find((s) => s.id === id) ?? DOCK_STYLES[0];
}

/** Styles that show the Launcher button first in the Dock. */
export function dockShowsLauncher(style: DockStyleId): boolean {
  return style === "taskbar" || style === "islands" || style === "unified";
}

/** Taskbar follows `dock.alignment` (left is the old Studio style); other styles are centred. */
export function resolveDockAlignment(style: DockStyleId, raw?: string | null): DockAlignment {
  if (style === "taskbar") return raw === "left" ? "left" : "center";
  return "center";
}

interface DockLike {
  style?: string;
  systemArea?: string;
}

interface TopBarLike {
  enabled?: boolean;
}

/**
 * Where the clock and system icons live, so they are never shown twice.
 * "auto" = in the Dock for Taskbar, Split, Islands and Unified; in the Top Bar otherwise.
 * If the Top Bar is turned off, the system icons fall back into the Dock for any style
 * that has a place for them (so they never disappear entirely).
 */
export function resolveSystemArea(dock?: DockLike | null, topBar?: TopBarLike | null): "dock" | "topbar" {
  const style = normalizeDockStyle(dock?.style);
  const info = dockStyleInfo(style);
  const mode = dock?.systemArea;
  if (mode === "dock") return "dock";
  if (mode === "topbar") return topBar?.enabled === false && info.systemInDockByDefault ? "dock" : "topbar";
  if (info.systemInDockByDefault) return "dock";
  return "topbar";
}

/** Icon size actually used: the Taskbar caps at 36 px, Islands at 34 px, Unified at 40 px. */
export function dockStyleIconSize(style: DockStyleId, configured: number): number {
  // F2 (docs/TESTING.md): a hand-edited or restored config can hold 0, 5000 or NaN.
  configured = Number.isFinite(configured) ? Math.round(Math.min(96, Math.max(16, configured))) : 44;
  if (style === "taskbar") return Math.min(configured, 36);
  if (style === "islands") return Math.min(configured, 34);
  if (style === "unified") return Math.min(configured, 40);
  return configured;
}

interface DockSizeLike {
  iconSize: number;
  iconSizes?: Record<string, number>;
}

/** Icon size for a style: the user's per-style size if set, else the style's own cap. */
export function resolveDockIconSize(dock: DockSizeLike, style: DockStyleId): number {
  const custom = dock.iconSizes?.[style];
  if (typeof custom === "number" && custom >= 16 && custom <= 96) return Math.round(custom);
  return dockStyleIconSize(style, dock.iconSize);
}

export type DockMagnification = "off" | "subtle" | "classic";
export type DockLaunchAnimation = "none" | "lift" | "bounce" | "jelly";

export const DOCK_MAGNIFICATION: readonly { id: DockMagnification; label: string; description: string; scale: number }[] = [
  { id: "off", label: "Off", description: "Today's gentle hover lift.", scale: 1 },
  { id: "subtle", label: "Subtle", description: "Icons near the pointer grow a little.", scale: 1.22 },
  { id: "classic", label: "Classic", description: "Strong wave of growing icons, like macOS.", scale: 1.6 },
];

export const DOCK_LAUNCH_ANIMATIONS: readonly { id: DockLaunchAnimation; label: string; description: string; durationMs: number }[] = [
  { id: "none", label: "None", description: "No animation on click.", durationMs: 0 },
  { id: "lift", label: "Lift", description: "A quick press and lift (default).", durationMs: 190 },
  { id: "bounce", label: "Bounce", description: "The icon hops while the app opens.", durationMs: 720 },
  { id: "jelly", label: "Jelly", description: "A soft squash-and-stretch.", durationMs: 560 },
];

export function normalizeMagnification(raw?: string | null): DockMagnification {
  return raw === "subtle" || raw === "classic" ? raw : "off";
}

export function normalizeLaunchAnimation(raw?: string | null): DockLaunchAnimation {
  return raw === "none" || raw === "bounce" || raw === "jelly" ? raw : "lift";
}

export function clampMagnificationRange(raw?: number | null): number {
  const n = typeof raw === "number" && Number.isFinite(raw) ? Math.round(raw) : 2;
  return Math.max(1, Math.min(4, n));
}

/** Every Dock behaviour option, for the Control Center picker. Paths are config paths. */
export const DOCK_OPTIONS: readonly {
  path: string;
  label: string;
  kind: "choice" | "toggle" | "range" | "per-style-size";
  defaultValue: unknown;
  description: string;
}[] = [
  { path: "dock.style", label: "Dock style", kind: "choice", defaultValue: "floating", description: "Shape of the Dock (see DOCK_STYLES)." },
  { path: "dock.finish", label: "Dock finish", kind: "choice", defaultValue: "classic", description: "Material of the Dock plate and tiles, with any style (see DOCK_FINISHES)." },
  { path: "dock.edge", label: "Dock edge", kind: "choice", defaultValue: "none", description: "Rim treatment over the finish: chamfer, pillow, trench, stepped, lip, groove or razor." },
  { path: "dock.alignment", label: "Taskbar icons", kind: "choice", defaultValue: "center", description: "Centre or left-align apps on the Taskbar style (left is the old Studio look)." },
  { path: "dock.systemArea", label: "Clock & system icons", kind: "choice", defaultValue: "auto", description: "In the Dock, in the Top Bar, or automatic per style." },
  { path: "dock.magnification", label: "Magnification", kind: "choice", defaultValue: "off", description: "Off, subtle or classic icon growth under the pointer." },
  { path: "dock.magnificationRange", label: "Magnification reach", kind: "range", defaultValue: 2, description: "Neighbouring icons each side that grow (1-4)." },
  { path: "dock.launchAnimation", label: "Launch animation", kind: "choice", defaultValue: "lift", description: "None, lift, bounce or jelly." },
  { path: "dock.minimizeFeedback", label: "Minimise pulse", kind: "toggle", defaultValue: false, description: "Pulse an icon when its window is minimised or restored." },
  { path: "dock.iconSizes", label: "Icon size per style", kind: "per-style-size", defaultValue: {}, description: "Remember a separate icon size for each style." },
  { path: "dock.showLabels", label: "Show app names", kind: "toggle", defaultValue: false, description: "Names beside icons on the Taskbar (never combine), under icons elsewhere." },
  { path: "dock.fileDropOpen", label: "Drop files on apps", kind: "toggle", defaultValue: false, description: "Drop files on a Dock app to open them with it." },
  { path: "func.middleClickNewInstance", label: "Middle-click opens a new window", kind: "toggle", defaultValue: true, description: "Middle-click an app to start another instance." },
  { path: "dock.scrollCyclesWindows", label: "Scroll to switch windows", kind: "toggle", defaultValue: false, description: "Mouse wheel over an app cycles through its windows." },
];

export { DockStylePreview } from "./DockStylePreview";

// ---- Config helpers shared by the Theme & Look tab, the Dock tab and the setup wizard ----

type DockConfigLike = { dock: { style?: string; alignment?: string; systemArea?: string } };

export function dockStyleOf(config: DockConfigLike): DockStyleId {
  return normalizeDockStyle(config.dock?.style);
}
export function dockAlignmentOf(config: DockConfigLike): DockAlignment {
  return config.dock?.alignment === "left" ? "left" : "center";
}
export function dockSystemAreaOf(config: DockConfigLike): DockSystemAreaMode {
  const v = config.dock?.systemArea;
  return v === "dock" || v === "topbar" ? v : "auto";
}
/** Returns a new config with the given Dock style fields set. */
export function withDock<T extends DockConfigLike>(
  config: T,
  patch: { style?: DockStyleId | string; alignment?: DockAlignment | string; systemArea?: DockSystemAreaMode | string },
): T {
  // A removed style (an old pack, an AI or MCP request) becomes its match, with what made it differ.
  if (patch.style && !STYLE_IDS.has(patch.style) && LEGACY_DOCK_STYLES[patch.style]) {
    const legacy = legacyDockStylePatch(patch.style);
    patch = { alignment: legacy.alignment, ...patch, style: LEGACY_DOCK_STYLES[patch.style] };
    if (patch.alignment === undefined) delete patch.alignment;
    if (legacy.iconSize) return { ...config, dock: { ...config.dock, ...patch, iconSize: legacy.iconSize } };
  }
  return { ...config, dock: { ...config.dock, ...patch } };
}
export function dockStyleLabel(id: string | undefined | null): string {
  return dockStyleInfo(id).label;
}
export { DockScenePreview } from "./DockScenePreview";
