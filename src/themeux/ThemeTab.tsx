import React, { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronDown, Check, RotateCcw, Pipette } from "lucide-react";
import type { LensConfig, WindowsThemeInfo } from "../types/lens";
import {
  CONTROL_STYLES,
  FOLDER_THEMES,
  FRAME_STYLES,
  allPacks,
  applyThemePack,
  packById,
  type ThemePack,
} from "../themes/packs";
import { applyFeaturedLook, featuredPacks, isFeatured } from "../themes/featured";
import { chooseTheme } from "../themes/choiceUndo";
import { matchLookPointer } from "../themes/featuredPointer";
import { readSchedule } from "../themes/schedule";
import { SHAPE_STYLES, normalizeShapeStyle } from "../themes/shapes/shapes";
import { BORDER_LABEL, BUTTON_STYLE_LABEL, GROUPS, SHAPE_LABEL, TILE_LABEL, TILE_SHAPE_LABEL, summary as rowSummary, type RowId, type WallpaperFacts } from "./customise";
import { presetById } from "../studio/backdrop/engine/presets";
import { ColorWheel } from "../components/ColorWheel";
import { ThemeGallery, PackCard } from "../components/ThemeGallery";
import { ThemeScheduleCard } from "../components/ThemeScheduleCard";
import { WallpaperCard } from "../components/WallpaperCard";
import { SwitcherCard } from "../wallpapers/SwitcherCard";
import { AmbientPreview, packPalette } from "../playground/ambient/controls";
import { SavedThemesCard } from "../components/SavedThemesCard";
import { ThemeSharingCard } from "../plugins/ThemeSharingCard";
import { AccessibilityCard } from "../components/AccessibilityCard";
import { CursorSuiteCard } from "../components/CursorSuiteCard";
import { DockScenePreview, dockStyleLabel, dockStyleOf, dockAlignmentOf, normalizeDockStyle } from "../dock/styles";
import type { WallpaperState } from "../surfaces/wallpaperTypes";
import { quiet } from "../ui/oops";
import { Segmented } from "../ui/Segmented";
import { ACCENT_CHROMA_MIN, ACCENT_STRENGTHS, chroma, normalizeAccentStrength, paintedSurfaces } from "../themes/accentTokens";
import { textTokensFor, TEXT_TOKENS } from "../themes/contrastAudit";
import { AccentStrengthPreview } from "./AccentStrengthPreview";
import { DockFinishPicker } from "../dock/DockFinishPicker";
import { DOCK_EDGES, DOCK_FINISHES } from "../dock/finishes";
import { FILE_ICON_CHOICES, normalizeFileIcons } from "../icons/fileIcons";
import { FONT_NAMES, FONT_STACKS } from "../themes/looks/look";

interface Props {
  config: LensConfig;
  winTheme: WindowsThemeInfo;
  updateConfig: (next: LensConfig) => void;
  /** Applies a pack (parent keeps any side state such as the folder-theme picker in sync). */
  onApplyPack: (next: LensConfig) => void;
  onOpenTab: (tab: "dock" | "folders") => void;
  /** Leave out the Current theme card (Simple mode shows it above the page already). */
  hideHero?: boolean;
}

/* ---------- small shared pieces ---------- */

/** Label on the left, slider in the middle, right-aligned tabular value on the right. */
export const ValueSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  hint?: string;
}> = ({ label, value, min, max, step = 1, unit = "", onChange, hint }) => {
  const id = `tux-${label.replace(/\W+/g, "-").toLowerCase()}`;
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="tux-slider">
      <label htmlFor={id} className="tux-slider-label">
        {label}
        {hint && <span className="tux-slider-hint">{hint}</span>}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--tux-fill": `${pct}%` } as React.CSSProperties}
      />
      <output htmlFor={id} className="tux-value">
        {value}
        {unit}
      </output>
    </div>
  );
};

