// Lens Arcade (docs/MOBILE.md › Lens Arcade): three small games on the PC screen, played with a
// phone (Lens Mobile's Play tab), your hand in front of the camera (camera gestures), or the
// keyboard. The games are in games.ts; this draws them and feeds the controls.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { Gamepad2, Hand, Keyboard, Smartphone, X } from "lucide-react";
import {
  IDLE,
  MOVES,
  PADDLE_HALF,
  SHIP_Y,
  WIN_SCORE,
  moveFromGesture,
  moveFromPad,
  newDuel,
  newSays,
  newStars,
  nextRound,
  saysInput,
  stepDuel,
  stepStars,
  type Duel,
  type Move,
  type Pad,
  type Says,
  type Stars,
} from "./games";
import "./arcade.css";
import { oops, quiet } from "../ui/oops";

type GameId = "stars" | "duel" | "says";

const GAMES: { id: GameId; name: string; line: string; how: string }[] = [
  { id: "stars", name: "Star Catcher", line: "Steer the ship, catch the stars, dodge the rocks. Up to 4 players.", how: "Stick or hand left and right" },
  { id: "duel", name: "Paddle Duel", line: "Two phones, one ball. First to 7. Alone? Lens plays you.", how: "Stick or hand up and down" },
  { id: "says", name: "Lens Says", line: "Watch the moves, then copy them. The best way to learn gestures.", how: "Flick the stick, press A, or swipe and pinch" },
];

interface Player {
  id: string;
  name: string;
  kind: "phone" | "hand" | "keys";
}

const HIGH = "lens.arcade.high";

function loadHigh(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(HIGH) || "{}");
  } catch {
    return {};
  }
}

