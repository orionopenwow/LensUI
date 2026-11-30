// The Top Bar's Lens Magic button (it replaced the "?" in 0.6): the Lens orb. A press opens the
// Lens Magic flyout under the bar (src-tauri/src/commands/lens_magic.rs); a second press closes it.
// Until Lens Magic has been opened once, a soft ring says it's new; it never comes back after that.
import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { LensCloud } from "../presence/LensCloud";
import { loadProgress } from "../guide/progress";
import { logFail, quiet } from "../failsafe/calls";
import { screenPoint } from "../ui/screenPoint";

/** The flyout sends this the first time it opens, so the button can drop its "new" ring. */
export const USED_EVENT = "lens://lensmagic-used";
/** The id kept in the Guide's local "used" list (src/guide/progress.ts). */
export const USED_ID = "lens-magic";

export const LensMagicButton: React.FC = () => {
  const ref = useRef<HTMLButtonElement>(null);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    loadProgress()
      .then((p) => setFresh(!p.used.includes(USED_ID)))
      .catch(quiet);
    const un = listen(USED_EVENT, () => setFresh(false));
    return () => {
      void un.then((f) => f());
    };
  }, []);
  const open = () => {
    const r = ref.current?.getBoundingClientRect();
    // The button's centre on screen in physical pixels, so the flyout opens right under it (also on
    // a Top Bar on another display with other scaling).
    const anchor = r ? screenPoint(r.left + r.width / 2, r.top).then((p) => p.x) : Promise.resolve(null);
    void anchor
      .then((anchorX) => invoke("toggle_lens_magic", { anchorX }))
      .catch(logFail("Top Bar", "open Lens Magic"));
  };
  return (
    <button
      ref={ref}
      type="button"
      className={`topbar-icon-btn lmg-topbar-btn ${fresh ? "is-new" : ""}`}
      data-guide-id="topbar.magic"
      aria-label="Lens Magic: help and actions for what's on screen"
      onClick={open}
    >
      <span className="lmg-topbar-orb" aria-hidden="true">
        <LensCloud />
      </span>
    </button>
  );
};
