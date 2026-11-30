// Camera gestures: turns hand landmarks (MediaPipe's 21 points per frame) into a few deliberate
// gestures. Pure, no camera and no DOM, so it's tested with recorded and synthetic tracks
// (src/__tests__/gestures.test.ts). docs/GESTURES.md has the reasoning; in short:
//
// * Nothing happens until you WAKE Lens with an open palm held still for 0.6 s (the "clutch",
//   so scratching your nose or reaching for a cup never does anything). It sleeps again after
//   4 s without a gesture.
// * Swipes need a fast, mostly straight move of a fifth of the frame; pinches must close AND
//   open again; point and fist must be held. Thresholds have hysteresis, and every action is
//   followed by a cooldown, so one move never fires twice.
// * Directions are the person's own: the camera sees you mirrored, so moving your hand to your
//   right is "swipe_right" even though it moves left in the image.

export type Pt = [number, number, number];
export type Hand = Pt[];

export type Gesture = "wake" | "sleep" | "swipe_left" | "swipe_right" | "swipe_up" | "swipe_down" | "pinch" | "point" | "fist";

export type Pose = "palm" | "fist" | "point" | "pinch" | "other";

const WRIST = 0;
const TIPS = [8, 12, 16, 20];
const PIPS = [6, 10, 14, 18];

function d(a: Pt, b: Pt): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Wrist to middle-finger knuckle: the hand's size in the frame, so distance doesn't matter. */
export function handSize(h: Hand): number {
  return Math.max(1e-6, d(h[WRIST], h[9]));
}

/** A finger is out when its tip is clearly further from the wrist than its middle joint. */
export function extended(h: Hand, finger: number): boolean {
  return d(h[TIPS[finger]], h[WRIST]) > d(h[PIPS[finger]], h[WRIST]) * 1.18;
}

export function pinchRatio(h: Hand): number {
  return d(h[4], h[8]) / handSize(h);
}

export function pose(h: Hand, pinched = false): Pose {
  const out = [0, 1, 2, 3].map((f) => extended(h, f));
  const n = out.filter(Boolean).length;
  const size = handSize(h);
  // A fist curls the index tip back to the knuckles; in a pinch it reaches forward. Checked
  // first, because a fist also brings the thumb and index tips together.
  const indexReach = d(h[8], h[WRIST]) / size;
  if (n === 0 && indexReach < 1.05) return "fist";
  const pr = pinchRatio(h);
  // Pinch: thumb and index tips together (with hysteresis: in below 0.28, out above 0.42).
  if (pinched ? pr < 0.42 : pr < 0.28) return "pinch";
  if (n === 4) return "palm";
  if (n === 0) return "fist";
  if (out[0] && n === 1) return "point";
  return "other";
}

/** The middle of the palm, for swipes and for steering in games. */
export function palmCenter(h: Hand): [number, number] {
  const ids = [0, 5, 9, 13, 17];
  return [ids.reduce((s, i) => s + h[i][0], 0) / 5, ids.reduce((s, i) => s + h[i][1], 0) / 5];
}

export interface Options {
  /** 1 (needs bigger, clearer moves) – 5 (reacts to smaller ones). */
  sensitivity: number;
  /** Games and practice: no wake needed, and swipes are reported straight away. */
  alwaysAwake?: boolean;
}

interface Sample {
  t: number;
  x: number;
  y: number;
}

export class Classifier {
  awake = false;
  private awakeUntil = 0;
  private palmSince = -1;
  private holdSince = -1;
  private holdPose: Pose = "other";
  private cooldownUntil = 0;
  private track: Sample[] = [];
  private pinched = false;
  private pinchStart = 0;
  private pinchFrom: [number, number] = [0, 0];
  private lastPose: Pose = "other";
  constructor(private opts: Options) {}

  setOptions(o: Partial<Options>) {
    this.opts = { ...this.opts, ...o };
  }

  private get swipeDist(): number {
    // Fraction of the frame width a swipe must cover: 0.28 at sensitivity 1, 0.16 at 5.
    return 0.31 - 0.03 * Math.min(5, Math.max(1, this.opts.sensitivity));
  }

  /** The current pose (for the practice view). */
  get pose(): Pose {
    return this.lastPose;
  }

