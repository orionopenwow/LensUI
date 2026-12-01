import { useEffect, useLayoutEffect, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { LensConfig, WindowsThemeInfo, RunningWindow } from "../types/lens";
import { packById, lighten } from "../themes/packs";
import { liftsText, textTokensFor, TEXT_TOKENS } from "../themes/contrastAudit";
import { applyAccentTokens, normalizeAccentStrength, paintedSurfaces } from "../themes/accentTokens";
import { ensurePackLoaded, loadCustomPacksFromDisk } from "../themes/customPacks";
import { setLocale } from "../i18n";
import { applyUiScale } from "../shell/uiScale";
import { applyDockEdge } from "../shell/dockEdge";
import { applyShapeStyle } from "../themes/shapes/shapes";
import "../themes/shapes/expressive.css";
import "../themes/dotmatrix/dotmatrix.css";
import "../themes/looks/pixelFont.css";
import "../themes/looks/looks.css";
import { applyLook, fontStack } from "../themes/looks/look";
import { installKeyhookResponder } from "../shell/keyhookResponder";
import { syncLivingTint } from "../themes/living/tint";
import { useSurfaceExitAck } from "../ui/motion/useSurfaceTransition";
import { readSchedule } from "../themes/schedule";

/** Sets `data-<key>` on the root, or removes it when the value is empty; untouched when unchanged. */
function setRootFlag(root: HTMLElement, key: string, value: string) {
  if (value) {
    if (root.dataset[key] !== value) root.dataset[key] = value;
  } else if (key in root.dataset) delete root.dataset[key];
}

export function applyThemeToDocument(cfg: LensConfig, winTheme: WindowsThemeInfo) {
  const root = document.documentElement;
  const activeAccent =
    cfg.theme.accentMode === "custom" ? cfg.theme.customAccent : winTheme.accentHex;

  root.dataset.preset = cfg.theme.preset;
  root.dataset.scheme = packById(cfg.theme.preset)?.scheme ?? "dark";
  // Lighter dark bases get brighter secondary and muted text (tokens.css, contrast audit).
  if (liftsText(packById(cfg.theme.preset))) root.dataset.textLift = "";
  else delete root.dataset.textLift;
  // Accessibility: Lens overrides for motion and contrast (absent = follow Windows). The attributes
  // are removed rather than left empty: the style engine skips every `:root[data-motion="reduce"] …`
  // and `:root[data-contrast="high"] …` rule (a few hundred, all matched against every element)
  // at almost no cost only when the attribute is missing from the ancestors (perf: theme-switch).
  setRootFlag(root, "motion", cfg.theme.motion === "reduce" || cfg.theme.motion === "full" ? cfg.theme.motion : "");
  setRootFlag(root, "contrast", cfg.theme.contrast === "high" ? "high" : "");
  setLocale(cfg.theme.locale);

  // Theme pack surface colors (Obsidian and unknown presets fall back to tokens.css defaults)
  const pack = packById(cfg.theme.preset);
  if (pack?.base) {
    root.style.setProperty("--lens-pack-base", pack.base);
    // Dark packs lift the glass layer slightly; light packs use pure white cards on the tinted base.
    root.style.setProperty(
      "--lens-pack-elevated",
      pack.scheme === "light" ? "#FFFFFF" : lighten(pack.base, 0.045)
    );
  } else {
    root.style.removeProperty("--lens-pack-base");
    root.style.removeProperty("--lens-pack-elevated");
  }
  root.style.setProperty("--lens-accent", activeAccent);
  // The accent on Lens's own controls (switches, marks, rings, selected items): contrast-checked
  // tokens for this accent on this pack's surfaces, at the chosen strength. Written before the
  // living tint below, which re-derives them for its own colours.
  {
    const scheme = pack?.scheme === "light" ? "light" : "dark";
    const text = pack ? textTokensFor(pack) : TEXT_TOKENS.dark;
    applyAccentTokens(root, {
      accent: activeAccent,
      ...paintedSurfaces(pack?.base, scheme, activeAccent, cfg.theme.accentTintStrength),
      scheme,
      strength: normalizeAccentStrength(cfg.theme.accentStrength),
      fg: text.fg,
      secondary: text.secondary,
      highContrast: cfg.theme.contrast === "high",
    });
  }
  applyShapeStyle(root, cfg.theme.shapeStyle, activeAccent, packById(cfg.theme.preset)?.base ?? "#09090B");
  // The pack's look: glow, scanlines, bevels, textures, chrome, bar (src/themes/looks/look.ts).
  // Nothing is set for packs without one, so they render exactly as before.
  applyLook(root, pack?.look, activeAccent, pack?.scheme === "light", pack?.base);
  root.style.setProperty("--lens-windows-accent", winTheme.accentHex);
  root.style.setProperty("--lens-glass-opacity", String(cfg.theme.glassOpacity));
  root.style.setProperty("--lens-glass-opacity-pct", `${Math.round(cfg.theme.glassOpacity * 100)}%`);
  root.style.setProperty("--lens-blur", `${cfg.theme.blurPx}px`);
  root.style.setProperty("--lens-radius", `${cfg.theme.borderRadius}px`);
  root.style.setProperty(
    "--lens-accent-tint",
    `${Math.round(cfg.theme.accentTintStrength * 100)}%`
  );
  // Living packs follow the Sun (light by day) and, if asked, tint glass and accent with the sky.
  syncLivingTint(pack, activeAccent, readSchedule(cfg));
  root.style.setProperty("--dock-icon-size", `${cfg.dock.iconSize}px`);
  root.style.setProperty("--dock-hover-scale", String(cfg.dock.hoverScale));
  root.style.setProperty("--dock-hover-lift", `${cfg.dock.hoverLift}px`);

  // Live Font Family across all Lens surfaces (stacks in src/themes/looks/look.ts). `data-font` lets
  // a face that needs it adjust (Lens Pixel turns off smoothing so its pixels stay square).
  const chosenFont = fontStack(cfg.theme.fontFamily);
  setRootFlag(root, "font", cfg.theme.fontFamily === "pixel" ? "pixel" : "");
  root.style.setProperty("--font-sans", chosenFont);
  if (document.body.style.fontFamily !== chosenFont) document.body.style.fontFamily = chosenFont;

  // UI scale: the backend grows the windows, the webview zoom grows the content (src/shell/uiScale.ts)
  applyUiScale(cfg.theme.uiScale);
  // Which edge the Dock is on, for flyouts that attach to it (src/shell/dockEdge.ts)
  applyDockEdge(cfg.dock.position);
  installKeyhookResponder();

  // Inject user Custom CSS override safely
  let styleEl = document.getElementById("lens-custom-css") as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "lens-custom-css";
    document.head.appendChild(styleEl);
  }
  // Only touch the sheet when it changed: rewriting it re-parses CSS and restyles the whole window
  // on every config update (a large part of the theme-switch cost, PERF_REPORT).
  const css = cfg.theme.customCss || "";
  if (styleEl.textContent !== css) styleEl.textContent = css;
}


