import type { LensConfig } from "../types/lens";
import { CLAUDE_PACKS } from "./community/claude";
import { LIVING_PACKS } from "./living/packs";
import { LOOK_PACKS } from "./looks/packs";
import { validateLook, type ThemeLook } from "./looks/look";
import { DOCK_EDGES, DOCK_FINISHES } from "../dock/finishes";

/**
 * Lens Theme Pack registry — the single source of truth for every built-in theme.
 * Control Center, Quick Settings, the Setup Wizard and the natural-language router all
 * read from here, so a pack looks and behaves the same no matter where it is applied.
 *
 * To add a pack: append one entry below. Nothing else needs to change.
 */

export interface ThemePack {
  id: string;
  label: string;
  tier: "Core" | "Linux Suite" | "Studio" | "Light" | "Custom" | "Community" | "Living" | "Looks";
  /** Light packs flip the ink/foreground tokens (tokens.css `[data-scheme="light"]`). */
  scheme?: "light";
  /** Solid surface base. Omitted for Obsidian, which uses the stock tokens.css values. */
  base?: string;
  accent: string;
  /** "windows" follows the live OS accent instead of `accent`. */
  accentMode: "custom" | "windows";
  tint: number;
  radius: number;
  iconTheme: string;
  iconShape: string;
  folderTheme: string;
  frameStyle: string;
  controlStyle: string;
  /** Dock layout the pack was first drawn with. A theme changes colours only (it never restyles
   *  the Dock), so this is not applied and not part of how different two packs are; the website's
   *  demo still reads it. */
  dockStyle?: string;
  /** One of the six packs shown first in Control Center and the Setup Wizard. */
  recommended?: boolean;
  /** One-line, plain-language summary shown on the pack card. */
  description?: string;
  /** Words the natural-language router matches ("catppuccin theme", "nord", ...). */
  aliases: string[];
  /** Community packs only: the collection they belong to ("Claude Code"). */
  collection?: string;
  /** Community packs only: where the original lives, always credited and linked. */
  source?: { name: string; author: string; url: string; license: string };
  /** True when only the palette was derived (from a picture or scene), not read from a palette file. */
  inspiredBy?: boolean;
  /** Optional Lens Playground scene that suits the pack, plus a link to the original animated backdrop. */
  backdrop?: { scene: string; note: string; url: string };
  /** Shape style this pack is designed around ("expressive", "dotmatrix"); applied with the pack.
   *  Packs without it leave the user's own Shape style setting alone. */
  shapeStyle?: "classic" | "expressive" | "dotmatrix";
  /**
   * Optional ambient backdrop override: scene id from src/playground/ambient/scenes plus gentle
   * params. Most packs are mapped in src/playground/ambient/packMap.ts instead (docs/AMBIENT.md).
   */
  ambient?: { scene: string; params?: { speed?: number; amount?: number; hueShift?: number; saturation?: number; density?: number } };
  /** Everything past colour: font, glow, scanlines, bevels, textures, chrome, Dock finish, wallpaper
   *  (src/themes/looks/look.ts). Applied whole with the pack; validated for custom packs. */
  look?: ThemeLook;
  /** Looks only: the family it sits in on the gallery ("Linux", "Retro", ...). */
  family?: "Linux" | "Windows" | "Mac" | "Retro" | "Art";
  /** Glass opacity (0.4–1) and blur (px) the look is drawn with; applied with the pack. */
  glass?: number;
  blur?: number;
}

