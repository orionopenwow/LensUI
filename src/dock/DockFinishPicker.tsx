import React, { useEffect, useRef, useState } from "react";
import type { LensConfig } from "../types/lens";
import { DockFinishPreview } from "./DockFinishPreview";
import {
  type DockFinishFamily,
  DOCK_EDGES,
  DOCK_FINISHES,
  DOCK_FINISH_FAMILIES,
  dockEdgeOf,
  dockFinishInfo,
  dockFinishOf,
  withDockEdge,
  withDockFinish,
} from "./finishes";
import "./DockFinishPicker.css";

/** Picks must stop this long before the live Dock restyles (same idea as useStylePick). */
export const FINISH_SETTLE_MS = 160;

/**
 * Finish and Edge pickers for the Dock: four families of six as tabs over one even grid of live
 * thumbnails (opening on the family the Dock wears), then the six edges in the same grid.
 * Used by Settings > Dock and by Customise. Applies once clicks settle, so running the pointer
 * along the grid does not repaint the Dock on every click.
 */
export const DockFinishPicker: React.FC<{
  config: LensConfig;
  updateConfig: (next: LensConfig) => void;
  /** Only the Everyday finishes (a shorter list for tight spaces); default all families. */
  compact?: boolean;
}> = ({ config, updateConfig, compact = false }) => {
  const current = dockFinishOf(config);
  const edge = dockEdgeOf(config);
  const [pending, setPending] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef({ config, updateConfig });
  latest.current = { config, updateConfig };
  const queued = useRef<string | null>(null);
  // Closing Settings within FINISH_SETTLE_MS of a pick still saves it.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      const id = queued.current;
      const { config: c, updateConfig: u } = latest.current;
      if (id && dockFinishOf(c) !== id) u(withDockFinish(c, id));
    },
    [],
  );
  useEffect(() => {
    if (pending && pending === current) setPending(null);
  }, [pending, current]);
  const shown = pending ?? current;

  const pick = (id: string) => {
    setPending(id);
    queued.current = id;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      queued.current = null;
      const { config: c, updateConfig: u } = latest.current;
      if (dockFinishOf(c) !== id) u(withDockFinish(c, id));
    }, FINISH_SETTLE_MS);
  };

  const [fam, setFam] = useState<DockFinishFamily>(() => (compact ? "everyday" : dockFinishInfo(current).family));
  // A finish set from elsewhere (Lens Magic, a theme) opens its family, so the pick is in view.
  useEffect(() => {
    setFam(dockFinishInfo(current).family);
  }, [current]);
  const shownFamily = compact ? "everyday" : fam;
  const pickedFamily = dockFinishInfo(shown).family;
  const famLabel = DOCK_FINISH_FAMILIES.find((f) => f.id === shownFamily)?.label ?? "";
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + DOCK_FINISH_FAMILIES.length) % DOCK_FINISH_FAMILIES.length;
    setFam(DOCK_FINISH_FAMILIES[n].id);
    tabs.current[n]?.focus();
  };

  return (
    <div className="dfk" data-guide-id="dock.finish">
      <div className="dfk-family">
        {compact ? (
          <div className="dfk-family-label">{famLabel}</div>
        ) : (
          <div className="dfk-tabs" role="tablist" aria-label="Dock finish families">
            {DOCK_FINISH_FAMILIES.map((f, i) => (
              <button
                data-weight="light"
                key={f.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`dfk-tab-${f.id}`}
                aria-selected={shownFamily === f.id}
                tabIndex={shownFamily === f.id ? 0 : -1}
                className={`dfk-tab ${shownFamily === f.id ? "active" : ""} ${pickedFamily === f.id ? "has-pick" : ""}`}
                onClick={() => setFam(f.id)}
                onKeyDown={(e) => onTabKey(e, i)}
              >
                {f.label}
                <span className="dfk-tab-dot" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
        <div className="dfk-grid" role="radiogroup" aria-label={`${famLabel} Dock finishes`}>
          {DOCK_FINISHES.filter((f) => f.family === shownFamily).map((f) => (
            <button
              data-weight="light"
              key={f.id}
              type="button"
              role="radio"
              aria-checked={shown === f.id}
              aria-label={`${f.label}. ${f.description}`}
              data-dock-finish-card={f.id}
              className={`dfk-card ${shown === f.id ? "active" : ""}`}
              onClick={() => pick(f.id)}
            >
              <DockFinishPreview finish={f.id} edge={edge} selected={shown === f.id} size={15} />
              <span className="dfk-name">{f.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="dfk-family">
        <div className="dfk-family-label">Rim</div>
        <div className="dfk-grid dfk-grid-edges" role="radiogroup" aria-label="Dock edge">
          {DOCK_EDGES.map((e) => (
            <button
              data-weight="light"
              key={e.id}
              type="button"
              role="radio"
              aria-checked={edge === e.id}
              aria-label={`${e.label}. ${e.description}`}
              data-dock-edge-card={e.id}
              className={`dfk-card dfk-edge ${edge === e.id ? "active" : ""}`}
              onClick={() => updateConfig(withDockEdge(config, e.id))}
            >
              <DockFinishPreview finish={shown} edge={e.id} selected={edge === e.id} size={14} />
              <span className="dfk-name">{e.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
