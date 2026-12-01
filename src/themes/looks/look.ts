/**
 * Theme looks: the part of a theme that goes past colour. A look is a small, flat, declarative
 * description of how Lens's surfaces are drawn (font, glow, scanlines, bevels, textures, window
 * chrome, the Dock and Top Bar plate, the Dock finish and a matching wallpaper), so a theme can
 * look like a CRT terminal, a 90s desktop or a woodblock print, and still be a plain `.lenstheme`.
 *
 * Safety. A look is never CSS. Every field is an id from a fixed list, a #RRGGBB colour or a number
 * clamped to a safe range, and `validateLook` drops anything else. Lens's own stylesheet
 * (looks.css) turns those values into drawing, so a theme file can't load anything, reach outside
 * Lens, hide controls or make text unreadable: colours that would put text under 4.5:1 are refused.
 * The "no custom CSS in theme files" rule (lenstheme.ts) holds.
 *
 * How it reaches the screen. `applyLook` (called by applyThemeToDocument for the active pack) sets
 * `data-look-*` attributes and `--look-*` custom properties on <html>; looks.css draws each one on
 * the Dock, Top Bar, flyouts, Settings and Lens windows. With no look nothing is set, so every
 * other theme renders exactly as before. Docs: docs/THEME_LOOKS.md.
 */

/** Fonts a look may use. The first four are the Font setting's long-standing ids. */
export const LOOK_FONTS = [
  "rounded-arial",
  "inter-sans",
  "tech-mono",
  "editorial-serif",
  "pixel",
  "classic-ui",
  "tahoma",
  "lucida",
  "trebuchet",
  "heavy",
  "condensed",
] as const;
export type LookFontId = (typeof LOOK_FONTS)[number];

/**
 * Font stacks for every font id. Local fonts only (nothing is downloaded); Lens Pixel is Lens's own
 * face, inlined in pixelFont.css. Every stack ends in a generic family, so a missing font only
 * changes the face, never the layout's ability to show text.
 */
export const FONT_STACKS: Record<LookFontId, string> = {
  "rounded-arial": '"Arial Rounded MT Bold", "Arial Rounded", "Segoe UI Variable", system-ui, sans-serif',
  "inter-sans": '"Segoe UI Variable Display", "Inter", system-ui, -apple-system, sans-serif',
  "tech-mono": '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
  "editorial-serif": 'Georgia, Cambria, "Times New Roman", serif',
  pixel: '"Lens Pixel", "Cascadia Mono", Consolas, monospace',
  "classic-ui": '"Microsoft Sans Serif", "MS Sans Serif", Tahoma, Verdana, sans-serif',
  tahoma: 'Tahoma, Verdana, "Segoe UI", sans-serif',
  lucida: '"Lucida Grande", "Lucida Sans Unicode", "Lucida Sans", Verdana, sans-serif',
  trebuchet: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif',
  heavy: '"Arial Black", "Segoe UI Black", "Arial Bold", Arial, sans-serif',
  condensed: 'Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Narrow", sans-serif',
};

/** Plain names for the Font setting. */
export const FONT_NAMES: Record<LookFontId, string> = {
  "rounded-arial": "Rounded",
  "inter-sans": "Modern sans",
  "tech-mono": "Mono",
  "editorial-serif": "Serif",
  pixel: "Pixel",
  "classic-ui": "Classic",
  tahoma: "Tahoma",
  lucida: "Lucida",
  trebuchet: "Trebuchet",
  heavy: "Heavy",
  condensed: "Condensed",
};

/** Fonts that are only for titles: too heavy or narrow to read in a paragraph. */
export const DISPLAY_ONLY_FONTS: readonly LookFontId[] = ["heavy", "condensed"];

export const LOOK_TEXTURES = ["none", "scanlines", "grain", "paper", "halftone", "pinstripe", "dither", "grid", "weave"] as const;
export const LOOK_GLOWS = ["none", "soft", "phosphor", "neon", "gradient"] as const;
export const LOOK_EDGES = ["hairline", "none", "solid", "double", "bevel", "inset"] as const;
export const LOOK_SHADOWS = ["default", "none", "hard", "soft", "long"] as const;
export const LOOK_CHROMES = ["plain", "solid", "gradient", "glass", "gel", "bevel", "stripes"] as const;
export const LOOK_CONTROLS = ["default", "bevel", "gel", "pill", "outline", "block", "glass"] as const;
export const LOOK_BARS = ["theme", "solid", "gradient", "glass"] as const;