/**
 * Applies the theme in the same frame as the re-rendered window (called from a layout effect, so it
 * runs before the browser paints). There is deliberately no cross-fade: a View Transition of the
 * whole window snapshotted it, held the old picture on screen for 0.5–1 s after a click, and in a
 * see-through Lens window the cross-fade showed the desktop through both half-faded pictures (a
 * washed-out flash), with two fonts overlaid mid-way when a look changed the font. Measured by
 * tools/robust/theme-switch.mjs (docs/TESTING.md, F9).
 */
export function applyThemeWithTransition(cfg: LensConfig, winTheme: WindowsThemeInfo) {
  const key = themeKey(cfg, winTheme);
  const switching = lastThemeKey !== null && key !== lastThemeKey;
  lastThemeKey = key;
  if (switching) holdTransitions();
  applyThemeToDocument(cfg, winTheme);
}

/** What a theme switch changes: when this differs, every colour on the page changes at once. */
function themeKey(cfg: LensConfig, winTheme: WindowsThemeInfo): string {
  const t = cfg.theme;
  return [t.preset, t.accentMode, t.customAccent, winTheme.accentHex, t.contrast, t.fontFamily, t.shapeStyle, t.glassOpacity, t.blurPx, t.borderRadius, t.accentTintStrength, t.accentStrength ?? ""].join("|");
}
let lastThemeKey: string | null = null;
let releaseTimer: number | null = null;

