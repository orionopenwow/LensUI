// useSurfaceTransition: enter and exit for a whole surface window, coordinated with the backend.
//
// Rule (docs/SMOOTHNESS.md, D2/D3): the native window never changes while the page animates.
//   Show: the backend places the window at its final size while it is still hidden, shows it, then
//         says "open"; the page (which was left in its entry pose, fully transparent, when it last
//         closed) glides in.
//   Hide: the backend says "closing"; the page glides out and reports back (`surface_exit_done_cmd`);
//         only then is the window hidden. A fallback timer in the backend covers a stuck page.
// A page hidden mid-animation therefore always ends on a transparent frame, which is also the first
// frame WebView2 shows next time (it does not paint while hidden).
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { duration } from "./tokens";

export type SurfacePhase = "is-open" | "is-pre-open" | "is-closing";

interface GlideEvent {
  label: string;
  state: "pre" | "open" | "closing";
  /** Present on "closing": echo it back so a stale exit can't hide a reopened window. */
  gen?: number;
}

/** After the exit has had its time, wait for one more painted frame, then tell the backend. */
function acknowledgeExit(label: string, generation: number, timer: { current: number }) {
  window.clearTimeout(timer.current);
  // The exit runs for --lens-dur-close; the extra frame lets the last, see-through frame paint.
  timer.current = window.setTimeout(() => {
    requestAnimationFrame(() => {
      invoke("surface_exit_done_cmd", { label, generation }).catch(() => {});
    });
  }, duration("close") + 8);
}

/**
 * The reporting half on its own, for pages that already take their phase from `useSurfaceGlide`:
 * when the backend says "closing", answer once the exit has finished so the window is hidden on a
 * finished frame instead of after a fixed delay.
 */
export function useSurfaceExitAck(label: string) {
  useEffect(() => {
    const timer = { current: 0 };
    const unlisten = listen<GlideEvent>("lens://surface-glide", (e) => {
      const p = e.payload;
      if (!p || p.label !== label) return;
      if (p.state === "closing" && typeof p.gen === "number") acknowledgeExit(label, p.gen, timer);
      else window.clearTimeout(timer.current);
    });
    return () => {
      window.clearTimeout(timer.current);
      unlisten.then((fn) => fn());
    };
  }, [label]);
}

export function useSurfaceTransition(label: string): SurfacePhase {
  const [phase, setPhase] = useState<SurfacePhase>("is-open");
  const exitTimer = useRef(0);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    const open = () => {
      window.clearTimeout(exitTimer.current);
      setPhase("is-pre-open");
      // Two frames: one to commit the entry pose, one so the transition has a start value.
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setPhase("is-open"));
      });
    };
    const unlisten = listen<GlideEvent>("lens://surface-glide", (e) => {
      const p = e.payload;
      if (!p || p.label !== label) return;
      if (p.state === "closing") {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
        setPhase("is-closing");
        if (typeof p.gen === "number") acknowledgeExit(label, p.gen, exitTimer);
      } else if (p.state === "pre") {
        window.clearTimeout(exitTimer.current);
        setPhase("is-pre-open");
      } else {
        open();
      }
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(exitTimer.current);
      unlisten.then((fn) => fn());
    };
  }, [label]);

  return phase;
}
