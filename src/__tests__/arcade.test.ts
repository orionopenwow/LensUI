// Lens Arcade rules (src/arcade/games.ts).
import { describe, expect, test } from "bun:test";
import { IDLE, moveFromGesture, moveFromPad, newDuel, newSays, newStars, nextRound, saysInput, stepDuel, stepStars, SHIP_Y, WIN_SCORE } from "../arcade/games";

describe("Star Catcher", () => {
  test("ships steer and stay on screen", () => {
    const g = newStars(["p1"]);
    for (let i = 0; i < 200; i++) stepStars(g, 1 / 60, { p1: { ...IDLE, x: 1 } });
    expect(g.ships[0].x).toBeLessThan(1);
    expect(g.ships[0].x).toBeGreaterThan(0.9);
  });
  test("catching a star scores, a rock costs a life, three rocks end it", () => {
    const g = newStars(["p1"]);
    g.drops = [{ x: g.ships[0].x, y: SHIP_Y - 0.01, kind: "star", vy: 0 }];
    stepStars(g, 0.01, {});
    expect(g.score).toBe(1);
    expect(g.events).toEqual(["star"]);
    for (let i = 0; i < 3; i++) {
      g.drops = [{ x: g.ships[0].x, y: SHIP_Y, kind: "rock", vy: 0 }];
      g.spawnIn = 99;
      stepStars(g, 0.01, {});
    }
    expect(g.lives).toBe(0);
    expect(g.over).toBe(true);
  });
  test("every phone gets its own ship", () => {
    expect(newStars(["a", "b", "c"]).ships.map((s) => s.color).length).toBe(3);
  });
});

describe("Paddle Duel", () => {
  test("one player gets a computer opponent, and the game ends at 7", () => {
    const g = newDuel(["p1"]);
    expect(g.sides).toEqual(["p1", "cpu"]);
    let t = 0;
    while (!g.over && t < 2000) {
      stepDuel(g, 1 / 60, {});
      t += 1 / 60;
    }
    expect(g.over).toBe(true);
    expect(Math.max(...g.score)).toBe(WIN_SCORE);
  });
  test("a paddle in the way sends the ball back", () => {
    const g = newDuel(["a", "b"]);
    g.serveIn = 0;
    g.ball = { x: 0.06, y: 0.5, vx: -0.5, vy: 0 };
    g.left = 0.5;
    stepDuel(g, 0.05, {});
    expect(g.ball.vx).toBeGreaterThan(0);
    expect(g.events).toContain("hit:0");
  });
});

describe("Lens Says", () => {
  test("repeat the sequence to move on; a wrong move ends it", () => {
    const g = newSays(1);
    g.phase = "turn";
    expect(saysInput(g, g.seq[0])).toBe("round");
    nextRound(g);
    expect(g.round).toBe(2);
    g.phase = "turn";
    expect(saysInput(g, g.seq[0])).toBe("good");
    const wrong = (["left", "right", "up", "pinch"] as const).find((m) => m !== g.seq[1])!;
    expect(saysInput(g, wrong)).toBe("wrong");
    expect(g.phase).toBe("over");
  });
  test("input is ignored while Lens is showing the moves", () => {
    const g = newSays(1);
    expect(saysInput(g, "left")).toBe("ignored");
  });
  test("gestures and phone flicks map to moves", () => {
    expect(moveFromGesture("swipe_left")).toBe("left");
    expect(moveFromGesture("pinch")).toBe("pinch");
    expect(moveFromGesture("fist")).toBeNull();
    expect(moveFromPad(IDLE, { ...IDLE, x: -0.9 })).toBe("left");
    expect(moveFromPad({ ...IDLE, x: -0.9 }, { ...IDLE, x: -1 })).toBeNull();
    expect(moveFromPad(IDLE, { ...IDLE, a: true })).toBe("pinch");
    expect(moveFromPad(IDLE, { ...IDLE, y: -0.8 })).toBe("up");
  });
});
