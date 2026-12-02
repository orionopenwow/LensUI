// Hold to size: the flyout next to the green dot (docs/plans/window-size-flyout.md, phase 1).
// Layouts grid, exact sizes (with Custom), other monitors, Restore and Windows' own snap layouts.
// Arrows move, Enter applies, 1–9 pick the first nine layouts, Esc or clicking away closes.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { LayoutGrid, Monitor, RotateCcw, X } from "lucide-react";
import type { SizeFlyoutOpen } from "../types/generated";
import { failText } from "../ui/oops";
import { useLensState } from "../hooks/useLensState";
import { choices, customTarget, miniRect, moveFocus } from "./model";
import "./sizeFlyout.css";

const COLS = 5;

export const SizeFlyout: React.FC = () => {
  // The theme, and the Dock's finish on the flyout (src/shell/flyoutFinish.ts): it used to draw the
  // default dark look whatever the theme.
  useLensState();
  const [open, setOpen] = useState<SizeFlyoutOpen | null>(null);
  const [focus, setFocus] = useState(0);
  const [custom, setCustom] = useState<{ w: string; h: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const list = useMemo(() => choices(open), [open]);
  const gridCount = open?.layouts.length ?? 0;

  const hide = useCallback(() => {
    setCustom(null);
    setNote(null);
    void invoke("size_flyout_hide").catch((e) => console.warn("[sizeflyout] hide", e));
  }, []);

  useEffect(() => {
    let alive = true;
    const accept = (o: SizeFlyoutOpen) => {
      setOpen(o);
      setFocus(0);
      setCustom(null);
      setNote(null);
    };
    const un = listen<SizeFlyoutOpen>("lens://sizeflyout/open", (e) => accept(e.payload));
    invoke<SizeFlyoutOpen | null>("size_flyout_last")
      .then((o) => alive && o && accept(o))
      .catch((e) => console.warn("[sizeflyout] last", e));
    return () => {
      alive = false;
      void un.then((u) => u());
    };
  }, []);

  useEffect(() => {
    let un: (() => void) | undefined;
    getCurrentWindow()
      .onFocusChanged(({ payload }) => {
        if (!payload) hide();
      })
      .then((u) => (un = u))
      .catch((e) => console.warn("[sizeflyout] focus", e));
    return () => un?.();
  }, [hide]);

  useEffect(() => {
    if (!custom) refs.current[focus]?.focus();
  }, [focus, open, custom]);

  const apply = useCallback(
    async (target: string) => {
      if (!open) return;
      try {
        await invoke<string>("size_flyout_apply", { hwnd: open.hwnd, target });
      } catch (e) {
        // The window is hidden by then; reopen isn't worth it, so Lens notifications say it.
        setNote(failText("size that window", e));
        void invoke("push_notification_cmd", { title: "Lens", body: failText("size that window", e), appName: "Lens", category: "system" }).catch((er) => console.warn(er));
      }
    },
    [open],
  );

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (custom) setCustom(null);
      else hide();
      return;
    }
    if (custom) return;
    if (/^[1-9]$/.test(e.key) && Number(e.key) <= gridCount) {
      e.preventDefault();
      void apply(list[Number(e.key) - 1].target);
      return;
    }
    if (["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      setFocus((i) => moveFocus(i, e.key, list.length, COLS, gridCount));
    }
  };

  if (!open) return <div className="szf" />;
  const aspect = open.aspect || 16 / 9;
  const vbH = Math.round((100 / Math.max(0.5, Math.min(4, aspect))) * 10) / 10;
  const btn = (i: number) => ({
    ref: (el: HTMLButtonElement | null) => {
      refs.current[i] = el;
    },
    tabIndex: i === focus ? 0 : -1,
    onFocus: () => setFocus(i),
  });

  const sizeStart = gridCount;
  const monStart = sizeStart + open.sizes.length;
  const others = open.monitors.length > 1 ? open.monitors.filter((m) => !m.current) : [];
  const restoreIdx = monStart + others.length;

  return (
    <div className="szf" role="dialog" aria-label={`Size and place ${open.app || "this window"}`} onKeyDown={onKey}>
      <header className="szf-head">
        <LayoutGrid size={14} aria-hidden />
        <span className="szf-title">{open.app || "This window"}</span>
        <button type="button" className="szf-x" aria-label="Close" onClick={hide}>
          <X size={13} aria-hidden />
        </button>
      </header>

      <div className="szf-grid" role="group" aria-label="Layouts">
        {open.layouts.map((l, i) => {
          const r = miniRect(l.frac, aspect);
          return (
            <button key={l.id} type="button" className="szf-mini" aria-label={`${l.label}${i < 9 ? ` (${i + 1})` : ""}`} {...btn(i)} onClick={() => void apply(`layout:${l.id}`)}>
              <svg viewBox={`0 0 100 ${vbH}`} aria-hidden>
                <rect className="szf-screen" x="0.5" y="0.5" width="99" height={vbH - 1} rx="4" />
                <rect className="szf-area" x={r.x} y={r.y} width={r.w} height={r.h} rx="2.5" />
              </svg>
            </button>
          );
        })}
      </div>

      <div className="szf-label">Exact size</div>
      <div className="szf-row" role="group" aria-label="Exact sizes">
        {open.sizes.map(([w, h], j) => (
          <button key={`${w}x${h}`} type="button" className="szf-chip" {...btn(sizeStart + j)} onClick={() => void apply(`size:${w}x${h}`)}>
            {w} × {h}
          </button>
        ))}
        {custom ? null : (
          <button type="button" className="szf-chip is-ghost" tabIndex={-1} onClick={() => setCustom({ w: "1366", h: "768" })}>
            Custom…
          </button>
        )}
      </div>
      {custom ? (
        <form
          className="szf-custom"
          onSubmit={(e) => {
            e.preventDefault();
            const t = customTarget(custom.w, custom.h);
            if ("error" in t) setNote(t.error);
            else void apply(t.target);
          }}
        >
          <input aria-label="Width in pixels" inputMode="numeric" value={custom.w} autoFocus onChange={(e) => setCustom({ ...custom, w: e.target.value })} />
          <span aria-hidden>×</span>
          <input aria-label="Height in pixels" inputMode="numeric" value={custom.h} onChange={(e) => setCustom({ ...custom, h: e.target.value })} />
          <button type="submit" className="szf-chip">Apply</button>
        </form>
      ) : null}

      {others.length ? (
        <>
          <div className="szf-label">Other monitor</div>
          <div className="szf-row" role="group" aria-label="Move to another monitor">
            {others.map((m, j) => (
              <button key={m.number} type="button" className="szf-chip" {...btn(monStart + j)} onClick={() => void apply(`monitor:${m.number}`)}>
                <Monitor size={12} aria-hidden /> Monitor {m.number}
              </button>
            ))}
          </div>
        </>
      ) : null}

      <div className="szf-foot">
        <button type="button" className="szf-chip is-ghost" {...btn(restoreIdx)} onClick={() => void apply("restore")}>
          <RotateCcw size={12} aria-hidden /> Restore
        </button>
        <button type="button" className="szf-chip is-ghost" {...btn(restoreIdx + 1)} onClick={() => void apply("windows-snap")}>
          Windows snap layouts
        </button>
      </div>
      {note ? <div className="szf-note" role="alert">{note}</div> : null}
    </div>
  );
};
