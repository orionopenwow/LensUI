import React, { useEffect, useRef } from "react";
import type { WallpaperState } from "../../surfaces/wallpaperTypes";
export { ambientOptionsOf, isAmbientOn, withAmbient } from "./settings";
import type { Palette } from "../types";
import { packPalette } from "./packPalette";
export { packPalette } from "./packPalette";
import { AMBIENT_SCENES } from "./scenes";
import { bufferSize, coloursFrom, makeInk, motionTuning, withDefaults } from "./core";
import { ambientFor } from "./packMap";
import { ambientSceneById } from "./scenes";
import "./ambient.css";

/* ------------------------------------------------------------------------------------------ */
/* Settings: the backdrop lives in the wallpaper settings as the Playground scene "ambient".   */
/* ------------------------------------------------------------------------------------------ */

/** Pure: a backend reply replaces the shown wallpaper state only when it is one (B-40). */
export function adoptWallpaperState(current: WallpaperState | null, reply: unknown): WallpaperState | null {
  const r = reply as WallpaperState | null | undefined;
  return r && typeof r === "object" && r.settings && typeof r.settings === "object" ? r : current;
}

/* Theme glow ("Animated backdrop") retired in 0.6 (docs/plans/backdrops-0.6.md): its switches
 * are gone from Appearance and setup, and the 0.6 migration turns it off. The ambient module stays
 * for the gallery previews below and for old settings that still name its scene. */

function reducedMotion(): boolean {
  if (typeof document === "undefined") return false;
  const lens = document.documentElement.dataset.motion;
  if (lens === "reduce") return true;
  if (lens === "full") return false;
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A small live preview of a pack's backdrop. Draws at ~8 fps while on screen, stops when
 * scrolled away or the window is hidden, and shows one still frame with reduced motion.
 */
export const AmbientPreview: React.FC<{
  packId: string;
  palette: Palette;
  className?: string;
  style?: React.CSSProperties;
  fps?: number;
}> = ({ packId, palette, className, style, fps = 8 }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = `${packId}|${palette.base.r},${palette.base.g},${palette.base.b}|${palette.accent.r},${palette.accent.g},${palette.accent.b}|${palette.dark}`;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const choice = ambientFor(packId, palette.dark);
    const scene = ambientSceneById(choice.scene);
    const g = canvas.getContext("2d", { alpha: false });
    if (!scene || !g) return;
    const rect = canvas.getBoundingClientRect();
    const size = bufferSize(Math.max(40, rect.width || 160), Math.max(24, rect.height || 90), Math.max(2, scene.scale * 0.75));
    canvas.width = size.w;
    canvas.height = size.h;
    canvas.style.imageRendering = scene.pixelated ? "pixelated" : "auto";
    const params = withDefaults(choice.params);
    const ink = makeInk(coloursFrom(palette, params), motionTuning("subtle", palette.dark).strength);
    const state = scene.painter.init(size.w, size.h, 7, palette.dark);
    const img = g.createImageData(size.w, size.h);
    // Previews run a little faster than the real backdrop so the motion is visible in a thumbnail.
    let t = scene.cycle * 0.37;
    const draw = () => {
      scene.painter.paint({ buf: img.data, w: size.w, h: size.h, t, ink, params, dark: palette.dark }, state);
      g.putImageData(img, 0, 0);
    };
    draw();
    if (reducedMotion()) return;
    let visible = false;
    let timer = 0;
    const tick = () => {
      t += 3 / fps;
      draw();
    };
    const sync = () => {
      const run = visible && !document.hidden;
      if (run && !timer) timer = window.setInterval(tick, 1000 / fps);
      if (!run && timer) {
        clearInterval(timer);
        timer = 0;
      }
    };
    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver((es) => {
            visible = es.some((e) => e.isIntersecting);
            sync();
          })
        : null;
    if (io) io.observe(canvas);
    else {
      visible = true;
      sync();
    }
    document.addEventListener("visibilitychange", sync);
    return () => {
      io?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      if (timer) clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fps]);
  return <canvas ref={ref} className={`amb-preview ${className ?? ""}`} style={style} aria-hidden="true" />;
};