  /** Feeds one frame (`hand` null when no hand is in view). Returns the gestures it completed. */
  push(t: number, hand: Hand | null): Gesture[] {
    const out: Gesture[] = [];
    const awake = this.opts.alwaysAwake || this.awake;
    if (!this.opts.alwaysAwake && this.awake && t > this.awakeUntil) {
      this.awake = false;
      out.push("sleep");
    }
    if (!hand) {
      this.track = [];
      this.palmSince = -1;
      this.holdSince = -1;
      this.pinched = false;
      this.lastPose = "other";
      return out;
    }
    const p = pose(hand, this.pinched);
    this.lastPose = p;
    const [cx, cy] = palmCenter(hand);
    // Wake: an open palm, held still.
    if (!awake) {
      if (p === "palm") {
        if (this.palmSince < 0) {
          this.palmSince = t;
          this.track = [];
        }
        this.track.push({ t, x: cx, y: cy });
        this.track = this.track.filter((s) => t - s.t <= 600);
        const still = this.track.every((s) => Math.hypot(s.x - cx, s.y - cy) < 0.05);
        if (!still) this.palmSince = t;
        if (t - this.palmSince >= 600 && t >= this.cooldownUntil) {
          this.awake = true;
          this.awakeUntil = t + 4000;
          this.track = [];
          this.palmSince = -1;
          this.cooldownUntil = t + 400;
          out.push("wake");
        }
      } else {
        this.palmSince = -1;
      }
      return out;
    }
    if (t < this.cooldownUntil) {
      this.track = [];
      this.pinched = p === "pinch";
      return out;
    }
    const fire = (g: Gesture) => {
      out.push(g);
      this.cooldownUntil = t + 700;
      this.awakeUntil = t + 4000;
      this.track = [];
      this.holdSince = -1;
    };
    // Pinch: close, then open again within 0.7 s, without travelling far.
    if (p === "pinch" && !this.pinched) {
      this.pinched = true;
      this.pinchStart = t;
      this.pinchFrom = [cx, cy];
    } else if (p !== "pinch" && this.pinched) {
      this.pinched = false;
      const moved = Math.hypot(cx - this.pinchFrom[0], cy - this.pinchFrom[1]);
      if (t - this.pinchStart < 700 && moved < 0.08) {
        fire("pinch");
        return out;
      }
    }
    // Held poses: point (1 s), fist (1 s).
    if (p === "point" || p === "fist") {
      if (this.holdPose !== p || this.holdSince < 0) {
        this.holdPose = p;
        this.holdSince = t;
      } else if (t - this.holdSince >= 1000) {
        fire(p);
        return out;
      }
    } else {
      this.holdSince = -1;
    }
    // Swipes: open hand, fast and mostly straight, within 0.45 s.
    this.track.push({ t, x: cx, y: cy });
    this.track = this.track.filter((s) => t - s.t <= 450);
    if (p === "palm" || p === "other") {
      const first = this.track[0];
      const dx = cx - first.x;
      const dy = cy - first.y;
      const need = this.swipeDist;
      if (Math.abs(dx) > need && Math.abs(dx) > 2 * Math.abs(dy)) {
        // The image is mirrored: x falling is your hand moving to your right.
        fire(dx < 0 ? "swipe_right" : "swipe_left");
      } else if (Math.abs(dy) > need * 0.9 && Math.abs(dy) > 2 * Math.abs(dx)) {
        fire(dy < 0 ? "swipe_up" : "swipe_down");
      }
    }
    return out;
  }
}

/** Synthetic hands for tests and the practice view's demo: a pose at a palm position. */
export function synthHand(kind: Pose, x = 0.5, y = 0.5, scale = 0.18): Hand {
  const h: Hand = [];
  const at = (dx: number, dy: number): Pt => [x + dx * scale, y + dy * scale, 0];
  h[0] = at(0, 0.55);
  // Thumb.
  const thumbIn = kind === "pinch" || kind === "fist";
  h[1] = at(-0.25, 0.4);
  h[2] = at(-0.42, 0.22);
  h[3] = at(thumbIn ? -0.3 : -0.55, thumbIn ? 0.0 : 0.05);
  h[4] = kind === "pinch" ? at(-0.24, -0.42) : thumbIn ? at(-0.12, 0.05) : at(-0.66, -0.08);
  const fx = [-0.24, -0.06, 0.1, 0.25];
  for (let f = 0; f < 4; f++) {
    const base = 5 + f * 4;
    const out = kind === "palm" || (kind === "point" && f === 0) || (kind === "pinch" && f > 0);
    h[base] = at(fx[f], -0.05);
    h[base + 1] = at(fx[f], -0.3);
    if (out) {
      h[base + 2] = at(fx[f], -0.48);
      h[base + 3] = at(fx[f], -0.62);
    } else if (kind === "pinch" && f === 0) {
      h[base + 2] = at(fx[f] - 0.01, -0.45);
      h[base + 3] = at(-0.24, -0.43);
    } else {
      h[base + 2] = at(fx[f], -0.12);
      h[base + 3] = at(fx[f], 0.02);
    }
  }
  return h;
}

/** MediaPipe's hand skeleton, for drawing the practice view (bones as point index pairs). */
export const BONES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];
