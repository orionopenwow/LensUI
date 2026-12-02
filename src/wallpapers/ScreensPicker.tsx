import React, { useEffect, useMemo, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Film, Code2, Sparkles, Monitor } from "lucide-react";
import { Segmented } from "../ui/Segmented";
import type { ScreenChoice, WallpaperFile, WallpaperScreen, WallpaperSettings, WallpaperState } from "../surfaces/wallpaperTypes";
import "./screens.css";

export type ScreensMode = "same" | "span" | "each";

/** The box around every screen, in physical px. */
export function screensBox(screens: WallpaperScreen[]): { x: number; y: number; w: number; h: number } {
  if (!screens.length) return { x: 0, y: 0, w: 0, h: 0 };
  const left = Math.min(...screens.map((s) => s.x));
  const top = Math.min(...screens.map((s) => s.y));
  const right = Math.max(...screens.map((s) => s.x + s.width));
  const bottom = Math.max(...screens.map((s) => s.y + s.height));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** What one screen shows, in words and as a picture (null = no still to show). */
export function screenShows(
  s: WallpaperSettings,
  screen: WallpaperScreen,
  mainPath: string | null,
  files: WallpaperFile[]
): { kind: "image" | "video" | "html" | "scene" | "windows" | "none"; path: string | null; label: string } {
  const main = () => {
    if (s.scene) return { kind: "scene" as const, path: null, label: "Live scene" };
    const f = files.find((x) => x.name === s.file);
    if (!s.file || !mainPath) return { kind: "none" as const, path: null, label: "Nothing picked yet" };
    return { kind: (f?.kind ?? "image") as "image" | "video" | "html", path: mainPath, label: s.file };
  };
  if (screen.main || s.screens !== "each") return main();
  const c: ScreenChoice | undefined = s.perScreen?.[screen.key];
  if (c?.show === "windows") return { kind: "windows", path: null, label: "Windows wallpaper" };
  if (c?.show === "file") {
    const f = files.find((x) => x.name === c.file);
    if (f) return { kind: f.kind as "image" | "video" | "html", path: f.path, label: f.name };
  }
  return { ...main(), label: "Same as main" };
}

/** A hint for "one picture across": how big a picture stays sharp, and whether this one is. */
export function spanHint(box: { w: number; h: number }, natural: { w: number; h: number } | null): string {
  const need = `${box.w.toLocaleString("en-US")} × ${box.h.toLocaleString("en-US")}`;
  if (!natural) return `Your screens together are ${need} pixels. A picture at least that big stays sharp.`;
  // Cover-fit: the picture is scaled until it fills the box; above 1.15× it starts to look soft.
  const scale = Math.max(box.w / natural.w, box.h / natural.h);
  if (scale > 1.15)
    return `This picture is ${natural.w.toLocaleString("en-US")} × ${natural.h.toLocaleString("en-US")}, smaller than your screens together (${need}), so it will look soft. A wider, larger picture works best.`;
  return `Your screens together are ${need} pixels. This picture is big enough to stay sharp.`;
}

function ShowIcon({ kind }: { kind: string }) {
  if (kind === "video") return <Film size={16} strokeWidth={2.3} />;
  if (kind === "html") return <Code2 size={16} strokeWidth={2.3} />;
  if (kind === "scene") return <Sparkles size={16} strokeWidth={2.3} />;
  return <Monitor size={16} strokeWidth={2.3} />;
}

interface Props {
  state: WallpaperState;
  screens: WallpaperScreen[];
  files: WallpaperFile[];
  /** The screen the picture grid below sets in "Different on each" (a screen key). */
  target: string;
  onTarget: (key: string) => void;
  save: (patch: Partial<WallpaperSettings>) => void;
}

/**
 * Several screens: every screen shows the wallpaper, one picture spans them all, or each screen
 * gets its own. A small map of the screens, laid out as they sit on the desk, shows the result.
 * Only shown with two or more screens.
 */
export const ScreensPicker: React.FC<Props> = ({ state, screens, files, target, onTarget, save }) => {
  const s = state.settings;
  const mode = (["same", "span", "each"].includes(s.screens) ? s.screens : "same") as ScreensMode;
  const box = useMemo(() => screensBox(screens), [screens]);
  const mainSrc = state.path ? convertFileSrc(state.path) : null;
  const spanning = mode === "span" && state.kind === "image" && !!mainSrc && !s.scene;

  // The picked picture's real size, for the "stays sharp" hint.
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    setNatural(null);
    if (mode !== "span" || state.kind !== "image" || !mainSrc) return;
    const img = new Image();
    img.onload = () => setNatural({ w: img.naturalWidth, h: img.naturalHeight });
    img.src = mainSrc;
    return () => {
      img.onload = null;
    };
  }, [mode, state.kind, mainSrc]);

  if (screens.length < 2 || box.w <= 0 || box.h <= 0) return null;
  // Geometry from the screens themselves (not styling): the map keeps the desk's proportions.
  const mapStyle: React.CSSProperties = {
    aspectRatio: `${box.w} / ${box.h}`,
    width: `min(100%, ${Math.round((150 * box.w) / box.h)}px)`,
  };
  const targetScreen = screens.find((x) => x.key === target) ?? screens.find((x) => x.main) ?? screens[0];
  const targetChoice = s.perScreen?.[targetScreen.key];
  const setChoice = (key: string, c: Partial<ScreenChoice>) => {
    const prev = s.perScreen?.[key] ?? { show: "main", file: "", fit: "cover" };
    save({ perScreen: { ...(s.perScreen ?? {}), [key]: { ...prev, ...c } } });
  };

  return (
    <div className="wps" data-guide-id="wallpaper.screens">
      <div className="cc-row">
        <div>
          <div className="cc-label">Your {screens.length} screens</div>
          <div className="cc-desc">
            {mode === "same"
              ? "Every screen shows the same wallpaper, live scenes too."
              : mode === "span"
                ? "One picture stretched across all your screens, as they sit on your desk."
                : "Pick a screen, then pick what it shows."}
          </div>
        </div>
      </div>
      <Segmented<ScreensMode>
        label="Wallpaper on your screens"
        value={mode}
        options={[
          { id: "same", label: "Same on all" },
          { id: "span", label: "One across all" },
          { id: "each", label: "Different on each" },
        ]}
        onChange={(v) => {
          save({ screens: v });
          if (v === "each") onTarget(screens.find((x) => !x.main)?.key ?? targetScreen.key);
        }}
      />

      <div className="wps-map" style={mapStyle} role={mode === "each" ? "radiogroup" : undefined} aria-label="Your screens">
        {screens.map((scr) => {
          const shows = screenShows(s, scr, state.path, files);
          const pos: React.CSSProperties = {
            left: `${((scr.x - box.x) / box.w) * 100}%`,
            top: `${((scr.y - box.y) / box.h) * 100}%`,
            width: `${(scr.width / box.w) * 100}%`,
            height: `${(scr.height / box.h) * 100}%`,
          };
          // "One across all": each tile shows its own part of the one picture.
          const slice: React.CSSProperties | null = spanning
            ? {
                left: `${(-(scr.x - box.x) / scr.width) * 100}%`,
                top: `${(-(scr.y - box.y) / scr.height) * 100}%`,
                width: `${(box.w / scr.width) * 100}%`,
                height: `${(box.h / scr.height) * 100}%`,
              }
            : null;
          const selected = mode === "each" && scr.key === targetScreen.key;
          const name = `Screen ${scr.number}${scr.main ? ", main" : ""}`;
          const inner = (
            <>
              {slice && mainSrc ? (
                <img className="wps-pic" style={slice} src={mainSrc} alt="" draggable={false} />
              ) : shows.kind === "image" && shows.path ? (
                <img className="wps-pic wps-pic-fill" src={convertFileSrc(shows.path)} alt="" loading="lazy" draggable={false} />
              ) : (
                <span className={`wps-blank ${shows.kind === "windows" ? "is-windows" : ""}`}>
                  <ShowIcon kind={shows.kind} />
                </span>
              )}
              <span className="wps-tag">
                <span className="wps-num">{scr.number}</span>
                {scr.main && <span className="wps-main">Main</span>}
              </span>
            </>
          );
          return mode === "each" ? (
            <button
              key={scr.key}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${name}: ${shows.label}`}
              data-weight="light"
              className={`wps-screen ${selected ? "is-selected" : ""}`}
              style={pos}
              onClick={() => onTarget(scr.key)}
            >
              {inner}
            </button>
          ) : (
            <div key={scr.key} className="wps-screen" style={pos} aria-label={`${name}: ${shows.label}`} role="img">
              {inner}
            </div>
          );
        })}
      </div>

      {mode === "span" && (
        <div className="cc-desc" role="note">
          {s.scene || state.kind === "html"
            ? "Live scenes and HTML wallpapers play on every screen. Pick a picture or a video to stretch one across."
            : state.kind === "video"
              ? `One video across your screens (${box.w.toLocaleString("en-US")} × ${box.h.toLocaleString("en-US")} pixels together).`
              : spanHint(box, natural)}
        </div>
      )}

      {mode === "each" &&
        (targetScreen.main ? (
          <div className="cc-desc">Screen {targetScreen.number} is your main screen. Pick its wallpaper below, or a live scene in Backdrop Lab.</div>
        ) : (
          <div className="wps-target">
            <div className="cc-label">Screen {targetScreen.number} shows</div>
            <div className="cc-chip-grid">
              <button
                type="button"
                data-weight="light"
                className={`cc-chip ${!targetChoice || targetChoice.show === "main" ? "active" : ""}`}
                aria-pressed={!targetChoice || targetChoice.show === "main"}
                onClick={() => setChoice(targetScreen.key, { show: "main" })}
              >
                Same as main
              </button>
              <button
                type="button"
                data-weight="light"
                className={`cc-chip ${targetChoice?.show === "file" ? "active" : ""}`}
                aria-pressed={targetChoice?.show === "file"}
                disabled={!files.length}
                onClick={() => {
                  const file = targetChoice?.file || s.file || files[0]?.name || "";
                  if (file) setChoice(targetScreen.key, { show: "file", file });
                }}
              >
                Its own picture
              </button>
              <button
                type="button"
                data-weight="light"
                className={`cc-chip ${targetChoice?.show === "windows" ? "active" : ""}`}
                aria-pressed={targetChoice?.show === "windows"}
                onClick={() => setChoice(targetScreen.key, { show: "windows" })}
              >
                Windows wallpaper
              </button>
            </div>
          </div>
        ))}
    </div>
  );
};
