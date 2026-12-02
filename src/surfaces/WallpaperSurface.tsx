import React, { useCallback, useEffect, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Runner } from "../playground/runner";
import { useLensState } from "../hooks/useLensState";
import { accentFromElement } from "../themes/accentFromImage";
import type { WallpaperState } from "./wallpaperTypes";
import { FIT_TO_OBJECT_FIT } from "./wallpaperTypes";
import "./WallpaperSurface.css";
import { PlaygroundView } from "../playground/PlaygroundView";
import { DEFAULT_IDLE_SCENE, sceneById } from "../playground/registry";
import { AMBIENT_SCENE_ID } from "../playground/ambient/module";
import { setSkyLocation } from "../playground/scenes/skyclock";
import { readSchedule } from "../themes/schedule";

interface WorkspaceStatusLite {
  enabled: boolean;
  active: number;
  workspaces: { index: number; id: string }[];
}

/** Active Lens workspace id, or null when Lens workspaces are off. */
function useActiveWorkspace(): string | null {
  const [status, setStatus] = useState<WorkspaceStatusLite | null>(null);
  useEffect(() => {
    invoke<WorkspaceStatusLite>("get_workspaces_status_cmd").then(setStatus).catch(() => {});
    const un = listen<WorkspaceStatusLite>("lens://workspaces-changed", (e) => setStatus(e.payload));
    return () => {
      un.then((f) => f());
    };
  }, []);
  if (!status?.enabled) return null;
  return status.workspaces.find((w) => w.index === status.active)?.id ?? null;
}

const IDLE_MODE = typeof location !== "undefined" && new URLSearchParams(location.search).get("idle") === "1";

/** This window's label: "wallpaper" on the main screen, "wallpaper-<corner>" on the others. */
function ownLabel(): string {
  try {
    return getCurrentWindow().label;
  } catch {
    return "wallpaper";
  }
}

/**
 * "One picture across all screens": where the picture's box sits in this window, in CSS px. The
 * picture is laid over the box around every screen and this screen shows its own part. Worked
 * out from the window's real CSS size, so any scaling (175 % beside 100 %) lines up.
 */
export function spanBox(
  span: { x: number; y: number; w: number; h: number; boxW: number; boxH: number },
  cssW: number,
  cssH: number
): React.CSSProperties {
  const kx = span.w > 0 ? cssW / span.w : 1;
  const ky = span.h > 0 ? cssH / span.h : 1;
  return {
    position: "absolute",
    left: -span.x * kx,
    top: -span.y * ky,
    width: span.boxW * kx,
    height: span.boxH * ky,
  };
}

/** The window's CSS size, kept current. */
function useViewport(): { w: number; h: number } {
  const [vp, setVp] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 0,
    h: typeof window !== "undefined" ? window.innerHeight : 0,
  }));
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return vp;
}

/** Which Playground scene this window shows ("" = none, use the image/video/HTML file). */
export function effectiveScene(
  s: WallpaperState["settings"],
  workspaceId: string | null,
  idle: boolean
): string {
  const pick = (id: string | undefined | null) => (id && sceneById(id) ? id : "");
  if (idle) return pick(s.idleScene) || pick(s.scene) || DEFAULT_IDLE_SCENE;
  if (workspaceId && s.workspaceScenes) {
    const ws = pick(s.workspaceScenes[workspaceId]);
    if (ws) return ws;
  }
  return pick(s.scene);
}

/** Idle mode: a quiet clock over the scene; any input dismisses the window. */
const IdleClock: React.FC = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="wp-idle-clock">
      <div className="wp-idle-time">{now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</div>
      <div className="wp-idle-date">{now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</div>
    </div>
  );
};

/**
 * The Lens wallpaper. Rust re-parents this window behind the desktop icons (win_wallpaper.rs);
 * this page only draws the chosen image / video / HTML file with blur, dim and saturation,
 * pauses on request, and reports the wallpaper's dominant colour for "Use wallpaper accent".
 */
