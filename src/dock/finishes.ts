/**
 * Dock finishes: the material of the Dock plate and its icon tiles (`dock.finish`), independent of
 * the Dock style (`dock.style`, the layout). Any finish works on any style, so magnify, auto-hide,
 * hover previews, search and per-monitor Docks never need to know about finishes.
 *
 * Every finish is one block of CSS tokens in `finishes.css`, read by the real Dock and by the picker
 * thumbnail (`DockFinishPreview`) alike. All original Lens designs: gradients, outlines and shadows
 * only, no bitmap textures, no third-party icons. App icons are never recoloured (AGENTS.md §1).
 * Plan: docs/plans/dock-finishes-0.6.md.
 */

/**
 * Four families of six, so every family fills the same roomy 3 x 2 grid in the pickers. Every finish
 * must read as different at a glance in both light and dark themes: its own colour, material or
 * shape, never a near-copy of another (Campton, 2026-12-01).
 */
export type DockFinishFamily = "everyday" | "glass" | "bold" | "materials";

export type DockFinishInk = "theme" | "dark" | "light";

export interface DockFinishInfo {
  id: string;
  label: string;
  family: DockFinishFamily;
  description: string;
  ink: DockFinishInk;
  /** Words people may use for it ("leather", "wood"), for search and the assistant. */
  aliases: readonly string[];
}

export const DOCK_FINISH_FAMILIES: readonly { id: DockFinishFamily; label: string }[] = [
  { id: "everyday", label: "Everyday" },
  { id: "glass", label: "Glass & light" },
  { id: "bold", label: "Bold" },
  { id: "materials", label: "Materials" },
];

