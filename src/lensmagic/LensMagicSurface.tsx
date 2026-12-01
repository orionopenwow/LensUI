// Lens Magic (surface "lensmagic", docs/LENS_MAGIC.md): the flyout under the Top Bar's orb.
// Top to bottom: who it's helping (the app you were in) and which AI answers · the Ask box (with
// voice) · commands for that app and its window · your routines · quick actions · tips with
// "Show me" · shortcuts, the Guide and "About Lens Magic".
//
// Everything that asks the AI is handed to Lens Command with the text to run, so it uses the
// person's chosen AI, the safety check and approvals exactly as if they had typed it there. Typing
// in the box first shows the Guide's own answers (local, instant, no AI).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import {
  AlignLeft, AppWindow, ArrowRight, ArrowUpRight, AudioLines, BellOff, BookOpen, ChevronDown, ClipboardList, Command, CornerDownLeft,
  GitCompare, Keyboard, Languages, LayoutGrid, Lightbulb, ListTodo, Maximize2, MessageCircleQuestion, MessageSquareText, Mic, MonitorUp,
  Palette, PanelLeft, PanelRight, PenLine, Pin, Play, ScanText, Scissors, Search, SearchCode, Sparkles, TriangleAlert, Wand2, X,
  type LucideIcon, Archive,
} from "lucide-react";
import { useLensState } from "../hooks/useLensState";
import { LensCloud } from "../presence/LensCloud";
import { snipStart } from "../snip/api";
import { GUIDE_INDEX } from "../guide/indexData";
import { answerOffline } from "../guide/answer";
import { didYouKnow } from "../guide/tips";
import { loadProgress, saveProgress } from "../guide/progress";
import { openGuide, showMe } from "../guide/coach";
import type { GuideProgress } from "../guide/types";
import { shortcutsFor } from "../keys/shortcuts";
import { logFail, quiet, retryOnce } from "../failsafe/calls";
import {
  askText, commandsFor, commandText, contextLine, friendlyAppName, hasApp, NO_CONTEXT, QUICK_ACTIONS, startersFor,
  windowActionsFor, WINDOWS_KEYS, type LensMagicContext, type QuickId,
} from "./model";
import { USED_EVENT, USED_ID } from "./LensMagicButton";
import { Hint } from "../ui/Hint";
import { Toggle } from "../ui/Toggle";
import { hintsOn, setHintsOn } from "../ui/hints";
import "../ui/ui.css";
import "./lensMagic.css";
import { useRoutineRun } from "./useRoutineRun";
import { engineLabel } from "./engine";
import { magicGet, matchRoutine, MAGIC_UPDATED, type MagicRoutine } from "./magicApi";

export const OPEN_EVENT = "lens://lensmagic-open";

const hide = (reason: string) => retryOnce(() => invoke("lens_magic_hide", { reason }), "Lens Magic", "close");

/** Hands text to Lens Command and runs it there (Command's AI client, safety check, approvals). */
async function runInCommand(text: string): Promise<void> {
  await hide("asked Lens");
  await invoke("show_command_cmd", { payload: { layout: "full", mode: "ask", text, run: true } });
}

const QUICK_ICON: Record<QuickId, LucideIcon> = {
  snip: Scissors,
  search: Search,
  command: Command,
  clipboard: ClipboardList,
  shelf: Archive,
  overview: LayoutGrid,
  customise: Palette,
  dnd: BellOff,
};

/** One icon per app command (model.ts COMMAND_TEXT), so the cards scan at a glance. */
const COMMAND_ICON: Record<string, LucideIcon> = {
  summarise: AlignLeft,
  "ask-page": MessageSquareText,
  explain: MessageCircleQuestion,
  translate: Languages,
  extract: ScanText,
  rewrite: PenLine,
  fix: Wand2,
  todo: ListTodo,
  review: SearchCode,
  "explain-error": TriangleAlert,
  transcribe: AudioLines,
  compare: GitCompare,
};

const WINDOW_ICON: Record<string, LucideIcon> = {
  "snap:left": PanelLeft,
  "snap:right": PanelRight,
  maximize: Maximize2,
  "monitor:next": MonitorUp,
  pin: Pin,
  snip: Scissors,
};

