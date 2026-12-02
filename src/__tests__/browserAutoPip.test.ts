// Mini player in Lens Browser: which video pops out when you switch tabs (and with the button).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(import.meta.dir, "../../src-tauri/src/browser/auto_pip.js"), "utf8");
const pick: (videos: any[], opts?: { manual?: boolean }) => any = new Function(`${src}; return lensPipPick;`)();

const video = (o: Partial<{ paused: boolean; ended: boolean; muted: boolean; loop: boolean; autoplay: boolean; w: number; h: number; readyState: number; videoWidth: number; disablePictureInPicture: boolean; name: string }> = {}) => ({
  paused: false, ended: false, muted: false, loop: false, autoplay: false, readyState: 4, videoWidth: 1280, disablePictureInPicture: false, ...o,
  getBoundingClientRect: () => ({ width: o.w ?? 640, height: o.h ?? 360 }),
});

describe("switching tabs", () => {
  test("the video you're watching pops out", () => {
    const v = video({ name: "main" });
    expect(pick([v])).toBe(v);
  });
  test("a paused or finished video stays in the page", () => {
    expect(pick([video({ paused: true })])).toBeNull();
    expect(pick([video({ ended: true })])).toBeNull();
  });
  test("silent background loops and muted autoplay previews never pop out", () => {
    expect(pick([video({ muted: true, loop: true })])).toBeNull();
    expect(pick([video({ muted: true, autoplay: true })])).toBeNull();
  });
  test("a muted video you started yourself still pops out", () => {
    const v = video({ muted: true });
    expect(pick([v])).toBe(v);
  });
  test("tiny players and videos with no picture yet are skipped", () => {
    expect(pick([video({ w: 160, h: 90 })])).toBeNull();
    expect(pick([video({ readyState: 1 })])).toBeNull();
    expect(pick([video({ videoWidth: 0 })])).toBeNull();
  });
  test("a page that turns picture in picture off is respected", () => {
    expect(pick([video({ disablePictureInPicture: true })])).toBeNull();
  });
  test("the biggest playing video wins", () => {
    const small = video({ w: 320, h: 180 });
    const big = video({ w: 1280, h: 720 });
    expect(pick([small, big])).toBe(big);
  });
});

describe("the address bar button", () => {
  test("takes a paused video too, playing ones first", () => {
    const paused = video({ paused: true, w: 1280, h: 720 });
    const playing = video({ w: 200, h: 100, muted: true, loop: true });
    expect(pick([paused], { manual: true })).toBe(paused);
    expect(pick([paused, playing], { manual: true })).toBe(playing);
  });
  test("still respects a page that turns it off", () => {
    expect(pick([video({ disablePictureInPicture: true })], { manual: true })).toBeNull();
  });
});
