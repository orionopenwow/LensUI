// Chaos wrapper around the parity mock (tools/parity/mock/core.ts), used by the robustness suites
// (docs/TESTING.md). Everything is forwarded unchanged unless the page URL asks for chaos:
//   ?chaos=0.05   → 5 % of backend calls fail: half reject at once, half "time out" after 1.5 s
//   ?seed=42      → deterministic failure pattern
// Failures are recorded on window.__lensChaos so the suite can report which commands it broke.
import * as real from "../../parity/mock/core";

export const calls = real.calls;
export const convertFileSrc = real.convertFileSrc;
export const isTauri = real.isTauri;

const params = new URLSearchParams(location.search);
const rate = Math.min(Math.max(Number(params.get("chaos") || 0), 0), 1);
// Scramble the seed (splitmix-style) so small seeds don't start with a run of tiny numbers that
// would always fail the very first calls.
let seed = (Math.imul((Number(params.get("seed") || 1) >>> 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
function rand(): number {
  // xorshift32: repeatable across runs and browsers.
  seed ^= seed << 13;
  seed >>>= 0;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  seed >>>= 0;
  return seed / 0x100000000;
}

// Commands whose failure would only break the harness itself, not the app's error handling.
const NEVER_FAIL = new Set(["get_config", "surface_ready_cmd"]);
const W = globalThis as any;
for (let i = 0; i < 16; i++) rand();
W.__lensChaos = { rate, failed: [] as string[], timedOut: [] as string[] };
// window.__lensFailOnce = { hide_surface: 1 } makes the next call(s) of that command reject (the
// hyper suite's stuck-state rows check that a refused hide is tried again). Logged like any call.
W.__lensFailOnce = {} as Record<string, number>;

export async function invoke<T = any>(cmd: string, args?: any): Promise<T> {
  if ((W.__lensFailOnce[cmd] ?? 0) > 0) {
    W.__lensFailOnce[cmd]--;
    real.calls.push(cmd);
    real.callLog.push({ cmd, args: args ?? {} });
    throw new Error(`${cmd} was refused (test)`);
  }
  if (rate > 0 && !NEVER_FAIL.has(cmd)) {
    const r = rand();
    if (r < rate / 2) {
      W.__lensChaos.failed.push(cmd);
      throw new Error(`chaos: ${cmd} failed`);
    }
    if (r < rate) {
      W.__lensChaos.timedOut.push(cmd);
      await new Promise((res) => setTimeout(res, 1500));
      throw new Error(`chaos: ${cmd} timed out`);
    }
  }
  const result = await real.invoke<T>(cmd, args);
  // ?icons=1: every app gets a real-looking bitmap icon (a 48 px square tile holding a magenta
  // badge, like SHIL_EXTRALARGE hands back), so suites can check icons stay square and crisp
  // (tools/robust/dock-icons.mjs). Without it the Dock draws its fallback glyphs.
  if (params.get("icons") === "1") {
    if (cmd === "get_icon_for_path") return fakeAppIcon(String(args?.path ?? "")) as T;
    if (cmd === "get_running_windows" && Array.isArray(result)) {
      return (result as any[]).map((w) => ({ ...w, iconDataUrl: w.iconDataUrl ?? fakeAppIcon(String(w.exePath ?? w.processName ?? "")) })) as T;
    }
  }
  // ?scene=<id>: show a Playground scene as the wallpaper (tools/perf, tools/visual).
  const scene = params.get("scene");
  if (scene && cmd === "get_wallpaper_state_cmd" && result) {
    const r = result as any;
    return { ...r, settings: { ...r.settings, enabled: true, scene, playgroundCalm: false } } as T;
  }
  return result;
}

const ICON_HUES = [8, 38, 128, 196, 228];
/** A 48 x 48 icon as an SVG data URL: a coloured rounded tile with a magenta disc (no tile hue is
 * near magenta, so tools/robust/dock-icons.mjs can find the disc on screen). */
function fakeAppIcon(key: string): string {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = ICON_HUES[h % ICON_HUES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><rect x="2" y="2" width="44" height="44" rx="10" fill="hsl(${hue} 80% 50%)"/><circle cx="24" cy="24" r="12" fill="#f0f"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}
