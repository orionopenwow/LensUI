// First-time hints (src/ui/hints.ts, src/ui/Hint.tsx): the Settings "Can't find a setting?" card
// would not close. The backend's id check (src-tauri/src/guide/mod.rs valid_id) had no ':', so
// every "hint:<id>" and "hint:off" was dropped on save and the card came straight back; stale
// copies of the progress file in other panels could also undo a close.
import { beforeEach, describe, expect, mock, test } from "bun:test";

// A stand-in for the backend progress file, sanitised the way the Rust side does it.
const ID = /^[A-Za-z0-9_.:-]{1,80}$/;
let disk: any = null;
let failWrites = false;
let writes = 0;
const sanitise = (p: any) => ({ ...p, dismissedTips: (p.dismissedTips ?? []).filter((s: string) => ID.test(s)), used: (p.used ?? []).filter((s: string) => ID.test(s)) });
const invoke = async (cmd: string, args?: any) => {
  if (cmd === "guide_progress_get") return disk;
  if (cmd === "guide_progress_set") {
    if (failWrites) throw new Error("disk full");
    writes++;
    // Writes take a moment, so overlapping changes would race without the queue.
    await new Promise((r) => setTimeout(r, 5));
    disk = sanitise(args.progress);
    return disk;
  }
  return null;
};
const emitted: string[] = [];
mock.module("@tauri-apps/api/core", () => ({ invoke, convertFileSrc: (p: string) => p, transformCallback: () => 0, isTauri: () => false }));
mock.module("@tauri-apps/api/event", () => ({ listen: async () => () => {}, emit: async (name: string) => void emitted.push(name), emitTo: async () => {} }));

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { loadProgress, updateProgress } from "../guide/progress";
import { EMPTY_PROGRESS } from "../guide/types";
import { HINTS_EVENT, HINTS_OFF, closedThisSession, dismissHint, hintKey, hintVisible, onHintsChanged, setHintsOn } from "../ui/hints";

beforeEach(() => {
  disk = { ...EMPTY_PROGRESS };
  failWrites = false;
  writes = 0;
  emitted.length = 0;
});

describe("closing a hint", () => {
  test("× saves the close, so the hint stays gone after a restart", async () => {
    await dismissHint("settings-intro");
    const back = await loadProgress();
    expect(back.dismissedTips).toContain(hintKey("settings-intro"));
    expect(hintVisible(back, "settings-intro")).toBe(false);
    expect(hintVisible(back, "command-intro")).toBe(true);
  });

  test("it hides in this window at once, even when the save fails", async () => {
    failWrites = true;
    const g = globalThis as any;
    const ls = g.localStorage;
    g.localStorage = { getItem: () => null, setItem: () => { throw new Error("blocked"); } };
    try {
      await dismissHint("save-fails").catch(() => {});
      expect(closedThisSession("save-fails")).toBe(true);
    } finally {
      g.localStorage = ls;
    }
  });

  test("other windows hear about it", async () => {
    let heard = 0;
    const off = onHintsChanged(() => heard++);
    await dismissHint("lens-magic-intro");
    off();
    expect(heard).toBeGreaterThan(0);
    expect(emitted).toContain(HINTS_EVENT);
  });
});

describe("Hide all tips", () => {
  test("turns every hint off and is saved; the switch turns them back on", async () => {
    await setHintsOn(false);
    let p = await loadProgress();
    expect(p.dismissedTips).toContain(HINTS_OFF);
    expect(hintVisible(p, "anything")).toBe(false);
    expect(closedThisSession("anything")).toBe(true);
    await setHintsOn(true);
    p = await loadProgress();
    expect(p.dismissedTips).not.toContain(HINTS_OFF);
    expect(closedThisSession("never-closed")).toBe(false);
  });
});

describe("one progress file, many windows", () => {
  test("changes start from the file, so a stale panel can't undo a close", async () => {
    await dismissHint("command-intro");
    // The Guide card opened before the close and now flips Tip of the day.
    const saved = await updateProgress((fresh) => ({ ...fresh, tipOfTheDay: true }));
    expect(saved.tipOfTheDay).toBe(true);
    expect(saved.dismissedTips).toContain(hintKey("command-intro"));
  });

  test("overlapping changes from one window all land", async () => {
    await Promise.all([dismissHint("a"), dismissHint("b"), updateProgress((p) => ({ ...p, used: [...p.used, "lens-magic"] }))]);
    const p = await loadProgress();
    expect(p.dismissedTips).toEqual(expect.arrayContaining([hintKey("a"), hintKey("b")]));
    expect(p.used).toContain("lens-magic");
    expect(writes).toBe(3);
  });
});

describe("every hint in the app can be saved", () => {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) {
        if (f !== "__tests__") walk(p);
      } else if (/\.tsx$/.test(f)) files.push(p);
    }
  };
  walk(join(import.meta.dir, ".."));
  const ids = files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/<Hint\s+id="([^"]+)"/g)].map((m) => m[1]));

  test("the Settings, Command and Lens Magic hints are all found", () => {
    expect(ids).toEqual(expect.arrayContaining(["settings-intro", "command-intro", "lens-magic-intro"]));
  });

  test("each saved key passes the backend's id check", () => {
    const rust = readFileSync(join(import.meta.dir, "../../src-tauri/src/guide/mod.rs"), "utf8");
    const check = rust.slice(rust.indexOf("fn valid_id"), rust.indexOf("fn clean_list"));
    expect(check).toContain("':'");
    for (const id of [...ids, "off"]) expect(ID.test(hintKey(id))).toBe(true);
  });
});

describe("the Settings tip", () => {
  const src = readFileSync(join(import.meta.dir, "../surfaces/ControlCenterSurface.tsx"), "utf8");
  const hint = src.slice(src.indexOf('<Hint\n            id="settings-intro"'), src.indexOf("</Hint>", src.indexOf('id="settings-intro"')));
  test("Ask the Guide opens the Guide", () => {
    expect(hint).toContain('label: "Ask the Guide", onClick: () => void openGuide()');
  });
  test("the Guide opens when asked, even while it is off", () => {
    const drawer = readFileSync(join(import.meta.dir, "../guide/GuideDrawer.tsx"), "utf8");
    expect(drawer).toContain("enabled: true");
    expect(drawer).not.toContain("if (p.enabled) setOpen(true)");
  });
  test("the copy is short", () => {
    const body = (hint.match(/\}\}\s*>\s*([\s\S]*)$/)?.[1] ?? "").trim();
    expect(body.length).toBeGreaterThan(20);
    expect(body.length).toBeLessThan(100);
  });
});
