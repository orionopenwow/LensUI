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

/** Five families of eight, so every family fills the same tidy grid in the pickers. */
export type DockFinishFamily = "everyday" | "depth" | "glass" | "metal" | "crafted";

/**
 * Which text/hairline ink the plate needs:
 *  - "theme": the plate follows the theme pack's scheme, so the theme's own tokens already fit;
 *  - "dark":  the plate is a light material in every theme (dark text and hairlines on it);
 *  - "light": the plate is a dark material in every theme (light text and hairlines on it).
 */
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
  { id: "depth", label: "Depth & shape" },
  { id: "glass", label: "Glass & glow" },
  { id: "metal", label: "Metal & retro" },
  { id: "crafted", label: "Crafted" },
];

export const DOCK_FINISHES: readonly DockFinishInfo[] = [
  // Everyday: quiet, practical plates for all-day use.
  { id: "classic", label: "Classic", family: "everyday", ink: "theme", description: "The Lens Dock as it is today, with your theme's icon tiles.", aliases: ["default", "normal", "obsidian"] },
  { id: "matte", label: "Matte", family: "everyday", ink: "theme", description: "Flat matte plate with no gloss. Quiet and practical.", aliases: ["matte dark", "flat matte", "monochrome", "mono"] },
  { id: "charcoal", label: "Charcoal", family: "everyday", ink: "light", description: "Deep near-black with crisp high-contrast edges.", aliases: ["black", "flat black", "high contrast", "deep charcoal", "sandblasted"] },
  { id: "slate", label: "Slate", family: "everyday", ink: "theme", description: "Low-contrast blue-grey with a fine outline.", aliases: ["low contrast", "blue grey", "blue gray"] },
  { id: "sharp", label: "Sharp", family: "everyday", ink: "theme", description: "Square corners and square tiles. Precise and calm.", aliases: ["square", "rectangle", "rectangular", "sharp corners"] },
  { id: "navy", label: "Navy", family: "everyday", ink: "light", description: "Muted dark navy, easy on the eyes.", aliases: ["blue", "dark blue", "midnight blue"] },
  { id: "paper", label: "Paper", family: "everyday", ink: "dark", description: "Clean white bar with the lightest shadow.", aliases: ["white", "clean white", "light bar"] },
  { id: "flat", label: "Flat", family: "everyday", ink: "theme", description: "Solid colours, crisp edges, no shadows.", aliases: ["flat vector", "plain", "solid"] },

  // Depth & shape: wells, bevels, shadows and plate shapes.
  { id: "trench", label: "Trench", family: "depth", ink: "theme", description: "Icons sit in a soft inset well inside the plate.", aliases: ["inset", "inner shadow", "recessed", "well"] },
  { id: "bevel", label: "Soft Bevel", family: "depth", ink: "theme", description: "A gentle raised edge that catches the light.", aliases: ["bevel", "soft bevel", "raised", "gradient", "subtle gradient"] },
  { id: "lifted", label: "Lifted", family: "depth", ink: "theme", description: "Floats high above the desktop on a long soft shadow.", aliases: ["floating", "drop shadow", "shadow", "elevated"] },
  { id: "bezel", label: "Bezel", family: "depth", ink: "light", description: "A dark inner panel framed by a metallic rim.", aliases: ["metallic bezel", "frame", "double border", "rim"] },
  { id: "bare", label: "Bare", family: "depth", ink: "theme", description: "No plate and no tiles, only your icons over the wallpaper.", aliases: ["borderless", "invisible", "transparent", "none"] },
  { id: "clay", label: "Soft Clay", family: "depth", ink: "theme", description: "Puffy, pillowy tiles on a soft rounded plate.", aliases: ["3d", "playful", "puffy", "rounded"] },
  { id: "hairline", label: "Hairline", family: "depth", ink: "theme", description: "Just thin outlines: an open, airy wireframe Dock.", aliases: ["wireframe", "outline", "thin", "line"] },
  { id: "pods", label: "Pods", family: "depth", ink: "light", description: "No plate. Each app floats in its own dark pod.", aliases: ["segmented", "modules", "floating tiles", "separate"] },

  // Glass & glow: clear, bright, tinted and glowing.
  { id: "tint", label: "Tint", family: "glass", ink: "theme", description: "The plate takes a soft wash of your accent colour.", aliases: ["tinted", "accent", "coloured", "colored"] },
  { id: "glare", label: "Glare", family: "glass", ink: "theme", description: "Clear glass with a diagonal streak of light.", aliases: ["reflective", "glare glass", "shine"] },
  { id: "halo", label: "Halo", family: "glass", ink: "theme", description: "A soft accent glow around a quiet plate.", aliases: ["outer glow", "glow", "aura"] },
  { id: "prism", label: "Prism", family: "glass", ink: "dark", description: "A pastel spectrum sweeping across the plate.", aliases: ["rainbow", "gradient", "pastel", "iridescent"] },
  { id: "frost", label: "Frost", family: "glass", ink: "theme", description: "Milky frosted glass with a bright top edge.", aliases: ["glassmorphism", "frosted", "blur", "acrylic"] },
  { id: "daylight", label: "Daylight", family: "glass", ink: "dark", description: "Bright, glossy and airy, with a soft sky sheen.", aliases: ["aero", "light", "clean", "white"] },
  { id: "shelf", label: "Glass Shelf", family: "glass", ink: "light", description: "A smoked glass shelf with a reflective lip.", aliases: ["glassy", "glass", "reflection", "shelf", "smoke", "smoky", "smoked", "obsidian glass"] },
  { id: "neon", label: "Neon", family: "glass", ink: "light", description: "Night-black glass rimmed with a glowing accent tube.", aliases: ["cyberpunk", "glow", "synthwave", "neon glow"] },

  // Metal & retro: machined metals and classic-computer plastics.
  { id: "gunmetal", label: "Gunmetal", family: "metal", ink: "light", description: "A dark brushed-metal slab.", aliases: ["dark metal", "brushed dark", "metal slab"] },
  { id: "beige", label: "Beige Box", family: "metal", ink: "dark", description: "Chunky raised bevels from the beige-computer era.", aliases: ["retro", "90s", "vintage", "classic pc", "bevel"] },
  { id: "brushed", label: "Brushed", family: "metal", ink: "dark", description: "Brushed aluminium with machined, pressed keys.", aliases: ["aluminium", "aluminum", "metal", "metallic", "steel"] },
  { id: "gel", label: "Gel", family: "metal", ink: "dark", description: "Glossy candy plastic with deep bevels.", aliases: ["plastic", "glossy", "candy", "beveled", "bevelled"] },
  { id: "machined", label: "Machined", family: "metal", ink: "light", description: "Dark anodised metal with recessed, embossed keys.", aliases: ["dark skeuomorphic", "anodised", "embossed", "graphite"] },
  { id: "carbon", label: "Carbon", family: "metal", ink: "light", description: "Fine carbon-fibre weave with a cyan instrument edge.", aliases: ["carbon fibre", "carbon fiber", "tech", "carbon weave", "woven"] },
  { id: "anodized", label: "Anodized", family: "metal", ink: "light", description: "Satin blue-grey anodised titanium.", aliases: ["anodised", "titanium", "blue metal"] },
  { id: "ribbed", label: "Ribbed", family: "metal", ink: "light", description: "Machined metal with fine vertical ribs.", aliases: ["ribs", "ridged", "grooved", "knurled"] },

  // Crafted: stone, cloth, wood, leather, ceramic and iron.
  { id: "mesh", label: "Mesh", family: "crafted", ink: "light", description: "Micro-perforated black grille.", aliases: ["perforated", "grille", "speaker", "dots"] },
  { id: "concrete", label: "Concrete", family: "crafted", ink: "dark", description: "Pale poured concrete with a soft speckle.", aliases: ["cement", "stone", "slate stone", "raw"] },
  { id: "linen", label: "Linen", family: "crafted", ink: "light", description: "Dark woven linen cloth.", aliases: ["cloth", "fabric", "woven", "textile"] },
  { id: "grove", label: "Grove", family: "crafted", ink: "light", description: "Warm walnut grain with pressed wooden keys.", aliases: ["wood", "wooden", "natural", "organic", "walnut"] },
  { id: "saddle", label: "Saddle", family: "crafted", ink: "light", description: "Dark tan leather with a hand-stitched edge.", aliases: ["leather", "stitched", "hand-tooled"] },
  { id: "porcelain", label: "Porcelain", family: "crafted", ink: "dark", description: "Glazed white ceramic with a fine gold inlay.", aliases: ["ceramic", "gold", "china", "inlay"] },
  { id: "enamel", label: "Enamel", family: "crafted", ink: "dark", description: "Glossy enamel badges set in a bright pin board.", aliases: ["enamel pin", "pin board", "badges", "pins"] },
  { id: "foundry", label: "Foundry", family: "crafted", ink: "light", description: "Cast iron plate held down with rivets.", aliases: ["cast iron", "iron", "rivets", "industrial", "steampunk"] },
] as const;

const FINISH_IDS = new Set<string>(DOCK_FINISHES.map((f) => f.id));

export function normalizeDockFinish(raw?: string | null): string {
  return raw && FINISH_IDS.has(raw) ? raw : "classic";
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
  { id: "stepped", label: "Stepped", description: "Two stepped rims, one inside the other." },
  { id: "lip", label: "Lip", description: "An embossed lip around the plate." },
  { id: "groove", label: "Groove", description: "A thin recessed groove just inside the edge." },
  { id: "razor", label: "Razor", description: "A sharp, bright one-pixel border." },
] as const;

const EDGE_IDS = new Set<string>(DOCK_EDGES.map((e) => e.id));

export function normalizeDockEdge(raw?: string | null): string {
  return raw && EDGE_IDS.has(raw) ? raw : "none";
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
