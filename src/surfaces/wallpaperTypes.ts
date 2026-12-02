import type * as Gen from "../types/generated";
/** Mirrors win_wallpaper.rs (serde camelCase). */
export interface WallpaperSettings {
  enabled: boolean;
  file: string;
  fit: "cover" | "contain" | "fill" | "center" | string;
  blur: number;
  dim: number;
  saturation: number;
  pauseWhenCovered: boolean;
  pauseOnBattery: boolean;
  accentHex: string;
  followAccent: boolean;
  /** Playground scene id ("" = show `file`). See src/playground/ and docs/PLAYGROUND.md. */
  scene: string;
  /** Per-scene settings: { [sceneId]: { key: value } }. */
  sceneOptions: Record<string, Record<string, number | string | boolean>>;
  fps: number;
  /** Freeze the scene into a still frame and stop the desktop input hook. */
  calm: boolean;
  /** Set by the card: some chosen scene reacts to the cursor (starts the input hook). */
  interactive: boolean;
  /** Ripples where you click empty desktop (wallpaper only). */
  ripples: boolean;
  /** Scene per Lens workspace id, used while Lens workspaces are on. */
  workspaceScenes: Record<string, string>;
  idleEnabled: boolean;
  idleMinutes: number;
  /** "" = the wallpaper scene, or Aurora. */
  idleScene: string;
  /** Several screens: "same" (every screen shows it), "span" (one picture across all of them) or "each". */
  screens: "same" | "span" | "each" | string;
  /** "each": what the other screens show, by screen key (the screen's corner, "1920_0"). */
  perScreen: Record<string, Gen.ScreenChoice>;
}

export type ScreenChoice = Gen.ScreenChoice;
export type WallpaperScreen = Gen.WallpaperScreen;

export type WallpaperKind = "image" | "video" | "html";

/** The generated type has `sceneOptions: unknown` (serde_json::Value); use the precise frontend shape. */
export type WallpaperState = Omit<Gen.WallpaperState, "settings"> & { settings: WallpaperSettings };

export type WallpaperFile = Gen.WallpaperFile;

export const FIT_TO_OBJECT_FIT: Record<string, string> = {
  cover: "cover",
  contain: "contain",
  fill: "fill",
  center: "none",
};
