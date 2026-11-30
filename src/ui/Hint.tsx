import React, { useEffect, useState } from "react";
import { Lightbulb, X } from "lucide-react";
import { loadProgress } from "../guide/progress";
import { dismissHint, hintVisible, onHintsChanged, setHintsOn } from "./hints";
import "./ui.css";

/**
 * A first-time hint: one short line about what's here, shown once. × closes it for good; "Hide
 * all tips" turns every hint off (Lens Magic › Shortcuts turns them back on). Renders nothing until
 * the saved progress says it should show, so it never flashes.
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
    const check = () =>
      loadProgress()
        .then((p) => alive && setShow(hintVisible(p, id)))
        .catch(() => alive && setShow(false));
    void check();
    const off = onHintsChanged(() => void check());
    return () => {
      alive = false;
      off();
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
                action.onClick();
                setShow(false);
                void dismissHint(id);
              }}
            >
              {action.label}
            </button>
          )}
          <button type="button" className="lens-hint-btn" onClick={() => void setHintsOn(false)}>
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