/**
 * Hover and colour transitions are written for one element changing at a time. On a theme switch
 * every element changes, and ~230 transitions started at once: parts of the window faded at
 * different speeds (a patchy, glitchy switch) and each frame re-styled and re-painted the page.
 * While `data-theme-switch` is set (tokens.css) transitions are off, so the switch lands in one
 * frame; it is released two frames later, after the new colours have been painted.
 */
function holdTransitions() {
  const root = document.documentElement;
  root.dataset.themeSwitch = "";
  if (releaseTimer !== null) cancelAnimationFrame(releaseTimer);
  releaseTimer = requestAnimationFrame(() => {
    releaseTimer = requestAnimationFrame(() => {
      releaseTimer = null;
      delete root.dataset.themeSwitch;
    });
  });
}

// Saves are coalesced: rapid changes (clicking through themes, dragging a slider) update this
// window at once but reach the backend as one save per quiet moment, one at a time. Every other
// window then re-renders once instead of once per click.
const SAVE_QUIET_MS = 90;
let saveLatest: LensConfig | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saveInFlight: Promise<void> | null = null;
let saveWaiters: Array<{ resolve: () => void; reject: (e: unknown) => void }> = [];

function flushSave() {
  saveTimer = null;
  if (saveInFlight) {
    // One at a time: try again when the current save finishes.
    saveInFlight.finally(() => {
      if (!saveTimer && saveLatest) saveTimer = setTimeout(flushSave, 0);
    });
    return;
  }
  const cfg = saveLatest;
  const waiters = saveWaiters;
  saveLatest = null;
  saveWaiters = [];
  if (!cfg) return;
  saveInFlight = invoke("save_config_cmd", { newConfig: cfg })
    .then(() => waiters.forEach((w) => w.resolve()))
    .catch((e) => waiters.forEach((w) => w.reject(e)))
    .finally(() => {
      saveInFlight = null;
    }) as Promise<void>;
}

export function queueSave(cfg: LensConfig): Promise<void> {
  saveLatest = cfg;
  return new Promise<void>((resolve, reject) => {
    saveWaiters.push({ resolve, reject });
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, SAVE_QUIET_MS);
  });
}

export function useLensState() {
  const [config, setConfig] = useState<LensConfig | null>(null);
  const [winTheme, setWinTheme] = useState<WindowsThemeInfo>({
    accentHex: "#2D7D9A",
    accentR: 45,
    accentG: 125,
    accentB: 154,
    appsUseLightTheme: false,
    systemUsesLightTheme: false,
    transparencyEnabled: true,
    osFamily: "windows",
    windowsBuild: 0,
  });

  useEffect(() => {
    let mounted = true;
    // Config and Windows theme load independently: a failed theme read (IPC hiccup at startup,
    // registry error) used to blank the whole surface (docs/TESTING.md F1). Fall back to the default
    // theme info already in state, and retry the config once.
    (async () => {
      let cfg: LensConfig | null = null;
      for (let attempt = 0; attempt < 2 && !cfg; attempt++) {
        cfg = await invoke<LensConfig>("get_config").catch(() => null);
      }
      if (!cfg) return;
      const theme = await invoke<WindowsThemeInfo>("get_windows_theme").catch(() => null);
      await loadCustomPacksFromDisk().catch(() => {});
      if (!mounted) return;
      setConfig(cfg);
      if (theme) setWinTheme(theme);
      lastThemeKey = themeKey(cfg, theme ?? winTheme);
      applyThemeToDocument(cfg, theme ?? winTheme);
    })().catch(console.error);

    const unlistenCfg = listen<LensConfig>("lens://config-updated", (event) => {
      // A newer change from this window is still waiting to be saved: the echo of an older save
      // would flick the window back to the previous theme for a moment.
      if (saveLatest) return;
      // A custom pack imported in another window is unknown here until its file is read.
      ensurePackLoaded(event.payload.theme.preset).finally(() => {
        if (mounted && !saveLatest) setConfig({ ...event.payload });
      });
    });
    const unlistenTheme = listen<WindowsThemeInfo>("lens://windows-theme", (event) => {
      setWinTheme(event.payload);
    });

    return () => {
      mounted = false;
      unlistenCfg.then((fn) => fn());
      unlistenTheme.then((fn) => fn());
    };
  }, []);

  // Layout effect: the new theme is applied before the browser paints the re-rendered tree, so there
  // is never a frame of new content in old colours.
  useLayoutEffect(() => {
    if (config) {
      applyThemeWithTransition(config, winTheme);
    }
  }, [config, winTheme]);

  const updateConfig = useCallback(async (incoming: LensConfig) => {
    // Keep the native titlebar color in step with the active pack, whichever surface changed the preset.
    const surfaceHex = packById(incoming.theme.preset)?.base ?? "";
    const next =
      (incoming.theme.surfaceHex ?? "") === surfaceHex
        ? incoming
        : { ...incoming, theme: { ...incoming.theme, surfaceHex } };
    setConfig(next);
    await queueSave(next);
  }, []);

  return { config, winTheme, updateConfig };
}

