import { listen } from "./event";
const noop = async () => {};
export function getCurrentWindow() {
  // `listen` on the window (events for this window) behaves like the global one in the harness.
  return new Proxy({}, { get: (_t, k) => (k === "label" ? "harness" : k === "onFocusChanged" ? async () => () => {} : k === "listen" ? listen : noop) });
}
/** Sizes are plain records in the harness (src/snip/Record.tsx builds one). */
export class LogicalSize {
  constructor(public width: number, public height: number) {}
}
export class PhysicalSize {
  constructor(public width: number, public height: number) {}
}
