// "Keep icons clear of the Dock" in the Desktop drawer: off by default, so Lens never touches the
// person's own icon layout unless they ask. On, it moves only the icons the Dock or a Top Bar
// covers, and puts them back when it's turned off or Lens closes (src-tauri/src/icon_room).
import React from "react";
import { invoke } from "@tauri-apps/api/core";
import { Toggle } from "../../ui";
import { quiet } from "../../ui/oops";

export interface IconRoomStatus {
  on: boolean;
  moved: number;
  stuck: number;
  autoArrange: boolean;
  problem: string;
}

/** Pure: the line under the switch, from what Lens did last. */
export function iconsClearDesc(on: boolean, s: IconRoomStatus | null): string {
  const base = on
    ? "Icons under the Dock or Top Bar move to the nearest free spot. They go back when you turn this off or close Lens."
    : "Off: your icons stay exactly where you put them. On, Lens moves only the ones the Dock or Top Bar covers.";
  if (!on || !s || !s.on) return base;
  if (s.problem) return s.problem;
  if (s.autoArrange) return "Windows is arranging your desktop icons itself (Auto arrange icons), so Lens leaves them where they are.";
  const n = (k: number) => (k === 1 ? "1 icon" : `${k} icons`);
  const parts: string[] = [];
  if (s.moved > 0) parts.push(`${n(s.moved)} moved out from under the bars.`);
  if (s.stuck > 0) parts.push(`${n(s.stuck)} still covered: there's no free spot. Organise your desktop to make room.`);
  return parts.length ? `${parts.join(" ")} They go back when you turn this off or close Lens.` : base;
}

export const IconsClear: React.FC<{ on: boolean; onChange: (v: boolean) => void }> = ({ on, onChange }) => {
  const [status, setStatus] = React.useState<IconRoomStatus | null>(null);
  React.useEffect(() => {
    if (!on) return;
    let alive = true;
    const read = () =>
      void invoke<IconRoomStatus>("icon_room_status")
        .then((s) => alive && setStatus(s))
        .catch(quiet); // background status; the switch works without it
    read();
    const t = window.setInterval(read, 3000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [on]);
  // One quiet line; the explanation is a tooltip on its name, and a second line appears only when Lens has
  // something to report (icons moved, still covered, or a problem).
  const desc = iconsClearDesc(on, status);
  const report = on && desc !== iconsClearDesc(true, null);
  return (
    <div className="dfo-iconroom">
      <div className="dfo-iconroom-text">
        <span id="dfo-iconroom" data-tip={iconsClearDesc(on, null)} data-tip-pos="below">
          Keep icons clear of the Dock
        </span>
        {report && <span className="dfo-fine">{desc}</span>}
      </div>
      <Toggle labelledBy="dfo-iconroom" checked={on} onChange={onChange} />
    </div>
  );
};
