// Lens setup's hands-on pages (docs/SETUP.md): the space backdrop, the rainbow orb, and small
// working copies of the Dock, Top Bar, Magic Mouse, Lens Browser, Lens Music and Command that
// people can try right on the slide. None of these change anything on the PC: power buttons,
// toggles and searches here only answer on the slide. Animations move only transform and opacity
// and stop under reduced motion (setup.css / tour.css).
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BatteryMedium,
  Bluetooth,
  Bookmark,
  BookOpen,
  Bot,
  CalendarDays,
  Captions,
  Check,
  Copy,
  Cpu,
  FolderOpen,
  Globe,
  Heart,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Moon,
  MousePointer2,
  Pause,
  Play,
  Power,
  RotateCcw,
  Scissors,
  Search,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  WandSparkles,
  Wifi,
} from "lucide-react";
import { LensCloud } from "../presence/LensCloud";
import { CORE_APPS, iconUrl } from "../coreapps/registry";
import { lensAppIconUrl } from "../icons/lensApps";
import { DEFAULT_GESTURE, IDLE, step, type GestureState } from "../magic/mouse/gesture";
import { normalize, scoreText } from "../search/fuzzy";
import { PlaygroundView } from "../playground/PlaygroundView";
import type { Runner } from "../playground/runner";
import { sceneById } from "../playground/registry";
import { BACKDROP_SCENE, quickSum, WALLPAPER_CHOICES } from "./flow";
import "./tour.css";

const reducedMotion = () =>
  typeof document !== "undefined" &&
  (document.documentElement.dataset.motion === "reduce" ||
    (document.documentElement.dataset.motion !== "full" && typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches));

// ── Space backdrop ────────────────────────────────────────────────────────────────────────────

/** Deterministic star field as one box-shadow list (drawn once; the layer only drifts). */
function starShadows(count: number, seed: number, size: number, field = 1600): string {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = Math.round(rnd() * field);
    const y = Math.round(rnd() * field);
    const a = (0.35 + rnd() * 0.65).toFixed(2);
    // Each star twice, one field apart, so the drift loops without a seam.
    out.push(`${x}px ${y}px 0 ${size}px rgb(var(--tour-star) / ${a})`, `${x}px ${y + field}px 0 ${size}px rgb(var(--tour-star) / ${a})`);
  }
  return out.join(",");
}
const STARS = [starShadows(110, 7, 0), starShadows(46, 31, 0.6), starShadows(16, 97, 1.1)];

/** Stars, a drifting rainbow nebula and the odd shooting star behind every slide.
 *  The star layers lean a few pixels toward the pointer (nearer layers more), one rAF per move. */
export const Cosmos: React.FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = 0;
      el.style.setProperty("--px", x.toFixed(3));
      el.style.setProperty("--py", y.toFixed(3));
    };
    const onMove = (e: PointerEvent) => {
      x = e.clientX / Math.max(1, window.innerWidth) - 0.5;
      y = e.clientY / Math.max(1, window.innerHeight) - 0.5;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div className="tour-cosmos" aria-hidden ref={ref}>
      <div className="tour-nebula" />
      {STARS.map((s, i) => (
        <span key={i} className={`tour-par tour-par-${i}`}>
          <i className={`tour-stars tour-stars-${i}`} ref={(el) => el?.style.setProperty("--tour-stars", s)} />
        </span>
      ))}
      <i className="tour-shoot" />
      <i className="tour-shoot tour-shoot-2" />
    </div>
  );
};

/** The real Lens app icon (silver bezel around a rainbow nebula). */
export const LENS_ICON_URL = new URL("./lens-icon.png", import.meta.url).href;

/** The Lens app icon with a soft rainbow glow breathing behind it. */
export const RainbowOrb: React.FC<{ size?: "big" | "small" }> = ({ size = "big" }) => (
  <div className={`tour-orb tour-orb-${size}`} aria-hidden>
    <span className="tour-orb-glow" />
    <img className="tour-orb-icon" src={LENS_ICON_URL} alt="" draggable={false} />
    <span className="tour-orb-glint" />
  </div>
);

/** A small "Try it" tag over a demo. */
export const TryTag: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="tour-try">
    <MousePointer2 size={12} aria-hidden /> {children}
  </span>
);

// ── Dock you can try ──────────────────────────────────────────────────────────────────────────

export const DOCK_ICONS = [
  { id: "apps", label: "Lens Apps", src: lensAppIconUrl("apps") },
  { id: "browser", label: "Lens Browser", src: lensAppIconUrl("browser") },
  { id: "music", label: "Lens Music", src: lensAppIconUrl("music") },
  ...CORE_APPS.slice(0, 5).map((a) => ({ id: a.id, label: a.short, src: iconUrl(a) })),
  { id: "settings", label: "Settings", src: lensAppIconUrl("settings") },
];

