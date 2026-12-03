// Lens Arcade game rules (docs/MOBILE.md › Lens Arcade). Pure and deterministic (seeded random),
// so they're unit-tested without a canvas; ArcadeSurface draws them and feeds the controls.
//
// Controls are the same for every input: a phone's stick and A/B buttons, your hand in front of
// the camera (left/right = x, pinch = A), or the keyboard (arrows / WASD, Space = A).

export interface Pad {
  /** -1 (left / up) … 1 (right / down). */
  x: number;
  y: number;
  a: boolean;
  b: boolean;
}

export const IDLE: Pad = { x: 0, y: 0, a: false, b: false };

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ Star Catcher

export interface Ship {
  id: string;
  x: number;
  color: string;
}
export interface Drop {
  x: number;
  y: number;
  kind: "star" | "gold" | "rock";
  vy: number;
}
export interface Stars {
  ships: Ship[];
  drops: Drop[];
  score: number;
  lives: number;
  t: number;
  spawnIn: number;
  over: boolean;
  /** Hits since the last frame: "star" | "gold" | "rock", for sounds and phone buzzes. */
  events: string[];
  rand: () => number;
}

export const SHIP_COLORS = ["#fafafa", "#60a5fa", "#34d399", "#f472b6"];
/** Playfield is 0–1 in both directions; ships sit at y = SHIP_Y. */
export const SHIP_Y = 0.9;
const SHIP_HALF = 0.045;

export function newStars(players: string[], seed = 7): Stars {
  const n = Math.max(1, players.length);
  return {
    ships: (players.length ? players : ["you"]).map((id, i) => ({ id, x: (i + 1) / (n + 1), color: SHIP_COLORS[i % SHIP_COLORS.length] })),
    drops: [],
    score: 0,
    lives: 3,
    t: 0,
    spawnIn: 0.4,
    over: false,
    events: [],
    rand: rng(seed),
  };
}

/** Advances Star Catcher by `dt` seconds. `pads` by ship id. */
export function stepStars(g: Stars, dt: number, pads: Record<string, Pad>): Stars {
  g.events = [];
  if (g.over) return g;
  g.t += dt;
  const speedUp = 1 + Math.min(1.6, g.t / 60);
  for (const s of g.ships) {
    const p = pads[s.id] ?? IDLE;
    s.x = Math.min(1 - SHIP_HALF, Math.max(SHIP_HALF, s.x + p.x * dt * 0.85));
  }
  g.spawnIn -= dt;
  if (g.spawnIn <= 0) {
    const r = g.rand();
    const kind: Drop["kind"] = r < 0.06 ? "gold" : r < 0.34 + Math.min(0.2, g.t / 300) ? "rock" : "star";
    g.drops.push({ x: 0.05 + g.rand() * 0.9, y: -0.05, kind, vy: (0.22 + g.rand() * 0.12) * speedUp });
    g.spawnIn = Math.max(0.22, 0.75 - g.t / 120) / Math.sqrt(g.ships.length);
  }
  const keep: Drop[] = [];
  for (const d of g.drops) {
    d.y += d.vy * dt;
    const caught = d.y >= SHIP_Y - 0.03 && d.y <= SHIP_Y + 0.03 && g.ships.some((s) => Math.abs(s.x - d.x) < SHIP_HALF + 0.02);
    if (caught) {
      if (d.kind === "rock") {
        g.lives -= 1;
        g.events.push("rock");
      } else {
        g.score += d.kind === "gold" ? 5 : 1;
        g.events.push(d.kind);
      }
      continue;
    }
    if (d.y < 1.08) keep.push(d);
  }
  g.drops = keep;
  if (g.lives <= 0) g.over = true;
  return g;
}

// ------------------------------------------------------------------ Paddle Duel

export interface Duel {
  /** Paddle centres, 0–1. */
  left: number;
  right: number;
  ball: { x: number; y: number; vx: number; vy: number };
  score: [number, number];
  /** Who plays each side; "cpu" when only one player joined. */
  sides: [string, string];
  serveIn: number;
  over: boolean;
  events: string[];
  rand: () => number;
}

export const WIN_SCORE = 7;
export const PADDLE_HALF = 0.09;
const PADDLE_X = 0.04;

export function newDuel(players: string[], seed = 3): Duel {
  return {
    left: 0.5,
    right: 0.5,
    ball: { x: 0.5, y: 0.5, vx: 0, vy: 0 },
    score: [0, 0],
    sides: [players[0] ?? "you", players[1] ?? "cpu"],
    serveIn: 1.2,
    over: false,
    events: [],
    rand: rng(seed),
  };
}

function serve(g: Duel, toward: 1 | -1) {
  const a = (g.rand() - 0.5) * 0.9;
  g.ball = { x: 0.5, y: 0.5, vx: toward * 0.42 * Math.cos(a), vy: 0.42 * Math.sin(a) };
}