/**
 * Live list of app windows. The backend pushes "lens://windows-changed" the moment a window
 * opens, closes, is renamed, focused or minimized (win_events.rs). Polling is only a safety net:
 * it runs at `intervalMs` until the first push arrives, then drops to one check every 5 s.
 */
export function useRunningWindows(intervalMs = 900) {
  const [windows, setWindows] = useState<RunningWindow[]>([]);

  useEffect(() => {
    let alive = true;
    let lastSig = "";
    let pushSeen = false;
    let lastPoll = 0;

    // Only re-render when something actually changed — an idle desktop costs zero React work.
    const accept = (list: RunningWindow[]) => {
      if (!alive) return;
      const sig = list
        .map(
          (w) =>
            `${w.hwnd}|${w.title}|${w.isFocused ? 1 : 0}${w.isMinimized ? 1 : 0}${w.isMaximized ? 1 : 0}|${w.iconDataUrl?.length ?? 0}`
        )
        .join("\n");
      if (sig === lastSig) return;
      lastSig = sig;
      setWindows(list);
    };

    const poll = (force = false) => {
      // Hidden surfaces (palette, settings) do no work at all.
      if (document.hidden) return;
      const nowMs = Date.now();
      if (!force && pushSeen && nowMs - lastPoll < 5000) return;
      lastPoll = nowMs;
      invoke<RunningWindow[]>("get_running_windows")
        .then(accept)
        .catch(() => {});
    };

    const unlisten = listen<RunningWindow[]>("lens://windows-changed", (event) => {
      pushSeen = true;
      if (!document.hidden) accept(event.payload);
    });
    const onVisible = () => poll(true);
    document.addEventListener("visibilitychange", onVisible);

    poll(true);
    const timer = window.setInterval(() => poll(), intervalMs);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      unlisten.then((fn) => fn());
    };
  }, [intervalMs]);

  return windows;
}

export function useSurfaceGlide(label: string) {
  const [phase, setPhase] = useState<"is-open" | "is-pre-open" | "is-closing">("is-open");
  // Tell the backend when the exit has finished, so the window is hidden on a finished frame.
  useSurfaceExitAck(label);

  useEffect(() => {
    const triggerOpenGlide = () => {
      setPhase("is-pre-open");
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setPhase("is-open");
        });
      });
    };

    const unlisten = listen<{ label: string; state: "pre" | "open" | "closing" }>(
      "lens://surface-glide",
      (e) => {
        if (e.payload?.label !== label) return;
        if (e.payload.state === "closing") {
          setPhase("is-closing");
        } else if (e.payload.state === "pre") {
          // Sent just before the window is shown: start hidden in the entry pose, no transition.
          setPhase("is-pre-open");
        } else {
          triggerOpenGlide();
        }
      }
    );

    return () => {
      unlisten.then((fn) => fn());
    };
  }, [label]);

  return phase;
}