export const THEME_PACKS: ThemePack[] = [
  // ---- Core ----
  { id: "obsidian", label: "Obsidian", tier: "Core", accent: "#FAFAFA", accentMode: "custom", tint: 0, radius: 8, iconTheme: "obsidian-squircle", iconShape: "squircle", folderTheme: "obsidian", frameStyle: "obsidian-hairline", controlStyle: "traffic-classic", dockStyle: "floating", recommended: true, description: "Matte black glass with crisp white chrome. The Lens default.", aliases: ["obsidian"] },
  { id: "windows-mesh", label: "Windows Mesh", tier: "Core", base: "#0D1017", accent: "#2D7D9A", accentMode: "windows", tint: 0.16, radius: 8, iconTheme: "frosted-glass", iconShape: "squircle", folderTheme: "accent", frameStyle: "accent-glow", controlStyle: "traffic-muted", dockStyle: "taskbar", recommended: true, description: "Follows your Windows accent colour on a familiar Windows-dark base.", aliases: ["mesh", "windows mesh"] },
  { id: "graphite", label: "Graphite", tier: "Core", base: "#18181C", accent: "#A1A1AA", accentMode: "custom", tint: 0, radius: 10, iconTheme: "monochrome", iconShape: "rounded", folderTheme: "minimal", frameStyle: "none", controlStyle: "minimal-dots", dockStyle: "minimal", description: "Quiet grey, borderless windows and monochrome icons. Nothing shouts.", aliases: ["graphite", "stealth"] },
  { id: "midnight", label: "Midnight", tier: "Core", base: "#050507", accent: "#818CF8", accentMode: "custom", tint: 0, radius: 8, iconTheme: "accent-duotone", iconShape: "squircle", folderTheme: "cobalt", frameStyle: "accent-glow", controlStyle: "traffic-muted", dockStyle: "slim", description: "True-black surfaces with an indigo glow. Easy on OLED screens.", aliases: ["midnight"] },

  // ---- Linux Suite ----
  { id: "catppuccin-mocha", label: "Catppuccin Mocha", tier: "Linux Suite", base: "#1E1E2E", accent: "#CBA6F7", accentMode: "custom", tint: 0, radius: 12, iconTheme: "frosted-glass", iconShape: "squircle", folderTheme: "violet", frameStyle: "accent-glow", controlStyle: "traffic-muted", dockStyle: "floating", recommended: true, description: "Soft pastel mauve on a cosy dark base. Rounded and friendly.", aliases: ["catppuccin", "mocha"] },
  { id: "tokyo-night", label: "Tokyo Night", tier: "Linux Suite", base: "#1A1B26", accent: "#7AA2F7", accentMode: "custom", tint: 0, radius: 10, iconTheme: "obsidian-squircle", iconShape: "squircle", folderTheme: "cobalt", frameStyle: "accent-glow", controlStyle: "traffic-classic", dockStyle: "split", description: "Deep navy with neon-city blue.", aliases: ["tokyo night", "tokyonight", "tokyo"] },
  { id: "nord-frost", label: "Nord Frost", tier: "Linux Suite", base: "#2E3440", accent: "#88C0D0", accentMode: "custom", tint: 0, radius: 8, iconTheme: "frosted-glass", iconShape: "squircle", folderTheme: "frost", frameStyle: "obsidian-hairline", controlStyle: "traffic-muted", dockStyle: "slim", description: "Arctic slate grey with icy cyan. Lighter than most dark themes.", aliases: ["nord"] },
  { id: "dracula-glass", label: "Dracula Glass", tier: "Linux Suite", base: "#282A36", accent: "#FF79C6", accentMode: "custom", tint: 0, radius: 10, iconTheme: "accent-duotone", iconShape: "squircle", folderTheme: "rose", frameStyle: "accent-glow", controlStyle: "accent-pills", dockStyle: "floating", description: "Dracula's grey-violet base with hot-pink highlights and pill buttons.", aliases: ["dracula"] },
  { id: "gruvbox-warm", label: "Gruvbox Warm", tier: "Linux Suite", base: "#282828", accent: "#FE8019", accentMode: "custom", tint: 0, radius: 6, iconTheme: "monochrome", iconShape: "rounded", folderTheme: "ember", frameStyle: "obsidian-hairline", controlStyle: "traffic-muted", dockStyle: "taskbar", description: "Retro warm grey with orange and squarer corners.", ambient: { scene: "dither-dunes", params: { speed: 0.8 } }, aliases: ["gruvbox"] },
  { id: "kanagawa-wave", label: "Kanagawa Wave", tier: "Linux Suite", base: "#1F1F28", accent: "#E46876", accentMode: "custom", tint: 0, radius: 10, iconTheme: "obsidian-squircle", iconShape: "rounded", folderTheme: "ember", frameStyle: "obsidian-hairline", controlStyle: "minimal-dots", dockStyle: "minimal", description: "Ink-wash dark with a muted wave red. Calm, low-contrast chrome.", aliases: ["kanagawa"] },
  { id: "rose-pine", label: "Rosé Pine", tier: "Linux Suite", base: "#191724", accent: "#EBBCBA", accentMode: "custom", tint: 0, radius: 14, iconTheme: "frosted-glass", iconShape: "circle", folderTheme: "rose", frameStyle: "accent-glow", controlStyle: "traffic-muted", dockStyle: "floating", description: "Dusky purple with rose-gold accents and round icons.", aliases: ["rose pine", "rosé pine", "rosepine"] },
  { id: "everforest-dark", label: "Everforest", tier: "Linux Suite", base: "#2D353B", accent: "#A7C080", accentMode: "custom", tint: 0, radius: 8, iconTheme: "monochrome", iconShape: "rounded", folderTheme: "emerald", frameStyle: "obsidian-hairline", controlStyle: "traffic-muted", dockStyle: "slim", description: "Forest green-grey with moss highlights. Relaxed and natural.", aliases: ["everforest"] },
  { id: "hyprland-neon", label: "Hyprland Neon", tier: "Linux Suite", base: "#0A0C12", accent: "#33CCFF", accentMode: "custom", tint: 0, radius: 14, iconTheme: "accent-duotone", iconShape: "squircle", folderTheme: "neon", frameStyle: "neon", controlStyle: "accent-pills", dockStyle: "split", description: "Tiling-desktop look with glowing cyan borders.", aliases: ["hyprland"] },

  // ---- Studio ----
  { id: "sequoia-frost", label: "Sequoia Frost", tier: "Studio", base: "#1E1E20", accent: "#0A84FF", accentMode: "custom", tint: 0, radius: 14, iconTheme: "native", iconShape: "squircle", folderTheme: "cobalt", frameStyle: "obsidian-hairline", controlStyle: "traffic-classic", dockStyle: "floating", description: "Polished studio dark with system blue, full-colour icons and big corners.", aliases: ["sequoia", "macos"] },
  { id: "cyberpunk-amber", label: "Cyberpunk Amber", tier: "Studio", base: "#0D0B09", accent: "#FCEE0A", accentMode: "custom", tint: 0, radius: 2, iconTheme: "obsidian-squircle", iconShape: "rounded", folderTheme: "amber", frameStyle: "neon", controlStyle: "accent-pills", dockStyle: "taskbar", description: "Hard edges, electric yellow glow and a sharp taskbar.", aliases: ["cyberpunk"] },
  { id: "solarized-matte", label: "Solarized Matte", tier: "Studio", base: "#002B36", accent: "#2AA198", accentMode: "custom", tint: 0, radius: 8, iconTheme: "monochrome", iconShape: "rounded", folderTheme: "frost", frameStyle: "obsidian-hairline", controlStyle: "traffic-muted", dockStyle: "studio", description: "Classic teal-blue Solarized, matte.", ambient: { scene: "caustics", params: { saturation: 0.7, speed: 0.8 } }, aliases: ["solarized"] },
  { id: "lens-expressive", label: "Lens Expressive", tier: "Studio", base: "#0B0B0E", accent: "#FAFAFA", accentMode: "custom", tint: 0, radius: 20, iconTheme: "obsidian-squircle", iconShape: "circle", folderTheme: "obsidian", frameStyle: "obsidian-hairline", controlStyle: "accent-pills", dockStyle: "islands", shapeStyle: "expressive", description: "Obsidian colours with soft, playful shapes: pill tiles and a scalloped clock.", ambient: { scene: "drift-aurora", params: { saturation: 0.35 } }, aliases: ["expressive", "lens expressive", "material"] },
  { id: "lens-dot-matrix", label: "Lens Dot Matrix", tier: "Studio", base: "#101013", accent: "#F4F4F5", accentMode: "custom", tint: 0, radius: 16, iconTheme: "monochrome", iconShape: "rounded", folderTheme: "minimal", frameStyle: "obsidian-hairline", controlStyle: "minimal-dots", dockStyle: "islands", shapeStyle: "dotmatrix", description: "Obsidian colours, flat tiles and LED-dot numerals, with stat pills.", aliases: ["dot matrix", "dotmatrix", "lens dot matrix", "nothing"] },

  // ---- Light ----
  { id: "alabaster-daylight", label: "Alabaster Daylight", tier: "Light", scheme: "light", base: "#EEEEF0", accent: "#2563EB", accentMode: "custom", tint: 0, radius: 10, iconTheme: "native", iconShape: "squircle", folderTheme: "cobalt", frameStyle: "obsidian-hairline", controlStyle: "traffic-classic", dockStyle: "floating", recommended: true, description: "Clean cool-grey daylight with white cards and a clear blue accent.", aliases: ["alabaster", "daylight", "light"] },
  { id: "lens-expressive-light", label: "Lens Expressive Light", tier: "Light", scheme: "light", base: "#EDEDF0", accent: "#2563EB", accentMode: "custom", tint: 0, radius: 20, iconTheme: "native", iconShape: "circle", folderTheme: "cobalt", frameStyle: "obsidian-hairline", controlStyle: "accent-pills", dockStyle: "islands", shapeStyle: "expressive", description: "Alabaster daylight colours with the Expressive shapes.", aliases: ["expressive light"] },
  { id: "paper-minimal", label: "Paper Minimal", tier: "Light", scheme: "light", base: "#F5F1E8", accent: "#C2410C", accentMode: "custom", tint: 0, radius: 6, iconTheme: "native", iconShape: "rounded", folderTheme: "ember", frameStyle: "none", controlStyle: "minimal-dots", dockStyle: "slim", recommended: true, description: "Warm paper white with terracotta ink. Borderless and bookish.", ambient: { scene: "plotter", params: { amount: 0.9 } }, aliases: ["paper"] },
  { id: "lilac-dawn", label: "Lilac Dawn", tier: "Light", scheme: "light", base: "#F1EEF7", accent: "#7C3AED", accentMode: "custom", tint: 0, radius: 12, iconTheme: "native", iconShape: "squircle", folderTheme: "violet", frameStyle: "obsidian-hairline", controlStyle: "traffic-muted", dockStyle: "floating", recommended: true, description: "Soft lavender morning light with a deep violet accent. Rounded and calm.", aliases: ["lilac", "lilac dawn"] },
];