export type LookTexture = (typeof LOOK_TEXTURES)[number];
export type LookGlow = (typeof LOOK_GLOWS)[number];
export type LookEdge = (typeof LOOK_EDGES)[number];
export type LookShadow = (typeof LOOK_SHADOWS)[number];
export type LookChrome = (typeof LOOK_CHROMES)[number];
export type LookControls = (typeof LOOK_CONTROLS)[number];
export type LookBar = (typeof LOOK_BARS)[number];

export interface ThemeLook {
  /** Body font (the whole interface). Applying the look sets the Font setting to it. */
  font?: LookFontId;
  /** Title font (page and card titles, window titles, the Top Bar clock). Without it titles use the body font. */
  display?: LookFontId;
  /** Titles in capitals. */
  caps?: boolean;
  /** Extra letter spacing on titles, in em (0–0.3). */
  tracking?: number;

  /** A fine pattern over panels: CRT scanlines, film grain, paper fibre, a halftone screen, ... */
  texture?: LookTexture;
  /** How strong the texture is (0–1). */
  textureAmount?: number;
  /** The texture's ink. Defaults to the theme's own ink (white on dark, black on light). */
  textureColor?: string;

  /** Light: a soft halo, a phosphor bloom on text, a neon tube edge, or a gradient border. */
  glow?: LookGlow;
  /** One to three colours for the glow (gradient borders sweep through all three). */
  glowColors?: string[];
  /** How strong the glow is (0–1). */
  glowAmount?: number;

  /** The edge of panels and cards: a hairline (Lens), none, a solid line, a double rule, a raised bevel or an inset well. */
  edge?: LookEdge;
  /** Edge width in px (0–4). */
  edgeWidth?: number;
  edgeColor?: string;

  /** Shadows under panels: Lens's own, none, a hard offset print shadow, soft, or long. */
  shadow?: LookShadow;
  shadowColor?: string;
  /** Hard and long shadows: offset in px (0–12). */
  shadowOffset?: number;

  /** Title bars and page headers: plain (Lens), a solid band, a gradient, glass, gel, a bevelled bar or hazard stripes. */
  chrome?: LookChrome;
  chromeFrom?: string;
  chromeTo?: string;
  /** Text on the title bar; refused when it reads under 4.5:1 on the bar. */
  chromeInk?: string;

  /** Buttons and chips: Lens's own, raised bevels, glossy gel, pills, outlines, chunky blocks or glass. */
  controls?: LookControls;

  /** The Dock and Top Bar plate: the theme's surface, a solid colour, a gradient or tinted glass. */
  bar?: LookBar;
  barFrom?: string;
  barTo?: string;
  /** Text on the bar: light or dark (checked against the bar's colours). */
  barInk?: "light" | "dark";

  /** Text colour (a phosphor green, a print navy). Must read at 4.5:1 on the theme's surface;
   *  secondary and muted tones are mixed from it and the surface, and checked too. */
  text?: string;

  /** Panel surface as a top-to-bottom gradient (aqua metal, glass tints). Text is checked on both ends. */
  panelFrom?: string;
  panelTo?: string;

  /** Darkened corners (a CRT tube, an old photo), 0–1. */
  vignette?: number;

  /** No rounded corners anywhere (a terminal, a 90s desktop, pixel art). The Lens orb keeps its shape. */
  square?: boolean;

  /** Up to four extra colours: charts, gradients, print inks. */
  inks?: string[];

  /** Dock material and rim (ids from src/dock/finishes.ts). */
  dock?: { finish?: string; edge?: string };

  /** The wallpaper this look was drawn with: a Backdrop Lab preset id. Never applied on its own. */
  wallpaper?: string;
}

/* ---------- small helpers ---------- */

const HEX = /^#[0-9a-fA-F]{6}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const hex = (v: unknown): string | undefined => (typeof v === "string" && HEX.test(v) ? v.toUpperCase() : undefined);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined;
const clamp = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
const round2 = (n: number) => Math.round(n * 100) / 100;