/** A Dock that magnifies under the pointer and bounces what you click. */
export const TryDock: React.FC = () => {
  const rowRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set(["browser"]));
  const [said, setSaid] = useState("Move your pointer along the Dock, then click an icon.");
  const raf = useRef(0);
  const magnify = (clientX: number | null) => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const row = rowRef.current;
      if (!row) return;
      for (const el of Array.from(row.children) as HTMLElement[]) {
        let s = 1;
        if (clientX !== null && !reducedMotion()) {
          const r = el.getBoundingClientRect();
          const d = Math.abs(clientX - (r.left + r.width / 2)) / (r.width * 2.4);
          s = 1 + 0.55 * Math.max(0, 1 - d * d);
        }
        el.style.setProperty("--tour-mag", s.toFixed(3));
      }
    });
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return (
    <div className="tour-dock-wrap">
      <div
        className="tour-dock"
        ref={rowRef}
        role="toolbar"
        aria-label="A Dock to try"
        onPointerMove={(e) => magnify(e.clientX)}
        onPointerLeave={() => magnify(null)}
      >
        {DOCK_ICONS.map((ic, i) => (
          <button
            key={ic.id}
            type="button"
            data-weight="light"
            data-i={i}
            className={`tour-dock-icon ${open.has(ic.id) ? "is-open" : ""}`}
            aria-label={ic.label}
            aria-pressed={open.has(ic.id)}
            onClick={(e) => {
              const el = e.currentTarget;
              el.classList.remove("is-bouncing");
              void el.offsetWidth;
              el.classList.add("is-bouncing");
              setOpen((o) => new Set(o).add(ic.id));
              setSaid(`${ic.label} would open now. A dot under an icon means it's running.`);
            }}
            onAnimationEnd={(e) => e.currentTarget.classList.remove("is-bouncing")}
          >
            <img src={ic.src} alt="" draggable={false} />
            <span className="tour-dock-tip" aria-hidden>
              {ic.label}
            </span>
          </button>
        ))}
      </div>
      <p className="tour-said tour-dock-said" aria-live="polite">
        <TryTag>Try it</TryTag> {said}
      </p>
    </div>
  );
};

// ── Top Bar you can try: search, Quick Settings with power, the clock and the Desktop tab ─────

type BarPanel = "search" | "quick" | "clock" | "desktop";

const FEATURES: { name: string; where: string; words: string }[] = [
  { name: "Change the theme", where: "Settings › Appearance", words: "colour color dark light look" },
  { name: "Live wallpaper", where: "Settings › Appearance › Wallpaper", words: "background animated scene" },
  { name: "Dock style", where: "Settings › Dock & Bar", words: "taskbar floating slim" },
  { name: "Lens Apps", where: "Dock › Lens Apps", words: "store free tools get install" },
  { name: "Lens Browser", where: "Dock › Lens Browser", words: "web internet tabs" },
  { name: "Lens Music", where: "Settings › Music", words: "spotify song lyrics now playing" },
  { name: "Widgets", where: "Command › /widgets", words: "clock notes today desktop" },
  { name: "Magic Mouse", where: "Settings › About & Testing › Magic", words: "grab snip pointer hold" },
  { name: "Sleep", where: "Search or Quick Settings", words: "power suspend" },
  { name: "Restart", where: "Search or Quick Settings", words: "power reboot" },
  { name: "Shut down", where: "Search or Quick Settings", words: "power off turn" },
  { name: "Lens Monitor", where: "Lens's own apps", words: "cpu ram slow task manager" },
  { name: "Timer", where: "Lens's own apps · /timer", words: "stopwatch countdown alarm" },
  { name: "Notes", where: "Lens's own apps · /notes", words: "write text memo" },
  { name: "Calculator", where: "Type a sum in Search", words: "maths math sum" },
  { name: "Lens Magic", where: "Settings › Lens Magic", words: "claude assistant ask" },
  { name: "Run setup again", where: "Settings › About & Testing › Setup", words: "tour onboarding welcome" },
];

const MonthGrid: React.FC = () => {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  return (
    <div className="tour-cal">
      <div className="tour-cal-head">{now.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</div>
      <div className="tour-cal-grid">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i} className="tour-cal-dow">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => (
          <span key={i} className={`tour-cal-day ${i + 1 === now.getDate() ? "is-today" : ""}`}>
            {i + 1}
          </span>
        ))}
      </div>
    </div>
  );
};