/** Community packs (credited, linked originals), kept apart from the built-ins: see src/themes/community/. */
export const COMMUNITY_PACKS: ThemePack[] = [...CLAUDE_PACKS];

/** Every folder icon style the native .ico generator (win_folders.rs) and the Dock know how to draw. */
export const FOLDER_THEMES: { id: string; label: string }[] = [
  { id: "accent", label: "Accent" },
  { id: "obsidian", label: "Matte" },
  { id: "minimal", label: "Minimal" },
  { id: "cobalt", label: "Cobalt" },
  { id: "emerald", label: "Emerald" },
  { id: "amber", label: "Amber" },
  { id: "rose", label: "Rose" },
  { id: "violet", label: "Violet" },
  { id: "frost", label: "Frost" },
  { id: "ember", label: "Ember" },
  { id: "neon", label: "Neon" },
];

/** Window frame (border) styles applied to every app window through DWM. */
export const FRAME_STYLES: { id: string; label: string }[] = [
  { id: "obsidian-hairline", label: "Hairline" },
  { id: "accent-glow", label: "Accent" },
  { id: "neon", label: "Neon" },
  { id: "none", label: "Borderless" },
];

/** Ids the rest of the app understands; custom packs may only pick from these. */
export const ICON_THEMES = ["obsidian-squircle", "frosted-glass", "monochrome", "accent-duotone", "native"];
export const ICON_SHAPES = ["squircle", "rounded", "circle", "borderless"];
export const CONTROL_STYLES = ["traffic-classic", "traffic-muted", "minimal-dots", "accent-pills"];

