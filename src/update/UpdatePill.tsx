// Top Bar pill for Lens updates (docs/RELEASING.md, "Updates inside the app"): "Update available"
// gets it in the background, a ring with the percentage shows it coming in, and "Update ready"
// restarts into it. Nothing restarts until that last click.
import React, { useState } from "react";
import { RotateCw } from "lucide-react";
import { openUpdatesInSettings, useLensUpdate } from "./useLensUpdate";
import { viewOf } from "./model";
import "./update.css";

const R = 5.5;
const CIRCUMFERENCE = 2 * Math.PI * R;

/** A small progress ring drawn in the pill's own colour. */
export const UpdateRing: React.FC<{ progress: number }> = ({ progress }) => (
  <svg className="lu-ring" width={14} height={14} viewBox="0 0 14 14" aria-hidden>
    <circle className="lu-ring-track" cx={7} cy={7} r={R} />
    <circle
      className="lu-ring-fill"
      cx={7}
      cy={7}
      r={R}
      strokeDasharray={CIRCUMFERENCE}
      strokeDashoffset={CIRCUMFERENCE * (1 - progress / 100)}
      transform="rotate(-90 7 7)"
    />
  </svg>
);

export const UpdatePill: React.FC = () => {
  const { status, download, restart } = useLensUpdate();
  const [failed, setFailed] = useState<string | null>(null);
  const view = viewOf(status);
  if (!view.pill) return null;
  const label = failed ?? view.pill;
  const onClick = () => {
    setFailed(null);
    if (view.action === "restart") {
      restart().catch((e) => setFailed(`Update didn't install: ${String(e)}`.slice(0, 80)));
    } else if (view.action === "download") {
      download().catch((e) => setFailed(`Couldn't get the update: ${String(e)}`.slice(0, 80)));
    } else if (view.action === "open") {
      void openUpdatesInSettings();
    }
  };
  const spoken =
    view.action === "restart"
      ? `Lens ${status.newVersion ?? ""} is ready. Restart into it.`
      : view.progress !== null
        ? `Updating Lens, ${view.progress} percent. ${status.message}`
        : view.busy || status.state === "error"
          ? status.message || label
          : label;
  return (
    <button
      type="button"
      className={`lu-pill ${view.action === "restart" ? "is-ready" : ""} ${view.progress !== null ? "is-progress" : ""}`}
      data-guide-id="topbar.update"
      aria-label={spoken}
      aria-busy={view.busy || undefined}
      disabled={view.action === "none"}
      onClick={onClick}
    >
      {view.progress !== null ? <UpdateRing progress={view.progress} /> : <RotateCw size={12} strokeWidth={2.6} aria-hidden />}
      <span className="lu-pill-text">{label}</span>
    </button>
  );
};