function luminance(h: string): number {
  const c = h.replace("#", "");
  const ch = [0, 2, 4].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
const rgbOf = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c: number[]) => "#" + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("").toUpperCase();
/** `b` at `t` (0–1) over `a`, in sRGB (what CSS color-mix(in srgb) paints). */
export function mixHex(a: string, b: string, t: number): string {
  const x = rgbOf(a);
  const y = rgbOf(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
}
const rgba = (h: string, a: number) => {
  const [r, g, b] = rgbOf(h);
  return `rgb(${r} ${g} ${b} / ${Math.round(Math.min(1, Math.max(0, a)) * 1000) / 1000})`;
};

/**
 * Text tokens for a look with its own text colour: secondary and muted are the text colour pulled
 * toward the surface, then pushed back until they clear 4.5:1 and 3:1 (the contrast audit's rules).
 */
export function lookTextTokens(text: string, base: string): { fg: string; secondary: string; muted: string } {
  const tone = (t: number, min: number) => {
    let k = t;
    let c = mixHex(text, base, k);
    while (k > 0 && contrast(c, base) < min) {
      k = Math.max(0, k - 0.04);
      c = mixHex(text, base, k);
    }
    return c;
  };
  return { fg: text.toUpperCase(), secondary: tone(0.3, 4.8), muted: tone(0.48, 3.3) };
}

/**
 * The texture as CSS background layers, built from validated values only (an id, a number and a
 * #RRGGBB colour), so nothing from a theme file is ever pasted into CSS.
 */
export function textureLayer(kind: LookTexture, amount: number, ink: string): string {
  const a = Math.min(1, Math.max(0, amount));
  const svg = (body: string, size: number) =>
    `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>${body}</svg>`)}") 0 0 / ${size}px ${size}px`;
  const [r, g, b] = rgbOf(ink).map((v) => (v / 255).toFixed(3));
  const noise = (freq: string, octaves: number, alpha: number, size: number) =>
    svg(`<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='${octaves}' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 ${(alpha * 2.2).toFixed(3)} -${(alpha * 0.9).toFixed(3)}'/></filter><rect width='100%' height='100%' filter='url(#n)'/>`, size);
  switch (kind) {
    case "scanlines":
      return `repeating-linear-gradient(0deg, ${rgba(ink, 0.34 * a)} 0 1px, transparent 1px 3px)`;
    case "grain":
      return noise("0.9", 2, 0.45 * a, 160);
    case "paper":
      return `${noise("0.035 0.6", 3, 0.32 * a, 220)}, ${noise("0.8", 1, 0.22 * a, 160)}`;
    case "halftone":
      return `radial-gradient(${rgba(ink, 0.22 * a)} 26%, transparent 29%) 0 0 / 6px 6px`;
    case "pinstripe":
      return `repeating-linear-gradient(0deg, ${rgba(ink, 0.12 * a)} 0 2px, transparent 2px 4px)`;
    case "dither":
      return `conic-gradient(${rgba(ink, 0.2 * a)} 25%, transparent 0 50%, ${rgba(ink, 0.2 * a)} 0 75%, transparent 0) 0 0 / 2px 2px`;
    case "grid":
      return `linear-gradient(${rgba(ink, 0.12 * a)} 1px, transparent 1px) 0 0 / 16px 16px, linear-gradient(90deg, ${rgba(ink, 0.12 * a)} 1px, transparent 1px) 0 0 / 16px 16px`;
    case "weave":
      return `repeating-linear-gradient(45deg, ${rgba(ink, 0.1 * a)} 0 1px, transparent 1px 4px), repeating-linear-gradient(-45deg, ${rgba(ink, 0.1 * a)} 0 1px, transparent 1px 4px)`;
    default:
      return "";
  }
}

/** Ink for a light or dark bar. */
export const BAR_INK = { light: "#FAFAFA", dark: "#18181B" } as const;

/** Ids that may be sent to a Backdrop Lab preset lookup: short slugs. */
const PRESET_ID = /^[a-z0-9][a-z0-9-]{0,47}$/;

export interface ValidateOptions {
  /** The theme's surface colour and scheme, to refuse colours that would make text unreadable. */
  base?: string;
  light?: boolean;
  /** Dock finish and edge ids that exist (src/dock/finishes.ts); unknown ones are dropped. */
  finishes?: readonly string[];
  edges?: readonly string[];
}

/**
 * Strictly validates an untrusted look. Returns a clean ThemeLook (possibly empty) or null when
 * the input is not an object. Unknown keys are dropped, numbers are clamped, colours must be
 * #RRGGBB, and colour pairs that would put text under 4.5:1 are left out. Never throws.
 */