/**
 * Custom packs: user-made packs carried inside `.lenstheme` files (see lenstheme.ts).
 * They live in a runtime registry, always under an id starting with "custom-", so they can
 * never shadow or replace a built-in pack. Each surface window has its own registry and
 * fills it from the saved theme files at startup (customPacks.ts).
 */
export const CUSTOM_PACK_PREFIX = "custom-";
const customPacks = new Map<string, ThemePack>();

function relLuminance(hex: string): number {
  const c = hex.replace("#", "");
  const ch = [0, 2, 4].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** WCAG contrast ratio between two #RRGGBB colors. */
export function contrastRatio(a: string, b: string): number {
  const la = relLuminance(a);
  const lb = relLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Strictly validates an untrusted custom-pack definition. Returns a complete ThemePack with
 * a "custom-…" id, or null if the definition is unusable. Never throws.
 */
export function validateCustomPack(raw: unknown): ThemePack | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const hexOk = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
  const pick = (v: unknown, allowed: string[], fallback: string) =>
    typeof v === "string" && allowed.includes(v) ? v : fallback;
  if (!hexOk(r.base) || !hexOk(r.accent)) return null;

  const rawId = typeof r.id === "string" ? r.id : typeof r.label === "string" ? r.label : "";
  const slug = rawId
    .toLowerCase()
    .replace(new RegExp("^" + CUSTOM_PACK_PREFIX), "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  if (!slug) return null;

  const base = r.base.toUpperCase();
  const accent = r.accent.toUpperCase();
  const light =
    r.scheme === "light" ? true : r.scheme === "dark" ? false : relLuminance(base) > 0.4;
  // A scheme that contradicts the surface would make text unreadable: reject it.
  if (contrastRatio(base, light ? "#18181B" : "#FAFAFA") < 4.5) return null;

  const label =
    typeof r.label === "string" && /^[\w .'&-]{1,40}$/.test(r.label.trim()) ? r.label.trim() : slug;
  const radius =
    typeof r.radius === "number" && Number.isFinite(r.radius)
      ? Math.round(Math.min(20, Math.max(0, r.radius)))
      : 8;
  const pack: ThemePack = {
    id: CUSTOM_PACK_PREFIX + slug,
    label,
    tier: "Custom",
    base,
    accent,
    accentMode: "custom",
    tint: 0,
    radius,
    iconTheme: pick(r.iconTheme, ICON_THEMES, light ? "native" : "obsidian-squircle"),
    iconShape: pick(r.iconShape, ICON_SHAPES, "squircle"),
    folderTheme: pick(r.folderTheme, FOLDER_THEMES.map((f) => f.id), "accent"),
    frameStyle: pick(r.frameStyle, FRAME_STYLES.map((f) => f.id), "obsidian-hairline"),
    controlStyle: pick(r.controlStyle, CONTROL_STYLES, "traffic-classic"),
    aliases: [],
  };
  if (light) pack.scheme = "light";
  // A look travels with the pack. It is ids, colours and clamped numbers only (never CSS), and
  // colours that would make text unreadable on this surface are dropped (looks/look.ts).
  if (r.look !== undefined) {
    const look = validateLook(r.look, { base, light, finishes: DOCK_FINISHES.map((f) => f.id), edges: DOCK_EDGES.map((e) => e.id) });
    if (look && Object.keys(look).length) pack.look = look;
  }
  if (typeof r.glass === "number" && Number.isFinite(r.glass)) pack.glass = Math.round(Math.min(1, Math.max(0.4, r.glass)) * 100) / 100;
  if (typeof r.blur === "number" && Number.isFinite(r.blur)) pack.blur = Math.round(Math.min(60, Math.max(0, r.blur)));
  return pack;
}

/** Validates and registers a custom pack. Returns the registered pack, or null if invalid. */
export function registerCustomPack(raw: unknown): ThemePack | null {
  const pack = validateCustomPack(raw);
  if (pack) customPacks.set(pack.id, pack);
  return pack;
}

export function unregisterCustomPack(id: string): void {
  customPacks.delete(id);
}

export function listCustomPacks(): ThemePack[] {
  return [...customPacks.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Packs folded into a twin (merged id → the pack that stays listed).
 *
 * These pairs only looked different because each came with its own Dock style. Since a theme
 * changes colours only, they are the same theme on screen (same surface, accents a shade apart,
 * same chrome; docs/THEMES_AUDIT.md "Merged"). The merged pack is no longer listed anywhere, but
 * its id still resolves (`packById`), so settings, schedules and `.lenstheme` files that name it
 * keep their exact colours, and its name still finds the twin (`packByAlias`).
 */
export const MERGED_PACKS: Readonly<Record<string, string>> = {
  "cc-retro-crt": "cc-retro-green",
  "cc-claude-light-brand": "cc-claude-light",
};

export const isMergedPack = (id: string): boolean => Object.prototype.hasOwnProperty.call(MERGED_PACKS, id);

/** Every pack people can pick: built-in packs (without the merged ones) followed by registered custom packs.
 *  Living packs retired in 0.6 (docs/plans/backdrops-0.6.md): their ids still resolve through
 *  `packById` for old settings and files, but they are no longer listed. */
export function allPacks(): ThemePack[] {
  return [...THEME_PACKS, ...LOOK_PACKS, ...COMMUNITY_PACKS, ...listCustomPacks()].filter((p) => !isMergedPack(p.id));
}

/** The plain definition written into a `.lenstheme` file for a custom pack. */
export function customPackDefinition(pack: ThemePack): Record<string, unknown> {
  return {
    id: pack.id,
    label: pack.label,
    base: pack.base,
    accent: pack.accent,
    radius: pack.radius,
    scheme: pack.scheme === "light" ? "light" : "dark",
    iconTheme: pack.iconTheme,
    iconShape: pack.iconShape,
    folderTheme: pack.folderTheme,
    frameStyle: pack.frameStyle,
    controlStyle: pack.controlStyle,
    ...(pack.look ? { look: pack.look } : {}),
    ...(pack.glass !== undefined ? { glass: pack.glass } : {}),
    ...(pack.blur !== undefined ? { blur: pack.blur } : {}),
  };
}

export function packById(id: string | undefined | null): ThemePack | undefined {
  if (!id) return undefined;
  return THEME_PACKS.find((p) => p.id === id) ?? LOOK_PACKS.find((p) => p.id === id) ?? LIVING_PACKS.find((p) => p.id === id) ?? COMMUNITY_PACKS.find((p) => p.id === id) ?? customPacks.get(id);
}

export function packByAlias(phrase: string): ThemePack | undefined {
  const p = phrase.trim().toLowerCase();
  const hit = [...THEME_PACKS, ...LIVING_PACKS, ...COMMUNITY_PACKS, ...LOOK_PACKS].find((pack) => pack.id === p || pack.aliases.includes(p));
  // Asking for a merged pack by name gets the twin that is still listed.
  return hit && isMergedPack(hit.id) ? packById(MERGED_PACKS[hit.id]) ?? hit : hit;
}

function clamp255(n: number) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Lifts a hex color toward white by `amount` (0..1) — used for the elevated glass layer. */
export function lighten(hex: string, amount: number): string {
  const c = hex.replace("#", "");
  if (c.length !== 6) return hex;
  const ch = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
  return (
    "#" +
    ch
      .map((v) => clamp255(v + (255 - v) * amount).toString(16).padStart(2, "0"))
      .join("")
  );
}

/** A two-stop swatch for pack pickers. */
export function packSwatch(pack: ThemePack): string {
  const base = pack.base ?? "#09090B";
  if (pack.accent.toUpperCase() === "#FAFAFA") return `linear-gradient(135deg, ${base}, #27272A)`;
  return `linear-gradient(135deg, ${base} 0%, ${base} 55%, ${pack.accent} 56%, ${pack.accent} 100%)`;
}

/** The six packs shown first in Control Center and the Setup Wizard, in display order. */
export function recommendedPacks(): ThemePack[] {
  return THEME_PACKS.filter((p) => p.recommended);
}

export interface ApplyPackOptions {
  /** Also take the look's font and shape style (Expressive, Dot Matrix). Off unless the person
   *  ticks "Also use this look's font and shape". A theme changes colours and materials; it never
   *  changes the Dock's style, size or position (`dockStyle` is only a preview hint). */
  withFontAndShape?: boolean;
}

/** Returns a new config with every part of the pack applied together (surface, accent, icons, folders, window frame). */
export function applyThemePack(config: LensConfig, packId: string, options: ApplyPackOptions = {}): LensConfig {
  const pack = packById(packId);
  if (!pack) return config;
  // A pack built around a shape style brings it along only when the person asks for it.
  const shape = options.withFontAndShape && pack.shapeStyle ? { shapeStyle: pack.shapeStyle } : {};
  const fromLook = lookCarryover(config, pack);
  return {
    ...config,
    theme: {
      ...config.theme,
      preset: pack.id,
      accentMode: pack.accentMode,
      customAccent: pack.accentMode === "custom" ? pack.accent : config.theme.customAccent,
      accentTintStrength: pack.tint,
      borderRadius: pack.radius,
      surfaceHex: pack.base ?? "",
      ...shape,
      ...fromLook,
    },
    iconStyle: { theme: pack.iconTheme, shape: pack.iconShape },
    windowControls: {
      ...config.windowControls,
      style: pack.controlStyle,
      frameStyle: pack.frameStyle,
    },
    folderStyle: {
      ...(config.folderStyle ?? { theme: "accent", globalExplorerOverride: false }),
      theme: pack.folderTheme,
    },
    dock: {
      ...config.dock,
      pinnedFolders: config.dock.pinnedFolders.map((f) => ({ ...f, theme: pack.folderTheme })),
    },
  };
}

/**
 * What a look brings beyond the pack's colours, and what it takes back when you leave it.
 *
 * A look is applied whole: its font, glass and blur. The Dock is the person's: a look's Dock style and
 * finish are offered as buttons on the Current theme card, never applied by the theme. Leaving a look for a theme without one puts back the
 * defaults for anything still exactly as the look set it, so Ember Terminal's mono font or Bevel 95's
 * square glass don't linger on Obsidian; anything the person changed since stays as they set it.
 */
function lookCarryover(config: LensConfig, next: ThemePack): Partial<LensConfig["theme"]> {
  const theme: Partial<LensConfig["theme"]> = {};
  const prev = packById(config.theme.preset);
  if (prev?.look && prev.id !== next.id) {
    if (prev.look.font && config.theme.fontFamily === prev.look.font) theme.fontFamily = "rounded-arial";
    if (prev.glass !== undefined && Math.abs(config.theme.glassOpacity - prev.glass) < 0.005) theme.glassOpacity = 0.96;
    if (prev.blur !== undefined && config.theme.blurPx === prev.blur) theme.blurPx = 20;
  }
  if (next.look?.font) theme.fontFamily = next.look.font;
  if (next.glass !== undefined) theme.glassOpacity = next.glass;
  if (next.blur !== undefined) theme.blurPx = next.blur;
  return theme;
}
