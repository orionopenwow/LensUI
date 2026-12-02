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

// ----- Which copy an edit was made from -----
//
// Controls build their change from the settings they were rendered with: `updateConfig({ ...config,
// x })`. A control whose closure is older than the newest settings (a slider that commits 140 ms
// after the last drag, a picker that applies once clicks settle, a handler kept in a ref) used to
// hand over a copy that still held the old values of everything changed since. Diffed against the
// newest settings, those old values went out as changes too: drag a slider, click a switch, and
// the slider's late commit switched it back. That is the "I clicked it and it didn't stick" bug.
//
// The fix: diff an edit against the copy it was made from. Every copy a window shows gets its own
// top-level objects (`freshTop`), and an edit keeps the objects it didn't touch (`{ ...config }`),
// so the copy whose objects the edit still holds is the one it came from (`pickBase`).

const freshValue = (v: unknown): unknown => (Array.isArray(v) ? [...v] : isObject(v) ? { ...v } : v);

/** A copy of `c` whose top-level objects and arrays are new (their contents are shared). */
export function freshTop<T>(c: T): T {
  if (!isObject(c)) return c;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) out[k] = freshValue(v);
  return out as T;
}

/**
 * The copy in `shownCopies` (oldest first) that `next` was built from: the newest copy that holds
 * every top-level object `next` shares with any shown copy. Null when no single copy does (a deep
 * copy, or an edit that puts back objects from an older copy on purpose, as "go back to the first
 * theme" does): the caller then falls back to the newest copy.
 */
export function pickBase<T>(next: T, shownCopies: readonly T[]): T | null {
  if (!isObject(next)) return null;
  const copies = (shownCopies as readonly unknown[]).filter(isObject);
  const shared = Object.entries(next).filter(
    ([k, v]) => typeof v === "object" && v !== null && copies.some((c) => c[k] === v),
  );
  if (!shared.length) return null;
  for (let i = copies.length - 1; i >= 0; i--) {
    const c = copies[i];
    if (shared.every(([k, v]) => c[k] === v)) return c as unknown as T;
  }
  return null;
}

/**
 * `incoming` (an edit) as a change to `newest`: what the edit changed relative to the copy it was
 * made from, laid over the newest settings. With nothing shown yet, `incoming` as it is.
 */
export function rebaseEdit<T>(incoming: T, newest: T | null, shownCopies: readonly T[]): T {
  if (!newest) return incoming;
  const base = pickBase(incoming, shownCopies) ?? newest;
  return applyPatch(newest, diffConfig(base, incoming));
}