export function validateLook(raw: unknown, opts: ValidateOptions = {}): ThemeLook | null {
  if (!isObj(raw)) return null;
  const out: ThemeLook = {};
  const fg = opts.light ? BAR_INK.dark : BAR_INK.light;

  const font = oneOf(raw.font, LOOK_FONTS);
  // A display-only face is never the body font: paragraphs in Impact are unreadable.
  if (font && !DISPLAY_ONLY_FONTS.includes(font)) out.font = font;
  const display = oneOf(raw.display, LOOK_FONTS);
  if (display) out.display = display;
  if (raw.caps === true) out.caps = true;
  if (raw.square === true) out.square = true;
  const tracking = clamp(raw.tracking, 0, 0.3);
  if (tracking) out.tracking = round2(tracking);

  const texture = oneOf(raw.texture, LOOK_TEXTURES);
  if (texture && texture !== "none") {
    out.texture = texture;
    out.textureAmount = round2(clamp(raw.textureAmount, 0, 1) ?? 0.5);
    const tc = hex(raw.textureColor);
    if (tc) out.textureColor = tc;
  }

  const glow = oneOf(raw.glow, LOOK_GLOWS);
  if (glow && glow !== "none") {
    out.glow = glow;
    const colors = Array.isArray(raw.glowColors) ? raw.glowColors.map(hex).filter((c): c is string => !!c).slice(0, 3) : [];
    if (colors.length) out.glowColors = colors;
    out.glowAmount = round2(clamp(raw.glowAmount, 0, 1) ?? 0.6);
  }

  const edge = oneOf(raw.edge, LOOK_EDGES);
  if (edge && edge !== "hairline") out.edge = edge;
  const edgeWidth = clamp(raw.edgeWidth, 0, 4);
  if (edgeWidth !== undefined && out.edge && out.edge !== "none") out.edgeWidth = Math.round(edgeWidth);
  const edgeColor = hex(raw.edgeColor);
  if (edgeColor && out.edge && out.edge !== "none") out.edgeColor = edgeColor;

  const shadow = oneOf(raw.shadow, LOOK_SHADOWS);
  if (shadow && shadow !== "default") {
    out.shadow = shadow;
    const sc = hex(raw.shadowColor);
    if (sc) out.shadowColor = sc;
    const off = clamp(raw.shadowOffset, 0, 12);
    if (off !== undefined && (shadow === "hard" || shadow === "long")) out.shadowOffset = Math.round(off);
  }

  const chrome = oneOf(raw.chrome, LOOK_CHROMES);
  if (chrome && chrome !== "plain") {
    const from = hex(raw.chromeFrom);
    const to = hex(raw.chromeTo) ?? from;
    const ink = hex(raw.chromeInk);
    // Stripes are drawn beside the title, not behind it, so only the band colours matter there.
    const readable = !!from && !!to && !!ink && (chrome === "stripes" || Math.min(contrast(ink, from), contrast(ink, to)) >= 4.5);
    if (readable) Object.assign(out, { chrome, chromeFrom: from, chromeTo: to, chromeInk: ink });
  }

  const controls = oneOf(raw.controls, LOOK_CONTROLS);
  if (controls && controls !== "default") out.controls = controls;

  const bar = oneOf(raw.bar, LOOK_BARS);
  if (bar && bar !== "theme") {
    const from = hex(raw.barFrom);
    const to = hex(raw.barTo) ?? from;
    const inkId = raw.barInk === "dark" ? "dark" : raw.barInk === "light" ? "light" : undefined;
    // Glass is see-through, so its colours are a tint and the ink is checked against them as drawn.
    if (from && to && inkId && Math.min(contrast(BAR_INK[inkId], from), contrast(BAR_INK[inkId], to)) >= 4.5) {
      Object.assign(out, { bar, barFrom: from, barTo: to, barInk: inkId });
    }
  }

  const text = hex(raw.text);
  if (text && opts.base && contrast(text, opts.base) >= 4.5) out.text = text;

  const pf = hex(raw.panelFrom);
  const pt = hex(raw.panelTo) ?? pf;
  const panelInk = out.text ?? fg;
  if (pf && pt && Math.min(contrast(panelInk, pf), contrast(panelInk, pt)) >= 4.5) {
    out.panelFrom = pf;
    out.panelTo = pt;
  }

  const vig = clamp(raw.vignette, 0, 1);
  if (vig) out.vignette = round2(vig);

  if (Array.isArray(raw.inks)) {
    const inks = raw.inks.map(hex).filter((c): c is string => !!c).slice(0, 4);
    if (inks.length) out.inks = inks;
  }

  if (isObj(raw.dock)) {
    const finish = typeof raw.dock.finish === "string" && (!opts.finishes || opts.finishes.includes(raw.dock.finish)) ? raw.dock.finish : undefined;
    const dEdge = typeof raw.dock.edge === "string" && (!opts.edges || opts.edges.includes(raw.dock.edge)) ? raw.dock.edge : undefined;
    const ok = (s?: string) => !!s && /^[a-z0-9-]{1,32}$/.test(s);
    if (ok(finish) || ok(dEdge)) out.dock = { ...(ok(finish) ? { finish } : {}), ...(ok(dEdge) ? { edge: dEdge } : {}) };
  }

  if (typeof raw.wallpaper === "string" && PRESET_ID.test(raw.wallpaper)) out.wallpaper = raw.wallpaper;
  return out;
}

