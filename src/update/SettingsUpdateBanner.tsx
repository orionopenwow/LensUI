// "Restart to update" in Settings, pinned under the page header on every page, so a Lens update
// never depends on the Top Bar being on (it may be off, or auto-hidden). Same state and actions as
// the Top Bar pill (UpdatePill) and the Updates card; the wording comes from `bannerOf`.
import React, { useState } from "react";
import { ChevronRight, RotateCw } from "lucide-react";
import { useLensUpdate } from "./useLensUpdate";
import { bannerOf, progressOf } from "./model";
import { UpdateRing, useGlidingPercent } from "./UpdatePill";
import "./update.css";

export const SettingsUpdateBanner: React.FC<{ onOpenUpdates: () => void }> = ({ onOpenUpdates }) => {
  const { status, download, restart } = useLensUpdate();
  const [failed, setFailed] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const pct = useGlidingPercent(status.state === "downloading" ? progressOf(status) ?? 0 : null);
  const banner = bannerOf(status);
  if (!banner && !failed) return null;

  const title = failed ? "The update didn't finish" : banner!.title;
  const sub = failed ?? banner!.sub;
  const button = failed ? { label: "Details", action: "open" as const } : banner!.button;
  const busy = !failed && !button;

  const onClick = () => {
    if (!button) return;
    if (button.action === "open") {
      setFailed(null);
      onOpenUpdates();
      return;
    }
    setWorking(true);
    const run = button.action === "restart" ? restart() : download();
    run
      .catch((e) => setFailed(`${button.action === "restart" ? "Lens couldn't switch to the update" : "Lens couldn't get the update"}: ${String(e)}`))
      .finally(() => setWorking(false));
  };

  return (
    <div
      className={`lu-banner ${banner?.ready && !failed ? "is-ready" : ""}`}
      role="status"
      aria-live="polite"
      aria-busy={busy || undefined}
      data-guide-id="settings.update"
    >
      <span className="lu-banner-icon" aria-hidden>
        {pct !== null && !failed ? <UpdateRing progress={pct} /> : <RotateCw size={14} strokeWidth={2.4} />}
      </span>
      <div className="lu-banner-text">
        <div className="lu-banner-title">{title}</div>
        <div className="lu-banner-sub">{sub}</div>
      </div>
      {!failed && button?.action !== "open" && (
        <button data-weight="light" type="button" className="lu-banner-link" onClick={onOpenUpdates}>
          What's new
          <ChevronRight size={12} aria-hidden />
        </button>
      )}
      {button && (
        <button
          data-weight="medium"
          type="button"
          className={button.action === "open" ? "cc-btn-ghost lu-banner-btn" : "cc-btn lu-banner-btn"}
          disabled={working}
          onClick={onClick}
        >
          {button.action === "restart" && <RotateCw size={12} strokeWidth={2.6} aria-hidden />}
          {working && button.action === "download" ? "Starting…" : button.label}
        </button>
      )}
    </div>
  );
};