export const DOCK_FINISHES: readonly DockFinishInfo[] = [
  // Everyday: plain plates in clearly different colours. Matte, the default, comes first.
  { id: "matte", label: "Matte", family: "everyday", ink: "theme", description: "A flat matte plate in your theme's colours, no gloss. The Lens default.", aliases: ["default", "normal", "flat", "flat matte", "matte dark", "plain", "solid", "lifted", "sharp", "square", "charcoal", "black", "flat black", "dark", "high contrast", "gunmetal", "graphite", "machined"] },
  { id: "classic", label: "Classic", family: "everyday", ink: "theme", description: "The original glossy Lens Dock with framed icon tiles.", aliases: ["original", "glossy", "obsidian", "framed"] },
  { id: "paper", label: "Paper", family: "everyday", ink: "dark", description: "Warm off-white paper with the lightest shadow.", aliases: ["white", "clean white", "light bar"] },
  { id: "slate", label: "Slate", family: "everyday", ink: "light", description: "Mid stone grey with a cool edge.", aliases: ["grey", "gray", "stone", "low contrast", "blue grey", "blue gray", "anodised", "anodized", "titanium"] },
  { id: "navy", label: "Navy", family: "everyday", ink: "light", description: "Deep ink blue, easy on the eyes.", aliases: ["blue", "dark blue", "midnight blue"] },
  { id: "plum", label: "Plum", family: "everyday", ink: "light", description: "Deep plum, rich and calm.", aliases: ["purple", "wine", "berry", "aubergine", "violet"] },

  // Glass & light: see-through, airy and bright.
  { id: "frost", label: "Frost", family: "glass", ink: "theme", description: "Milky frosted glass that lets your wallpaper glow through.", aliases: ["glassmorphism", "frosted", "blur", "acrylic", "glare", "reflective", "shine"] },
  { id: "shelf", label: "Smoked Glass", family: "glass", ink: "light", description: "Dark smoked glass with a reflective lip.", aliases: ["glassy", "glass", "reflection", "shelf", "smoke", "smoky", "smoked", "obsidian glass", "glass shelf"] },
  { id: "bare", label: "Bare", family: "glass", ink: "theme", description: "No plate and no tiles, only your icons over the wallpaper.", aliases: ["borderless", "invisible", "transparent", "none"] },
  { id: "hairline", label: "Hairline", family: "glass", ink: "theme", description: "Thin outlines only: an open, airy wireframe Dock.", aliases: ["wireframe", "outline", "thin", "line"] },
  { id: "daylight", label: "Sky", family: "glass", ink: "dark", description: "Glossy sky blue, bright and airy.", aliases: ["aero", "daylight", "light blue", "sky blue"] },
  { id: "prism", label: "Prism", family: "glass", ink: "dark", description: "A pastel spectrum sweeping across the plate.", aliases: ["rainbow", "gradient", "pastel", "iridescent"] },

  // Bold: strong shapes and colour.
  { id: "neon", label: "Neon", family: "bold", ink: "light", description: "Night-black glass rimmed with a glowing tube.", aliases: ["cyberpunk", "synthwave", "neon glow"] },
  { id: "pods", label: "Pods", family: "bold", ink: "light", description: "No plate. Each app floats in its own dark pod.", aliases: ["segmented", "modules", "floating tiles", "separate"] },
  { id: "bezel", label: "Bezel", family: "bold", ink: "light", description: "A black panel framed by a bright metal rim.", aliases: ["metallic bezel", "frame", "double border", "rim"] },
  { id: "clay", label: "Soft Clay", family: "bold", ink: "dark", description: "Puffy mint clay with pillowy tiles.", aliases: ["3d", "playful", "puffy", "rounded", "mint", "bevel", "soft bevel", "raised"] },
  { id: "tint", label: "Tint", family: "bold", ink: "theme", description: "The plate takes on your accent colour.", aliases: ["tinted", "accent", "coloured", "colored", "halo", "glow", "aura"] },
  { id: "gel", label: "Gel", family: "bold", ink: "dark", description: "Glossy tangerine candy plastic with bubbly tiles.", aliases: ["plastic", "glossy", "candy", "beveled", "bevelled", "orange"] },

  // Materials: real textures you can name.
  { id: "brushed", label: "Brushed", family: "materials", ink: "dark", description: "Brushed aluminium with machined, pressed keys.", aliases: ["aluminium", "aluminum", "metal", "metallic", "steel", "silver", "concrete", "cement", "stone"] },
  { id: "carbon", label: "Carbon", family: "materials", ink: "light", description: "Carbon-fibre weave with a cyan instrument edge.", aliases: ["carbon fibre", "carbon fiber", "tech", "carbon weave", "woven", "mesh", "grille", "ribbed"] },
  { id: "grove", label: "Oak", family: "materials", ink: "dark", description: "Light oak grain with pressed wooden keys.", aliases: ["wood", "wooden", "natural", "organic", "oak", "grove"] },
  { id: "saddle", label: "Saddle", family: "materials", ink: "light", description: "Dark brown leather with a hand-stitched edge.", aliases: ["leather", "stitched", "hand-tooled"] },
  { id: "porcelain", label: "Porcelain", family: "materials", ink: "dark", description: "Glazed white ceramic with a fine gold inlay.", aliases: ["ceramic", "gold", "china", "inlay"] },
  { id: "enamel", label: "Enamel", family: "materials", ink: "dark", description: "Glossy enamel badges set in a bright pink pin board.", aliases: ["enamel pin", "pin board", "badges", "pins", "pink"] },
] as const;

/**
 * Finishes that were folded into a look-alike (2026-12-01): a saved config or an older theme file
 * naming one moves to the closest finish that remains.
 */
export const RETIRED_DOCK_FINISHES: Readonly<Record<string, string>> = {
  flat: "matte",
  lifted: "matte",
  sharp: "matte",
  trench: "matte",
  beige: "paper",
  bevel: "clay",
  glare: "frost",
  halo: "tint",
  charcoal: "matte",
  gunmetal: "matte",
  machined: "matte",
  ribbed: "matte",
  foundry: "matte",
  linen: "matte",
  mesh: "carbon",
  anodized: "slate",
  concrete: "brushed",
};

const FINISH_IDS = new Set<string>(DOCK_FINISHES.map((f) => f.id));

/**
 * The finish a new install gets (and a missing or unknown value falls back to): flat Matte
 * (Campton, 2026-12-01). Existing configs that saved "classic" keep it. Make your desktop still
 * offers every finish on first run, starting from this one.
 */
