import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Moon, Power, RotateCcw } from "lucide-react";
import { logFail } from "../failsafe/calls";
import { failText } from "./oops";
import "./powerButtons.css";

export type PowerButtonAction = "sleep" | "restart" | "shutdown";

/** How long a first click on Restart or Shut down stays armed, in ms. */
export const POWER_ARM_MS = 4000;

export const POWER_BUTTONS: {
  id: PowerButtonAction;
  label: string;
  /** Shown on the armed button. Set only where a second click is required. */
  confirm?: string;
  icon: React.ReactNode;
}[] = [
  { id: "sleep", label: "Sleep", icon: <Moon size={13} strokeWidth={2.4} /> },
  { id: "restart", label: "Restart", confirm: "Restart?", icon: <RotateCcw size={13} strokeWidth={2.4} /> },
  { id: "shutdown", label: "Shut down", confirm: "Shut down?", icon: <Power size={13} strokeWidth={2.4} /> },
];

/** Sleep runs at once; Restart and Shut down arm on the first click and run on the second. */
export function needsConfirm(action: PowerButtonAction): boolean {
  return POWER_BUTTONS.some((p) => p.id === action && p.confirm !== undefined);
}

/**
 * Sleep, Restart and Shut down as a quiet row of small buttons, for the Search panels and Quick
 * Settings. `compact` shows icons only; an armed button shows its question in place of the row. Restart and
 * Shut down need a second click within 4 s, so a stray click never ends the session. The calls
 * go to `power_action_cmd` (Win32 SetSuspendState / ExitWindowsEx, not forced: apps with unsaved
 * work can still ask). `onDone` hides the panel once Windows has accepted the request.
 */
export const PowerButtons: React.FC<{
  where: string;
  onDone?: () => void;
  compact?: boolean;
  className?: string;
}> = ({ where, onDone, compact, className }) => {
  const [armed, setArmed] = useState<PowerButtonAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    []
  );

  const disarmLater = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setArmed(null), POWER_ARM_MS);
  };

  const press = (action: PowerButtonAction) => {
    setError(null);
    if (needsConfirm(action) && armed !== action) {
      setArmed(action);
      disarmLater();
      return;
    }
    setArmed(null);
    const label = POWER_BUTTONS.find((p) => p.id === action)?.label.toLowerCase() ?? action;
    invoke("power_action_cmd", { action })
      .then(() => onDone?.())
      .catch((e) => {
        logFail(where, label)(e);
        setError(failText(label, e));
      });
  };

  return (
    <div
      className={`lens-power${compact ? " is-compact" : ""} ${className ?? ""}`}
      role="group"
      aria-label="Power"
      onKeyDown={(e) => {
        if (e.key === "Escape" && armed) {
          e.stopPropagation();
          setArmed(null);
        }
      }}
    >
      {error && (
        <span className="lens-power-error" role="status">
          {error}
        </span>
      )}
      {POWER_BUTTONS.map((p) => {
        const isArmed = armed === p.id;
        // Compact rows make room for the armed label by hiding the other buttons until it clears.
        if (compact && armed && !isArmed) return null;
        const showText = !compact || isArmed;
        return (
          <button
            key={p.id}
            type="button"
            data-weight="light"
            data-power={p.id}
            className={`lens-power-btn${isArmed ? " is-armed" : ""}`}
            aria-label={isArmed ? `${p.label}: click again to confirm` : p.label}
            onClick={(e) => {
              e.stopPropagation();
              press(p.id);
            }}
          >
            {p.icon}
            {showText && <span>{isArmed ? p.confirm : p.label}</span>}
          </button>
        );
      })}
    </div>
  );
};