export const TryTopBar: React.FC = () => {
  const [panel, setPanel] = useState<BarPanel>("search");
  const [q, setQ] = useState("");
  const [toggles, setToggles] = useState({ wifi: true, bt: false, focus: false });
  const [power, setPower] = useState<string | null>(null);
  const [vol, setVol] = useState(60);
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    // The clock on the bar: one update a minute is enough.
    const id = window.setInterval(() => setTime(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const results = useMemo(() => {
    const n = normalize(q);
    if (!n) return FEATURES.slice(0, 5);
    return FEATURES.map((f) => ({ f, s: Math.max(scoreText(n, f.name), scoreText(n, f.words) * 0.8) }))
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 5)
      .map((r) => r.f);
  }, [q]);
  const sum = quickSum(q.trim());
  const barBtn = (id: BarPanel, label: string, children: React.ReactNode, extra = "") => (
    <button
      type="button"
      data-weight="light"
      className={`tour-bar-btn ${extra} ${panel === id ? "is-on" : ""}`}
      aria-label={label}
      aria-expanded={panel === id}
      onClick={() => {
        setPanel(id);
        setPower(null);
      }}
    >
      {children}
    </button>
  );
  return (
    <div className="tour-screen tour-topbar-demo">
      <div className="tour-bar" role="toolbar" aria-label="A Top Bar to try">
        <span className="tour-bar-orb" aria-hidden>
          <LensCloud />
        </span>
        {barBtn(
          "desktop",
          "Desktop tab",
          <>
            <FolderOpen size={13} aria-hidden /> Desktop
          </>,
          "tour-bar-tab",
        )}
        <span className="tour-bar-gap" />
        {barBtn("clock", "Clock and calendar", <span className="tour-bar-clock">{time.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>)}
        <span className="tour-bar-gap" />
        {barBtn("search", "Search", <Search size={14} aria-hidden />)}
        {barBtn(
          "quick",
          "Quick Settings",
          <>
            <Wifi size={13} aria-hidden />
            <Volume2 size={13} aria-hidden />
            <BatteryMedium size={14} aria-hidden />
          </>,
        )}
      </div>
      <div className={`tour-flyout tour-flyout-${panel}`} key={panel} role="region" aria-label={panel === "search" ? "Search" : panel === "quick" ? "Quick Settings" : panel === "clock" ? "Calendar" : "Desktop tab"}>
        {panel === "search" && (
          <>
            <label className="tour-search">
              <Search size={15} aria-hidden />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search apps, settings, files… try “wallpaper”, “sleep” or 12*7"
                aria-label="Search, to try"
              />
            </label>
            <ul className="tour-results" aria-live="polite">
              {sum && (
                <li className="tour-result is-top">
                  <span className="tour-result-icon">=</span>
                  <span className="tour-result-name">{sum}</span>
                  <span className="tour-result-where">Enter copies it</span>
                </li>
              )}
              {results.map((f, i) => (
                <li key={f.name} className={`tour-result ${!sum && i === 0 ? "is-top" : ""}`}>
                  <span className="tour-result-icon">
                    <Sparkles size={13} aria-hidden />
                  </span>
                  <span className="tour-result-name">{f.name}</span>
                  <span className="tour-result-where">{f.where}</span>
                </li>
              ))}
              {!sum && !results.length && <li className="tour-result-none">Nothing here. In Lens, Search also looks through your apps and files.</li>}
            </ul>
          </>
        )}
        {panel === "quick" && (
          <>
            <div className="tour-qs-tiles">
              {(
                [
                  ["wifi", "Wi-Fi", Wifi],
                  ["bt", "Bluetooth", Bluetooth],
                  ["focus", "Focus", Moon],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  data-weight="medium"
                  role="switch"
                  aria-checked={toggles[id]}
                  aria-label={label}
                  className={`tour-qs-tile ${toggles[id] ? "is-on" : ""}`}
                  onClick={() => setToggles((t) => ({ ...t, [id]: !t[id] }))}
                >
                  <Icon size={16} aria-hidden />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <label className="tour-qs-slider">
              <Volume2 size={15} aria-hidden />
              <input type="range" min={0} max={100} value={vol} onChange={(e) => setVol(Number(e.target.value))} aria-label="Volume, to try" />
              <span className="tour-qs-val">{vol}</span>
            </label>
            <div className="tour-power" role="group" aria-label="Power">
              {(
                [
                  ["Sleep", Moon],
                  ["Restart", RotateCcw],
                  ["Shut down", Power],
                  ["Lock", Lock],
                ] as const
              ).map(([label, Icon]) => (
                <button key={label} type="button" data-weight="medium" className="tour-power-btn" onClick={() => setPower(label)}>
                  <Icon size={14} aria-hidden /> {label}
                </button>
              ))}
            </div>
            <p className="tour-said" aria-live="polite">
              {power ? `${power}: in Lens this asks before it does anything. Here it's only a preview, so nothing happens.` : "Power controls live here and in Search."}
            </p>
          </>
        )}
        {panel === "clock" && <MonthGrid />}
        {panel === "desktop" && (
          <>
            <div className="tour-desk-grid">
              {["Holiday photos", "Budget.xlsx", "Project", "Notes.txt", "Screenshots", "Resume.pdf"].map((n, i) => (
                <span key={n} className="tour-desk-item" data-i={i}>
                  <span className={`tour-desk-glyph ${i % 3 === 0 || i === 4 ? "is-folder" : ""}`} aria-hidden />
                  {n}
                </span>
              ))}
            </div>
            <p className="tour-said">Your desktop's files in a tab. Drag the tab anywhere; hold Alt to click through it.</p>
          </>
        )}
      </div>
    </div>
  );
};

// ── Live wallpapers ───────────────────────────────────────────────────────────────────────────

/** Live previews of Lens's wallpapers: the picked one runs big, the rest are still frames. */
export const WallpaperStage: React.FC<{ value?: string; onPick: (id: string | undefined) => void }> = ({ value, onPick }) => {
  const [hover, setHover] = useState<string | null>(null);
  const shown = hover ?? value ?? WALLPAPER_CHOICES[0].id;
  const info = WALLPAPER_CHOICES.find((w) => w.id === shown)!;
  // Backdrop Lab looks don't follow the pointer (the cursor-reactive scenes retired in 0.6).
  const interactive = !!sceneById(BACKDROP_SCENE)?.interactive;
  const previewRef = useRef<HTMLDivElement>(null);
  const runnerRef = useRef<Runner | null>(null);
  const userIn = useRef(false);
  // Scenes that follow the pointer get a gentle "ghost" pointer until you move yours over them,
  // so they show what they do. Stops when the scene changes or the page goes.
  useEffect(() => {
    if (!interactive || reducedMotion()) return;
    let raf = 0;
    const t0 = performance.now();
    const loop = (t: number) => {
      const r = runnerRef.current;
      const el = previewRef.current;
      if (r && el && !userIn.current) {
        const k = (t - t0) / 1000;
        const w = el.clientWidth;
        const h = el.clientHeight;
        r.push({ kind: "move", x: w * (0.5 + 0.34 * Math.sin(k * 0.8)), y: h * (0.5 + 0.26 * Math.sin(k * 1.27 + 1)), button: -1, buttons: 0, delta: 0, alt: false });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [shown, interactive]);
  return (
    <div className="tour-wall">
      <div
        className="tour-wall-preview"
        ref={previewRef}
        onPointerEnter={() => (userIn.current = true)}
        onPointerLeave={() => (userIn.current = false)}
      >
        {/* One live canvas at a time keeps this light; it is rebuilt when the scene changes. */}
        <PlaygroundView
          key={shown}
          sceneId={BACKDROP_SCENE}
          options={{ preset: shown }}
          preview
          fps={30}
          dprCap={1}
          domInput={interactive}
          seed={7}
          className="tour-wall-canvas"
          onRunner={(r) => (runnerRef.current = r)}
        />
        <div className="tour-wall-chrome" aria-hidden>
          <span className="tour-wall-bar" />
          <span className="tour-wall-dock">
            {DOCK_ICONS.slice(0, 6).map((d) => (
              <img key={d.id} src={d.src} alt="" />
            ))}
          </span>
        </div>
        <div className="tour-wall-caption" aria-live="polite">
          <span className={`tour-wall-state ${value === shown ? "is-picked" : ""}`}>{value === shown ? "Your pick" : "Preview"}</span>
          <strong>{info.label}</strong> {info.blurb}
          {interactive && <TryTag>Move your pointer here</TryTag>}
        </div>
      </div>
      <div className="tour-wall-grid" role="radiogroup" aria-label="Live wallpaper">
        <button
          type="button"
          role="radio"
          data-weight="medium"
          aria-checked={!value}
          className={`tour-wall-thumb tour-wall-keep ${!value ? "is-on" : ""}`}
          onClick={() => onPick(undefined)}
        >
          <span className="tour-wall-keep-art" aria-hidden>
            <ImageIcon size={20} />
          </span>
          <span className="tour-wall-name">Keep my wallpaper</span>
        </button>
        {WALLPAPER_CHOICES.map((w) => (
          <button
            key={w.id}
            type="button"
            role="radio"
            data-weight="medium"
            aria-checked={value === w.id}
            aria-label={`${w.label}. ${w.blurb}`}
            className={`tour-wall-thumb ${value === w.id ? "is-on" : ""}`}
            onClick={() => onPick(w.id)}
            onPointerEnter={() => setHover(w.id)}
            onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(w.id)}
            onBlur={() => setHover(null)}
          >
            <PlaygroundView sceneId={BACKDROP_SCENE} options={{ preset: w.id }} preview still dprCap={1} seed={7} className="tour-wall-mini" onRunner={warmThumb} />
            <span className="tour-wall-name">{w.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

/** Still thumbnails: run a couple of seconds of the scene (with a pointer sweep for the ones that
 *  follow the mouse) so the frame shows what it looks like, then stay still. */
export function warmThumb(r: Runner | null) {
  if (!r) return;
  try {
    for (let i = 0; i <= 12; i++) r.push({ kind: "move", x: 20 + i * 12, y: 30 + Math.sin(i / 2) * 22, button: -1, buttons: 0, delta: 0, alt: false });
    r.advance(90, 1 / 30);
  } catch {
    /* a scene that can't warm up keeps its first frame */
  }
}

// ── Magic Mouse ───────────────────────────────────────────────────────────────────────────────

type MagicShow =
  | { kind: "hint" }
  | { kind: "click"; x: number; y: number }
  | { kind: "drag" }
  | { kind: "menu"; x: number; y: number }
  | { kind: "grab"; rect: { x: number; y: number; w: number; h: number } };

/** Practice pad for the Magic Mouse gestures, driven by the real gesture rules (magic/mouse/gesture.ts). */
export const TryMagicMouse: React.FC = () => {
  const padRef = useRef<HTMLDivElement>(null);
  const st = useRef<GestureState>(IDLE);
  const raf = useRef(0);
  const [phase, setPhase] = useState<GestureState["phase"]>("idle");
  const [rect, setRect] = useState<GestureState["rect"]>(null);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const [show, setShow] = useState<MagicShow>({ kind: "hint" });
  const [done, setDone] = useState<Set<string>>(() => new Set());
  const local = (e: React.PointerEvent) => {
    const r = padRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const feed = (ev: Parameters<typeof step>[1]) => {
    const [next, res] = step(st.current, ev, DEFAULT_GESTURE);
    st.current = next;
    setPhase(next.phase);
    setRect(next.rect);
    if (res.kind === "click" && "x" in ev) {
      setShow({ kind: "click", x: ev.x, y: ev.y });
      setDone((d) => new Set(d).add("click"));
    } else if (res.kind === "passthrough") setShow({ kind: "drag" });
    else if (res.kind === "hold") {
      setShow({ kind: "menu", x: res.x, y: res.y });
      setDone((d) => new Set(d).add("hold"));
    } else if (res.kind === "grab") {
      setShow({ kind: "grab", rect: res.rect });
      setDone((d) => new Set(d).add("grab"));
    }
    return next;
  };
  const tick = () => {
    const next = feed({ type: "tick", t: performance.now() });
    if (next.phase === "pressed") raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const steps = [
    { id: "click", t: "Click", d: "A quick click is just a click." },
    { id: "hold", t: "Hold, then let go", d: "Hold still for a moment: the Magic menu opens where you are." },
    { id: "grab", t: "Hold, then drag", d: "Draw a box around anything to copy its text, save it or ask about it." },
  ];
  const nextId = steps.find((s) => !done.has(s.id))?.id;
  const allDone = !nextId;
  const touched = done.size > 0 || phase !== "idle" || show.kind !== "hint";
  return (
    <div className="tour-magic">
      <ol className="tour-magic-steps">
        {steps.map((s) => (
          <li key={s.id} className={done.has(s.id) ? "is-done" : s.id === nextId ? "is-next" : ""}>
            <span className="tour-magic-check" aria-hidden>
              {done.has(s.id) ? <Check size={12} strokeWidth={3} /> : null}
            </span>
            <span>
              <strong>{s.t}</strong> {s.d}
            </span>
            <span className="sr-only">{done.has(s.id) ? "Done" : "Not tried yet"}</span>
          </li>
        ))}
      </ol>
      <div
        className={`tour-pad is-${phase}`}
        ref={padRef}
        role="application"
        aria-label="Magic Mouse practice area. Click, hold, or hold and drag."
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = local(e);
          setOrigin(p);
          setShow({ kind: "hint" });
          feed({ type: "down", x: p.x, y: p.y, t: performance.now() });
          raf.current = requestAnimationFrame(tick);
        }}
        onPointerMove={(e) => {
          if (st.current.phase === "idle") return;
          const p = local(e);
          feed({ type: "move", x: p.x, y: p.y, t: performance.now() });
        }}
        onPointerUp={(e) => {
          cancelAnimationFrame(raf.current);
          const p = local(e);
          feed({ type: "up", x: p.x, y: p.y, t: performance.now() });
        }}
        onPointerCancel={() => {
          cancelAnimationFrame(raf.current);
          feed({ type: "cancel" });
        }}
      >
        <div className="tour-pad-window" aria-hidden>
          <div className="tour-pad-bar">
            <i />
            <i />
            <i />
            <span>Notes</span>
          </div>
          <div className="tour-pad-body">
            <div className="tour-pad-copy">
              <p className="tour-pad-title">Weekend plans</p>
              <p className="tour-pad-sample">Grab this line. Lens can copy the words in any box you draw, even from a picture or a video.</p>
              <p className="tour-pad-faint">Hike at 9 · Coffee after · Call Sam about Sunday</p>
            </div>
            <div className="tour-pad-pic" />
          </div>
        </div>
        {!touched && (
          <div className="tour-pad-hint" aria-hidden>
            <span className="tour-pad-mouse">
              <MousePointer2 size={20} />
            </span>
            Press and hold anywhere
          </div>
        )}
        {allDone && show.kind !== "grab" && show.kind !== "menu" && (
          <div className="tour-pad-done" aria-hidden>
            <Check size={14} strokeWidth={3} /> All three. You've got it.
          </div>
        )}
        {origin && (phase === "pressed" || phase === "armed") && (
          <span className={`tour-halo ${phase === "armed" ? "is-armed" : ""}`} ref={(el) => placeAt(el, origin.x, origin.y)} aria-hidden>
            <i />
          </span>
        )}
        {rect && phase === "grabbing" && <span className="tour-grab-rect" ref={(el) => placeRect(el, rect)} aria-hidden />}
        {show.kind === "grab" && (
          <>
            <span className="tour-grab-rect is-done" ref={(el) => placeRect(el, show.rect)} aria-hidden />
            <div className="tour-magic-menu" ref={(el) => placeAt(el, show.rect.x, show.rect.y + show.rect.h + 8)} role="menu" aria-label="What to do with the grab">
              {(
                [
                  ["Copy text", Copy],
                  ["Save image", ImageIcon],
                  ["Add to Shelf", Bookmark],
                  ["Ask AI", WandSparkles],
                ] as const
              ).map(([l, I]) => (
                <span key={l} role="menuitem" className="tour-magic-item">
                  <I size={13} aria-hidden /> {l}
                </span>
              ))}
            </div>
          </>
        )}
        {show.kind === "menu" && (
          <div className="tour-magic-menu is-radial" ref={(el) => placeAt(el, show.x, show.y)} role="menu" aria-label="Magic menu">
            {(
              [
                ["Snip", Scissors],
                ["Shelf", Bookmark],
                ["Search", Search],
                ["Ask AI", WandSparkles],
              ] as const
            ).map(([l, I], i) => (
              <span key={l} role="menuitem" className="tour-magic-item" data-i={i}>
                <I size={13} aria-hidden /> {l}
              </span>
            ))}
          </div>
        )}
        {show.kind === "click" && <span className="tour-click-ring" ref={(el) => placeAt(el, show.x, show.y)} aria-hidden />}
      </div>
      <p className="tour-said" aria-live="polite">
        {show.kind === "drag"
          ? "You moved before the hold: that's a normal drag, so selecting text and moving windows work as always."
          : show.kind === "click"
            ? "A normal click. Lens stays out of the way."
            : show.kind === "menu"
              ? "The Magic menu, right where you held."
              : show.kind === "grab"
                ? "Grabbed. Pick what to do with it."
                : phase === "armed"
                  ? "Ready. Let go for the menu, or drag to grab."
                  : "Try the three moves on the pad."}
      </p>
    </div>
  );
};

function placeAt(el: HTMLElement | null, x: number, y: number) {
  el?.style.setProperty("--tx", `${Math.round(x)}px`);
  el?.style.setProperty("--ty", `${Math.round(y)}px`);
}
function placeRect(el: HTMLElement | null, r: { x: number; y: number; w: number; h: number }) {
  placeAt(el, r.x, r.y);
  el?.style.setProperty("--tw", `${Math.round(r.w)}px`);
  el?.style.setProperty("--th", `${Math.round(r.h)}px`);
}

// ── Lens Browser ──────────────────────────────────────────────────────────────────────────────

const TABS = [
  { id: "start", title: "New tab", icon: Globe },
  { id: "reader", title: "A long read", icon: BookOpen },
  { id: "video", title: "Video with transcript", icon: Captions },
  { id: "agent", title: "Compare laptops", icon: Bot },
] as const;

export const TryBrowser: React.FC = () => {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("start");
  const [space, setSpace] = useState("Personal");
  return (
    <div className="tour-screen tour-browser" role="group" aria-label="Lens Browser to try">
      <aside className="tour-br-side">
        <div className="tour-br-spaces" role="radiogroup" aria-label="Spaces">
          {["Personal", "Work"].map((s) => (
            <button key={s} type="button" role="radio" data-weight="light" aria-checked={space === s} className={`tour-br-space ${space === s ? "is-on" : ""}`} onClick={() => setSpace(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="tour-br-tabs" role="tablist" aria-label="Tabs" aria-orientation="vertical">
          {TABS.map(({ id, title, icon: I }) => (
            <button key={id} type="button" role="tab" data-weight="light" aria-selected={tab === id} className={`tour-br-tab ${tab === id ? "is-on" : ""}`} onClick={() => setTab(id)}>
              <I size={13} aria-hidden /> <span>{title}</span>
            </button>
          ))}
        </div>
        <div className="tour-br-note">
          <ShieldCheck size={13} aria-hidden /> Trackers blocked
        </div>
      </aside>
      <div className="tour-br-main" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.title}>
        <div className="tour-br-url">
          <Lock size={11} aria-hidden />
          <span>{tab === "start" ? "Search or type a web address" : tab === "reader" ? "example.org/stories/the-night-sky" : tab === "video" ? "video.example/watch" : "shop.example/laptops"}</span>
        </div>
        <div className={`tour-br-page tour-br-${tab}`} key={tab}>
          {tab === "start" && (
            <>
              <RainbowOrb size="small" />
              <div className="tour-br-search">
                <Search size={14} aria-hidden /> One box for tabs, bookmarks, history and search
              </div>
              <div className="tour-br-tiles">
                {["News", "Mail", "Maps", "Music", "Docs", "Photos"].map((t, i) => (
                  <span key={t} className="tour-br-tile" data-i={i}>
                    {t}
                  </span>
                ))}
              </div>
            </>
          )}
          {tab === "reader" && (
            <article className="tour-br-article">
              <span className="tour-br-badge">
                <BookOpen size={12} aria-hidden /> Reader view
              </span>
              <h3>Why the night sky is dark</h3>
              <p>Reader view strips a page down to the words: no ads, no pop-ups, your font and your colours.</p>
              <p className="tour-br-lines" aria-hidden>
                <i />
                <i />
                <i className="short" />
              </p>
            </article>
          )}
          {tab === "video" && (
            <div className="tour-br-video">
              <div className="tour-br-player" aria-hidden>
                <Play size={22} />
              </div>
              <div className="tour-br-transcript">
                <div className="tour-br-badge">
                  <Captions size={12} aria-hidden /> Transcript
                </div>
                <p>
                  <b>0:12</b> Read along, search the words, or jump to a line.
                </p>
                <p>
                  <b>0:31</b> Lens shows the transcript beside the video.
                </p>
              </div>
            </div>
          )}
          {tab === "agent" && (
            <div className="tour-br-agent">
              <div className="tour-br-badge">
                <Bot size={12} aria-hidden /> Agent (only with AI turned on)
              </div>
              <p>“Put these three laptops side by side.”</p>
              <ol>
                <li>
                  <Check size={12} aria-hidden /> Opened the three pages
                </li>
                <li>
                  <Check size={12} aria-hidden /> Read the specs
                </li>
                <li className="is-stop">
                  <ShieldCheck size={12} aria-hidden /> Stops before checkout. It never pays, signs in or types passwords.
                </li>
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ── Lens Music ────────────────────────────────────────────────────────────────────────────────

const LYRICS = ["Stars over the city", "A dock full of colour", "Every window glowing", "Lens lights up the night", "And the music follows"];

export const TryMusic: React.FC = () => {
  const [playing, setPlaying] = useState(true);
  const [line, setLine] = useState(0);
  const [liked, setLiked] = useState(false);
  const [follow, setFollow] = useState(true);
  const t0 = useRef(0);
  useEffect(() => {
    if (!playing || reducedMotion()) return;
    let raf = 0;
    t0.current = performance.now() - line * 2600;
    const loop = (t: number) => {
      const i = Math.floor((t - t0.current) / 2600) % LYRICS.length;
      setLine((cur) => (cur === i ? cur : i));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  return (
    <div className={`tour-music ${playing ? "is-playing" : ""} ${follow ? "is-follow" : ""}`}>
      <div className="tour-music-card">
        <div className="tour-music-art" aria-hidden>
          <span className="tour-music-disc" />
        </div>
        <div className="tour-music-meta">
          <div className="tour-music-title">Nebula Drive</div>
          <div className="tour-music-artist">The Spectrum · plays from Spotify, your browser or any player</div>
          <div className="tour-music-progress" aria-hidden>
            <i />
          </div>
          <div className="tour-music-ctrls">
            <button type="button" data-weight="light" className="tour-music-btn" aria-label="Previous" onClick={() => setLine((l) => (l + LYRICS.length - 1) % LYRICS.length)}>
              <SkipBack size={16} aria-hidden />
            </button>
            <button type="button" data-weight="heavy" className="tour-music-btn is-main" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying((p) => !p)}>
              {playing ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
            </button>
            <button type="button" data-weight="light" className="tour-music-btn" aria-label="Next" onClick={() => setLine((l) => (l + 1) % LYRICS.length)}>
              <SkipForward size={16} aria-hidden />
            </button>
            <button type="button" data-weight="light" className={`tour-music-btn ${liked ? "is-liked" : ""}`} aria-label="Like" aria-pressed={liked} onClick={() => setLiked((v) => !v)}>
              <Heart size={15} aria-hidden />
            </button>
            <span className="tour-eq" aria-hidden>
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          </div>
        </div>
      </div>
      <div className="tour-lyrics" aria-live="off">
        {LYRICS.map((l, i) => (
          <div key={l} className={`tour-lyric ${i === line ? "is-now" : i < line ? "is-past" : ""}`}>
            {l}
          </div>
        ))}
      </div>
      <div className="tour-music-follow">
        <button type="button" role="switch" data-weight="light" aria-checked={follow} aria-label="Theme follows the music" className={`cc-toggle ${follow ? "on" : ""}`} onClick={() => setFollow((f) => !f)} />
        <span>
          <strong>Theme follows the music.</strong> Your accent takes the colours of the album art.
        </span>
      </div>
    </div>
  );
};

// ── Command and the optional AI ───────────────────────────────────────────────────────────────

const AI_EXAMPLES: { ask: string; plan: string[]; risk: "low" | "confirm" }[] = [
  { ask: "make the Dock a bit smaller", plan: ["Dock icon size 48 → 40"], risk: "low" },
  { ask: "dark theme at night, light by day", plan: ["Turn on Day & night", "Light look from 7:00, dark from 19:00"], risk: "low" },
  { ask: "what's slowing my PC down?", plan: ["Open Lens Monitor", "Sort by CPU"], risk: "low" },
  { ask: "tidy my downloads folder", plan: ["Move 14 files into folders by type"], risk: "confirm" },
];

export const TryAI: React.FC = () => {
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(0);
  const typed = q.trim().toLowerCase();
  const match = typed
    ? AI_EXAMPLES.findIndex((e) => e.ask.split(" ").some((w) => w.length > 3 && typed.includes(w.replace(/[^a-z]/g, ""))))
    : pick;
  const ex = match >= 0 ? AI_EXAMPLES[match] : null;
  return (
    <div className="tour-ai">
      <div className="tour-cmd">
        <label className="tour-search">
          <WandSparkles size={15} aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask Lens to do something…" aria-label="Command, to try" />
        </label>
        <div className="tour-ai-chips" role="group" aria-label="Examples">
          {AI_EXAMPLES.map((e, i) => (
            <button
              key={e.ask}
              type="button"
              data-weight="light"
              className={`tour-ai-chip ${!typed && pick === i ? "is-on" : ""}`}
              onClick={() => {
                setQ("");
                setPick(i);
              }}
            >
              {e.ask}
            </button>
          ))}
        </div>
        <div className="tour-plan" key={ex?.ask ?? typed} aria-live="polite">
          {ex ? (
            <>
              <div className="tour-plan-head">
                <Sparkles size={13} aria-hidden /> Lens would
              </div>
              <ul>
                {ex.plan.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <div className="tour-plan-foot">
                <span className={`tour-risk is-${ex.risk}`}>{ex.risk === "low" ? "Undo any time" : "Asks you first"}</span>
                <span className="tour-plan-btn is-primary">Approve</span>
                <span className="tour-plan-btn">Cancel</span>
              </div>
            </>
          ) : (
            <div className="tour-plan-head">With AI off, Command still opens apps, settings and files. Turn AI on to ask anything.</div>
          )}
        </div>
      </div>
      <div className="tour-ai-cards">
        {[
          { I: Cpu, t: "Built-in, offline", d: "Understands simple asks with no model and no network." },
          { I: ShieldCheck, t: "A model on this PC", d: "Ollama, LM Studio or llama.cpp. Nothing leaves your PC." },
          { I: KeyRound, t: "Claude, on your Claude plan", d: "Opens the Claude app with your question ready, or use your own API key." },
        ].map(({ I, t, d }) => (
          <div key={t} className="tour-ai-card">
            <I size={18} aria-hidden />
            <div>
              <div className="cc-label">{t}</div>
              <div className="cc-desc">{d}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