async function runQuick(id: QuickId): Promise<void> {
  await hide(`quick action ${id}`);
  switch (id) {
    case "snip":
      await snipStart();
      return;
    case "search":
      await invoke("open_surface", { label: "palette" });
      return;
    case "command":
      await invoke("show_command_cmd", { payload: { layout: "full" } });
      return;
    case "clipboard":
      await invoke("show_command_cmd", { payload: { layout: "full", mode: "clipboard" } });
      return;
    case "shelf":
      await invoke("show_command_cmd", { payload: { layout: "full", mode: "shelf" } });
      return;
    case "overview":
      await invoke("toggle_surface", { label: "overview" });
      return;
    case "customise":
      await invoke("open_surface", { label: "settings" });
      await emit("lens://settings-tab", "theme");
      return;
    case "dnd": {
      const on = await invoke<boolean>("get_dnd_cmd").catch(() => false);
      await invoke("set_dnd_cmd", { enabled: !on });
      return;
    }
  }
}

export const LensMagicSurface: React.FC = () => {
  const { config } = useLensState();
  const [ctx, setCtx] = useState<LensMagicContext>(NO_CONTEXT);
  const [query, setQuery] = useState("");
  const [progress, setProgress] = useState<GuideProgress | null>(null);
  const [sheet, setSheet] = useState(false);
  const [status, setStatus] = useState("");
  const [voiceReady, setVoiceReady] = useState(false);
  const [listening, setListening] = useState(false);
  const [openSeq, setOpenSeq] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const [routines, setRoutines] = useState<MagicRoutine[]>([]);
  const [runningRoutine, setRunningRoutine] = useState<string | null>(null);
  const routineRun = useRoutineRun();

  const onOpen = useCallback((c: LensMagicContext | null) => {
    setCtx(c ?? NO_CONTEXT);
    setQuery("");
    setSheet(false);
    setStatus("");
    setOpenSeq((n) => n + 1);
    loadProgress()
      .then((p) => {
        setProgress(p);
        // The first open: the Top Bar orb drops its "new" ring.
        if (!p.used.includes(USED_ID)) {
          saveProgress({ ...p, used: [...p.used, USED_ID] }).catch(quiet);
          void emit(USED_EVENT, null);
        }
      })
      .catch(quiet);
    invoke<{ engine_ready: boolean; config: { enabled: boolean } }>("voice_status")
      .then((v) => setVoiceReady(!!v?.config?.enabled && !!v?.engine_ready))
      .catch(() => setVoiceReady(false));
    magicGet()
      .then((m) => setRoutines(m.routines))
      .catch(quiet);
    setRunningRoutine(null);
    routineRun.reset();
    window.setTimeout(() => inputRef.current?.focus(), 30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const un = listen<{ routines: MagicRoutine[] }>(MAGIC_UPDATED, (e) => setRoutines(e.payload.routines ?? []));
    return () => {
      void un.then((f) => f());
    };
  }, []);

  useEffect(() => {
    const un = listen<LensMagicContext>(OPEN_EVENT, (e) => onOpen(e.payload));
    // The first open can be sent before this page listens: ask for it once.
    invoke<LensMagicContext>("lens_magic_context").then(onOpen).catch(() => onOpen(null));
    return () => {
      void un.then((f) => f());
    };
  }, [onOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (sheet) setSheet(false);
        else if (query) setQuery("");
        else void hide("Esc");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, query]);

  const appName = friendlyAppName(ctx);
  const commands = useMemo(() => commandsFor(ctx), [ctx]);
  const windowActions = useMemo(() => windowActionsFor(ctx), [ctx]);
  const starters = useMemo(() => startersFor(ctx), [ctx]);
  const answer = useMemo(() => (query.trim().length >= 2 ? answerOffline(GUIDE_INDEX, query, 3) : null), [query]);
  const tips = useMemo(() => (progress ? didYouKnow(config, progress, GUIDE_INDEX, 2) : []), [config, progress]);
  const keys = useMemo(() => (config ? shortcutsFor(config) : []), [config]);
  const keyFor = (id?: string) => (id ? keys.find((k) => k.id === id)?.keys ?? "" : "");

  const fail = (what: string) => (e: unknown) => {
    setStatus(`Couldn't ${what}. ${String(e)}`);
    logFail("Lens Magic", what)(e);
  };

  /** Runs a routine here, so its steps (and any Allow it needs) show in the flyout. */
  const runRoutine = (r: MagicRoutine) => {
    setQuery("");
    setRunningRoutine(r.name);
    void routineRun.run(r.id);
  };
  const typedRoutine = useMemo(() => matchRoutine(query, routines), [query, routines]);
  const routineAsks = routineRun.asks;

  const submit = () => {
    if (typedRoutine) {
      runRoutine(typedRoutine);
      return;
    }
    const t = askText(query);
    if (t) runInCommand(t).catch(fail("ask Lens"));
  };

  const windowAction = (action: string) => {
    if (action === "snip") {
      hide("snip window")
        .then(() => invoke("snip_start", { mode: "window", delay: null }))
        .catch(fail("snip the window"));
      return;
    }
    invoke<string>("magic_window_action", { hwnd: ctx.hwnd, action })
      .then((msg) => {
        setStatus(msg);
        if (action !== "pin") void hide(`window ${action}`);
      })
      .catch(fail("do that to the window"));
  };

  const dismissTip = async (id: string) => {
    const fresh = await loadProgress();
    const next = { ...fresh, dismissedTips: [...new Set([...fresh.dismissedTips, id])] };
    setProgress(next);
    saveProgress(next).catch(quiet);
  };

  // Voice: hold the mic to talk to Lens (push-to-talk), when voice is set up; otherwise it opens
  // the one-click voice setup in Settings.
  const micDown = () => {
    if (!voiceReady) return;
    setListening(true);
    invoke("voice_ptt", { down: true }).catch(fail("start listening"));
  };
  const micUp = () => {
    if (!voiceReady) {
      hide("set up voice")
        .then(() => invoke("open_surface", { label: "settings" }))
        .then(() => emit("lens://settings-tab", "ai"))
        .catch(fail("open voice setup"));
      return;
    }
    setListening(false);
    invoke("voice_ptt", { down: false }).catch(fail("stop listening"));
    void hide("spoke to Lens");
  };

  return (
    <div className="lmg-window" key={openSeq}>
      <div className={`lmg ${query || listening ? "is-asking" : ""}`} role="dialog" aria-label="Lens Magic">
        <header className="lmg-head">
          <span className={`lmg-orb ${query || listening ? "is-billowing" : ""}`} aria-hidden="true">
            <LensCloud />
          </span>
          <div className="lmg-title">
            <div className="lmg-name">
              Lens Magic
              <button
                type="button"
                className="lmg-engine"
                data-tip="Which AI answers · change in Settings"
                onClick={() => {
                  void hide("pick AI");
                  invoke("open_surface", { label: "settings" })
                    .then(() => emit("lens://settings-tab", "ai#engine"))
                    .catch(quiet);
                }}
              >
                {engineLabel(config?.ai)}
              </button>
            </div>
            <div className="lmg-ctx" data-lmg-context>
              <AppWindow size={12} strokeWidth={2.4} aria-hidden /> {contextLine(ctx)}
            </div>
          </div>
          <button type="button" className="lmg-icon-btn" aria-label="Close Lens Magic" onClick={() => void hide("close button")}>
            <X size={15} strokeWidth={2.6} />
          </button>
        </header>

        <div className="lmg-ask">
          <Sparkles size={15} strokeWidth={2.4} className="lmg-ask-icon" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={hasApp(ctx) ? `Ask Lens about ${appName}, or how to do anything` : "Ask Lens, or how to do anything"}
            aria-label="Ask Lens"
            spellCheck={false}
          />
          <button
            type="button"
            className={`lmg-mic ${listening ? "is-on" : ""} ${voiceReady ? "" : "is-setup"}`}
            aria-label={voiceReady ? "Hold to talk to Lens" : "Set up voice"}
            onPointerDown={micDown}
            onPointerUp={micUp}
            onPointerLeave={() => listening && micUp()}
          >
            <Mic size={15} strokeWidth={2.4} />
          </button>
        </div>

        <div className="lmg-body">
          {!query && <Hint id="lens-magic-intro" title="This is Lens Magic">
            It sees which app you're in and offers what fits. Ask anything, or hold the mic to talk. Nothing is sent to an AI until you ask.
          </Hint>}
          {query.trim() ? (
            <section className="lmg-section" aria-label="Answers">
              {typedRoutine && (
                <button type="button" className="lmg-row is-active" onClick={() => runRoutine(typedRoutine)}>
                  <span className="lmg-row-icon" aria-hidden>
                    <Play size={15} strokeWidth={2.4} />
                  </span>
                  <span className="lmg-row-text">
                    <span className="lmg-row-label">Run {typedRoutine.name}</span>
                    <span className="lmg-row-hint">{typedRoutine.steps.length} step{typedRoutine.steps.length === 1 ? "" : "s"} · your routine</span>
                  </span>
                  <CornerDownLeft size={13} strokeWidth={2.4} aria-hidden />
                </button>
              )}
              <button type="button" className={`lmg-row lmg-row-ask ${typedRoutine ? "" : "is-active"}`} onClick={() => { const t = askText(query); if (t) runInCommand(t).catch(fail("ask Lens")); }}>
                <span className="lmg-row-icon lmg-row-orb" aria-hidden="true">
                  <LensCloud />
                </span>
                <span className="lmg-row-text">
                  <span className="lmg-row-label">Ask Lens “{query.trim()}”</span>
                  <span className="lmg-row-hint">Uses your AI in Lens Command, with the usual safety check</span>
                </span>
                <CornerDownLeft size={14} strokeWidth={2.4} aria-hidden />
              </button>
              {answer?.cards.length ? <div className="lmg-h">From the Guide</div> : null}
              {answer?.cards.map((c) => (
                <div key={c.entry.id} className="lmg-row lmg-row-static">
                  <span className="lmg-row-icon" aria-hidden>
                    <BookOpen size={15} strokeWidth={2.4} />
                  </span>
                  <span className="lmg-row-text">
                    <span className="lmg-row-label">{c.entry.title}</span>
                    <span className="lmg-row-hint">{c.where}</span>
                  </span>
                  {c.target && (
                    <button
                      type="button"
                      className="lmg-pill"
                      onClick={() => {
                        void hide("show me");
                        void showMe(c.target!, c.entry.text, c.entry.title);
                      }}
                    >
                      Show me
                    </button>
                  )}
                </div>
              ))}
              {answer && !answer.cards.length && <p className="lmg-empty">The Guide has nothing on that yet. Press Enter to ask Lens instead.</p>}
            </section>
          ) : (
            <>
              <section className="lmg-section" aria-label={hasApp(ctx) ? `For ${appName}` : "Things to try"}>
                <div className="lmg-h lmg-h-magic">
                  <Sparkles size={11} strokeWidth={2.6} aria-hidden /> {hasApp(ctx) ? `For ${appName}` : "Things to try"}
                </div>
                <div className="lmg-cmds">
                  {commands.map((c, i) => {
                    const Icon = COMMAND_ICON[c.id] ?? Sparkles;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className="lmg-cmd"
                        data-i={i}
                        data-weight="heavy"
                        onClick={() => runInCommand(commandText(c.id)).catch(fail(c.label.toLowerCase()))}
                      >
                        <span className="lmg-cmd-icon" aria-hidden>
                          <Icon size={15} strokeWidth={2.4} />
                        </span>
                        <span className="lmg-cmd-text">
                          <span className="lmg-cmd-label">{c.label}</span>
                          <span className="lmg-cmd-hint">{c.hint}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {windowActions.length > 0 && (
                  <div className="lmg-winbar" role="group" aria-label={`${appName} window`}>
                    {windowActions.map((a) => {
                      const Icon = WINDOW_ICON[a.action] ?? AppWindow;
                      return (
                        <button
                          key={a.action}
                          type="button"
                          className="lmg-win"
                          aria-label={a.label}
                          data-tip={a.short === a.label ? undefined : a.label}
                          data-weight="medium"
                          onClick={() => windowAction(a.action)}
                        >
                          <Icon size={15} strokeWidth={2.4} aria-hidden />
                          <span className="lmg-win-label" aria-hidden>
                            {a.short}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {(routines.length > 0 || runningRoutine) && (
                <section className="lmg-section" aria-label="Your routines">
                  <div className="lmg-h">Your routines</div>
                  <div className="lmg-starters">
                    {routines.slice(0, 6).map((r) => (
                      <button key={r.id} type="button" className="lmg-chip lmg-chip-routine" onClick={() => runRoutine(r)} disabled={routineRun.state.phase === "streaming"}>
                        <Play size={11} strokeWidth={2.8} aria-hidden /> {r.name}
                      </button>
                    ))}
                  </div>
                  {runningRoutine && routineRun.state.phase !== "idle" && (
                    <div className="lmg-routine-out" role="status">
                      {routineRun.state.text || `Running ${runningRoutine}…`}
                      {routineRun.state.phase === "error" && routineRun.state.error ? `\n${routineRun.state.error}` : ""}
                      {routineAsks.map((t) => (
                        <span key={t.call_id} className="lmg-routine-ask">
                          <span>{t.summary}</span>
                          <button type="button" className="lmg-pill" onClick={() => void routineRun.decide(t.call_id, true)}>
                            Allow
                          </button>
                          <button type="button" className="lmg-pill" onClick={() => void routineRun.decide(t.call_id, false)}>
                            Skip
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              )}

              <section className="lmg-section" aria-label="Quick actions">
                <div className="lmg-h">Quick actions</div>
                <div className="lmg-quick">
                  {QUICK_ACTIONS.map((q) => {
                    const Icon = QUICK_ICON[q.id];
                    const k = keyFor(q.shortcut);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        className="lmg-tile"
                        data-tip={k ? `${q.label} · ${k}` : undefined}
                        data-weight="medium"
                        onClick={() => runQuick(q.id).catch(fail(`open ${q.label}`))}
                      >
                        <span className="lmg-tile-icon" aria-hidden>
                          <Icon size={17} strokeWidth={2.3} />
                        </span>
                        <span>{q.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="lmg-section" aria-label="What can I do here?">
                <div className="lmg-h">What can I do here?</div>
                <div className="lmg-starters">
                  {starters.map((s) => (
                    <button key={s} type="button" className="lmg-chip" onClick={() => setQuery(s)}>
                      {s}
                    </button>
                  ))}
                </div>
                {tips.map((t) => {
                  const entry = GUIDE_INDEX.entries.find((e) => e.id === t.entry);
                  return (
                    <div key={t.id} className="lmg-tip">
                      <Lightbulb size={15} strokeWidth={2.4} className="lmg-tip-icon" aria-hidden />
                      <div className="lmg-row-text">
                        <span className="lmg-row-label">{t.title}</span>
                        <span className="lmg-row-hint">{t.text}</span>
                      </div>
                      <div className="lmg-tip-acts">
                        {entry?.target && (
                          <button
                            type="button"
                            className="lmg-pill"
                            onClick={() => {
                              void hide("tip show me");
                              void showMe(entry.target!, t.text, t.title);
                            }}
                          >
                            Show me
                          </button>
                        )}
                        <button type="button" className="lmg-icon-btn lmg-icon-sm" aria-label={`Hide the tip “${t.title}”`} onClick={() => void dismissTip(t.id)}>
                          <X size={12} strokeWidth={2.6} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </section>

              {sheet && (
                <section className="lmg-section lmg-sheet" aria-label="Keyboard shortcuts">
                  <div className="lmg-h">Lens shortcuts</div>
                  <dl className="lmg-keys">
                    {keys.slice(0, 7).map((k) => (
                      <React.Fragment key={k.id}>
                        <dt><kbd>{k.keys}</kbd></dt>
                        <dd>{k.name}</dd>
                      </React.Fragment>
                    ))}
                  </dl>
                  <div className="lmg-h">Windows</div>
                  <dl className="lmg-keys">
                    {WINDOWS_KEYS.map((k) => (
                      <React.Fragment key={k.keys}>
                        <dt><kbd>{k.keys}</kbd></dt>
                        <dd>{k.what}</dd>
                      </React.Fragment>
                    ))}
                  </dl>
                  <div className="lmg-hints-row">
                    <span>Tips and first-time hints around Lens</span>
                    <Toggle
                      label="Show tips and first-time hints"
                      checked={!!progress && hintsOn(progress)}
                      onChange={(on) => setHintsOn(on).then(() => loadProgress().then(setProgress))}
                    />
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {status && (
          <p className="lmg-status" role="status">
            {status}
          </p>
        )}

        <footer className="lmg-foot">
          <button type="button" className={`lmg-foot-btn ${sheet ? "is-on" : ""}`} aria-expanded={sheet} onClick={() => setSheet((s) => !s)}>
            <Keyboard size={14} strokeWidth={2.4} aria-hidden /> Shortcuts <ChevronDown size={12} strokeWidth={2.6} className="lmg-chev" aria-hidden />
          </button>
          <button
            type="button"
            className="lmg-foot-btn"
            onClick={() => {
              void hide("open the Guide");
              void openGuide();
            }}
          >
            <BookOpen size={14} strokeWidth={2.4} aria-hidden /> Guide
          </button>
          <button
            type="button"
            className="lmg-foot-btn"
            onClick={() => {
              void hide("about Lens Magic");
              invoke("open_surface", { label: "settings" })
                .then(() => emit("lens://settings-tab", "ai#meet"))
                .catch(quiet);
            }}
          >
            <Sparkles size={14} strokeWidth={2.4} aria-hidden /> About
          </button>
          <button
            type="button"
            className="lmg-foot-btn lmg-foot-end"
            onClick={() => {
              void hide("open setup");
              invoke("open_surface", { label: "setup" }).catch(quiet);
            }}
          >
            Tour Lens <ArrowRight size={13} strokeWidth={2.6} aria-hidden />
          </button>
          <button
            type="button"
            className="lmg-icon-btn lmg-icon-sm"
            aria-label="Lens Magic settings"
            onClick={() => {
              void hide("settings");
              invoke("open_surface", { label: "settings" })
                .then(() => emit("lens://settings-tab", "ai"))
                .catch(quiet);
            }}
          >
            <ArrowUpRight size={13} strokeWidth={2.6} />
          </button>
        </footer>
      </div>
    </div>
  );
};
