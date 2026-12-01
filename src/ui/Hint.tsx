import React, { useEffect, useState } from "react";
import { Lightbulb, X } from "lucide-react";
import { loadProgress } from "../guide/progress";
import { closedThisSession, dismissHint, hintVisible, onHintsChanged, setHintsOn } from "./hints";
import "./ui.css";

/**
 * A first-time hint: one short line about what's here, shown once. × closes it for good; "Hide
 * all tips" turns every hint off (Lens Magic › Shortcuts turns them back on). Renders nothing until
 * the saved progress says it should show, so it never flashes. A close hides it at once and it
 * stays hidden in this window even if the save fails; other windows hear about it (hints.ts).
 */
export const Hint: React.FC<{
  /** Stable id ("command-slash"); the saved "seen" marker. */
  id: string;
  title: string;
  children: React.ReactNode;
  /** An optional action ("Show me", "Try it"). */
  action?: { label: string; onClick: () => void };
  className?: string;
}> = ({ id, title, children, action, className }) => {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let alive = true;
    const check = () => {
      if (closedThisSession(id)) return setShow(false);
      loadProgress()
        .then((p) => alive && setShow(hintVisible(p, id) && !closedThisSession(id)))
        .catch(() => alive && setShow(false));
    };
    check();
    const off = onHintsChanged(check);
    // Windows that stay open hidden (Command, Lens Magic) look again when they come back.
    window.addEventListener("focus", check);
    return () => {
      alive = false;
      off();
      window.removeEventListener("focus", check);
    };
  }, [id]);
  if (!show) return null;
  return (
    <div className={`lens-hint ${className ?? ""}`} role="note" aria-label={title} data-hint={id}>
      <span className="lens-hint-icon" aria-hidden>
        <Lightbulb size={14} strokeWidth={2.4} />
      </span>
      <div className="lens-hint-text">
        <div className="lens-hint-title">{title}</div>
        <div className="lens-hint-body">{children}</div>
        <div className="lens-hint-actions">
          {action && (
            <button
              type="button"
              className="lens-hint-btn is-primary"
              onClick={() => {
                setShow(false);
                void dismissHint(id);
                action.onClick();
              }}
            >
              {action.label}
            </button>
          )}
          <button
            type="button"
            className="lens-hint-btn"
            onClick={() => {
              setShow(false);
              void setHintsOn(false);
            }}
          >
            Hide all tips
          </button>
        </div>
      </div>
      <button
        type="button"
        className="lens-hint-close"
        aria-label={`Close the tip “${title}”`}
        onClick={() => {
          setShow(false);
          void dismissHint(id);
        }}
      >
        <X size={12} strokeWidth={2.6} />
      </button>
    </div>
  );
};