function Chips<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string; swatch?: React.ReactNode }[];
  onChange: (id: T) => void;
}) {
  return (
    <div className="tux-field">
      <div className="tux-field-label">{label}</div>
      <div className="cc-chip-grid" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button data-weight="light"
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            className={`cc-chip tux-chip ${value === o.id ? "active" : ""}`}
            onClick={() => onChange(o.id)}
          >
            {o.swatch}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Collapsible "Customise" section: header shows a one-line summary while closed. */
const Section: React.FC<{
  id: string;
  title: string;
  /** What the row affects, always shown (docs/plans/customise-0.6.md). */
  description?: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ id, title, description, summary, open, onToggle, children }) => (
  <div className={`tux-section ${open ? "open" : ""}`}>
    <button data-weight="medium"
      type="button"
      className="tux-section-head"
      data-cc-section={id}
      aria-expanded={open}
      aria-controls={`tux-sec-${id}`}
      onClick={onToggle}
    >
      <span className="tux-section-text">
        <span className="tux-section-title">{title}</span>
        {description && <span className="tux-section-desc">{description}</span>}
      </span>
      <span className="tux-section-summary">{summary}</span>
      <ChevronDown size={15} className="tux-chevron" aria-hidden />
    </button>
    {open && (
      <div className="tux-section-body" id={`tux-sec-${id}`}>
        {children}
      </div>
    )}
  </div>
);

/* ---------- labels ---------- */

const ICON_THEME_LABEL = TILE_LABEL;
const ICON_SHAPE_LABEL = TILE_SHAPE_LABEL;
const CONTROL_LABEL = BUTTON_STYLE_LABEL;
const FONTS = [
  { id: "rounded-arial", label: "Rounded Arial", font: '"Arial Rounded MT Bold", "Arial Rounded", sans-serif' },
  { id: "inter-sans", label: "Modern Sans", font: '"Segoe UI Variable Display", "Inter", system-ui, sans-serif' },
  { id: "tech-mono", label: "Tech Mono", font: '"Cascadia Code", Consolas, monospace' },
  { id: "editorial-serif", label: "Serif", font: "Georgia, Cambria, serif" },
  // Faces the looks use (src/themes/looks/look.ts); any theme can take them.
  ...(["pixel", "classic-ui", "tahoma", "lucida", "trebuchet"] as const).map((id) => ({ id, label: FONT_NAMES[id], font: FONT_STACKS[id] })),
];
const SIZES = [
  { id: "compact", label: "Compact", iconSize: 34, barH: 30, scale: 94 },
  { id: "standard", label: "Standard", iconSize: 40, barH: 34, scale: 100 },
  { id: "spacious", label: "Spacious", iconSize: 46, barH: 38, scale: 106 },
  { id: "large", label: "Large", iconSize: 52, barH: 42, scale: 112 },
];
const ACCENTS_DARK = ["#FAFAFA", "#60A5FA", "#818CF8", "#C084FC", "#F472B6", "#F87171", "#FB923C", "#FBBF24", "#34D399", "#22D3EE"];
const ACCENTS_LIGHT = ["#18181B", "#2563EB", "#4F46E5", "#9333EA", "#DB2777", "#DC2626", "#C2410C", "#B45309", "#047857", "#0E7490"];

const TRAFFIC: Record<string, [string, string, string]> = {
  "traffic-classic": ["#28c840", "#febc2e", "#ff5f57"],
  "traffic-muted": ["#3ec969", "#f0be4a", "#f06761"],
  "minimal-dots": ["#34d399", "#fbbf24", "#fb7185"],
  "accent-pills": ["#22c55e", "#eab308", "#ef4444"],
};

function isLightHex(hex: string): boolean {
  const c = hex.replace("#", "");
  if (c.length !== 6) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 160;
}

/* ---------- hero preview ---------- */

const HeroPreview: React.FC<{ config: LensConfig; accent: string; pack?: ThemePack }> = ({ config, accent, pack }) => {
  const wc = config.windowControls;
  const frame = wc.frameStyle ?? "obsidian-hairline";
  const radius = Math.round((config.theme.borderRadius ?? 8) * 0.7);
  const opacity = Math.round((config.theme.glassOpacity ?? 0.96) * 100);
  let dots = TRAFFIC[wc.style] ?? TRAFFIC["traffic-classic"];
  if (wc.order === "red-yellow-green") dots = [dots[2], dots[1], dots[0]];
  else if (wc.order !== "green-yellow-red") dots = [dots[1], dots[0], dots[2]]; // yellow · green · red (default)
  const pill = wc.style === "accent-pills";
  const border =
    frame === "none"
      ? "1px solid transparent"
      : frame === "obsidian-hairline" || accent.toUpperCase() === "#FAFAFA"
        ? "1px solid rgb(var(--lens-ink) / 0.18)"
        : `1px solid ${accent}`;
  return (
    <div className="tux-hero-preview" aria-hidden>
      {pack && (
        <AmbientPreview
          packId={pack.id}
          palette={packPalette(pack, accent)}
          style={{ borderRadius: 8, overflow: "hidden" }}
        />
      )}
      <DockScenePreview styleId={dockStyleOf(config)} accent={accent} alignment={dockAlignmentOf(config)} height={136} showWindow={false} />
      <div
        className="tux-hero-window"
        style={{
          borderRadius: radius,
          border,
          background: `color-mix(in srgb, var(--lens-pack-elevated, #18181b) ${opacity}%, transparent)`,
          boxShadow: frame === "neon" ? `0 0 10px ${accent}88` : "0 6px 16px rgb(0 0 0 / 0.3)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ width: 44, height: 4, borderRadius: 2, background: "rgb(var(--lens-ink) / 0.5)" }} />
          {wc.enabled ? (
            <span style={{ display: "flex", gap: 3 }}>
              {dots.map((c, i) => (
                <span key={i} style={{ width: pill ? 10 : 6, height: pill ? 5 : 6, borderRadius: 3, background: c }} />
              ))}
            </span>
          ) : (
            <span style={{ fontSize: 8, letterSpacing: "0.1em", color: "var(--lens-fg-secondary)" }}>— ❐ ×</span>
          )}
        </div>
        <span style={{ width: "70%", height: 4, borderRadius: 2, background: "var(--lens-fg)", opacity: 0.85 }} />
        <span style={{ width: "48%", height: 4, borderRadius: 2, background: "rgb(var(--lens-ink) / 0.3)" }} />
        <span style={{ display: "flex", gap: 4, marginTop: 2 }}>
          <span style={{ width: 28, height: 8, borderRadius: Math.min(4, radius), background: accent }} />
          <span style={{ width: 22, height: 8, borderRadius: Math.min(4, radius), border: "1px solid rgb(var(--lens-ink) / 0.25)" }} />
        </span>
      </div>
    </div>
  );
};

/* ---------- current theme ---------- */

/**
 * A look was drawn with a Dock style and a Backdrop Lab wallpaper. A theme never changes either by
 * itself (Dock & Bar and the wallpaper are the user's), so the hero offers each as one explicit,
 * undoable click.
 */
const LookFinishRow: React.FC<{ config: LensConfig; pack: NonNullable<ReturnType<typeof packById>>; updateConfig: (next: LensConfig) => void }> = ({ config, pack, updateConfig }) => {
  const [status, setStatus] = useState<string | null>(null);
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const wallId = pack.look?.wallpaper;
  const wall = wallId ? presetById(wallId) : undefined;
  const dock = pack.dockStyle ? normalizeDockStyle(pack.dockStyle) : null;
  const dockIsSet = !dock || dockStyleOf(config) === dock;
  const finish = pack.look?.dock?.finish;
  const edge = pack.look?.dock?.edge;
  const finishIsSet = (!finish || config.dock.finish === finish) && (!edge || config.dock.edge === edge);
  const finishName = finish ? DOCK_FINISHES.find((f) => f.id === finish)?.label ?? finish : DOCK_EDGES.find((e) => e.id === edge)?.label ?? edge;
  if (!wall && dockIsSet && finishIsSet) return null;
  const useFinish = () => {
    const prev = config;
    updateConfig({ ...config, dock: { ...config.dock, ...(finish ? { finish } : {}), ...(edge ? { edge } : {}) } });
    setStatus(`Dock finish set to ${finishName}.`);
    setUndo(() => () => updateConfig(prev));
  };
  const useDock = () => {
    if (!dock) return;
    const prev = config;
    updateConfig({ ...config, dock: { ...config.dock, style: dock } });
    setStatus(`Dock set to ${dockStyleLabel(dock)}.`);
    setUndo(() => () => updateConfig(prev));
  };
  const useWallpaper = async () => {
    if (!wall) return;
    try {
      const { setLiveWallpaper, restoreWallpaper } = await import("../studio/backdrop/apply");
      const prev = await setLiveWallpaper(wall.state, { preset: wall.id });
      setStatus(`Wallpaper set to ${wall.name}.`);
      setUndo(() => () => void restoreWallpaper(prev).catch(quiet));
    } catch (e) {
      setStatus(`The wallpaper could not be changed (${String(e)}).`);
      setUndo(null);
    }
  };
  return (
    <div className="tux-look-finish" role="group" aria-label={`Finish the ${pack.label} look`}>
      <span className="tux-help">{pack.label} was drawn with</span>
      {wall && (
        <button data-weight="medium" type="button" className="cc-btn-ghost tux-small-btn" onClick={useWallpaper}>
          {wall.name} wallpaper
        </button>
      )}
      {!dockIsSet && dock && (
        <button data-weight="medium" type="button" className="cc-btn-ghost tux-small-btn" onClick={useDock}>
          {dockStyleLabel(dock)} dock
        </button>
      )}
      {!finishIsSet && (
        <button data-weight="medium" type="button" className="cc-btn-ghost tux-small-btn" onClick={useFinish}>
          {finishName} finish
        </button>
      )}
      {status && (
        <span className="tux-help" role="status">
          {status}
          {undo && (
            <button data-weight="medium" type="button" className="cc-btn-ghost tux-small-btn" onClick={() => { undo(); setUndo(null); setStatus(null); }}>
              <RotateCcw size={12} /> Undo
            </button>
          )}
        </span>
      )}
    </div>
  );
};

/**
 * The Current theme card: preview, Dark / Light / Auto, accent colour and strength, glass and
 * roundness. The first thing on the Appearance page, and shown above Simple mode's cards too.
 */
export const CurrentThemeHero: React.FC<{
  config: LensConfig;
  winTheme: WindowsThemeInfo;
  updateConfig: (next: LensConfig) => void;
  onApplyPack: (next: LensConfig) => void;
}> = ({ config, winTheme, updateConfig, onApplyPack }) => {
  const [wheelOpen, setWheelOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);
  const pack = packById(config.theme.preset);
  const light = pack?.scheme === "light";
  const accent = config.theme.accentMode === "custom" ? config.theme.customAccent : winTheme.accentHex;
  const accentStrength = normalizeAccentStrength(config.theme.accentStrength);
  // The same inputs applyThemeToDocument uses, for the per-strength samples.
  const accentScheme = pack?.scheme === "light" ? ("light" as const) : ("dark" as const);
  const accentText = pack ? textTokensFor(pack) : TEXT_TOKENS.dark;
  const accentInput = {
    accent,
    ...paintedSurfaces(pack?.base, accentScheme, accent, config.theme.accentTintStrength),
    scheme: accentScheme,
    fg: accentText.fg,
    secondary: accentText.secondary,
    highContrast: config.theme.contrast === "high",
  };
  const schedule = readSchedule(config);
  const appearance: Appearance = schedule.enabled ? "auto" : light ? "light" : "dark";

  // Close the accent popover on Escape or a click outside it.
  useEffect(() => {
    if (!wheelOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setWheelOpen(false);
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setWheelOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [wheelOpen]);

  const setTheme = (patch: Partial<LensConfig["theme"]>) => updateConfig({ ...config, theme: { ...config.theme, ...patch } });

  // Light / Dark / Auto: switch between the user's light and dark packs, remembering the one they leave.
  const setAppearance = (next: Appearance) => {
    const current = config.theme.preset;
    const isLightPack = (id: string) => packById(id)?.scheme === "light";
    const dayPack = isLightPack(current) ? current : isLightPack(schedule.dayPack) ? schedule.dayPack : "alabaster-daylight";
    const nightPack = !isLightPack(current) && packById(current) ? current : !isLightPack(schedule.nightPack) ? schedule.nightPack : "obsidian";
    const sched = { ...schedule, dayPack, nightPack, enabled: next === "auto" };
    onApplyPack(
      chooseTheme(config, (c) => {
        let out: LensConfig = { ...c, themeSchedule: sched };
        if (next === "light" && !isLightPack(current)) out = applyThemePack(out, dayPack);
        if (next === "dark" && isLightPack(current)) out = applyThemePack(out, nightPack);
        return out;
      }),
    );
  };

  const modified =
    !!pack &&
    ((pack.accentMode === "custom" && (config.theme.accentMode !== "custom" || config.theme.customAccent.toUpperCase() !== pack.accent.toUpperCase())) ||
      (pack.accentMode === "windows" && config.theme.accentMode !== "windows") ||
      config.theme.borderRadius !== pack.radius ||
      (config.iconStyle?.theme ?? "") !== pack.iconTheme ||
      (config.windowControls.frameStyle ?? "") !== pack.frameStyle);

  const swatches = light ? ACCENTS_LIGHT : ACCENTS_DARK;
  const accentIsSwatch = config.theme.accentMode === "custom" && swatches.includes(config.theme.customAccent.toUpperCase());

  return (
    <section className="cc-card tux-hero" aria-label="Current theme">
      <div className="tux-hero-top">
        <HeroPreview config={config} accent={accent} pack={pack} />
        <div className="tux-hero-info">
          <div className="tux-eyebrow">Current theme</div>
          <div className="tux-hero-name">
            {pack?.label ?? "Custom"}
            {modified && <span className="tux-badge muted">Edited</span>}
          </div>
          <div className="cc-desc tux-hero-desc">{pack?.description ?? "Your own mix of colours and styles."}</div>
          <div className="tux-hero-facts">
            <span>{light ? "Light" : "Dark"}</span>
            <span>{dockStyleLabel(dockStyleOf(config))} dock</span>
            <span>{ICON_THEME_LABEL[config.iconStyle?.theme ?? ""] ?? "Obsidian"} icons</span>
          </div>
          <div className="tux-appearance">
            <div className="tux-seg" role="radiogroup" aria-label="Appearance">
              {(["dark", "light", "auto"] as Appearance[]).map((a) => (
                <button data-weight="light" key={a} type="button" role="radio" aria-checked={appearance === a} className={appearance === a ? "active" : ""} onClick={() => setAppearance(a)}>
                  {a === "dark" ? "Dark" : a === "light" ? "Light" : "Auto"}
                </button>
              ))}
            </div>
            {appearance === "auto" && (
              <div className="tux-help">
                {packById(schedule.dayPack)?.label ?? "Light"} by day, {packById(schedule.nightPack)?.label ?? "Dark"} at night. Times are under Schedule.
              </div>
            )}
          </div>
          {pack?.tier === "Looks" && <LookFinishRow config={config} pack={pack} updateConfig={updateConfig} />}
          {modified && pack && (
            <button data-weight="medium" type="button" className="cc-btn-ghost tux-small-btn" onClick={() => onApplyPack(applyThemePack(config, pack.id))}>
              <RotateCcw size={12} /> Reset to {pack.label}
            </button>
          )}
        </div>
      </div>

      <div className="tux-hero-controls">
        <div className="tux-field">
          <div className="tux-field-label">Accent colour</div>
          <div className="tux-swatches" role="radiogroup" aria-label="Accent colour">
            <button data-weight="light"
              type="button"
              role="radio"
              aria-checked={config.theme.accentMode === "windows"}
              aria-label={`Windows accent ${winTheme.accentHex}`}
              className={`tux-swatch tux-swatch-win ${config.theme.accentMode === "windows" ? "active" : ""}`}
              style={{ background: winTheme.accentHex }}
              onClick={() => setTheme({ accentMode: "windows" })}
            >
              <span>Win</span>
            </button>
            {swatches.map((hex) => {
              const on = config.theme.accentMode === "custom" && config.theme.customAccent.toUpperCase() === hex;
              return (
                <button data-weight="light"
                  key={hex}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`Accent ${hex}`}
                  className={`tux-swatch ${on ? "active" : ""}`}
                  style={{ background: hex }}
                  onClick={() => setTheme({ accentMode: "custom", customAccent: hex })}
                >
                  {on && <Check size={12} strokeWidth={3} color={isLightHex(hex) ? "#18181B" : "#FFFFFF"} />}
                </button>
              );
            })}
            <div className="tux-pop-anchor" ref={popRef}>
              <button data-weight="light"
                type="button"
                aria-haspopup="dialog"
                aria-expanded={wheelOpen}
                aria-label="Custom accent colour"
                className={`tux-swatch tux-swatch-more ${!accentIsSwatch && config.theme.accentMode === "custom" ? "active" : ""}`}
                style={!accentIsSwatch && config.theme.accentMode === "custom" ? { background: config.theme.customAccent } : undefined}
                onClick={() => setWheelOpen((v) => !v)}
              >
                <Pipette size={12} />
              </button>
              {wheelOpen && (
                <div className="tux-popover" role="dialog" aria-label="Pick any accent colour">
                  <ColorWheel
                    value={accent}
                    windowsAccentHex={winTheme.accentHex}
                    accentMode={config.theme.accentMode}
                    onSelectColor={(hex) => setTheme({ accentMode: "custom", customAccent: hex })}
                    onSelectWindowsLive={() => setTheme({ accentMode: "windows" })}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* How much of the accent Lens's own controls show (src/themes/accentTokens.ts). Colours
            inside Lens only: nothing in Windows changes. */}
        <div className="tux-field" data-accent-strength>
          <div className="tux-field-label">Accent strength</div>
          <Segmented
            label="Accent strength"
            options={ACCENT_STRENGTHS.map(({ id, label }) => ({ id, label }))}
            value={accentStrength}
            onChange={(v) => setTheme({ accentStrength: v })}
          />
          <AccentStrengthPreview input={accentInput} value={accentStrength} />
          <div className="cc-desc tux-accent-note" aria-live="polite">
            {chroma(accent) < ACCENT_CHROMA_MIN
              ? "This accent is a grey, so there is no colour to show. Pick a colour and Lens uses it here."
              : `${ACCENT_STRENGTHS.find((x) => x.id === accentStrength)?.description} Always readable: Lens adjusts the shade for this theme.`}
          </div>
        </div>

        {/* Always drawn (disabled with Windows' own accent) so the page doesn't jump when a theme
            switches between a custom accent and Windows' one. */}
        <label className="tux-check">
          <input
            type="checkbox"
            disabled={config.theme.accentMode !== "custom"}
            checked={config.theme.accentMode === "custom" && !!config.theme.writeWindowsAccent}
            onChange={(e) => setTheme({ writeWindowsAccent: e.target.checked })}
          />
          <span>
            Also use this accent in Windows
            <span className="tux-help">
              {config.theme.accentMode === "custom"
                ? " Colours Windows' title bars, Start and taskbar too. Turn it off to put Windows' own accent back."
                : " Lens is using Windows' own accent now, so there is nothing to send. Pick a colour above to use this."}
            </span>
          </span>
        </label>

        <div className="tux-sliders">
          <ValueSlider label="Glass opacity" value={Math.round(config.theme.glassOpacity * 100)} min={40} max={100} unit="%" onChange={(v) => setTheme({ glassOpacity: v / 100 })} />
          <ValueSlider label="Roundness" value={config.theme.borderRadius} min={0} max={20} unit="px" onChange={(v) => setTheme({ borderRadius: v })} />
          <ValueSlider label="Glass blur" value={config.theme.blurPx} min={0} max={40} step={2} unit="px" onChange={(v) => setTheme({ blurPx: v })} />
          <ValueSlider
            label="Accent tint"
            hint="on surfaces"
            value={Math.round(config.theme.accentTintStrength * 100)}
            min={0}
            max={50}
            unit="%"
            onChange={(v) => setTheme({ accentTintStrength: v / 100 })}
          />
        </div>
      </div>
    </section>
  );
};

/* ---------- the tab ---------- */

type Appearance = "dark" | "light" | "auto";

export const ThemeTab: React.FC<Props> = ({ config, winTheme, updateConfig, onApplyPack, onOpenTab, hideHero = false }) => {
  const [browseAll, setBrowseAll] = useState(false);
  const [alsoFont, setAlsoFont] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [wallpaper, setWallpaper] = useState<WallpaperState | null>(null);

  const pack = packById(config.theme.preset);
  const light = pack?.scheme === "light";
  const accent = config.theme.accentMode === "custom" ? config.theme.customAccent : winTheme.accentHex;
  const schedule = readSchedule(config);
  const total = allPacks().length;
  const featured = featuredPacks();
  // The config before the last theme click, so one press puts everything back.
  const [undo, setUndo] = useState<LensConfig | null>(null);

  useEffect(() => {
    // Only the Wallpaper section's one-line summary reads this; it says "—" until a read works.
    invoke<WallpaperState>("get_wallpaper_state_cmd").then(setWallpaper).catch(quiet);
  }, [open.wallpaper]);

  // A featured look is applied whole (it defines its own Dock, font, glass and motion); any other
  // pack keeps the "Also change Dock style" choice.
  const apply = (packId: string) => {
    setUndo(config);
    // A theme changes colours and materials only; the Dock stays exactly as the person set it.
    // Coming back to the theme this run of choices started from restores it exactly (B-39).
    onApplyPack(chooseTheme(config, (c) => (isFeatured(packId) ? applyFeaturedLook(c, packId, { withFontAndShape: alsoFont }) : applyThemePack(c, packId, { withFontAndShape: alsoFont }))));
    if (isFeatured(packId)) void matchLookPointer(packId);
  };

  // One function for the life of the tab, so the memoised theme cards skip unrelated re-renders.
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const applyStable = useCallback((packId: string) => applyRef.current(packId), []);

  const setTheme = (patch: Partial<LensConfig["theme"]>) => updateConfig({ ...config, theme: { ...config.theme, ...patch } });

  const toggle = (id: string) => setOpen((o) => ({ ...o, [id]: !o[id] }));

  const wc = config.windowControls;
  const shapeStyle = normalizeShapeStyle(config.theme.shapeStyle);
  const ws = wallpaper?.settings;
  const wallpaperPreset = String((ws?.sceneOptions as Record<string, Record<string, unknown>> | undefined)?.backdrop?.preset ?? "");
  const wallpaperFacts: WallpaperFacts | null = wallpaper && ws
    ? { enabled: !!ws.enabled, scene: ws.scene ?? "", file: wallpaper.path ? wallpaper.path.split(/[\\/]/).pop() ?? null : null, preset: wallpaperPreset, presetName: presetById(wallpaperPreset)?.name ?? null }
    : null;

  const noFrameColours = !!winTheme.osFeatures && !winTheme.osFeatures.frameColors;

  const rowBody = (id: RowId): React.ReactNode => {
    switch (id) {
      case "frames":
        return (
          <>
            <div
              style={noFrameColours ? { opacity: 0.45, pointerEvents: "none" } : undefined}
              aria-disabled={noFrameColours || undefined}
            >
              <Chips
                label={noFrameColours ? "Border (needs Windows 11)" : "Border"}
                value={wc.frameStyle ?? "obsidian-hairline"}
                options={FRAME_STYLES.map((f) => ({ id: f.id, label: BORDER_LABEL[f.id] ?? f.label }))}
                onChange={(id) => updateConfig({ ...config, windowControls: { ...wc, frameStyle: id, frameBorderEnabled: id !== "none" } })}
              />
            </div>
            <Chips
              label="Button style"
              value={wc.style}
              options={CONTROL_STYLES.map((id) => ({
                id,
                label: CONTROL_LABEL[id] ?? id,
                swatch: (
                  <span className="tux-dots" aria-hidden>
                    {(TRAFFIC[id] ?? TRAFFIC["traffic-classic"]).map((c, i) => (
                      <span key={i} style={{ background: c, width: id === "accent-pills" ? 9 : 7, height: id === "minimal-dots" ? 5 : 7 }} />
                    ))}
                  </span>
                ),
              }))}
              onChange={(id) => updateConfig({ ...config, windowControls: { ...wc, style: id, enabled: true } })}
            />
            <Chips
              label="Button order"
              value={!wc.enabled ? "native" : wc.order === "red-yellow-green" ? "ryg" : wc.order === "green-yellow-red" ? "gyr" : "ygr"}
              options={[
                { id: "ygr", label: "Minimise, maximise, close" },
                { id: "gyr", label: "Maximise, minimise, close" },
                { id: "ryg", label: "Close first (Mac style)" },
                { id: "native", label: "Windows' own buttons" },
              ]}
              onChange={(id) =>
                updateConfig({
                  ...config,
                  windowControls:
                    id === "native" ? { ...wc, enabled: false } : { ...wc, enabled: true, order: id === "ryg" ? "red-yellow-green" : id === "gyr" ? "green-yellow-red" : "yellow-green-red" },
                })
              }
            />
                    </>
        );
      case "icons":
        return (
          <>
            <Chips
              label="Tile behind each icon"
              value={config.iconStyle?.theme ?? "obsidian-squircle"}
              options={Object.entries(ICON_THEME_LABEL).map(([id, label]) => ({ id, label }))}
              onChange={(id) => updateConfig({ ...config, iconStyle: { theme: id, shape: config.iconStyle?.shape ?? "squircle" } })}
            />
            <Chips
              label="Tile shape"
              value={config.iconStyle?.shape ?? "squircle"}
              options={Object.entries(ICON_SHAPE_LABEL).map(([id, label]) => ({
                id,
                label,
                swatch: (
                  <span
                    aria-hidden
                    className="tux-shape"
                    style={{ borderRadius: id === "circle" ? 99 : id === "rounded" ? 3 : 5, borderStyle: id === "borderless" ? "dashed" : "solid" }}
                  />
                ),
              }))}
              onChange={(id) => updateConfig({ ...config, iconStyle: { theme: config.iconStyle?.theme ?? "obsidian-squircle", shape: id } })}
            />
            <Chips
              label="File and folder icons"
              value={normalizeFileIcons(config.func.fileIcons)}
              options={FILE_ICON_CHOICES}
              onChange={(id) => updateConfig({ ...config, func: { ...config.func, fileIcons: normalizeFileIcons(id) } })}
            />
            <Chips
              label="Dock folder colour"
              value={config.folderStyle?.theme ?? "accent"}
              options={FOLDER_THEMES.map((f) => ({ id: f.id, label: f.label }))}
              onChange={(id) =>
                updateConfig({
                  ...config,
                  folderStyle: { ...(config.folderStyle ?? { theme: "accent", globalExplorerOverride: false }), theme: id },
                  dock: { ...config.dock, pinnedFolders: config.dock.pinnedFolders.map((f) => ({ ...f, theme: id })) },
                })
              }
            />
            <div className="tux-help">
              Folders in File Explorer are styled separately.{" "}
              <button data-weight="light" type="button" className="tux-link" onClick={() => onOpenTab("folders")}>
                Open Folder Icons
              </button>
            </div>
                    </>
        );
      case "shapes":
        return (
          <>
            <Chips
              label="Shape of Lens"
              value={shapeStyle}
              options={SHAPE_STYLES.map((st) => ({ id: st.id, label: SHAPE_LABEL[st.id] ?? st.label }))}
              onChange={(id) => setTheme({ shapeStyle: id })}
            />
            <div className="tux-help">Works with every theme: colours always come from the theme you picked above.</div>
                    </>
        );
      case "fonts":
        return (
          <>
            <Chips
              label="Font"
              value={config.theme.fontFamily ?? "rounded-arial"}
              options={FONTS.map((f) => ({ id: f.id, label: f.label, swatch: <span style={{ fontFamily: f.font, fontWeight: 700 }}>Aa</span> }))}
              onChange={(id) => setTheme({ fontFamily: id })}
            />
            <Chips
              label="Overall size"
              value={SIZES.find((s) => s.scale === (config.theme.uiScale ?? 100))?.id ?? ""}
              options={SIZES.map((s) => ({ id: s.id, label: `${s.label} ${s.scale}%` }))}
              onChange={(id) => {
                const s = SIZES.find((x) => x.id === id)!;
                updateConfig({ ...config, theme: { ...config.theme, uiScale: s.scale }, dock: { ...config.dock, iconSize: s.iconSize }, topBar: { ...config.topBar, height: s.barH } });
              }}
            />
            <div className="tux-help">Overall size also sets Dock icon size and Top Bar height. Fine-tune them in Dock &amp; Bar.</div>
            <ValueSlider label="Text and panel scale" value={config.theme.uiScale ?? 100} min={90} max={125} unit="%" onChange={(v) => setTheme({ uiScale: v })} />
                    </>
        );
      case "schedule":
        return (
          <>
            <ThemeScheduleCard config={config} onUpdateConfig={updateConfig} />
                    </>
        );
      case "wallpaper":
        return (
          <>
            <SwitcherCard />
            <WallpaperCard config={config} onUpdateConfig={updateConfig} />
                    </>
        );
      case "pointer":
        return (
          <>
            <CursorSuiteCard config={config} />
                    </>
        );
      case "saved":
        return (
          <>
            <SavedThemesCard config={config} onUpdateConfig={updateConfig} />
            <ThemeSharingCard config={config} onUpdateConfig={updateConfig} />
                    </>
        );
    }
  };

  return (
    <>
      {/* ===== a. Current theme: always the first thing on the page ===== */}
      {!hideHero && <CurrentThemeHero config={config} winTheme={winTheme} updateConfig={updateConfig} onApplyPack={onApplyPack} />}
      {/* ===== Dock finish: what the Dock is made of, right under the theme (Campton, 2026-12-01) ===== */}
      <section className="tux-block" aria-label="Dock finish" data-guide-id="appearance.dockFinish">
        <div className="tux-block-head">
          <div className="tux-h2">Dock finish</div>
          <button data-weight="medium" type="button" className="cc-btn-ghost tux-small-btn" onClick={() => onOpenTab("dock")}>
            More Dock options
          </button>
        </div>
        <div className="tux-help">What the Dock is made of, from clear glass to brushed metal, walnut, leather or concrete, and the rim around it. Works with any Dock style.</div>
        <DockFinishPicker config={config} updateConfig={updateConfig} />
      </section>
      {noFrameColours && (
        <div className="cc-card" role="note">
          <div className="cc-label">
            {winTheme.osFamily === "windows" ? "Running on Windows 10" : "Running outside Windows"}
          </div>
          <div className="cc-desc">
            {winTheme.osFamily === "windows"
              ? "Lens runs on Windows 10. App titlebars follow dark mode, but window frame colours, rounded corners and glass need Windows 11, so those options are switched off."
              : "The Lens interface runs here, but desktop integration (Dock windows, system controls, window styling) is Windows-only for now. Linux and macOS support are on the roadmap."}
          </div>
        </div>
      )}
      {/* ===== b. Choose a theme ===== */}
      <section className="tux-block" aria-label="Choose a theme">
        <div className="tux-block-head">
          <div className="tux-h2">Choose a theme</div>
          <button data-weight="medium" type="button" className="cc-btn-ghost tux-small-btn" data-browse-all aria-expanded={browseAll} onClick={() => setBrowseAll((v) => !v)}>
            {browseAll ? "Show featured" : `Browse all ${total}`}
          </button>
        </div>
        {browseAll ? (
          <ThemeGallery config={config} onApply={applyStable} windowsAccent={winTheme.accentHex} onClose={() => setBrowseAll(false)} />
        ) : (
          <div className="tux-rec-row">
            {featured.map((p) => (
              <PackCard
                key={p.id}
                pack={p}
                size="small"
                active={config.theme.preset === p.id}
                accent={p.accentMode === "windows" ? winTheme.accentHex : p.accent}
                onApply={applyStable}
              />
            ))}
          </div>
        )}
        {/* The undo row always holds its place, so applying a theme never pushes the page down. */}
        <div className={`tux-undo ${undo ? "" : "is-empty"}`} role="status" aria-hidden={!undo}>
          <span>Theme applied.</span>
          <button data-weight="medium"
            type="button"
            className="cc-btn-ghost tux-small-btn"
            data-undo-theme
            onClick={() => {
              if (undo) onApplyPack(undo);
              setUndo(null);
            }}
          >
            Undo
          </button>
        </div>
        <label className="tux-check">
          <input type="checkbox" checked={alsoFont} onChange={(e) => setAlsoFont(e.target.checked)} />
          <span>
            Also use the look's font and shape
            <span className="tux-help"> Themes change colours only. Your Dock ({dockStyleLabel(dockStyleOf(config))}) stays as it is; change it under Dock &amp; Bar.</span>
          </span>
        </label>
      </section>


      {/* ===== Accessibility: not a matter of taste, so always shown (docs/plans/customise-0.6.md) ===== */}
      <section className="tux-block" aria-label="Accessibility">
        <div className="tux-block-head">
          <div className="tux-h2">Accessibility</div>
        </div>
        <AccessibilityCard config={config} onUpdateConfig={updateConfig} />
      </section>

      {/* ===== c. Customise, grouped by what it changes ===== */}
      <section className="tux-block" aria-label="Customise">
        <div className="tux-block-head">
          <div className="tux-h2">Customise</div>
        </div>
        {GROUPS.map((g) => (
          <div key={g.title} className="tux-group">
            <div className="tux-group-title">{g.title}</div>
            <div className="tux-sections">
              {g.rows.map((r) => (
                <Section key={r.id} id={r.id} title={r.title} description={r.description} summary={rowSummary(r.id, config, wallpaperFacts)} open={!!open[r.id]} onToggle={() => toggle(r.id)}>
                  {rowBody(r.id)}
                </Section>
              ))}
            </div>
          </div>
        ))}
      </section>
    </>
  );
};
