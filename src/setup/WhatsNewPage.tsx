// "What's new" after an update (docs/SETUP.md): a rainbow version banner, big cards for what was
// added, and everything else (changed, fixed, security) folded underneath, so people notice the
// new things instead of skimming a wall of text. Built from CHANGELOG.md (whatsNew.ts).
import React, { useState } from "react";
import {
  Bot,
  Download,
  FolderOpen,
  Globe,
  LayoutGrid,
  MousePointer2,
  Music2,
  Palette,
  PanelBottom,
  Power,
  Rocket,
  Search,
  Sparkles,
  Star,
  X,
  type LucideIcon,
} from "lucide-react";
import { whatsNewView, type HighlightKind } from "./flow";
import type { WhatsNewRelease } from "./whatsNew";
import { RainbowOrb } from "./Tour";

const ICON: Record<HighlightKind, LucideIcon> = {
  dock: PanelBottom,
  music: Music2,
  browser: Globe,
  apps: LayoutGrid,
  theme: Palette,
  setup: Rocket,
  widgets: Sparkles,
  search: Search,
  power: Power,
  magic: MousePointer2,
  ai: Bot,
  desktop: FolderOpen,
  update: Download,
  spark: Star,
};

/** A small moving picture per kind, behind the card's icon. */
const CardLive: React.FC<{ kind: HighlightKind }> = ({ kind }) => {
  if (kind === "music")
    return (
      <span className="tour-new-live tour-new-eq">
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    );
  if (kind === "apps" || kind === "widgets")
    return (
      <span className="tour-new-live tour-new-tiles">
        {Array.from({ length: 6 }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    );
  if (kind === "update" || kind === "setup")
    return (
      <span className="tour-new-live tour-new-bar">
        <i />
      </span>
    );
  return (
    <span className="tour-new-live tour-new-orbit">
      <i />
      <i />
      <i />
    </span>
  );
};

export const WhatsNewPage: React.FC<{ version: string; seenVersion: string; notes: WhatsNewRelease[]; heading: (text: string) => React.ReactNode }> = ({
  version,
  seenVersion,
  notes,
  heading,
}) => {
  const view = whatsNewView(notes);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const keyOf = (h: { version: string; text: string }) => `${h.version}-${h.text}`;
  const visible = view.highlights.filter((h) => !hidden.has(keyOf(h)));
  const shown = version || notes[0]?.version || "";
  return (
    <div className="wiz-slide wiz-slide-wide tour-new">
      <div className="tour-new-hero">
        <RainbowOrb size="small" />
        <div>
          <div className="tour-new-badge">
            <Sparkles size={12} aria-hidden /> Lens updated{seenVersion ? ` from ${seenVersion}` : ""}
          </div>
          {heading(`What's new in Lens ${shown}`)}
          <p className="wiz-sub">
            {view.highlights.length} new {view.highlights.length === 1 ? "thing" : "things"} to try, and {Math.max(0, view.total - view.highlights.length)} smaller changes. Nothing here changes
            your settings.
          </p>
        </div>
      </div>
      {view.highlights.length > 0 && visible.length === 0 && (
        <div className="tour-new-caught" role="status">
          <Sparkles size={18} aria-hidden /> You're all caught up.
          <button data-weight="light" type="button" className="tour-new-reshow" onClick={() => setHidden(new Set())}>
            Show them again
          </button>
        </div>
      )}
      {visible.length > 0 && (
        <ul className="tour-new-grid" aria-label="New in this update" data-count={Math.min(visible.length, 6)}>
          {visible.map((h, i) => {
            const Icon = ICON[h.kind];
            const key = keyOf(h);
            return (
              <li key={key} className="tour-new-card" data-i={i} data-kind={h.kind}>
                <span className="tour-new-art" aria-hidden>
                  <i className="tour-new-blob" />
                  <i className="tour-new-blob tour-new-blob-2" />
                  <CardLive kind={h.kind} />
                  <span className="tour-new-icon">
                    <Icon size={30} />
                  </span>
                </span>
                <span className="tour-new-body">
                  <span className="tour-new-text">{h.text}</span>
                  {h.detail && <span className="tour-new-detail">{h.detail}</span>}
                  {notes.length > 1 && <span className="tour-new-ver">{h.version}</span>}
                </span>
                <button
                  data-weight="light"
                  type="button"
                  className="tour-new-x"
                  aria-label={`Hide “${h.text}”`}
                  onClick={() => setHidden((prev) => new Set(prev).add(key))}
                >
                  <X size={14} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {view.rest.length > 0 && (
        <details className="cc-card tour-new-more">
          <summary>Everything else in this update</summary>
          <div className="tour-new-cols">
            {view.rest.map((s) => (
              <section key={s.title} aria-label={s.title}>
                <div className="wiz-notes-title">{s.title}</div>
                <ul className="wiz-points">
                  {s.items.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </details>
      )}
    </div>
  );
};