/** True when a look changes anything that is drawn. */
export function hasLook(look: ThemeLook | undefined | null): look is ThemeLook {
  return !!look && Object.keys(look).some((k) => k !== "wallpaper" && k !== "dock");
}

/* ---------- what goes on <html> ---------- */

export interface LookRootState {
  /** data-look-* attributes (key without the prefix → value). */
  attrs: Record<string, string>;
  /** --look-* custom properties (full name → value). */
  vars: Record<string, string>;
}

const ATTR_KEYS = ["look", "lookDisplay", "lookCaps", "lookTexture", "lookGlow", "lookEdge", "lookShadow", "lookChrome", "lookControls", "lookBar", "lookPanel", "lookText", "lookSquare"] as const;
const VAR_KEYS = [
  "--look-display",
  "--look-tracking",
  "--look-tex",
  "--look-fg",
  "--look-fg-2",
  "--look-fg-3",
  "--look-fg-secondary",
  "--look-fg-muted",
  "--look-bevel-hi",
  "--look-bevel-hi2",
  "--look-bevel-lo",
  "--look-bevel-lo2",
  "--look-glow-1",
  "--look-glow-2",
  "--look-glow-3",
  "--look-glow-amount",
  "--look-edge-w",
  "--look-edge-color",
  "--look-shadow-color",
  "--look-shadow-x",
  "--look-chrome-from",
  "--look-chrome-to",
  "--look-chrome-ink",
  "--look-chrome-ink-rgb",
  "--look-bar-from",
  "--look-bar-to",
  "--look-bar-ink",
  "--look-panel-from",
  "--look-panel-to",
  "--look-ink-1",
  "--look-ink-2",
  "--look-ink-3",
  "--look-ink-4",
] as const;

/**
 * The attributes and custom properties a look puts on <html>. `accent` fills in glow and edge
 * colours the look leaves to the theme. Pure: tested without a DOM.
 */