export function stepDuel(g: Duel, dt: number, pads: Record<string, Pad>): Duel {
  g.events = [];
  if (g.over) return g;
  const move = (pos: number, side: 0 | 1) => {
    const who = g.sides[side];
    let v: number;
    if (who === "cpu") {
      // A fair computer: follows the ball, a little slower than a person can.
      const target = g.ball.vx * (side ? 1 : -1) > 0 ? g.ball.y : 0.5;
      v = Math.max(-1, Math.min(1, (target - pos) * 6)) * 0.62;
    } else {
      v = (pads[who] ?? IDLE).y;
    }
    return Math.min(1 - PADDLE_HALF, Math.max(PADDLE_HALF, pos + v * dt * 1.1));
  };
  g.left = move(g.left, 0);
  g.right = move(g.right, 1);
  if (g.serveIn > 0) {
    g.serveIn -= dt;
    if (g.serveIn <= 0) serve(g, g.score[0] <= g.score[1] ? 1 : -1);
    return g;
  }
  const b = g.ball;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (b.y < 0.02 || b.y > 0.98) {
    b.vy = -b.vy;
    b.y = Math.min(0.98, Math.max(0.02, b.y));
    g.events.push("wall");
  }
  const hit = (paddle: number) => Math.abs(b.y - paddle) < PADDLE_HALF + 0.015;
  if (b.vx < 0 && b.x <= PADDLE_X + 0.015 && b.x > PADDLE_X - 0.02 && hit(g.left)) {
    b.vx = Math.abs(b.vx) * 1.06;
    b.vy += (b.y - g.left) * 3;
    g.events.push("hit:0");
  } else if (b.vx > 0 && b.x >= 1 - PADDLE_X - 0.015 && b.x < 1 - PADDLE_X + 0.02 && hit(g.right)) {
    b.vx = -Math.abs(b.vx) * 1.06;
    b.vy += (b.y - g.right) * 3;
    g.events.push("hit:1");
  }
  if (b.x < -0.03 || b.x > 1.03) {
    const scorer = b.x < 0 ? 1 : 0;
    g.score[scorer] += 1;
    g.events.push(`point:${scorer}`);
    if (g.score[scorer] >= WIN_SCORE) g.over = true;
    else g.serveIn = 1;
    g.ball = { x: 0.5, y: 0.5, vx: 0, vy: 0 };
  }
  return g;
}

// ------------------------------------------------------------------ Lens Says

/** Moves Lens Says asks for. Each can be done on a phone or with a hand gesture. */
export type Move = "left" | "right" | "up" | "pinch";

export const MOVES: Record<Move, { phone: string; hand: string; gesture: string }> = {
  left: { phone: "Push the stick left", hand: "Swipe to your left", gesture: "swipe_left" },
  right: { phone: "Push the stick right", hand: "Swipe to your right", gesture: "swipe_right" },
  up: { phone: "Push the stick up", hand: "Swipe up", gesture: "swipe_up" },
  pinch: { phone: "Press A", hand: "Pinch thumb and finger", gesture: "pinch" },
};

export interface Says {
  seq: Move[];
  /** How far through the sequence the player has repeated. */
  at: number;
  /** "show" while Lens plays the sequence, "turn" while the player repeats it. */
  phase: "show" | "turn" | "over";
  round: number;
  rand: () => number;
}

export function newSays(seed = 11): Says {
  const g: Says = { seq: [], at: 0, phase: "show", round: 0, rand: rng(seed) };
  nextRound(g);
  return g;
}

export function nextRound(g: Says) {
  const all: Move[] = ["left", "right", "up", "pinch"];
  g.seq.push(all[Math.floor(g.rand() * all.length)]);
  g.at = 0;
  g.round = g.seq.length;
  g.phase = "show";
}

/** The player did a move. Returns "good", "round" (round complete), "wrong" or "ignored". */
export function saysInput(g: Says, m: Move): "good" | "round" | "wrong" | "ignored" {
  if (g.phase !== "turn") return "ignored";
  if (g.seq[g.at] !== m) {
    g.phase = "over";
    return "wrong";
  }
  g.at += 1;
  if (g.at >= g.seq.length) return "round";
  return "good";
}

/** Turns a gesture name or a phone's stick/A into a Lens Says move. */
export function moveFromGesture(gesture: string): Move | null {
  return (Object.keys(MOVES) as Move[]).find((m) => MOVES[m].gesture === gesture) ?? null;
}

export function moveFromPad(prev: Pad, now: Pad): Move | null {
  if (now.a && !prev.a) return "pinch";
  const flick = (v: number, was: number) => Math.abs(v) > 0.7 && Math.abs(was) <= 0.7;
  if (flick(now.x, prev.x)) return now.x < 0 ? "left" : "right";
  if (now.y < -0.7 && prev.y >= -0.7) return "up";
  return null;
}
