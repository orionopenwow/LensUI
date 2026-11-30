import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import type { Capabilities } from "./api";
import { holdProgress } from "./agent";

export const HOLD_MS = 900;

/** Press-and-hold (pointer, or Enter/Space held). Returns progress 0–1 and the handlers. */
function useHold(onDone: () => void, enabled = true) {
  const [downAt, setDownAt] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const fired = useRef(false);
  useEffect(() => {
    if (downAt === null) return;
    let raf = 0;
    const loop = () => {
      setTick((t) => t + 1);
      if (holdProgress(downAt, Date.now(), HOLD_MS) >= 1) {
        if (!fired.current) {
          fired.current = true;
          setDownAt(null);
          onDone();
        }
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [downAt, onDone]);
  const start = () => {
    if (!enabled) return;
    fired.current = false;
    setDownAt(Date.now());
  };
  const stop = () => setDownAt(null);
  return {
    progress: holdProgress(downAt, Date.now(), HOLD_MS),
    handlers: {
      onPointerDown: start,
      onPointerUp: stop,
      onPointerLeave: stop,
      onKeyDown: (e: React.KeyboardEvent) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) start();
      },
      onKeyUp: (e: React.KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") stop();
      },
    },
  };
}

/** Key chip shown on every button. */
export function Key({ k }: { k: string }) {
  return <span className="lb-key" aria-hidden>{k}</span>;
}

const CAP_ROWS: { key: keyof Capabilities | "logins"; label: string; note?: string }[] = [
  { key: "readPage", label: "Read this page" },
  { key: "search", label: "Search the web" },
  { key: "fillForms", label: "Fill in forms" },
  { key: "submit", label: "Submit, book or send", note: "Ask first" },
  { key: "payments", label: "Pay or buy" },
  { key: "logins", label: "Sign in or type passwords", note: "Never" },
];

function PaymentsRow({ on, onChange }: { on: boolean; onChange(v: boolean): void }) {
  // Turning payments on needs a hold; turning them off is instant.
  const hold = useHold(() => onChange(true), !on);
  return (
    <div className="lb-can-row lb-can-pay">
      <span className={`lb-can-box${on ? " is-on" : ""}`} aria-hidden>{on ? <Check size={11} /> : null}</span>
      <span>Pay or buy</span>
      {on ? (
        <button data-weight="light" className="lb-chip lb-push" onClick={() => onChange(false)}>Ask first · turn off <Key k="⏎" /></button>
      ) : (
        <button data-weight="medium" className="lb-chip lb-push lb-hold" {...hold.handlers} aria-label="Hold to let this task ask before paying">
          <span className="lb-hold-fill" style={{ transform: `scaleX(${hold.progress})` }} aria-hidden />
          <span className="lb-hold-label lb-never">Blocked</span>
          <Key k="hold" />
        </button>
      )}
    </div>
  );
}

/** The per-task "This task can" list. Collapsed to one summary line. Toggles only make the agent
 * stricter, except payments, which can be switched to "Ask first" with a hold (card numbers are
 * never typed either way). */
export function TaskCan({ caps, onChange, open: openInit = false }: { caps: Capabilities; onChange(c: Capabilities): void; open?: boolean }) {
  const [open, setOpen] = useState(openInit);
  const allowed = [caps.readPage && "read", caps.search && "search", caps.fillForms && "fill forms"].filter(Boolean).join(", ") || "nothing yet";
  return (
    <section className="lb-can" aria-label="This task can">
      <button data-weight="light" className="lb-can-sum" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <span className="lb-can-title">This task can</span>
        <span className="lb-dim lb-can-brief">
          {allowed}
          {caps.submit ? " · asks before submitting" : " · never submits"}
          {caps.payments ? " · asks before paying" : ""}
        </span>
      </button>
      {open
        ? CAP_ROWS.map((r) => {
            if (r.key === "payments") return <PaymentsRow key={r.key} on={caps.payments} onChange={(v) => onChange({ ...caps, payments: v })} />;
            const fixed = r.key === "logins";
            const on = fixed ? false : !!caps[r.key as keyof Capabilities];
            return (
              <label key={r.key} className={`lb-can-row${fixed ? " is-fixed" : ""}`}>
                <input type="checkbox" checked={on} disabled={fixed} onChange={(e) => !fixed && onChange({ ...caps, [r.key]: e.target.checked })} />
                <span className="lb-can-box" aria-hidden>{on ? <Check size={11} /> : null}</span>
                <span>{r.label}</span>
                {r.note ? <span className={`lb-mono lb-push ${fixed ? "lb-never" : "lb-dim"}`}>{r.note}</span> : null}
              </label>
            );
          })
        : null}
    </section>
  );
}
