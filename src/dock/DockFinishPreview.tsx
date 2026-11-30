import React from "react";
import { Search, Settings } from "lucide-react";
import { dockEdgeClasses, dockFinishClasses, dockFinishInfo } from "./finishes";
import "./finishes.css";
import "./DockFinishPreview.css";

/** Stand-in apps: generic colour swatches (DockFinishPreview.css), never real app icons. */
const APPS = [1, 2, 3, 4];

/**
 * A small real-DOM Dock wearing a finish (and optional edge). It uses the same CSS tokens and rules
 * as the live Dock (src/dock/finishes.css), so what the picker shows is what the Dock becomes, in
 * the current theme's light or dark scheme.
 */
export const DockFinishPreview: React.FC<{
  finish: string;
  edge?: string;
  selected?: boolean;
  /** Icon tile size in px: 14, 15 or 18. */
  size?: 14 | 15 | 18;
  className?: string;
}> = ({ finish, edge, selected = false, size = 18, className = "" }) => {
  const info = dockFinishInfo(finish);
  return (
    <div
      className={`dfp dfp-s${size} ${dockFinishClasses(info.id)} ${dockEdgeClasses(edge)} ${selected ? "is-selected" : ""} ${className}`}
      role="img"
      aria-label={`${info.label} Dock finish`}
      data-dock-finish={info.id}
    >
      <div className="dfp-plate">
        <span className="dfp-tile dfp-tool">
          <Search size={Math.round(size * 0.5)} strokeWidth={2.4} />
        </span>
        {APPS.map((n) => (
          <span key={n} className="dfp-tile">
            <span className={`dfp-app dfp-app-${n}`} />
          </span>
        ))}
        <span className="dfp-divider" />
        <span className="dfp-tile dfp-tool">
          <Settings size={Math.round(size * 0.5)} strokeWidth={2.4} />
        </span>
      </div>
    </div>
  );
};
