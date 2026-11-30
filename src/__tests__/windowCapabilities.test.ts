// Every Lens window must be covered by the app capability, or every call its page makes is refused
// (PR 201: the other displays' Docks; the desktop lyrics line was missing for the same reason).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const cap = JSON.parse(readFileSync("src-tauri/capabilities/default.json", "utf8")) as { windows: string[] };
const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")) as { app: { windows: { label: string }[] } };

const covered = (label: string) =>
  cap.windows.some((p) => (p.endsWith("*") ? label.startsWith(p.slice(0, -1)) : p === label));

// Windows built in code (not from tauri.conf.json), with an example of each dynamic label.
const BUILT_IN_CODE = ["lyricsline", "presence", "presencebar", "playground-idle", "dock-1", "topbar-1", "snip-pin-1", "snip-rec", "snip-recbar", "coreapp-battery"];

describe("window capabilities", () => {
  test("every window in tauri.conf.json is covered", () => {
    expect(conf.app.windows.map((w) => w.label).filter((l) => !covered(l))).toEqual([]);
  });
  test("every window built in code is covered", () => {
    expect(BUILT_IN_CODE.filter((l) => !covered(l))).toEqual([]);
  });
});
