import { useEffect, useRef } from "react";
import { runBackdropSlash } from "../studio/backdrop/command";
import { runWallpaperAction } from "../wallpapers/command";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { resolveTarget } from "../settings/registry";
import type { LensConfig } from "../types/lens";
import { applyThemePack, packById } from "../themes/packs";
import { onAiApply } from "../ai/client";
import { configForStyle } from "../dock/useStylePick";
import { DOCK_STYLES } from "../dock/styles";
import { presetById } from "../studio/backdrop/engine/presets";
import { presetIdFor } from "../studio/backdrop/migration";
import { setLiveWallpaper } from "../studio/backdrop/apply";
import { wallpapersApi } from "../wallpapers/api";

interface Props {
  config: LensConfig | null;
  updateConfig: (next: LensConfig) => Promise<void> | void;
}

/** Control Center tab for each settings page an AI action may open. */
const SETTINGS_TABS: Record<string, string> = {
  theme: "theme",
  cursor: "theme",
  dock: "dock",
  topbar: "dock",
  wallpaper: "sessions",
  workspaces: "sessions",
  tiling: "sessions",
  plugins: "sessions",
  windows: "system",
  notifications: "system",
  home: "system",
  ai: "ai",
  agents: "agents",
};

/** "cleaner" / "cleaner-bin" open the Lens Cleaner window (docs/CLEANER.md); nothing is cleaned. */
function openCleanerFor(target: string): boolean {
  if (target !== "cleaner" && target !== "cleaner-bin") return false;
  invoke("open_surface", { label: "cleaner" })
    .then(() => {
      // Sent again once the window has had time to build (it is created on first use).
      const focus = target === "cleaner-bin" ? "recycle-bin" : "home";
      emit("lens://cleaner/focus", focus).catch(() => {});
      window.setTimeout(() => emit("lens://cleaner/focus", focus).catch(() => {}), 1500);
    })
    .catch(() => {});
  return true;
}

/**
 * Invisible helper mounted once (in the Dock, which is always running), next to McpBridge.
 * Lens Intelligence's UI-layer actions arrive as `lens://ai/apply` (docs/AI.md "Apply bridge"):
 * colour mode, accent, focus mode, settings pages, timers, show desktop and "note saved".
 * Each one only reached this point after the user approved it where approval is required.
 */
