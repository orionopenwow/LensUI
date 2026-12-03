// Camera gestures classifier (src/gestures/classify.ts): poses, the wake clutch, swipes in the
// person's own direction, pinch, holds, cooldowns, and near-misses that must do nothing.
import { describe, expect, test } from "bun:test";
import { Classifier, pose, synthHand, type Gesture, type Hand } from "../gestures/classify";

function run(c: Classifier, frames: [number, Hand | null][]): Gesture[] {
  return frames.flatMap(([t, h]) => c.push(t, h));
}
const still = (kind: Parameters<typeof synthHand>[0], from: number, to: number, x = 0.5, y = 0.5): [number, Hand][] => {
  const f: [number, Hand][] = [];
  for (let t = from; t <= to; t += 66) f.push([t, synthHand(kind, x, y)]);
  return f;
};
const move = (kind: Parameters<typeof synthHand>[0], from: number, ms: number, x0: number, y0: number, x1: number, y1: number): [number, Hand][] => {
  const f: [number, Hand][] = [];
  const n = Math.max(2, Math.round(ms / 66));
  for (let i = 0; i <= n; i++) f.push([from + (i * ms) / n, synthHand(kind, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n)]);
  return f;
};
const woken = () => {
  const c = new Classifier({ sensitivity: 3 });
  expect(run(c, still("palm", 0, 700))).toEqual(["wake"]);
  return c;
};

describe("poses", () => {
  test("synthetic hands read as the pose they show", () => {
    for (const k of ["palm", "fist", "point", "pinch"] as const) expect(pose(synthHand(k))).toBe(k);
  });
  test("pose doesn't depend on how far the hand is from the camera", () => {
    expect(pose(synthHand("palm", 0.5, 0.5, 0.08))).toBe("palm");
    expect(pose(synthHand("fist", 0.5, 0.5, 0.35))).toBe("fist");
  });
});

describe("the wake clutch", () => {
  test("nothing fires before an open palm is held still", () => {
    const c = new Classifier({ sensitivity: 3 });
    expect(run(c, move("palm", 0, 300, 0.8, 0.5, 0.3, 0.5))).toEqual([]);
    expect(run(c, still("pinch", 400, 900))).toEqual([]);
    expect(c.awake).toBe(false);
  });
  test("a waving palm doesn't wake (it has to be still)", () => {
    const c = new Classifier({ sensitivity: 3 });
    const f: [number, Hand][] = [];
    for (let t = 0; t < 1500; t += 66) f.push([t, synthHand("palm", 0.5 + 0.08 * Math.sin(t / 80), 0.5)]);
    expect(run(c, f)).toEqual([]);
  });
  test("sleeps again after 4 s", () => {
    const c = woken();
    const empty: [number, null][] = [];
    for (let t = 800; t < 4900; t += 66) empty.push([t, null]);
    expect(run(c, empty)).toContain("sleep");
    expect(c.awake).toBe(false);
  });
});

describe("gestures once awake", () => {
  test("swipes in the person's own direction (the image is mirrored)", () => {
    let c = woken();
    // Image x falls: the hand moved to the person's right.
    expect(run(c, move("palm", 1200, 300, 0.75, 0.5, 0.35, 0.5))).toEqual(["swipe_right"]);
    c = woken();
    expect(run(c, move("palm", 1200, 300, 0.3, 0.5, 0.7, 0.5))).toEqual(["swipe_left"]);
    c = woken();
    expect(run(c, move("palm", 1200, 300, 0.5, 0.75, 0.5, 0.4))).toEqual(["swipe_up"]);
  });
  test("one swipe fires once (cooldown), slow drifts never fire", () => {
    let c = woken();
    const got = run(c, [...move("palm", 1200, 300, 0.8, 0.5, 0.3, 0.5), ...move("palm", 1520, 200, 0.3, 0.5, 0.25, 0.5)]);
    expect(got).toEqual(["swipe_right"]);
    c = woken();
    expect(run(c, move("palm", 1200, 2500, 0.8, 0.5, 0.3, 0.5))).toEqual([]);
  });
  test("diagonal waves are ignored", () => {
    const c = woken();
    expect(run(c, move("palm", 1200, 300, 0.7, 0.7, 0.45, 0.45))).toEqual([]);
  });
  test("pinch must close and open again", () => {
    const c = woken();
    expect(run(c, [...still("palm", 1000, 1100), ...still("pinch", 1166, 1400), ...still("palm", 1466, 1600)])).toEqual(["pinch"]);
    // Held closed for long: not a click-pinch.
    const c2 = woken();
    expect(run(c2, [...still("pinch", 1000, 2200), ...still("palm", 2266, 2400)])).toEqual([]);
  });
  test("point and fist must be held a second", () => {
    let c = woken();
    expect(run(c, still("point", 1000, 1500))).toEqual([]);
    c = woken();
    expect(run(c, still("point", 1000, 2300))).toEqual(["point"]);
    c = woken();
    expect(run(c, still("fist", 1000, 2300))).toEqual(["fist"]);
  });
  test("losing the hand mid-move cancels it", () => {
    const c = woken();
    const f = move("palm", 1200, 200, 0.8, 0.5, 0.64, 0.5);
    expect(run(c, [...f, [1450, null], ...move("palm", 1500, 150, 0.64, 0.5, 0.5, 0.5)])).toEqual([]);
  });
  test("games skip the wake step", () => {
    const c = new Classifier({ sensitivity: 3, alwaysAwake: true });
    expect(run(c, move("palm", 0, 300, 0.75, 0.5, 0.35, 0.5))).toEqual(["swipe_right"]);
  });
});