export const ArcadeSurface: React.FC = () => {
  const [game, setGame] = useState<GameId | null>(null);
  const [players, setPlayers] = useState<Player[]>([{ id: "keys", name: "Keyboard", kind: "keys" }]);
  const [hud, setHud] = useState<{ score: string; sub: string; over?: string }>({ score: "", sub: "" });
  const [high, setHigh] = useState<Record<string, number>>(loadHigh);
  const pads = useRef<Record<string, Pad>>({ keys: { ...IDLE } });
  const prevPads = useRef<Record<string, Pad>>({});
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef<{ stars?: Stars; duel?: Duel; says?: Says; saysShowAt?: number; flash?: { move: Move; until: number; ok?: boolean } }>({});
  const gameRef = useRef<GameId | null>(null);
  gameRef.current = game;

  const playerIds = useCallback(() => {
    const phones = players.filter((p) => p.kind === "phone").map((p) => p.id);
    const hand = players.find((p) => p.kind === "hand")?.id;
    const ids = [...phones, ...(hand ? [hand] : [])];
    return ids.length ? ids : ["keys"];
  }, [players]);

  const start = useCallback(
    (id: GameId) => {
      const ids = playerIds();
      // The keyboard always steers the first ship / left paddle too.
      if (id === "stars") state.current = { stars: newStars(ids, Date.now() & 0xffff) };
      if (id === "duel") state.current = { duel: newDuel(ids, Date.now() & 0xffff) };
      if (id === "says") state.current = { says: newSays(Date.now() & 0xffff), saysShowAt: performance.now() + 900 };
      setHud({ score: "", sub: "" });
      setGame(id);
      invoke("mobile_game_push", { msg: { game: id, score: 0 }, player: null }).catch(quiet);
      emit("lens://guide/event", "arcade-played").catch(quiet);
    },
    [playerIds],
  );

  // Phones, hand and keyboard.
  useEffect(() => {
    const refresh = () =>
      invoke<{ player: number; name: string }[]>("mobile_players")
        .then((list) =>
          setPlayers((cur) => {
            const keep = cur.filter((p) => p.kind !== "phone");
            return [...list.map((p) => ({ id: `p${p.player}`, name: p.name, kind: "phone" as const })), ...keep];
          }),
        )
        .catch(quiet);
    refresh();
    const t = window.setInterval(refresh, 3000);
    const un1 = listen<{ player: number; x?: number; y?: number; a?: boolean; b?: boolean; left?: boolean }>("lens://mobile/pad", (e) => {
      const id = `p${e.payload.player}`;
      if (e.payload.left) {
        delete pads.current[id];
        refresh();
        return;
      }
      pads.current[id] = { x: e.payload.x ?? 0, y: e.payload.y ?? 0, a: !!e.payload.a, b: !!e.payload.b };
      setPlayers((cur) => (cur.some((p) => p.id === id) ? cur : [{ id, name: "Phone", kind: "phone" }, ...cur]));
    });
    const un2 = listen<{ x: number; y: number; pinch: boolean; present: boolean }>("lens://gestures/hand", (e) => {
      const { x, y, pinch, present } = e.payload;
      // The middle 60 % of the frame is the full range, so small moves are enough.
      const k = (v: number) => Math.max(-1, Math.min(1, (v - 0.5) / 0.3));
      pads.current.hand = present ? { x: k(x), y: k(y), a: pinch, b: false } : { ...IDLE };
      setPlayers((cur) => (cur.some((p) => p.kind === "hand") ? cur : [...cur, { id: "hand", name: "Your hand", kind: "hand" }]));
    });
    const un3 = listen<{ gesture: string }>("lens://gestures/fired", (e) => {
      const m = moveFromGesture(e.payload.gesture);
      if (m) saysMove(m);
    });
    const un4 = listen<{ game?: string }>("lens://arcade/open", (e) => {
      const g = e.payload.game as GameId;
      if (GAMES.some((x) => x.id === g)) start(g);
      else setGame(null);
    });
    return () => {
      window.clearInterval(t);
      [un1, un2, un3, un4].forEach((u) => u.then((f) => f()).catch(quiet));
    };
  }, [start]);

  useEffect(() => {
    const keys = new Set<string>();
    const sync = () => {
      const has = (...k: string[]) => k.some((x) => keys.has(x));
      pads.current.keys = {
        x: (has("ArrowRight", "d") ? 1 : 0) - (has("ArrowLeft", "a") ? 1 : 0),
        y: (has("ArrowDown", "s") ? 1 : 0) - (has("ArrowUp", "w") ? 1 : 0),
        a: has(" ", "Enter"),
        b: has("Shift"),
      };
    };
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (gameRef.current) setGame(null);
        else invoke("arcade_close").catch(oops("close the Arcade"));
        return;
      }
      keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      sync();
    };
    const up = (e: KeyboardEvent) => {
      keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      sync();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const saysMove = (m: Move) => {
    const s = state.current.says;
    if (!s || gameRef.current !== "says") return;
    const r = saysInput(s, m);
    if (r === "ignored") return;
    state.current.flash = { move: m, until: performance.now() + 450, ok: r !== "wrong" };
    if (r === "round") {
      window.setTimeout(() => {
        nextRound(s);
        state.current.saysShowAt = performance.now() + 700;
      }, 700);
    }
  };

  // The game loop.
  useEffect(() => {
    if (!game) return;
    let raf = 0;
    let last = performance.now();
    let pushed = "";
    const ctx = canvas.current?.getContext("2d");
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const c = canvas.current;
      if (!c || !ctx) return;
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (c.width !== Math.round(w * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      // Keyboard drives the first ship / paddle alongside whoever else is playing.
      const p = { ...pads.current };
      const ids = playerIds();
      if (ids[0] && ids[0] !== "keys" && (p.keys.x || p.keys.y || p.keys.a)) p[ids[0]] = p.keys;
      let score = "";
      let sub = "";
      let over: string | undefined;
      const st = state.current;
      if (game === "stars" && st.stars) {
        const g = stepStars(st.stars, dt, p);
        drawStars(ctx, w, h, g, now);
        score = String(g.score);
        sub = "♥".repeat(Math.max(0, g.lives));
        if (g.events.includes("rock")) invoke("mobile_game_push", { msg: { buzz: 60 }, player: null }).catch(quiet);
        if (g.over) over = `${g.score} stars`;
      } else if (game === "duel" && st.duel) {
        const g = stepDuel(st.duel, dt, p);
        drawDuel(ctx, w, h, g);
        score = `${g.score[0]} : ${g.score[1]}`;
        sub = `First to ${WIN_SCORE}`;
        for (const e of g.events) {
          if (e.startsWith("hit:")) {
            const who = g.sides[Number(e.slice(4))];
            if (who.startsWith("p")) invoke("mobile_game_push", { msg: { buzz: 20 }, player: Number(who.slice(1)) }).catch(quiet);
          }
        }
        if (g.over) over = g.score[0] > g.score[1] ? "Left side wins" : g.sides[1] === "cpu" ? "Lens wins this time" : "Right side wins";
      } else if (game === "says" && st.says) {
        const g = st.says;
        // Phone flicks and A presses.
        for (const id of Object.keys(p)) {
          const m = moveFromPad(prevPads.current[id] ?? IDLE, p[id]);
          if (m) saysMove(m);
        }
        prevPads.current = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { ...v }]));
        const showing = g.phase === "show" ? showingMove(g, now, st.saysShowAt ?? now) : null;
        if (g.phase === "show" && showing === "done") g.phase = "turn";
        drawSays(ctx, w, h, g, showing === "done" ? null : showing, st.flash && now < st.flash.until ? st.flash : null, players.some((x) => x.kind === "hand"));
        score = `Round ${g.round}`;
        sub = g.phase === "show" ? "Watch" : g.phase === "turn" ? "Your turn" : "";
        if (g.phase === "over") over = `You reached round ${g.round}`;
      }
      if (over) {
        const best = Math.max(high[game] ?? 0, game === "stars" ? st.stars?.score ?? 0 : game === "says" ? st.says?.round ?? 0 : 0);
        if (best !== (high[game] ?? 0)) {
          const next = { ...high, [game]: best };
          setHigh(next);
          try {
            localStorage.setItem(HIGH, JSON.stringify(next));
          } catch {
            /* private storage: high scores just aren't kept */
          }
        }
      }
      setHud((cur) => (cur.score === score && cur.sub === sub && cur.over === over ? cur : { score, sub, over }));
      const msg = `${score}|${over ?? ""}`;
      if (msg !== pushed) {
        pushed = msg;
        invoke("mobile_game_push", { msg: { score, label: score, ended: !!over, text: over }, player: null }).catch(quiet);
      }
      if (!over) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, hud.over === undefined]);

  const info = GAMES.find((g) => g.id === game);
  return (
    <div className="arc">
      <header className="arc-top" data-tauri-drag-region>
        <Gamepad2 size={18} strokeWidth={2.5} aria-hidden />
        <b data-tauri-drag-region>Lens Arcade</b>
        {info && <span className="arc-crumb">{info.name}</span>}
        <div className="arc-players" aria-label="Players">
          {players.map((p) => (
            <span key={p.id} className={`arc-chip arc-chip-${p.kind}`}>
              {p.kind === "phone" ? <Smartphone size={13} aria-hidden /> : p.kind === "hand" ? <Hand size={13} aria-hidden /> : <Keyboard size={13} aria-hidden />}
              {p.name}
            </span>
          ))}
        </div>
        {game && (
          <button type="button" className="arc-btn" onClick={() => setGame(null)}>
            All games
          </button>
        )}
        <button type="button" className="arc-close" aria-label="Close the Arcade" onClick={() => invoke("arcade_close").catch(oops("close the Arcade"))}>
          <X size={16} strokeWidth={2.6} aria-hidden />
        </button>
      </header>
      {!game ? (
        <main className="arc-lobby">
          <h1>Pick a game</h1>
          <p className="arc-lead">
            Play with your phone (Lens Mobile › Play), your hand in front of the camera, or the keyboard. Friends join by opening Lens Mobile on their phones.
          </p>
          <div className="arc-cards">
            {GAMES.map((g) => (
              <button key={g.id} type="button" className={`arc-card arc-card-${g.id}`} onClick={() => start(g.id)}>
                <i className="arc-art" aria-hidden />
                <b>{g.name}</b>
                <span>{g.line}</span>
                <small>
                  {g.how}
                  {high[g.id] ? ` · Best ${g.id === "says" ? `round ${high[g.id]}` : high[g.id]}` : ""}
                </small>
              </button>
            ))}
          </div>
          <p className="arc-keys">Keyboard: arrows or WASD to move, Space for A, Esc to leave.</p>
        </main>
      ) : (
        <main className="arc-stage">
          <div className="arc-hud">
            <span className="arc-score">{hud.score}</span>
            <span className="arc-sub">{hud.sub}</span>
          </div>
          <canvas ref={canvas} className="arc-canvas" />
          {hud.over && (
            <div className="arc-over" role="status">
              <b>{hud.over}</b>
              <div className="arc-over-btns">
                <button type="button" className="arc-btn arc-primary" onClick={() => start(game)}>
                  Play again
                </button>
                <button type="button" className="arc-btn" onClick={() => setGame(null)}>
                  All games
                </button>
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ drawing

const INK = "#fafafa";
const DIM = "rgba(250,250,250,0.14)";

function drawStars(ctx: CanvasRenderingContext2D, w: number, h: number, g: Stars, now: number) {
  // A quiet field of background stars.
  for (let i = 0; i < 60; i++) {
    const x = ((i * 97) % 100) / 100;
    const y = (((i * 61) % 100) / 100 + now / 40000 * (1 + (i % 3))) % 1;
    ctx.fillStyle = `rgba(250,250,250,${0.08 + (i % 4) * 0.04})`;
    ctx.fillRect(x * w, y * h, 1.5, 1.5);
  }
  for (const d of g.drops) {
    const x = d.x * w;
    const y = d.y * h;
    if (d.kind === "rock") {
      ctx.fillStyle = "#52525b";
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3f3f46";
      ctx.beginPath();
      ctx.arc(x - 4, y - 3, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const r = d.kind === "gold" ? 11 : 8;
      ctx.fillStyle = d.kind === "gold" ? "#fbbf24" : INK;
      star(ctx, x, y, r, now / 400);
      ctx.fillStyle = d.kind === "gold" ? "rgba(251,191,36,0.18)" : "rgba(250,250,250,0.12)";
      ctx.beginPath();
      ctx.arc(x, y, r * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const s of g.ships) {
    const x = s.x * w;
    const y = SHIP_Y * h;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.moveTo(x, y - 20);
    ctx.lineTo(x + 26, y + 14);
    ctx.lineTo(x, y + 6);
    ctx.lineTo(x - 26, y + 14);
    ctx.closePath();
    ctx.fill();
  }
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function drawDuel(ctx: CanvasRenderingContext2D, w: number, h: number, g: Duel) {
  ctx.strokeStyle = DIM;
  ctx.setLineDash([10, 14]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w / 2, h);
  ctx.stroke();
  ctx.setLineDash([]);
  const ph = PADDLE_HALF * 2 * h;
  ctx.fillStyle = INK;
  roundRect(ctx, 0.04 * w - 7, g.left * h - ph / 2, 14, ph, 7);
  ctx.fillStyle = g.sides[1] === "cpu" ? "#a1a1aa" : "#60a5fa";
  roundRect(ctx, 0.96 * w - 7, g.right * h - ph / 2, 14, ph, 7);
  if (g.serveIn <= 0) {
    ctx.fillStyle = "#60a5fa";
    ctx.beginPath();
    ctx.arc(g.ball.x * w, g.ball.y * h, 10, 0, Math.PI * 2);
    ctx.fill();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

const MOVE_COLORS: Record<Move, string> = { left: "#60a5fa", right: "#34d399", up: "#fbbf24", pinch: "#f472b6" };
const MOVE_LABEL: Record<Move, string> = { left: "←", right: "→", up: "↑", pinch: "A" };

/** Which move Lens is showing now: one every 0.8 s, with a gap. */
function showingMove(g: Says, now: number, from: number): Move | null | "done" {
  const i = Math.floor((now - from) / 800);
  if (now < from) return null;
  if (i >= g.seq.length) return "done";
  return (now - from) % 800 < 560 ? g.seq[i] : null;
}

function drawSays(ctx: CanvasRenderingContext2D, w: number, h: number, g: Says, showing: Move | null, flash: { move: Move; ok?: boolean } | null, hand: boolean) {
  const order: Move[] = ["up", "left", "right", "pinch"];
  const cx = w / 2;
  const cy = h / 2 - 20;
  const R = Math.min(w, h) * 0.13;
  const pos: Record<Move, [number, number]> = { up: [cx, cy - R * 1.6], left: [cx - R * 1.9, cy + R * 0.3], right: [cx + R * 1.9, cy + R * 0.3], pinch: [cx, cy + R * 1.9] };
  for (const m of order) {
    const lit = showing === m || flash?.move === m;
    const [x, y] = pos[m];
    ctx.fillStyle = lit ? (flash && flash.move === m && flash.ok === false ? "#f87171" : MOVE_COLORS[m]) : "#18181b";
    ctx.beginPath();
    ctx.arc(x, y, R * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = lit ? "transparent" : "rgba(250,250,250,0.14)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = lit ? "#09090b" : MOVE_COLORS[m];
    ctx.font = `600 ${Math.round(R * 0.62)}px "Arial Rounded MT Bold", "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(MOVE_LABEL[m], x, y + 2);
    ctx.font = `500 14px "Arial Rounded MT Bold", "Segoe UI", sans-serif`;
    ctx.fillStyle = "#a1a1aa";
    ctx.fillText(hand ? MOVES[m].hand : MOVES[m].phone, x, y + R * 0.78 + 20);
  }
}

export default ArcadeSurface;