export function AiApplyBridge({ config, updateConfig }: Props) {
  const cfgRef = useRef(config);
  cfgRef.current = config;
  const updRef = useRef(updateConfig);
  updRef.current = updateConfig;

  // lens://settings/<page>#<section> links arrive as bridge requests (docs/SETTINGS_HUB.md).
  useEffect(() => {
    const un = listen<{ action?: string; selection?: string }>("lens://bridge/request", (e) => {
      if (e.payload?.action !== "settings_open") return;
      const target = String(e.payload.selection ?? "");
      // lens://settings/cleaner (Explorer's "Free up space with Lens") opens Lens Cleaner.
      if (openCleanerFor(target)) return;
      // lens://apps and the Lens Apps desktop icon open Lens Apps in its own window.
      if (target === "lens-apps") {
        invoke("open_surface", { label: "apps" }).catch(() => {});
        return;
      }
      if (!resolveTarget(target)) return;
      invoke("open_surface", { label: "settings" })
        .then(() => emit("lens://settings-tab", target))
        .catch(() => {});
    });
    return () => {
      un.then((f) => f()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    const timers: number[] = [];
    const notify = (title: string, body: string) =>
      invoke("push_notification_cmd", { title, body, appName: "Lens", category: "ai" }).catch(() => {});

    const un = onAiApply(({ tool, args }) => {
      const cfg = cfgRef.current;
      switch (tool) {
        case "set_color_mode": {
          if (!cfg) return;
          const isLight = packById(cfg.theme.preset)?.scheme === "light";
          const mode = String(args.mode ?? "toggle");
          const wantLight = mode === "light" ? true : mode === "dark" ? false : !isLight;
          if (wantLight === isLight) return;
          updRef.current(applyThemePack(cfg, wantLight ? "alabaster-daylight" : "obsidian"));
          return;
        }
        case "set_accent": {
          const color = String(args.color ?? "");
          if (!cfg || !/^#[0-9a-f]{6}$/i.test(color)) return;
          updRef.current({ ...cfg, theme: { ...cfg.theme, accentMode: "custom", customAccent: color } });
          return;
        }
        case "set_focus_mode": {
          // Focus mode = Do Not Disturb (pop-ups paused; the notification centre still collects).
          const enabled = typeof args.enabled === "boolean" ? args.enabled : true;
          invoke("set_dnd_cmd", { enabled }).catch(() => {});
          return;
        }
        case "open_settings_page": {
          const asked = String(args.page ?? "home");
          if (openCleanerFor(asked)) return;
          if (asked === "setup") {
            // Lens setup has its own full-screen window (docs/SETUP.md).
            invoke("open_surface", { label: "setup" }).catch(() => {});
            return;
          }
          // Any Settings hub page id or alias works; older names map through SETTINGS_TABS.
          const tab = resolveTarget(asked) ? asked : SETTINGS_TABS[asked] ?? "keys";
          invoke("open_surface", { label: "settings" })
            .then(() => emit("lens://settings-tab", tab))
            .catch(() => {});
          return;
        }
        case "start_timer": {
          const seconds = Math.max(1, Math.min(24 * 3600, Number(args.seconds) || 0));
          const label = typeof args.label === "string" && args.label.trim() ? args.label.trim() : "Timer";
          if (!seconds) return;
          // Lens Timer owns timers (they survive this window and show on the Dock pin); the
          // in-window fallback only runs if that backend isn't there.
          invoke("coreapp_timer_add", { label, seconds, duration: null })
            .then(() => notify("Timer started", `${label} · ${Math.round(seconds / 60) || 1} min · open Lens Timer to see it`))
            .catch(() => {
              timers.push(window.setTimeout(() => notify(label, "Time's up."), seconds * 1000));
              notify("Timer started", `${label} · ${Math.round(seconds / 60) || 1} min`);
            });
          return;
        }
        case "make_backdrop": {
          // "Lens, make me a calm blue aurora backdrop": Backdrop Lab opens on that look; nothing
          // is applied until the person picks Set as wallpaper (docs/BACKDROP_LAB.md).
          runBackdropSlash(typeof args.prompt === "string" ? args.prompt : "");
          return;
        }
        case "set_dock_style": {
          // "make the dock slim": the same change as picking the card in Settings › Dock & Bar.
          const style = String(args.style ?? "");
          if (!cfg || !DOCK_STYLES.some((d) => d.id === style)) return;
          updRef.current(configForStyle(cfg, style));
          return;
        }
        case "open_overview":
          // "show all windows": Lens Overview, the same as the Top Bar button.
          invoke("open_surface", { label: "overview" }).catch(() => notify("Overview", "Overview could not open."));
          return;
        case "set_wallpaper_scene": {
          // "play the lagoon backdrop": a Backdrop Lab look as the live wallpaper. Old scene ids
          // (from before 0.6) play the look that replaced them.
          const id = presetIdFor(String(args.scene ?? ""));
          const preset = id ? presetById(id) : undefined;
          if (!preset) {
            notify("Wallpaper", "Lens doesn't have a backdrop by that name. Open Backdrop Lab to see them all.");
            return;
          }
          setLiveWallpaper(preset.state, { preset: preset.id, followTheme: false })
            .then(() => notify("Wallpaper", `${preset.name} is on your desktop.`))
            .catch(() => notify("Wallpaper", "That backdrop could not be shown."));
          return;
        }
        case "set_calm_mode": {
          // Calm: the live wallpaper rests as a still picture (the wallpaper host's calm setting).
          wallpapersApi
            .host()
            .then((prev) => {
              const calm = typeof args.enabled === "boolean" ? args.enabled : !prev.calm;
              return wallpapersApi.setHost({ ...prev, calm }).then(() => notify("Wallpaper", calm ? "Calm: your wallpaper is resting." : "Your wallpaper is moving again."));
            })
            .catch(() => notify("Wallpaper", "Calm mode could not change."));
          return;
        }
        case "next_wallpaper":
          // "Lens, next wallpaper": the Wallpaper Switcher steps through your library.
          runWallpaperAction("next").then((line) => notify("Wallpaper", line));
          return;
        case "show_desktop":
          invoke("test_corner_action_cmd", { action: "show-desktop" }).catch(() => {});
          return;
        case "note_saved":
          notify("Note saved", typeof args.path === "string" ? args.path : "");
          return;
      }
    });
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      un.then((f) => f());
    };
  }, []);

  return null;
}
