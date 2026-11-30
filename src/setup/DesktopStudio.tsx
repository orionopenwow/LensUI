// "Make your desktop" (docs/SETUP.md): one setup page where you build your Dock and desktop and
// watch it change on a live preview of your own screen. Six small steps, each one sentence of help:
// Dock style · Finish and edge · Where it sits (edge and displays) · Wallpaper · Top Bar · Widgets.
// Everything is a draft (SetupChoices); Finish on the last setup page writes it.
import { quiet } from "../ui/oops";
import React, { useEffect, useMemo, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import {
  ArrowRight, Check, Image as ImageIcon, LayoutGrid, Monitor, MonitorSmartphone, PanelBottom, PanelTop, Search, Sparkles, Wand2,
  type LucideIcon,
} from "lucide-react";
import type { LensConfig } from "../types/lens";
import { DOCK_STYLES, dockStyleOf, DockStylePreview } from "../dock/styles";
import { DockFinishPicker } from "../dock/DockFinishPicker";
import { DOCK_EDGES, dockEdgeClasses, dockEdgeOf, dockFinishClasses, dockFinishLabel, dockFinishOf } from "../dock/finishes";
import { PlaygroundView } from "../playground/PlaygroundView";
import type { SceneOptions } from "../playground/types";
import { LensCloud } from "../presence/LensCloud";
import { BACKDROP_SCENE, WALLPAPER_CHOICES, type SetupChoices } from "./flow";
import { DOCK_ICONS, warmThumb } from "./Tour";
import "../dock/finishes.css";
import "../dock/DockFinishPreview.css";
import "./desktopStudio.css";

export type StudioStep = "dock" | "finish" | "place" | "wallpaper" | "topbar" | "widgets";

export const STUDIO_STEPS: readonly { id: StudioStep; label: string; Icon: LucideIcon; help: string }[] = [
  { id: "dock", label: "Dock", Icon: PanelBottom, help: "Where your apps live. Every style keeps your pinned apps, and you can change it any time in Settings › Dock & Bar." },
  { id: "finish", label: "Finish", Icon: Wand2, help: "What the Dock is made of, and its edge. Your app icons always stay in full colour." },
  { id: "place", label: "Position", Icon: MonitorSmartphone, help: "Which side of the screen, and what happens on a second display." },
  { id: "wallpaper", label: "Wallpaper", Icon: ImageIcon, help: "A Backdrop Lab look moving behind your icons. It pauses for games and on battery, and your Windows wallpaper is never changed." },
  { id: "topbar", label: "Top Bar", Icon: PanelTop, help: "Search, Lens Magic, Quick Settings and the clock along the top of the screen." },
  { id: "widgets", label: "Widgets", Icon: LayoutGrid, help: "A clock, today's list, notes and what's playing, on your desktop under your windows." },
];

/** The Dock styles offered here; the rest are one click away in Settings › Dock & Bar. */
export const STUDIO_DOCKS = ["floating", "slim", "taskbar", "split", "unified", "islands"];

const EDGES = [
  { id: "bottom", label: "Bottom" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
  { id: "top", label: "Top" },
] as const;

/** The scene a wallpaper choice plays in: Backdrop Lab with that look (preset). */
const sceneFor = (id: string): { sceneId: string; options?: SceneOptions } => ({ sceneId: BACKDROP_SCENE, options: { preset: id } as SceneOptions });

interface Props {
  /** The config as it will be after Finish (base + every choice so far). */
  preview: LensConfig;
  /** The config setup opened with. */
  base: LensConfig;
  choices: SetupChoices;
  setChoices: React.Dispatch<React.SetStateAction<SetupChoices>>;
  widgetsOn: boolean;
  onWidgets: (on: boolean) => void;
}

/** One-line summaries of each step's current value, for the step list. */
export function stepValue(step: StudioStep, preview: LensConfig, choices: SetupChoices, widgetsOn: boolean): string {
  switch (step) {
    case "dock":
      return DOCK_STYLES.find((d) => d.id === dockStyleOf(preview))?.label ?? "Floating";
    case "finish": {
      const edge = dockEdgeOf(preview);
      return `${dockFinishLabel(dockFinishOf(preview))}${edge !== "none" ? ` · ${DOCK_EDGES.find((e) => e.id === edge)?.label ?? edge}` : ""}`;
    }
    case "place": {
      const pos = preview.dock.position || "bottom";
      const every = ((preview.func as { targetMonitor?: string }).targetMonitor ?? "cursor") !== "primary";
      return `${pos[0].toUpperCase()}${pos.slice(1)} · ${every ? "every display" : "main display"}`;
    }
    case "wallpaper":
      return choices.wallpaper ? WALLPAPER_CHOICES.find((w) => w.id === choices.wallpaper)?.label ?? choices.wallpaper : "Your own";
    case "topbar":
      return preview.topBar.enabled === false ? "Off" : preview.topBar.floating ? "Floating" : "Full width";
    case "widgets":
      return widgetsOn ? "On" : "Off";
  }
}

export const DesktopStudio: React.FC<Props> = ({ preview, base, choices, setChoices, widgetsOn, onWidgets }) => {
  const [step, setStep] = useState<StudioStep>("dock");
  const at = STUDIO_STEPS.findIndex((s) => s.id === step);
  const info = STUDIO_STEPS[at];
  const nextStep = STUDIO_STEPS[at + 1];
  const tb = preview.topBar;
  const setTopBar = (part: NonNullable<SetupChoices["topBar"]>) =>
    setChoices((c) => {
      const merged = { ...c.topBar, ...part };
      // Only keep what differs from how it was.
      const clean = Object.fromEntries(Object.entries(merged).filter(([k, v]) => v !== (base.topBar as unknown as Record<string, unknown>)[k]));
      return { ...c, topBar: Object.keys(clean).length ? clean : undefined };
    });
  const monitor = ((preview.func as { targetMonitor?: string }).targetMonitor ?? "cursor") === "primary" ? "primary" : "cursor";
  const baseMonitor = ((base.func as { targetMonitor?: string }).targetMonitor ?? "cursor") === "primary" ? "primary" : "cursor";

  return (
    <div className="dsk">
      <div className="dsk-panel">
        <ol className="dsk-steps" aria-label="Make your desktop">
          {STUDIO_STEPS.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                data-weight="light"
                className={`dsk-step ${s.id === step ? "is-on" : ""} ${i < at ? "is-done" : ""}`}
                aria-current={s.id === step ? "step" : undefined}
                onClick={() => setStep(s.id)}
                data-studio-step={s.id}
              >
                <span className="dsk-step-icon" aria-hidden>
                  {i < at ? <Check size={14} strokeWidth={3} /> : <s.Icon size={15} strokeWidth={2.3} />}
                </span>
                <span className="dsk-step-text">
                  <span className="dsk-step-label">{s.label}</span>
                  <span className="dsk-step-value">{stepValue(s.id, preview, choices, widgetsOn)}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>

        <div className="dsk-options" key={step}>
          <p className="dsk-help">
            <Sparkles size={14} strokeWidth={2.4} aria-hidden /> {info.help}
          </p>

          {step === "dock" && (
            <div className="dsk-styles" role="radiogroup" aria-label="Dock style">
              {DOCK_STYLES.filter((d) => STUDIO_DOCKS.includes(d.id)).map((d) => {
                const on = dockStyleOf(preview) === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-weight="medium"
                    className={`dsk-card ${on ? "is-on" : ""}`}
                    onClick={() => setChoices((c) => ({ ...c, dockStyle: d.id === dockStyleOf(base) ? undefined : d.id }))}
                  >
                    <DockStylePreview style={d.id} selected={on} />
                    <span className="dsk-card-name">{d.label}</span>
                    <span className="dsk-card-desc">{d.description}</span>
                  </button>
                );
              })}
            </div>
          )}

          {step === "finish" && (
            <div className="dsk-finish">
              <DockFinishPicker
                config={preview}
                updateConfig={(next) =>
                  setChoices((c) => {
                    const finish = dockFinishOf(next);
                    const rim = dockEdgeOf(next);
                    return {
                      ...c,
                      dockFinish: finish === dockFinishOf(base) ? undefined : finish,
                      dockRim: rim === dockEdgeOf(base) ? undefined : rim,
                    };
                  })
                }
              />
            </div>
          )}

          {step === "place" && (
            <div className="dsk-place">
              <div className="dsk-field-label">Side of the screen</div>
              <div className="dsk-seg" role="radiogroup" aria-label="Dock position">
                {EDGES.map((e) => {
                  const on = (preview.dock.position || "bottom") === e.id;
                  return (
                    <button
                      key={e.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      data-weight="light"
                      className={`dsk-seg-btn ${on ? "is-on" : ""}`}
                      onClick={() => setChoices((c) => ({ ...c, dockEdge: e.id === (base.dock.position || "bottom") ? undefined : e.id }))}
                    >
                      {e.label}
                    </button>
                  );
                })}
              </div>
              <div className="dsk-field-label">With more than one display</div>
              <div className="dsk-monitors" role="radiogroup" aria-label="Displays">
                {(
                  [
                    { id: "cursor", label: "Every display", desc: "Push the pointer to the edge of any display and the Dock and Top Bar come to it." },
                    { id: "primary", label: "Main display only", desc: "They stay on your main display. Others are left as they are." },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={monitor === m.id}
                    data-weight="medium"
                    className={`dsk-mon ${monitor === m.id ? "is-on" : ""}`}
                    onClick={() => setChoices((c) => ({ ...c, monitor: m.id === baseMonitor ? undefined : m.id }))}
                  >
                    <span className={`dsk-mon-art is-${m.id}`} aria-hidden>
                      <span className="dsk-mon-screen">
                        <i />
                      </span>
                      <span className="dsk-mon-screen is-second">
                        <i />
                      </span>
                    </span>
                    <span className="dsk-card-name">{m.label}</span>
                    <span className="dsk-card-desc">{m.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === "wallpaper" && (
            <div className="dsk-walls" role="radiogroup" aria-label="Wallpaper">
              <button
                type="button"
                role="radio"
                aria-checked={!choices.wallpaper}
                data-weight="medium"
                className={`dsk-wall ${!choices.wallpaper ? "is-on" : ""}`}
                onClick={() => setChoices((c) => ({ ...c, wallpaper: undefined }))}
              >
                <span className="dsk-wall-keep" aria-hidden>
                  <ImageIcon size={18} />
                </span>
                <span className="dsk-wall-name">Keep mine</span>
              </button>
              {WALLPAPER_CHOICES.map((w) => {
                const sc = sceneFor(w.id);
                return (
                  <button
                    key={w.id}
                    type="button"
                    role="radio"
                    aria-checked={choices.wallpaper === w.id}
                    aria-label={`${w.label}. ${w.blurb}`}
                    data-weight="medium"
                    className={`dsk-wall ${choices.wallpaper === w.id ? "is-on" : ""}`}
                    onClick={() => setChoices((c) => ({ ...c, wallpaper: w.id }))}
                  >
                    <PlaygroundView sceneId={sc.sceneId} options={sc.options} preview still dprCap={1} seed={7} className="dsk-wall-mini" onRunner={warmThumb} />
                    <span className="dsk-wall-name">{w.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {step === "topbar" && (
            <div className="dsk-switches">
              <StudioSwitch label="Show the Top Bar" desc="Search, Lens Magic, Quick Settings and the clock." on={tb.enabled !== false} onChange={(on) => setTopBar({ enabled: on })} />
              <div className={`dsk-sub ${tb.enabled === false ? "is-off" : ""}`}>
                <div className="dsk-field-label">Style</div>
                <div className="dsk-seg" role="radiogroup" aria-label="Top Bar style">
                  {[
                    { v: false, label: "Full width" },
                    { v: true, label: "Floating" },
                  ].map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      role="radio"
                      aria-checked={!!tb.floating === o.v}
                      data-weight="light"
                      className={`dsk-seg-btn ${!!tb.floating === o.v ? "is-on" : ""}`}
                      onClick={() => setTopBar({ floating: o.v })}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <div className="dsk-field-label">When a window is in the way</div>
                <div className="dsk-seg" role="radiogroup" aria-label="Top Bar hiding">
                  {[
                    { v: "never", label: "Always show" },
                    { v: "overlap", label: "Hide under windows" },
                    { v: "always", label: "Hide until I reach it" },
                  ].map((o) => (
                    <button
                      key={o.v}
                      type="button"
                      role="radio"
                      aria-checked={(tb.autoHide || "overlap") === o.v}
                      data-weight="light"
                      className={`dsk-seg-btn ${(tb.autoHide || "overlap") === o.v ? "is-on" : ""}`}
                      onClick={() => setTopBar({ autoHide: o.v })}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <StudioSwitch label="Music controls" desc="Play, pause and skip from the bar while something plays." on={tb.showMediaControls ?? true} onChange={(on) => setTopBar({ showMediaControls: on })} />
              </div>
            </div>
          )}

          {step === "widgets" && (
            <div className="dsk-switches">
              <StudioSwitch label="Put widgets on my desktop" desc="Drag one to move it; right-click to resize, edit or remove it. Type /widgets in Command to add more." on={widgetsOn} onChange={onWidgets} />
            </div>
          )}

          {nextStep && (
            <button type="button" data-weight="medium" className="dsk-next" onClick={() => setStep(nextStep.id)} data-studio-next>
              Next: {nextStep.label} <ArrowRight size={14} strokeWidth={2.6} aria-hidden />
            </button>
          )}
        </div>
      </div>

      <DesktopPreview preview={preview} wallpaper={choices.wallpaper} widgetsOn={widgetsOn} focus={step} />
    </div>
  );
};

const StudioSwitch: React.FC<{ label: string; desc: string; on: boolean; onChange: (on: boolean) => void }> = ({ label, desc, on, onChange }) => (
  <div className="dsk-switch">
    <div className="dsk-switch-text">
      <div className="dsk-card-name">{label}</div>
      <div className="dsk-card-desc">{desc}</div>
    </div>
    <button type="button" role="switch" aria-checked={on} aria-label={label} data-weight="light" className={`cc-toggle ${on ? "on" : ""}`} onClick={() => onChange(!on)} />
  </div>
);

/** The person's own Windows wallpaper (read on this PC only), when there is one. */
function useOwnWallpaper(): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    invoke<string | null>("snapshot_windows_wallpaper_cmd")
      .then((p) => alive && p && setSrc(convertFileSrc(p)))
      .catch(quiet); // no snapshot: the preview keeps its plain backdrop
    return () => {
      alive = false;
    };
  }, []);
  return src;
}

/** A live miniature of the desktop as it will look: wallpaper, Top Bar, widgets, a window, the Dock. */
export const DesktopPreview: React.FC<{ preview: LensConfig; wallpaper?: string; widgetsOn: boolean; focus?: StudioStep }> = ({ preview, wallpaper, widgetsOn, focus }) => {
  const own = useOwnWallpaper();
  const style = dockStyleOf(preview);
  const pos = preview.dock.position || "bottom";
  const vertical = pos === "left" || pos === "right";
  const tb = preview.topBar;
  const barOn = tb.enabled !== false;
  const icons = useMemo(() => DOCK_ICONS.slice(0, style === "slim" ? 7 : 6), [style]);
  const sc = wallpaper ? sceneFor(wallpaper) : null;
  const wide = style === "taskbar" || style === "unified";
  return (
    <div className={`dsk-preview is-focus-${focus ?? "none"}`} aria-label="Preview of your desktop" role="img">
      <div className="dsk-screen">
        {sc ? (
          <PlaygroundView key={wallpaper} sceneId={sc.sceneId} options={sc.options} preview fps={30} dprCap={1} seed={7} className="dsk-wallpaper" />
        ) : own ? (
          <img className="dsk-wallpaper" src={own} alt="" />
        ) : (
          <span className="dsk-wallpaper dsk-wallpaper-plain" />
        )}

        {barOn && (
          <div className={`dsk-bar ${tb.floating ? "is-floating" : ""} ${tb.autoHide === "always" ? "is-hidden" : ""}`}>
            <LayoutGrid size={11} strokeWidth={2.6} />
            <span className="dsk-bar-pill">Desktops</span>
            {(tb.showMediaControls ?? true) && <span className="dsk-bar-pill dsk-bar-music">♪ Now playing</span>}
            <span className="dsk-bar-gap" />
            <span className="dsk-bar-orb">
              <LensCloud />
            </span>
            <Search size={11} strokeWidth={2.6} />
            <Monitor size={11} strokeWidth={2.6} />
            <span className="dsk-bar-clock">9:41</span>
          </div>
        )}

        {widgetsOn && (
          <div className="dsk-widgets">
            <span className="dsk-widget dsk-widget-clock">
              <b>9:41</b>
              <small>Monday</small>
            </span>
            <span className="dsk-widget">
              <b>Today</b>
              <small>Call the bank</small>
              <small>Lunch with Sam</small>
            </span>
          </div>
        )}

        <span className={`dsk-window dock-at-${pos}`} aria-hidden>
          <i />
          <i />
          <i />
        </span>

        <div className={`dsk-dock-wrap at-${pos} ${vertical ? "is-vertical" : ""} ${wide ? "is-wide" : ""} style-${style}`}>
          <div className={`dsk-dock ${dockFinishClasses(dockFinishOf(preview))} ${dockEdgeClasses(dockEdgeOf(preview))}`} data-dock-finish={dockFinishOf(preview)}>
            <div className="dfp-plate">
              {icons.map((ic, i) =>
                style === "split" && i === 3 ? (
                  <React.Fragment key={ic.id}>
                    <span className="dsk-split-gap" />
                    <span className="dfp-tile">
                      <img src={ic.src} alt="" />
                    </span>
                  </React.Fragment>
                ) : (
                  <span key={ic.id} className="dfp-tile">
                    <img src={ic.src} alt="" />
                  </span>
                ),
              )}
              <span className="dfp-divider" />
              <span className="dfp-tile dfp-tool">
                <Search size={12} strokeWidth={2.6} />
              </span>
            </div>
          </div>
        </div>
      </div>
      <div className="dsk-caption">
        <span className="dsk-caption-dot" /> Live preview. Nothing changes until you press Finish.
      </div>
    </div>
  );
};
