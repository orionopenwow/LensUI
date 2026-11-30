// Settings saves as patches: only what this window changed reaches the backend.
//
// Every Lens window keeps its own copy of the settings. Saving the whole copy (the old way) let a
// window with an older copy quietly put back what another window had just changed: the Dock
// saving a pin order could undo a switch flipped in Settings a moment earlier, and a window that
// was saving while another window's change arrived dropped that change and then overwrote it.
// Now a window sends only the fields it changed, and the backend merges them into the current
// settings (`save_config_patch_cmd`, config::apply_patch).

/** A partial settings object: nested objects are partial too; arrays and values replace. */
export type ConfigPatch = { [key: string]: unknown };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((v, i) => same(v, bb[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
  for (const k of keys) if (!same(ao[k], bo[k])) return false;
  return true;
}

/**
 * What changed from `prev` to `next`, or null when nothing did. Objects are compared field by
 * field; an array or a value that differs is sent whole. A field missing from `next` is left
 * alone (never sent as a deletion).
 */
export function diffConfig(prev: unknown, next: unknown): ConfigPatch | null {
  if (!isObject(next)) return null;
  if (!isObject(prev)) return { ...next };
  const out: ConfigPatch = {};
  for (const [k, v] of Object.entries(next)) {
    if (v === undefined) continue;
    const p = prev[k];
    if (isObject(v) && isObject(p)) {
      const sub = diffConfig(p, v);
      if (sub) out[k] = sub;
    } else if (!same(p, v)) {
      out[k] = v;
    }
  }
  return Object.keys(out).length ? out : null;
}

/** `b` laid over `a` (b wins), both patches. */
export function mergePatch(a: ConfigPatch | null, b: ConfigPatch | null): ConfigPatch | null {
  if (!a) return b ? { ...b } : null;
  if (!b) return { ...a };
  const out: ConfigPatch = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const cur = out[k];
    out[k] = isObject(cur) && isObject(v) ? mergePatch(cur, v) : v;
  }
  return out;
}

/** `patch` applied to `base` (a new object; `base` is not changed). */
export function applyPatch<T>(base: T, patch: ConfigPatch | null): T {
  if (!patch || !isObject(base)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch)) {
    const cur = out[k];
    out[k] = isObject(cur) && isObject(v) ? applyPatch(cur, v) : v;
  }
  return out as T;
}