export function lookRootState(look: ThemeLook | undefined | null, accent: string, light = false, base = light ? "#EEEEF0" : "#09090B"): LookRootState {
  const attrs: Record<string, string> = {};
  const vars: Record<string, string> = {};
  if (!hasLook(look)) return { attrs, vars };
  const ink = light ? "#000000" : "#FFFFFF";
  attrs.look = "on";
  // The body font is the Font setting (applying a look sets it), so the person can always change
  // it; only the title face is the look's own.
  if (look.display) {
    attrs.lookDisplay = look.display;
    vars["--look-display"] = FONT_STACKS[look.display];
  }
  if (look.caps) attrs.lookCaps = "on";
  if (look.square) attrs.lookSquare = "on";
  if (look.tracking) vars["--look-tracking"] = `${look.tracking}em`;
  const layers: string[] = [];
  if (look.texture) {
    attrs.lookTexture = look.texture;
    layers.push(textureLayer(look.texture, look.textureAmount ?? 0.5, look.textureColor ?? ink));
  }
  if (look.vignette) layers.push(`radial-gradient(ellipse at 50% 45%, transparent 52%, ${rgba("#000000", look.vignette * 0.55)} 100%)`);
  if (layers.length) vars["--look-tex"] = layers.join(", ");
  if (look.text) {
    const t = lookTextTokens(look.text, base);
    attrs.lookText = "on";
    vars["--look-fg"] = t.fg;
    vars["--look-fg-2"] = mixHex(t.fg, base, 0.1);
    vars["--look-fg-3"] = mixHex(t.fg, base, 0.18);
    vars["--look-fg-secondary"] = t.secondary;
    vars["--look-fg-muted"] = t.muted;
  }
  if (look.edge === "bevel" || look.edge === "inset" || look.controls === "bevel") {
    // Raised edges: a bright and a dark line on each side, from the surface colour itself.
    const surface = look.panelFrom ?? base;
    vars["--look-bevel-hi"] = mixHex(surface, "#FFFFFF", 0.85);
    vars["--look-bevel-hi2"] = mixHex(surface, "#FFFFFF", 0.45);
    vars["--look-bevel-lo"] = mixHex(surface, "#000000", 0.85);
    vars["--look-bevel-lo2"] = mixHex(surface, "#000000", 0.4);
  }
  if (look.glow) {
    attrs.lookGlow = look.glow;
    const g = look.glowColors?.length ? look.glowColors : [accent];
    vars["--look-glow-1"] = g[0];
    vars["--look-glow-2"] = g[1] ?? g[0];
    vars["--look-glow-3"] = g[2] ?? g[1] ?? g[0];
    vars["--look-glow-amount"] = String(look.glowAmount ?? 0.6);
  }
  if (look.edge) {
    attrs.lookEdge = look.edge;
    vars["--look-edge-w"] = `${look.edgeWidth ?? (look.edge === "bevel" || look.edge === "double" ? 2 : 1)}px`;
    if (look.edgeColor) vars["--look-edge-color"] = look.edgeColor;
  }
  if (look.shadow) {
    attrs.lookShadow = look.shadow;
    vars["--look-shadow-color"] = look.shadowColor ?? (light ? "#18181B" : "#000000");
    vars["--look-shadow-x"] = `${look.shadowOffset ?? 6}px`;
  }
  if (look.chrome) {
    attrs.lookChrome = look.chrome;
    vars["--look-chrome-from"] = look.chromeFrom!;
    vars["--look-chrome-to"] = look.chromeTo!;
    vars["--look-chrome-ink"] = look.chromeInk!;
    vars["--look-chrome-ink-rgb"] = rgbOf(look.chromeInk!).join(" ");
  }
  if (look.controls) attrs.lookControls = look.controls;
  if (look.bar) {
    attrs.lookBar = `${look.bar} ${look.barInk}`;
    vars["--look-bar-from"] = look.barFrom!;
    vars["--look-bar-to"] = look.barTo!;
    vars["--look-bar-ink"] = BAR_INK[look.barInk ?? "light"];
  }
  if (look.panelFrom) {
    attrs.lookPanel = "on";
    vars["--look-panel-from"] = look.panelFrom;
    vars["--look-panel-to"] = look.panelTo ?? look.panelFrom;
  }
  (look.inks ?? []).forEach((c, i) => (vars[`--look-ink-${i + 1}`] = c));
  return { attrs, vars };
}

/**
 * Square corners for looks drawn without a rounded corner (a terminal, a 90s desktop, pixel art). The
 * Lens orb and images keep their own shapes. A fixed string from this file, never from a theme. It is
 * a universal selector, so it lives in the page only while a square look is on.
 */
export const SQUARE_CSS =
  ":root[data-look-square] :where(*:not(img):not(svg):not(.lens-cloud):not(.lens-cloud *))," +
  ":root[data-look-square] :where(*:not(.lens-cloud):not(.lens-cloud *))::before," +
  ":root[data-look-square] :where(*:not(.lens-cloud):not(.lens-cloud *))::after{border-radius:0!important}";

function setSquareSheet(doc: Document, on: boolean): void {
  const id = "lens-look-square";
  const el = doc.getElementById(id);
  if (on && !el) {
    const s = doc.createElement("style");
    s.id = id;
    s.textContent = SQUARE_CSS;
    doc.head.append(s);
  } else if (!on && el) el.remove();
}

/** Puts a look on <html> (or clears it), touching only what changed. */
export function applyLook(root: HTMLElement, look: ThemeLook | undefined | null, accent: string, light = false, base?: string): void {
  const { attrs, vars } = lookRootState(look, accent, light, base);
  if (root.ownerDocument?.head) setSquareSheet(root.ownerDocument, !!attrs.lookSquare);
  for (const k of ATTR_KEYS) {
    const v = attrs[k];
    if (v) {
      if (root.dataset[k] !== v) root.dataset[k] = v;
    } else if (k in root.dataset) delete root.dataset[k];
  }
  for (const k of VAR_KEYS) {
    const v = vars[k];
    if (v) {
      if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v);
    } else if (root.style.getPropertyValue(k)) root.style.removeProperty(k);
  }
}

/** The font stack for a font id (unknown ids get Lens's default). */
export function fontStack(id: string | undefined | null): string {
  return (id && (FONT_STACKS as Record<string, string>)[id]) || FONT_STACKS["rounded-arial"];
}