export const DEFAULT_DOCK_FINISH = "matte";

export function normalizeDockFinish(raw?: string | null): string {
  if (!raw) return DEFAULT_DOCK_FINISH;
  if (FINISH_IDS.has(raw)) return raw;
  return Object.prototype.hasOwnProperty.call(RETIRED_DOCK_FINISHES, raw) ? RETIRED_DOCK_FINISHES[raw] : DEFAULT_DOCK_FINISH;
}

export function dockFinishInfo(raw?: string | null): DockFinishInfo {
  const id = normalizeDockFinish(raw);
  return DOCK_FINISHES.find((f) => f.id === id) ?? DOCK_FINISHES[0];
}

export function dockFinishLabel(raw?: string | null): string {
  return dockFinishInfo(raw).label;
}

/** Finds a finish by id, label or alias ("leather" -> saddle). Null when nothing matches. */
export function findDockFinish(query: string): DockFinishInfo | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  return (
    DOCK_FINISHES.find((f) => f.id === q || f.label.toLowerCase() === q) ??
    DOCK_FINISHES.find((f) => f.aliases.includes(q)) ??
    null
  );
}

/**
 * Classes for the element that carries a finish (the Dock stage or a preview). Classic adds
 * nothing, so today's Dock renders exactly as before.
 */
export function dockFinishClasses(raw?: string | null): string {
  const f = dockFinishInfo(raw);
  if (f.id === "classic") return "df-classic";
  return `df-on df-${f.id}${f.ink === "theme" ? "" : ` df-ink-${f.ink}`}`;
}

type DockFinishConfigLike = { dock: { finish?: string; edge?: string } };

export function dockFinishOf(config: DockFinishConfigLike): string {
  return normalizeDockFinish(config.dock?.finish);
}

/** Returns a new config with the Dock finish set. Nothing else changes (style, icon size, pins). */
export function withDockFinish<T extends DockFinishConfigLike>(config: T, finish: string): T {
  return { ...config, dock: { ...config.dock, finish: normalizeDockFinish(finish) } };
}

// ---- Edges: a small second axis, the rim treatment layered over any finish (Classic included) ----

export interface DockEdgeInfo {
  id: string;
  label: string;
  description: string;
}

export const DOCK_EDGES: readonly DockEdgeInfo[] = [
  { id: "none", label: "Finish default", description: "The edge the finish comes with." },
  { id: "chamfer", label: "Chamfer", description: "A crisp bright top facet and a dark lower one." },
  { id: "pillow", label: "Pillow", description: "A soft rounded bevel, like a cushion." },
  { id: "trench", label: "Trench", description: "Concave: the icons sit in a recessed well." },
  { id: "groove", label: "Groove", description: "A thin recessed groove just inside the edge." },
  { id: "razor", label: "Razor", description: "A sharp, bright one-pixel border." },
] as const;

const EDGE_IDS = new Set<string>(DOCK_EDGES.map((e) => e.id));

/** Edges folded into a look-alike (2026-12-01). */
export const RETIRED_DOCK_EDGES: Readonly<Record<string, string>> = { stepped: "groove", lip: "chamfer" };

export function normalizeDockEdge(raw?: string | null): string {
  if (!raw) return "none";
  if (EDGE_IDS.has(raw)) return raw;
  return Object.prototype.hasOwnProperty.call(RETIRED_DOCK_EDGES, raw) ? RETIRED_DOCK_EDGES[raw] : "none";
}

export function dockEdgeClasses(raw?: string | null): string {
  const id = normalizeDockEdge(raw);
  return id === "none" ? "" : `de-on de-${id}`;
}

export function dockEdgeOf(config: { dock: { edge?: string } }): string {
  return normalizeDockEdge(config.dock?.edge);
}

export function withDockEdge<T extends { dock: { edge?: string } }>(config: T, edge: string): T {
  return { ...config, dock: { ...config.dock, edge: normalizeDockEdge(edge) } };
}
