// Simple mode (docs/SETTINGS_SIMPLE.md, concept B): a page opens on a few visual cards for the
// settings people use most. Everything else on the page is under "More options" (MoreOptions.tsx),
// which expands in place. Each card shows what it changes: a real pack preview, a real mini Dock,
// the actual window-button dots, an illustration of the corner or drag.
import React, { useCallback, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { LensConfig, WindowsThemeInfo } from "../../types/lens";
import { applyFeaturedLook, featuredPacks } from "../../themes/featured";
import { chooseTheme } from "../../themes/choiceUndo";
import { SwitcherCard } from "../../wallpapers/SwitcherCard";
import { matchLookPointer } from "../../themes/featuredPointer";
import { PackCard } from "../../components/ThemeGallery";
import { CurrentThemeHero } from "../../themeux/ThemeTab";
import { useStylePick } from "../../dock/useStylePick";
import { DockFinishPicker } from "../../dock/DockFinishPicker";
import { DOCK_STYLES, DockScenePreview, dockAlignmentOf } from "../../dock/styles";
import { DEFAULT_AI_CONFIG } from "../../ai/contract";
import { openConnectAi } from "../../lensmagic/ConnectAiHost";
import { Segmented, Toggle } from "../../ui";
import { useStartupBlock } from "../../hooks/useStartupBlock";
import type { PageId } from "../registry";
import "./simple.css";


const ORDERS = [
  { id: "yellow-green-red", label: "Yellow · Green · Red", dots: ["y", "g", "r"] },
  { id: "green-yellow-red", label: "Green · Yellow · Red", dots: ["g", "y", "r"] },
  { id: "red-yellow-green", label: "Red · Yellow · Green (Mac)", dots: ["r", "y", "g"] },
] as const;

export interface SimpleProps {
  page: PageId;
  config: LensConfig;
  winTheme: WindowsThemeInfo;
  accent: string;
  updateConfig: (c: LensConfig) => void;
  /** Applies a whole new config produced by a theme change (keeps folder styling in step). */
  onApplyConfig: (c: LensConfig) => void;
  /** Opens "More options" at a section. */
  onMore: (section?: string) => void;
}

/** A card with a title, a one-line explainer and its visual control. */
const Card: React.FC<{ title: string; desc?: string; wide?: boolean; children: React.ReactNode; className?: string }> = ({
  title,
  desc,
  wide,
  children,
  className,
}) => (
  <section className={`ss-card ${wide ? "wide" : ""} ${className ?? ""}`}>
    <div className="ss-card-head">
      <h3 className="ss-card-title">{title}</h3>
      {desc && <p className="ss-card-desc">{desc}</p>}
    </div>
    {children}
  </section>
);

const Appearance: React.FC<SimpleProps> = ({ config, winTheme, onApplyConfig, updateConfig, onMore }) => {
  const packs = featuredPacks();
  // The config before the last theme click: one press on Undo puts the whole look back.
  const [undo, setUndo] = useState<LensConfig | null>(null);

  // One function for the life of the page, so the memoised theme cards skip unrelated re-renders.
  const applyRef = useRef<(id: string) => void>(() => {});
  applyRef.current = (id: string) => {
    setUndo(config);
    onApplyConfig(chooseTheme(config, (c) => applyFeaturedLook(c, id)));
    void matchLookPointer(id);
  };
  const applyLook = useCallback((id: string) => applyRef.current(id), []);

  return (
    <div className="ss-grid">
      {/* The same Current theme card that opens the full Appearance page: preview, Dark / Light /
          Auto, accent colour and strength, glass and roundness. */}
      <div className="ss-hero">
        <CurrentThemeHero config={config} winTheme={winTheme} updateConfig={updateConfig} onApplyPack={onApplyConfig} />
      </div>
      <Card title="Dock finish" desc="What the Dock is made of, and the rim around it. Works with any Dock style." wide>
        <DockFinishPicker config={config} updateConfig={updateConfig} />
      </Card>
      <Card title="Theme" desc="Twelve whole looks: colours, Dock, corners, font, backdrop and motion change together." wide>
        <div className="ss-packs" role="radiogroup" aria-label="Theme">
          {packs.map((p) => (
            <PackCard
              key={p.id}
              pack={p}
              size="small"
              meta={false}
              describe
              active={config.theme.preset === p.id}
              accent={p.accentMode === "windows" ? winTheme.accentHex : p.accent}
              onApply={applyLook}
            />
          ))}
        </div>
        <div className="ss-theme-foot">
          <button data-weight="light" type="button" className="ss-link" onClick={() => onMore("choose")}>
            More themes ›
          </button>
          {undo && (
            <button data-weight="light"
              type="button"
              className="ss-link"
              data-undo-theme
              onClick={() => {
                onApplyConfig(undo);
                setUndo(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      </Card>
      <Card title="Wallpaper" desc="Pick from your own pictures, or let Lens change it for you." wide>
        <SwitcherCard simple />
      </Card>
      <Card title="Moving wallpaper" desc="A Backdrop Lab look that moves gently behind your desktop, or one you make.">
        <button data-weight="medium" type="button" className="ss-living" onClick={() => onMore("creator")}>
          <span className="ss-living-art" aria-hidden />
          <span className="ss-living-label">Choose a moving wallpaper ›</span>
        </button>
      </Card>
    </div>
  );
};

const Dock: React.FC<SimpleProps> = ({ config, accent, updateConfig }) => {
  const [style, pickStyle] = useStylePick(config, updateConfig);
  const alignment = dockAlignmentOf(config);
  const dock = config.dock;
  const setDock = (patch: Partial<LensConfig["dock"]>) => updateConfig({ ...config, dock: { ...dock, ...patch } });
  const styles = DOCK_STYLES;
  return (
    <div className="ss-grid">
      <Card title="Dock style" desc="Each one is the real Dock, shown small." wide>
        <div className="ss-docks" role="radiogroup" aria-label="Dock style">
          {styles.map((d) => (
            <button data-weight="medium"
              key={d.id}
              type="button"
              role="radio"
              aria-checked={style === d.id}
              className={`ss-dock ${style === d.id ? "on" : ""}`}
              onClick={() => pickStyle(d.id)}
            >
              <DockScenePreview styleId={d.id} accent={accent} alignment={alignment} height={52} />
              <span className="ss-dock-name">{d.label}</span>
            </button>
          ))}
        </div>
      </Card>
      <Card title="Finish" desc="What the Dock is made of, from glass to metal, oak or leather, and its rim." wide>
        <DockFinishPicker config={config} updateConfig={updateConfig} />
      </Card>
      <Card title="Size" desc={`${dock.iconSize} px icons`}>
        <div className="ss-size">
          <input
            type="range"
            min={32}
            max={54}
            step={2}
            value={dock.iconSize}
            aria-label="Dock icon size"
            onChange={(e) => setDock({ iconSize: Number(e.target.value) })}
          />
          <div className="ss-size-demo" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span key={i} className="ss-size-icon" ref={(el) => el?.style.setProperty("--k", String(dock.iconSize / 40))} />
            ))}
          </div>
        </div>
      </Card>
      <Card title="Auto-hide" desc="Slides away so it never covers your windows.">
        <div className={`ss-autohide ah-${dock.autoHide}`} aria-hidden>
          <span className="ss-ah-win" />
          <span className="ss-ah-dock" />
        </div>
        <Segmented
          label="Dock auto-hide"
          value={(dock.autoHide as "never" | "overlap" | "always") ?? "never"}
          options={[
            { id: "never", label: "Never" },
            { id: "overlap", label: "When covered" },
            { id: "always", label: "Always" },
          ]}
          onChange={(v) => setDock({ autoHide: v })}
        />
      </Card>
      <Card title="Screen edge" desc="Where the Dock sits.">
        <div className="ss-edges" role="radiogroup" aria-label="Screen edge">
          {(["bottom", "left", "right", "top"] as const).map((e) => (
            <button data-weight="medium"
              key={e}
              type="button"
              role="radio"
              aria-checked={(dock.position ?? "bottom") === e}
              aria-label={e}
              className={`ss-edge edge-${e} ${(dock.position ?? "bottom") === e ? "on" : ""}`}
              onClick={() => setDock({ position: e })}
            >
              <span className="ss-edge-bar" />
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
};

const Keys: React.FC<SimpleProps> = ({ config, updateConfig }) => {
  const startupBlock = useStartupBlock();
  const wc = config.windowControls;
  const order = wc.order === "green-yellow-red" || wc.order === "red-yellow-green" ? wc.order : "yellow-green-red";
  const corners = config.hotCorners;
  const drag = config.altDrag;
  return (
    <div className="ss-grid">
      <Card title="Window buttons" desc="Minimise, maximise and close, in the order you like." wide>
        <div className="ss-orders" role="radiogroup" aria-label="Window button order">
          {ORDERS.map((o) => (
            <button data-weight="medium"
              key={o.id}
              type="button"
              role="radio"
              aria-checked={wc.enabled && order === o.id}
              className={`ss-order ${wc.enabled && order === o.id ? "on" : ""}`}
              onClick={() => updateConfig({ ...config, windowControls: { ...wc, enabled: true, order: o.id } })}
            >
              <span className="ss-dots" aria-hidden>
                {o.dots.map((d, i) => (
                  <span key={i} className={`ss-dot ${d}`} />
                ))}
              </span>
              <span>{o.label}</span>
            </button>
          ))}
          <button data-weight="medium"
            type="button"
            role="radio"
            aria-checked={!wc.enabled}
            className={`ss-order ${!wc.enabled ? "on" : ""}`}
            onClick={() => updateConfig({ ...config, windowControls: { ...wc, enabled: false } })}
          >
            <span className="ss-dots native" aria-hidden>
              <span>–</span>
              <span>□</span>
              <span>×</span>
            </span>
            <span>Windows buttons</span>
          </button>
        </div>
      </Card>
      <Card title="Start with Windows" desc={startupBlock ?? "Lens starts when you sign in."}>
        <Toggle
          label="Start Lens with Windows"
          checked={!!config.func.runOnStartup}
          disabled={!!startupBlock && !config.func.runOnStartup}
          onChange={(v) => updateConfig({ ...config, func: { ...config.func, runOnStartup: v } })}
        />
      </Card>
      <Card title="Hot corners" desc="Push the pointer into a corner to show all windows.">
        <div className="ss-corner" aria-hidden>
          <span className="ss-corner-dot" />
        </div>
        <Toggle
          label="Hot corners"
          checked={!!corners?.enabled}
          disabled={!corners}
          onChange={(v) => corners && updateConfig({ ...config, hotCorners: { ...corners, enabled: v } })}
        />
      </Card>
      <Card title="Alt + drag" desc="Hold Alt and drag anywhere in a window to move it.">
        <div className="ss-altdrag" aria-hidden>
          <span className="ss-ad-win" />
          <span className="ss-ad-key">Alt</span>
        </div>
        <Toggle
          label="Alt + drag to move windows"
          checked={!!drag?.enabled}
          disabled={!drag}
          onChange={(v) => drag && updateConfig({ ...config, altDrag: { ...drag, enabled: v } })}
        />
      </Card>
    </div>
  );
};

const Ai: React.FC<SimpleProps> = ({ config, updateConfig, onMore }) => {
  const ai = { ...DEFAULT_AI_CONFIG, ...(config.ai ?? {}) };
  const setAi = (patch: Partial<typeof ai>) => updateConfig({ ...config, ai: { ...ai, ...patch } });
  const cmdOn = !!config.command?.enabled;
  const engines = [
    { id: "script", label: "Offline", desc: "Instant, no model" },
    { id: "local", label: "On this PC", desc: "Ollama, LM Studio" },
    { id: "claude", label: "Claude", desc: "Your Claude plan or a key" },
  ] as const;
  return (
    <div className="ss-grid">
      <Card title="Lens Magic" desc="Off until you turn it on. Risky actions always ask for your OK." wide>
        <Toggle label="Turn on Lens Magic" checked={ai.enabled} onChange={(v) => setAi({ enabled: v })} />
        <div className="ss-engines" role="radiogroup" aria-label="Assistant engine">
          {engines.map((e) => (
            <button data-weight="medium"
              key={e.id}
              type="button"
              role="radio"
              aria-checked={ai.provider === e.id}
              disabled={!ai.enabled}
              className={`ss-engine eng-${e.id} ${ai.provider === e.id ? "on" : ""}`}
              // Claude opens the Connect pop-out first: it only becomes the engine once a way to
              // reach it is chosen (a Claude app on your plan, or an API key), so asks never fail.
              onClick={(ev) => (e.id === "claude" ? openConnectAi(ev.currentTarget) : setAi({ provider: e.id }))}
            >
              <span className="ss-engine-art" aria-hidden />
              <span className="ss-engine-name">{e.label}</span>
              <span className="ss-engine-desc">{e.desc}</span>
            </button>
          ))}
        </div>
        {ai.provider === "claude" && (
          <button data-weight="light" type="button" className="ss-link" onClick={(ev) => openConnectAi(ev.currentTarget)}>
            {ai.claude_via === "app" ? "Claude app · your Claude plan" : ai.claude_via === "code" ? "Claude Code · your Claude plan" : "Claude · API key"} · Change ›
          </button>
        )}
      </Card>
      <Card title="Lens Command" desc="One box to launch, ask and run actions.">
        <div className="ss-command" aria-hidden>
          <span className="ss-cmd-bar">Ask or search…</span>
        </div>
        <Toggle
          label="Lens Command"
          checked={cmdOn}
          onChange={(v) => updateConfig({ ...config, command: { ...(config.command ?? {}), enabled: v } })}
        />
      </Card>
      <Card title="Magic right-click" desc="Ctrl + Alt + right-click anything for summaries, transcripts and more.">
        <div className="ss-magic" aria-hidden>
          <span className="ss-magic-menu">
            <span />
            <span />
            <span />
          </span>
        </div>
        <button data-weight="light" type="button" className="ss-link" onClick={() => onMore("magic")}>
          Set it up ›
        </button>
      </Card>
      <Card title="Voice" desc="Hold to talk, or say “Lens…”.">
        <button data-weight="light" type="button" className="ss-link" onClick={() => invoke("toggle_surface", { label: "palette" }).catch(() => onMore("voice"))}>
          Try the assistant ›
        </button>
        <button data-weight="light" type="button" className="ss-link" onClick={() => onMore("voice")}>
          Voice settings ›
        </button>
      </Card>
    </div>
  );
};

const VIEWS: Partial<Record<PageId, React.FC<SimpleProps>>> = { appearance: Appearance, dock: Dock, keys: Keys, ai: Ai };

export const SimpleView: React.FC<SimpleProps> = (props) => {
  const View = VIEWS[props.page];
  return View ? (
    <div className="ss-view" data-simple-page={props.page}>
      <View {...props} />
    </div>
  ) : null;
};
