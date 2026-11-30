import React, { useEffect, useRef, useState } from "react";
import type { LensConfig } from "../types/lens";
import { DockFinishPreview } from "./DockFinishPreview";
import {
  DOCK_EDGES,
  DOCK_FINISHES,
  DOCK_FINISH_FAMILIES,
  dockEdgeOf,
  dockFinishOf,
  withDockEdge,
  withDockFinish,
} from "./finishes";
import "./DockFinishPicker.css";

/** Picks must stop this long before the live Dock restyles (same idea as useStylePick). */
export const FINISH_SETTLE_MS = 160;

/**
 * Finish and Edge pickers for the Dock: live thumbnails grouped by family, then the edge row.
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
    // Functional update: a pick made after this render (fast clicks) must not be cleared.
    setPending((p) => (p === current ? null : p));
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

  const families = compact ? DOCK_FINISH_FAMILIES.filter((f) => f.id === "everyday") : DOCK_FINISH_FAMILIES;

  return (
    <div className="dfk" data-guide-id="dock.finish">
      {families.map((fam) => (
        <div key={fam.id} className="dfk-family">
          <div className="dfk-family-label">{fam.label}</div>
          <div className="dfk-grid" role="radiogroup" aria-label={`${fam.label} Dock finishes`}>
            {DOCK_FINISHES.filter((f) => f.family === fam.id).map((f) => (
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
      ))}
      <div className="dfk-family">
        <div className="dfk-family-label">Edge</div>
        <div className="dfk-edges" role="radiogroup" aria-label="Dock edge">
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
