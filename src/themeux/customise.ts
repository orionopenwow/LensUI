// Settings › Appearance › Customise in plain words (docs/plans/customise-0.6.md): rows grouped by
// what they change, each with a title, a line on what it affects, and a summary of the current
// choice with no internal names. Pure, so tests read it and the guide index sees the same words.

import type { LensConfig } from "../types/lens";
import { FOLDER_THEMES, packById } from "../themes/packs";
import { normalizeShapeStyle } from "../themes/shapes/shapes";
import { DOCK_EDGES, dockEdgeOf, dockFinishLabel } from "../dock/finishes";

export type RowId = "shapes" | "fonts" | "icons" | "dockFinish" | "wallpaper" | "pointer" | "frames" | "schedule" | "saved";

export interface RowMeta {
  id: RowId;
  title: string;
  /** What the row affects, always shown under the title. */
  description: string;
  /** The row's name before 0.6, so search still finds it by the old name. */
  was?: string;
}

// "dockFinish" is not a row any more: the full finish picker sits near the top of Appearance, under
// the Current theme card. Its summary stays for search and the Guide.
export const GROUPS: readonly { title: string; rows: readonly RowMeta[] }[] = [
  {
    title: "Lens itself",
    rows: [
      { id: "shapes", title: "Shape of Lens", description: "How cards, tiles and the clock look across Lens.", was: "Shape style" },
      { id: "fonts", title: "Text size and font", description: "The font Lens uses and how big text and panels are.", was: "Fonts & scale" },
      { id: "icons", title: "Dock and app icons", description: "The tile behind each app icon on the Dock and in the launcher, its shape, the colour of Dock folders, and whether file lists show Windows' own file icons.", was: "Icons & folders" },
    ],
  },
  {
    title: "Your desktop",
    rows: [
      { id: "wallpaper", title: "Wallpaper", description: "What's behind your desktop icons: your Windows wallpaper, your own pictures, or a moving backdrop from Backdrop Lab." },
      { id: "pointer", title: "Mouse pointer", description: "Pointer style, size and effects." },
      { id: "frames", title: "Other apps' windows", description: "Borders, title-bar buttons and their order on your apps' windows, not just Lens's.", was: "Window frames & buttons" },
    ],
  },
  {
    title: "Your theme",
    rows: [
      { id: "schedule", title: "Light and dark through the day", description: "Switch between a light and a dark theme automatically.", was: "Schedule" },
      { id: "saved", title: "Save or share your look", description: "Keep this look to come back to, or send it to someone as a file.", was: "Saved & shared themes" },
    ],
  },
];

// ---- Option names people understand (also used on the chips inside each row) ----

export const TILE_LABEL: Record<string, string> = {
  "obsidian-squircle": "Dark",
  "frosted-glass": "Frosted",
  monochrome: "Matte",
  "accent-duotone": "Two-tone",
  native: "None (full-colour icons)",
};
export const TILE_SHAPE_LABEL: Record<string, string> = { squircle: "Soft square", rounded: "Rounded square", circle: "Circle", borderless: "No tile" };
export const BUTTON_STYLE_LABEL: Record<string, string> = {
  "traffic-classic": "Classic",
  "traffic-muted": "Soft",
  "minimal-dots": "Small dots",
  "accent-pills": "Pills",
};
export const BORDER_LABEL: Record<string, string> = { "obsidian-hairline": "Thin border", "accent-glow": "Accent border", neon: "Neon border", none: "No border" };
export const ORDER_LABEL: Record<string, string> = {
  "yellow-green-red": "minimise, maximise, close",
  "green-yellow-red": "maximise, minimise, close",
  "red-yellow-green": "close first, Mac style",
};
export const SHAPE_LABEL: Record<string, string> = { classic: "Lens default shapes", expressive: "Big rounded shapes", dotmatrix: "Flat tiles and LED digits" };
export const FONT_LABEL: Record<string, string> = { "rounded-arial": "Rounded", "inter-sans": "Modern", "tech-mono": "Monospace", "editorial-serif": "Serif", pixel: "Pixel", "classic-ui": "Classic", tahoma: "Tahoma", lucida: "Lucida", trebuchet: "Trebuchet" };
export const SIZE_LABEL: Record<number, string> = { 94: "compact", 100: "normal size", 106: "roomy", 112: "large" };

/** The few wallpaper facts the summary needs. */
export interface WallpaperFacts {
  enabled: boolean;
  scene: string;
  file: string | null;
  preset?: string | null;
  presetName?: string | null;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** One line saying what is chosen now, in plain words. */
export function summary(id: RowId, config: LensConfig, wallpaper?: WallpaperFacts | null): string {
  switch (id) {
    case "shapes":
      return SHAPE_LABEL[normalizeShapeStyle(config.theme.shapeStyle)] ?? SHAPE_LABEL.classic;
    case "fonts": {
      const font = FONT_LABEL[config.theme.fontFamily ?? "rounded-arial"] ?? "Rounded";
      const scale = config.theme.uiScale ?? 100;
      return `${font} font · ${SIZE_LABEL[scale] ?? `${scale}% size`}`;
    }
    case "icons": {
      const tile = config.iconStyle?.theme ?? "obsidian-squircle";
      const folder = FOLDER_THEMES.find((f) => f.id === (config.folderStyle?.theme ?? "accent"))?.label ?? "Accent";
      const tiles = tile === "native" ? "Full-colour icons, no tile" : `${TILE_LABEL[tile] ?? "Dark"} ${lower(TILE_SHAPE_LABEL[config.iconStyle?.shape ?? "squircle"] ?? "soft square")} tiles`;
      const files = config.func?.fileIcons === "minimal" ? " · minimal file icons" : "";
      return `${tiles} · ${lower(folder)} Dock folders${files}`;
    }
    case "dockFinish": {
      const finish = dockFinishLabel(config.dock?.finish);
      const edge = dockEdgeOf(config);
      return edge === "none" ? finish : `${finish} · ${lower(DOCK_EDGES.find((e) => e.id === edge)?.label ?? edge)} rim`;
    }
    case "wallpaper": {
      if (!wallpaper) return "Your Windows wallpaper, unless you choose another";
      if (!wallpaper.enabled) return "Your Windows wallpaper";
      if (wallpaper.scene === "backdrop") return `Backdrop Lab: ${wallpaper.presetName || "your own look"}`;
      if (wallpaper.scene) return "A live wallpaper";
      return wallpaper.file ? `Your picture: ${wallpaper.file}` : "Your Windows wallpaper";
    }
    case "pointer":
      return config.magicWaves?.mouse ? "Lens Magic pointer" : "Windows pointer";
    case "frames": {
      const wc = config.windowControls;
      const border = BORDER_LABEL[wc.frameStyle ?? "obsidian-hairline"] ?? "Thin border";
      if (!wc.enabled) return `Windows' own buttons · ${lower(border)}`;
      return `${BUTTON_STYLE_LABEL[wc.style] ?? "Classic"} buttons: ${ORDER_LABEL[wc.order] ?? ORDER_LABEL["yellow-green-red"]} · ${lower(border)}`;
    }
    case "schedule": {
      const s = config.themeSchedule;
      if (!s?.enabled) return "Off, one theme all day";
      const day = packById(s.dayPack)?.label ?? "a light theme";
      const night = packById(s.nightPack)?.label ?? "a dark theme";
      return `${day} by day, ${night} at night`;
    }
    case "saved":
      return "Keep this look, or send it as a file";
  }
}
