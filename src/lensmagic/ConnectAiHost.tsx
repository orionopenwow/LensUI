// Mounted once in the Settings window. Anything there opens the Connect AI pop-out with
// openConnectAi(button); the orb's engine pill and other windows deep-link to "ai#connect".
import React, { useEffect, useSyncExternalStore } from "react";
import { listen } from "@tauri-apps/api/event";
import type { LensConfig } from "../types/lens";
import type { Box } from "../ui/motion/flip";

const ConnectAiSheet = React.lazy(() => import("./ConnectAiSheet").then((m) => ({ default: m.ConnectAiSheet })));

type Open = { from: Box | null; seq: number } | null;
let current: Open = null;
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** Opens the pop-out, growing from `trigger` when given (DESIGN.md §5.3). */
export function openConnectAi(trigger?: Element | null) {
  const r = trigger?.getBoundingClientRect();
  current = { from: r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null, seq: ++seq };
  emit();
}

export function closeConnectAi() {
  current = null;
  emit();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

export const ConnectAiHost: React.FC<{
  config: LensConfig;
  updateConfig: (c: LensConfig) => void;
  /** The Settings deep link asked for it (`ai#connect`). */
  requested: boolean;
}> = ({ config, updateConfig, requested }) => {
  const open = useSyncExternalStore(subscribe, () => current);
  useEffect(() => {
    if (requested) openConnectAi();
  }, [requested]);
  // The same deep link again while Settings is open (the section doesn't change): open again.
  useEffect(() => {
    const un = listen<string>("lens://settings-tab", (e) => {
      if (e.payload === "ai#connect") openConnectAi();
    });
    return () => {
      un.then((f) => f());
    };
  }, []);
  if (!open) return null;
  return (
    <React.Suspense fallback={null}>
      <ConnectAiSheet key={open.seq} config={config} updateConfig={updateConfig} from={open.from} onClose={closeConnectAi} />
    </React.Suspense>
  );
};
