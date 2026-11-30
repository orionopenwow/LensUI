// Top Bar pill for Lens updates (docs/RELEASING.md, "Updates inside the app"): "Update available"
// gets it in the background, a ring with the percentage shows it coming in, and "Update ready"
// restarts into it. Nothing restarts until that last click.
import React, { useEffect, useRef, useState } from "react";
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

/** Glides the shown percentage towards the latest one (about half a second), so the ring and the
 *  number move steadily instead of jumping when the backend reports a new step. Never ahead of
 *  the backend. Instant with reduced motion. */
export function useGlidingPercent(target: number | null): number | null {
  const [shown, setShown] = useState<number | null>(target);
  const shownRef = useRef<number | null>(target);
  useEffect(() => {
    if (target === null) {
      shownRef.current = null;
      setShown(null);
      return;
    }
    const from = shownRef.current;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (from === null || target <= from || reduce) {
      shownRef.current = target;
      setShown(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const dur = Math.min(900, 120 + (target - from) * 40);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - (1 - t) * (1 - t);
      const v = Math.round(from + (target - from) * eased);
      if (v !== shownRef.current) {
        shownRef.current = v;
        setShown(v);
      }
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

export const UpdatePill: React.FC = () => {
  const { status, download, restart } = useLensUpdate();
  const [failed, setFailed] = useState<string | null>(null);
  const view = viewOf(status);
  const glide = useGlidingPercent(view.progress);
  if (!view.pill) return null;
  // The percentage gets its own fixed-width slot, so the pill (and the Top Bar around it) never
  // changes width as the number climbs.
  const counting = !failed && glide !== null && status.state === "downloading" && status.progress !== null;
  const label = failed ? "Update didn't finish" : view.pill;
  const onClick = () => {
    if (failed) {
      // The short pill can't hold the reason; the Updates card shows it with a way to retry.
      setFailed(null);
      void openUpdatesInSettings();
      return;
    }
    if (view.action === "restart") {
      restart().catch((e) => setFailed(`Lens couldn't switch to the update: ${String(e)}`));
    } else if (view.action === "download") {
      download().catch((e) => setFailed(`Lens couldn't get the update: ${String(e)}`));
    } else if (view.action === "open") {
      void openUpdatesInSettings();
    }
  };
  const spoken = failed
    ? `${failed}. Open Updates.`
    : view.action === "restart"
      ? `Lens ${status.newVersion ?? ""} is ready. Switch to it.`
      : view.progress !== null
        ? `Updating Lens, ${view.progress} percent. ${status.message}`
        : view.busy || status.state === "error"
          ? status.message || label
          : label;
  return (
    <button
      type="button"
      className={`lu-pill ${view.action === "restart" && !failed ? "is-ready" : ""} ${view.progress !== null && !failed ? "is-progress" : ""}`}
      data-guide-id="topbar.update"
      aria-label={spoken}
      aria-busy={view.busy || undefined}
      disabled={view.action === "none" && !failed}
      onClick={onClick}
    >
      {view.progress !== null && !failed ? <UpdateRing progress={glide ?? view.progress} /> : <RotateCw size={12} strokeWidth={2.6} aria-hidden />}
      {counting ? (
        <span className="lu-pill-text">
          Updating <span className="lu-pct">{glide}%</span>
        </span>
      ) : (
        <span className="lu-pill-text">{label}</span>
      )}
    </button>
  );
};
