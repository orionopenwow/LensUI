// "What's new" after an update (docs/SETUP.md): a rainbow version banner, big cards for what was
// added, and everything else (changed, fixed, security) folded underneath, so people notice the
// new things instead of skimming a wall of text. Built from CHANGELOG.md (whatsNew.ts).
import React from "react";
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

export const WhatsNewPage: React.FC<{ version: string; seenVersion: string; notes: WhatsNewRelease[]; heading: (text: string) => React.ReactNode }> = ({
  version,
  seenVersion,
  notes,
  heading,
}) => {
  const view = whatsNewView(notes);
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
      {view.highlights.length > 0 && (
        <ul className="tour-new-grid" aria-label="New in this update">
          {view.highlights.map((h, i) => {
            const Icon = ICON[h.kind];
            return (
              <li key={`${h.version}-${h.text}`} className="tour-new-card" data-i={i}>
                <span className="tour-new-icon" aria-hidden>
                  <Icon size={20} />
                </span>
                <span className="tour-new-text">{h.text}</span>
                {notes.length > 1 && <span className="tour-new-ver">{h.version}</span>}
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