export const WallpaperSurface: React.FC = () => {
  const { config, updateConfig } = useLensState();
  // One wallpaper window per screen. Only the main screen's window reports the accent, runs the
  // auto-change clock, sends scene stats, saves scene state and takes desktop input.
  const label = useRef(IDLE_MODE ? "playground-idle" : ownLabel()).current;
  const isMain = IDLE_MODE || label === "wallpaper";
  const viewport = useViewport();
  const [state, setState] = useState<WallpaperState | null>(null);
  const [paused, setPaused] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Crossfade between pictures (Wallpaper Switcher): the one before stays underneath until the
  // new one has loaded and finished fading in, so a change never shows the bare background.
  const mediaShown = useRef<{ src: string; kind: string } | null>(null);
  const mediaBefore = useRef<{ src: string; kind: string } | null>(null);
  const fadeMs = useRef(420);
  const pausedRef = useRef<string | null>(null);
  pausedRef.current = paused;
  const configRef = useRef(config);
  configRef.current = config;
  const lastAccentRef = useRef<string>("");

  const refresh = useCallback(() => {
    invoke<WallpaperState>("get_wallpaper_state_cmd", IDLE_MODE ? {} : { label })
      .then((s) => {
        setState((prev) => {
          if (prev?.path !== s.path) setLoaded(false);
          return s;
        });
      })
      .catch(() => {});
  }, [label]);

  useEffect(() => {
    refresh();
    const un1 = listen("lens://wallpaper-changed", () => refresh());
    const un2 = listen<string | null>("lens://wallpaper-pause", (e) => setPaused(e.payload ?? null));
    const un3 = listen<{ crossfadeMs?: number }>("lens://wallpapers-switched", (e) => {
      // At least 1 ms, so the fade always ends with a transitionend (which drops the old picture).
      fadeMs.current = Math.max(1, Math.min(4000, Number(e.payload?.crossfadeMs ?? 420)));
      rootRef.current?.style.setProperty("--wp-fade", `${fadeMs.current}ms`);
    });
    return () => {
      un1.then((f) => f());
      un2.then((f) => f());
      un3.then((f) => f());
    };
  }, [refresh]);

  // Wallpaper Switcher's auto-change clock. The rules live in Rust (src-tauri/src/wallpapers): this
  // asks once shortly after start ("change when Lens starts") and then every minute, and says
  // whether the wallpaper's own pause rules (fullscreen, covered, battery) are holding it.
  useEffect(() => {
    if (IDLE_MODE || !isMain) return;
    let started = true;
    const tick = () => {
      invoke("wallpapers_tick_cmd", { paused: !!pausedRef.current, started, hour: new Date().getHours() }).catch(() => {});
      started = false;
    };
    const first = window.setTimeout(tick, 5000);
    const every = window.setInterval(tick, 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [isMain]);

  // Pause / resume video without reloading it.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (paused) v.pause();
    else v.play().catch(() => {});
  }, [paused, state?.path]);

  const reportAccent = useCallback(
    (el: HTMLImageElement | HTMLVideoElement) => {
      if (!isMain) return;
      const res = accentFromElement(el);
      if (!res) return;
      if (res.accent !== lastAccentRef.current) {
        lastAccentRef.current = res.accent;
        invoke("set_wallpaper_accent_cmd", { hex: res.accent }).catch(() => {});
      }
      // "Follow wallpaper accent": only this surface applies it, and only when it changed.
      const cfg = configRef.current;
      if (
        state?.settings.followAccent &&
        cfg &&
        (cfg.theme.accentMode !== "custom" || cfg.theme.customAccent.toUpperCase() !== res.accent)
      ) {
        updateConfig({ ...cfg, theme: { ...cfg.theme, accentMode: "custom", customAccent: res.accent } });
      }
    },
    [state?.settings.followAccent, updateConfig, isMain]
  );

  const workspaceId = useActiveWorkspace();
  const sceneRunner = useRef<Runner | null>(null);
  useEffect(() => {
    // "Clear canvas" in the Playground card.
    const un = listen<string>("lens://playground-reset", () => sceneRunner.current?.reset());
    return () => {
      un.then((f) => f());
    };
  }, []);
  useEffect(() => {
    const sch = readSchedule(config);
    setSkyLocation(sch.latitude, sch.longitude);
  }, [config]);

  // Idle mode: dismiss on any input (Rust also hides the window when input resumes).
  useEffect(() => {
    if (!IDLE_MODE) return;
    let start: { x: number; y: number } | null = null;
    const dismiss = () => invoke("dismiss_playground_idle_cmd").catch(() => {});
    const onMove = (e: PointerEvent) => {
      if (!start) start = { x: e.clientX, y: e.clientY };
      else if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) dismiss();
    };
    const evs: [string, EventListener][] = [
      ["pointermove", onMove as EventListener],
      ["pointerdown", dismiss],
      ["keydown", dismiss],
      ["wheel", dismiss],
      ["touchstart", dismiss],
    ];
    evs.forEach(([n, h]) => window.addEventListener(n, h, { passive: true }));
    return () => evs.forEach(([n, h]) => window.removeEventListener(n, h));
  }, []);

  const s = state?.settings;
  const sceneId = s ? effectiveScene(s, workspaceId, IDLE_MODE) : "";
  // Crossfade between scenes: the outgoing scene keeps drawing underneath for ~650 ms while the
  // new one fades in, so switching never flashes the bare background (docs/BACKDROP_LAB.md).
  // Decided during render (not in an effect), so the outgoing scene is never unmounted even for
  // one frame: React keeps its instance by key and the new scene mounts above it.
  const shownRef = useRef<string>(sceneId);
  const outRef = useRef<string>("");
  if (sceneId && shownRef.current && shownRef.current !== sceneId) outRef.current = shownRef.current;
  shownRef.current = sceneId;
  const [, bump] = useState(0);
  useEffect(() => {
    if (!outRef.current) return;
    const t = window.setTimeout(() => {
      outRef.current = "";
      bump((n) => n + 1);
    }, 700);
    return () => clearTimeout(t);
  }, [sceneId]);
  const outgoing = outRef.current;

  if (!state || !s) return <div className="wp-root" />;

  if (sceneId) {
    return (
      <div className={`wp-root ${IDLE_MODE ? "wp-idle" : ""}`} aria-hidden="true">
        {/* The outgoing scene keeps its own instance (same key), so nothing is rebuilt mid-switch. */}
        {outgoing && outgoing !== sceneId && (
          <PlaygroundView
            key={outgoing}
            sceneId={outgoing}
            options={s.sceneOptions?.[outgoing]}
            fps={s.fps}
            desktopInput={!IDLE_MODE && isMain}
            persist={!IDLE_MODE && isMain}
          />
        )}
        <PlaygroundView
          className={outgoing ? "wp-scene-in" : undefined}
          key={sceneId}
          sceneId={sceneId}
          options={s.sceneOptions?.[sceneId]}
          fps={s.fps}
          paused={!IDLE_MODE && !!paused}
          still={(s.calm || (sceneId === AMBIENT_SCENE_ID && s.sceneOptions?.[sceneId]?.motion === "still")) && !IDLE_MODE}
          ripples={s.ripples && !IDLE_MODE && isMain}
          desktopInput={!IDLE_MODE && isMain}
          persist={!IDLE_MODE && isMain}
          onRunner={(r) => (sceneRunner.current = r)}
          onStats={(st) => {
            if (!IDLE_MODE && isMain) emit("lens://playground-stats", { ...st, scene: sceneId, fpsCap: s.fps }).catch(() => {});
          }}
        />
        {IDLE_MODE && <IdleClock />}
      </div>
    );
  }
  const src = state.path ? convertFileSrc(state.path) : null;
  const blur = Math.max(0, Math.min(40, s.blur));
  const filter = `blur(${blur}px) saturate(${Math.max(0, Math.min(200, s.saturation))}%)`;
  const mediaStyle: React.CSSProperties = {
    objectFit: (FIT_TO_OBJECT_FIT[s.fit] ?? "cover") as React.CSSProperties["objectFit"],
    filter,
    ["--wp-overscan" as string]: blur > 0 ? String(1 + (blur * 2.2) / 1000) : "1",
  };
  const cls = `wp-media ${loaded ? "" : "is-loading"}`;
  // Decided during render, like the scene crossfade above: the outgoing picture is never unmounted
  // for a frame, because React keeps its element by key underneath the incoming one.
  const fades = !!src && (state.kind === "image" || state.kind === "video");
  if (fades && mediaShown.current && mediaShown.current.src !== src) mediaBefore.current = mediaShown.current;
  if (!fades) mediaBefore.current = null;
  mediaShown.current = fades && src ? { src, kind: state.kind as string } : null;
  const before = mediaBefore.current && mediaBefore.current.src !== src ? mediaBefore.current : null;
  const dropBefore = (e?: React.TransitionEvent) => {
    if (e && e.propertyName !== "opacity") return;
    if (!mediaBefore.current) return;
    mediaBefore.current = null;
    bump((n) => n + 1);
  };

  const span = state.span && (state.kind === "image" || state.kind === "video") ? state.span : null;
  const media = (
    <>
      {before &&
        (before.kind === "video" ? (
          // Same attributes as when it was the wallpaper, so the element is kept and nothing reloads.
          <video key={before.src} className="wp-media" style={mediaStyle} src={before.src} crossOrigin="anonymous" muted loop playsInline preload="auto" disablePictureInPicture />
        ) : (
          <img key={before.src} className="wp-media" style={mediaStyle} src={before.src} crossOrigin="anonymous" alt="" draggable={false} />
        ))}
      {!src || !state.kind ? (
        <div className="wp-fallback" />
      ) : state.kind === "image" ? (
        <img
          key={src}
          className={cls}
          style={mediaStyle}
          src={src}
          crossOrigin="anonymous"
          alt=""
          draggable={false}
          onLoad={(e) => {
            setLoaded(true);
            reportAccent(e.currentTarget);
          }}
          onError={() => setLoaded(true)}
          onTransitionEnd={dropBefore}
        />
      ) : state.kind === "video" ? (
        <video
          key={src}
          ref={videoRef}
          className={cls}
          style={mediaStyle}
          src={src}
          crossOrigin="anonymous"
          muted
          loop
          playsInline
          autoPlay={!paused}
          preload="auto"
          disablePictureInPicture
          onLoadedData={(e) => {
            setLoaded(true);
            reportAccent(e.currentTarget);
          }}
          onError={() => setLoaded(true)}
          onTransitionEnd={dropBefore}
        />
      ) : (
        // HTML wallpapers run sandboxed: scripts yes, but an opaque origin with no access to
        // Lens, Tauri commands, the parent page, forms, popups or top navigation.
        <iframe
          key={src}
          className={`${cls} ${paused ? "is-paused-html" : ""}`}
          style={{ filter }}
          src={src}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          title="Lens HTML wallpaper"
          tabIndex={-1}
          onLoad={() => setLoaded(true)}
        />
      )}
    </>
  );

  return (
    <div className="wp-root" ref={rootRef} aria-hidden="true" data-guide-id="wallpaper" data-span={span ? "" : undefined}>
      {span ? (
        <div className="wp-span" style={spanBox(span, viewport.w, viewport.h)}>
          {media}
        </div>
      ) : (
        media
      )}
      <div className="wp-dim" style={{ opacity: Math.max(0, Math.min(80, s.dim)) / 100 }} />
    </div>
  );
};
