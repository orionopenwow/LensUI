// Organise: the view for tidying the Desktop, in two modes.
//
// Simple (the default): one sensible tidy-up, loose files into a folder per type on the Desktop,
// shown as folder tiles with a before/after count. Tap a tile to leave that folder out, then one
// button. Advanced: pick how (file type, date or Lens Magic) and where (Desktop folders, your
// Windows folders or Lens groups), see every single move, change anything, then approve.
// Either way nothing moves before the button, and every run can be undone.
import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  ChevronDown,
  CalendarDays,
  Check,
  Folder,
  FolderPlus,
  FolderSearch,
  Layers,
  Library,
  Loader2,
  Shapes,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { Segmented } from "../../ui";
import { oops, failText } from "../../ui/oops";
import { toast } from "../../ui/toastBus";
import { aiStatus, useAiRequest, type AiStatus } from "../../ai/client";
import { pickProvider } from "../../magic/search/model";
import { isCloud, sendGate } from "../../ai/context";
import type { DesktopGroupsConfig } from "../../utils/desktopGroups";
import { ItemIcon } from "./ItemIcon";
import {
  DEFAULT_OPTIONS,
  KINDS,
  files,
  simplePlan,
  simpleView,
  withoutFolders,
  type OrganiseMode,
  LIBRARY_LABEL,
  MAGIC_MAX_ITEMS,
  addFolder,
  dropFolder,
  formatWhen,
  leftAlone,
  libraryFor,
  magicPrompt,
  parseMagic,
  planByDate,
  planByType,
  planToGroups,
  planToMoves,
  renameFolder,
  setDest,
  summarise,
  type DItem,
  type Method,
  type Plan,
  type PlanOptions,
  type Target,
} from "./organiseModel";
import { organiseApply, organiseHistory, organiseUndo, revealDesktopItem, type OrganiseOutcome, type OrganiseRun } from "./api";

const tint = (c: string) => ({ "--dfo-c": c }) as React.CSSProperties;
const folderColor = (name: string, i: number) => KINDS.find((k) => k.folder === name)?.color ?? ["#60A5FA", "#A78BFA", "#34D399", "#FBBF24", "#FB7185", "#22D3EE", "#F472B6", "#38BDF8"][i % 8];

const METHODS: { id: Method; title: string; sub: string; icon: React.ReactNode }[] = [
  { id: "type", title: "By file type", sub: "Images, documents, installers…", icon: <Shapes size={16} strokeWidth={2.3} aria-hidden /> },
  { id: "date", title: "By date", sub: "A folder for each month", icon: <CalendarDays size={16} strokeWidth={2.3} aria-hidden /> },
  { id: "magic", title: "Lens Magic", sub: "Your AI suggests folders from names", icon: <Sparkles size={16} strokeWidth={2.3} aria-hidden /> },
];

const TARGETS: { id: Target; title: string; sub: string; icon: React.ReactNode }[] = [
  { id: "desktop", title: "Folders on your Desktop", sub: "Makes the folders and moves the items in", icon: <Folder size={16} strokeWidth={2.3} aria-hidden /> },
  { id: "library", title: "Your Windows folders", sub: "Pictures, Documents, Videos, Music, Downloads", icon: <Library size={16} strokeWidth={2.3} aria-hidden /> },
  { id: "groups", title: "Lens groups only", sub: "Nothing moves; the drawer shows groups", icon: <Layers size={16} strokeWidth={2.3} aria-hidden /> },
];

/** Rows a folder card shows before "Show all". */
const CARD_ROWS = 6;

const MODE_KEY = "lens.organise.mode";
function savedMode(): OrganiseMode {
  try {
    return localStorage.getItem(MODE_KEY) === "advanced" ? "advanced" : "simple";
  } catch {
    return "simple"; // storage blocked: start simple
  }
}
function saveMode(m: OrganiseMode) {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    // storage blocked: the choice lasts until the drawer closes
  }
}

const LABEL: Record<Method, string> = { type: "Sorted by file type", date: "Sorted by date", magic: "Lens Magic suggestion" };

export interface GroupChange {
  label: string;
  at: number;
  undo: () => void;
}

interface Props {
  items: DItem[];
  groups: DesktopGroupsConfig;
  /** Saves groups and remembers how to put them back. */
  onGroups: (next: DesktopGroupsConfig, label: string) => void;
  groupChange: GroupChange | null;
  onBack: () => void;
  /** After files moved or came back: refresh the desktop list and the undo offer. */
  onChanged: () => void;
  /** Lets the drawer know a request or move is running (it then stays open on blur). */
  onBusy: (busy: boolean) => void;
}

export const OrganisePanel: React.FC<Props> = ({ items, groups, onGroups, groupChange, onBack, onChanged, onBusy }) => {
  const [mode, setModeState] = useState<OrganiseMode>(savedMode);
  const setMode = (m: OrganiseMode) => {
    setModeState(m);
    saveMode(m);
    setResult(null);
  };
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [openCards, setOpenCards] = useState<Set<string>>(new Set());
  const [method, setMethod] = useState<Method>("type");
  const [target, setTarget] = useState<Target>("desktop");
  const [opts, setOpts] = useState<PlanOptions>(DEFAULT_OPTIONS);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [lastDest, setLastDest] = useState<Map<string, string>>(new Map());
  const [newFolder, setNewFolder] = useState("");
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<{ outcome?: OrganiseOutcome; groups?: number } | null>(null);
  const [history, setHistory] = useState<OrganiseRun[]>([]);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [hint, setHint] = useState("");
  const [magicError, setMagicError] = useState("");
  const ai = useAiRequest();
  const byPath = useMemo(() => new Map(items.map((i) => [i.path, i])), [items]);

  const loadHistory = () => void organiseHistory().then(setHistory).catch(oops("load recent changes"));
  useEffect(() => {
    loadHistory();
    aiStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  const busy = applying || ai.status === "running" || ai.status === "waiting";
  useEffect(() => onBusy(busy), [busy]);

  // Type and date plans follow the choices; a Magic plan waits for a suggestion.
  useEffect(() => {
    setResult(null);
    setLastDest(new Map());
    if (method === "type") setPlan(planByType(items, opts, target));
    else if (method === "date") setPlan(planByDate(items, opts, target));
    else {
      setPlan(null);
      setMagicError("");
      ai.reset();
    }
    // Items refresh every few seconds; a plan in progress keeps its edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method, opts, target]);

  // ---- Lens Magic -----------------------------------------------------------------------------
  const provider = pickProvider(status);
  const scriptOnly = provider?.kind === "script";
  const gate = scriptOnly ? "no-provider" : status ? sendGate(status.privacy, provider, true) : "no-provider";
  const cloud = isCloud(provider);
  const consentNeeded = cloud && status?.privacy === "ask_each_time";
  const providerName = provider ? (provider.model ? `${provider.label} · ${provider.model}` : provider.label) : "";
  const eligible = items.filter((i) => !leftAlone(i, opts, target));

  const askMagic = () => {
    setMagicError("");
    setPlan(null);
    void ai.ask({
      prompt: magicPrompt(items, opts, target, hint),
      context: {},
      provider: provider?.id,
      allow_tools: false,
    });
  };
  useEffect(() => {
    if (method !== "magic") return;
    if (ai.status === "done") {
      const p = parseMagic(ai.text, items, opts, target);
      if (p) setPlan(p);
      else setMagicError("Lens Magic's answer didn't hold a plan Lens could use. Try again, or sort by type instead.");
    } else if (ai.status === "error") setMagicError(failText("get a suggestion", ai.error));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ai.status]);

  // ---- editing --------------------------------------------------------------------------------
  const tick = (path: string, on: boolean) => {
    if (!plan) return;
    const cur = plan.entries.find((e) => e.path === path)?.dest ?? null;
    if (!on && cur) setLastDest((m) => new Map(m).set(path, cur));
    const back = lastDest.get(path) ?? plan.folders[0]?.name ?? null;
    setPlan(setDest(plan, path, on ? back : null));
  };

  const s = plan ? summarise(plan) : { moving: 0, folders: 0, staying: items.length };
  const existingDirs = new Set(items.filter((i) => i.isDir).map((i) => i.name.toLowerCase()));
  const existingGroups = new Set(groups.groups.map((g) => g.name.toLowerCase()));

  // ---- approve --------------------------------------------------------------------------------
  const approve = async (plan: Plan | null, target: Target, label: string) => {
    if (!plan) return;
    const s = summarise(plan);
    if (s.moving === 0) return;
    if (target === "groups") {
      onGroups(planToGroups(groups, plan), label);
      setResult({ groups: s.folders });
      return;
    }
    const moves = planToMoves(plan, items, target);
    setApplying(true);
    try {
      const outcome = await organiseApply(moves, label);
      setResult({ outcome });
      onChanged();
      loadHistory();
    } catch (e) {
      oops("move those items")(e);
    } finally {
      setApplying(false);
    }
  };

  const undoRun = (id: string) => {
    void organiseUndo(id)
      .then((u) => {
        if (u.skipped.length === 0) toast.success(u.restored === 1 ? "1 item is back on your Desktop" : `${u.restored} items are back on your Desktop`);
        else toast(`${u.restored} back, ${u.skipped.length} left where they are: ${u.skipped[0].reason}`, { kind: "info" });
        setResult(null);
        onChanged();
        loadHistory();
        setSkipped(new Set());
        if (method !== "magic") setPlan(method === "type" ? planByType(items, opts, target) : planByDate(items, opts, target));
      })
      .catch(oops("undo that"));
  };

  // ---- pieces ---------------------------------------------------------------------------------
  const entryRow = (path: string, dest: string | null) => {
    const item = byPath.get(path);
    if (!item) return null;
    const lib = target === "library" ? libraryFor(item) : null;
    return (
      <div key={path} className="dfo-prow">
        <button type="button" role="checkbox" aria-checked={!!dest} aria-label={`${dest ? "Leave" : "Move"} ${item.name}`} className="dfo-tick" onClick={() => tick(path, !dest)}>
          {dest && <Check size={11} strokeWidth={3} aria-hidden />}
        </button>
        <ItemIcon item={item} size={14} />
        <span className="dfo-prow-name">{item.name}</span>
        {lib && dest && <span className="dfo-prow-lib">{LIBRARY_LABEL[lib]}</span>}
        {plan && (
          <span className="dfo-move">
            <ArrowRightLeft size={12} strokeWidth={2.5} aria-hidden />
          <select
            className="dfo-select"
            aria-label={`Where ${item.name} goes`}
            value={dest ?? ""}
            onChange={(e) => setPlan(setDest(plan, path, e.target.value || null))}
          >
            <option value="">Stays</option>
            {plan.folders.map((f) => (
              <option key={f.name} value={f.name}>
                {f.name}
              </option>
            ))}
          </select>
          </span>
        )}
      </div>
    );
  };

  const recent: { id: string; label: string; detail: string; undone: boolean; undo: () => void }[] = [
    ...(groupChange ? [{ id: "groups", label: groupChange.label, detail: `Groups · ${formatWhen(groupChange.at)}`, undone: false, undo: groupChange.undo }] : []),
    ...history.slice(0, 6).map((r) => ({
      id: r.id,
      label: r.label,
      detail: `${r.moves.length === 1 ? "1 item" : `${r.moves.length} items`} · ${formatWhen(r.at)} ${new Date(r.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
      undone: r.undone,
      undo: () => undoRun(r.id),
    })),
  ];

  const verb = target === "groups" ? (s.folders === 1 ? "Make 1 group" : `Make ${s.folders} groups`) : s.moving === 1 ? "Move 1 item" : `Move ${s.moving} items`;

  // ---- Simple ---------------------------------------------------------------------------------
  const easyPlan = useMemo(() => simplePlan(items), [items]);
  const easy = simpleView(easyPlan, items, skipped);
  const skip = (name: string) =>
    setSkipped((cur) => {
      const next = new Set(cur);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  const lastRun = history.find((r) => !r.undone);

  const doneView = result ? (
    <div className="dfo-done">
      <span className="dfo-done-icon">
        <Check size={22} strokeWidth={2.8} aria-hidden />
      </span>
      {result.groups !== undefined ? (
        <>
          <h3>{result.groups === 1 ? "Made 1 group" : `Made ${result.groups} groups`}</h3>
          <p>Your files didn't move. The drawer shows them in their new groups.</p>
        </>
      ) : (
        <>
          <h3>
            {result.outcome?.run
              ? `Moved ${result.outcome.run.moves.length === 1 ? "1 item" : `${result.outcome.run.moves.length} items`}`
              : "Nothing moved"}
          </h3>
          <p>{result.outcome?.run ? "Change your mind? Undo puts every item back where it was." : "Every item stayed where it was."}</p>
          {(result.outcome?.skipped.length ?? 0) > 0 && (
            <div className="dfo-skipped">
              <b>{result.outcome!.skipped.length === 1 ? "1 item stayed put" : `${result.outcome!.skipped.length} items stayed put`}</b>
              {result.outcome!.skipped.slice(0, 6).map((k) => (
                <span key={k.path}>
                  {k.path.split(/[\\/]/).pop()}: {k.reason}
                </span>
              ))}
            </div>
          )}
        </>
      )}
      <div className="dfo-done-actions">
        {result.outcome?.run && (
          <>
            <button type="button" className="dfo-btn" onClick={() => undoRun(result.outcome!.run!.id)}>
              <Undo2 size={12} strokeWidth={2.5} aria-hidden />
              Undo
            </button>
            <button type="button" className="dfo-btn" onClick={() => void revealDesktopItem(result.outcome!.run!.moves[0].to).catch(oops("show it in File Explorer"))}>
              <FolderSearch size={12} strokeWidth={2.5} aria-hidden />
              Show in File Explorer
            </button>
          </>
        )}
        {result.groups !== undefined && groupChange && (
          <button type="button" className="dfo-btn" onClick={() => (groupChange.undo(), setResult(null))}>
            <Undo2 size={12} strokeWidth={2.5} aria-hidden />
            Undo
          </button>
        )}
        <button type="button" className="dfo-btn dfo-btn-primary" onClick={onBack}>
          Done
        </button>
      </div>
    </div>
  ) : null;

  const simpleBody = (
    <section className="dfo-org-main dfo-easy" aria-label="Simple cleanup">
      {easy.tiles.length === 0 ? (
        <div className="dfo-done">
          <span className="dfo-done-icon">
            <Check size={22} strokeWidth={2.8} aria-hidden />
          </span>
          <h3>Your desktop is already tidy</h3>
          <p>There are no loose files to put away. Shortcuts and folders always stay where they are.</p>
          <div className="dfo-done-actions">
            <button type="button" className="dfo-btn" onClick={() => setMode("advanced")}>
              More ways to organise
            </button>
            <button type="button" className="dfo-btn dfo-btn-primary" onClick={onBack}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="dfo-easy-scroll">
            <div className="dfo-easy-intro">
              <h3>{easy.moving === 0 ? "Pick at least one folder" : `Put ${files(easy.moving)} away in ${easy.folders === 1 ? "1 folder" : `${easy.folders} folders`}`}</h3>
              <p>Loose files go into a folder for each type, right on your Desktop. Shortcuts and folders stay where they are.</p>
            </div>

            <div className="dfo-easy-ba" aria-label="Before and after">
              <div className="dfo-easy-count">
                <span>Now</span>
                <b>{easy.before}</b>
                <span>items on your Desktop</span>
              </div>
              <ArrowRight size={16} strokeWidth={2.4} className="dfo-easy-arrow" aria-hidden />
              <div className="dfo-easy-count" data-after="true">
                <span>After</span>
                <b>{easy.after}</b>
                <span>{easy.newFolders > 0 ? `including ${easy.newFolders === 1 ? "1 new folder" : `${easy.newFolders} new folders`}` : "items on your Desktop"}</span>
              </div>
            </div>

            <div className="dfo-easy-label">Tap a folder to leave its files where they are</div>
            <div className="dfo-easy-tiles">
              {easy.tiles.map((t, i) => (
                <button
                  key={t.name}
                  type="button"
                  role="checkbox"
                  aria-checked={!t.skipped}
                  aria-label={`${t.name}: ${files(t.count)}${t.skipped ? ", staying on the Desktop" : ""}`}
                  className="dfo-easy-tile"
                  data-weight="light"
                  style={tint(folderColor(t.name, i))}
                  onClick={() => skip(t.name)}
                >
                  <span className="dfo-easy-tile-head">
                    <span className="dfo-tick" aria-hidden>
                      {!t.skipped && <Check size={11} strokeWidth={3} />}
                    </span>
                    <span className="dfo-easy-tile-name">{t.name}</span>
                    <span className="dfo-card-count">{t.count}</span>
                  </span>
                  <span className="dfo-easy-tile-files">
                    {t.sample.map((it) => (
                      <span key={it.path} className="dfo-easy-file">
                        <ItemIcon item={it} size={14} />
                        <span>{it.name}</span>
                      </span>
                    ))}
                    {t.count > t.sample.length && <span className="dfo-easy-more">and {t.count - t.sample.length} more</span>}
                  </span>
                  <span className="dfo-easy-tile-foot">{t.skipped ? "Stays on the Desktop" : t.exists ? "Joins the folder already there" : "New folder"}</span>
                </button>
              ))}
            </div>

            {lastRun && (
              <div className="dfo-easy-last">
                <Undo2 size={12} strokeWidth={2.5} aria-hidden />
                <span>
                  Last tidy-up: <b>{lastRun.label}</b>, {lastRun.moves.length === 1 ? "1 item" : `${lastRun.moves.length} items`} · {formatWhen(lastRun.at)}
                </span>
                <button type="button" className="dfo-btn dfo-btn-sm" onClick={() => undoRun(lastRun.id)}>
                  Undo
                </button>
              </div>
            )}
          </div>

          <footer className="dfo-approve">
            <span className="dfo-fine">Nothing is deleted or overwritten. Undo puts everything back.</span>
            <button type="button" className="dfo-btn dfo-btn-quiet" onClick={() => setMode("advanced")}>
              Choose how and where
            </button>
            <button
              type="button"
              className="dfo-btn dfo-btn-primary"
              disabled={easy.moving === 0 || applying}
              onClick={() => void approve(withoutFolders(easyPlan, skipped), "desktop", "Tidy-up")}
            >
              {applying && <Loader2 size={12} strokeWidth={2.5} className="dfo-spin" aria-hidden />}
              {easy.moving === 0 ? "Tidy up" : `Tidy ${files(easy.moving)}`}
            </button>
          </footer>
        </>
      )}
    </section>
  );

  return (
    <div className="dfo-org" data-mode={mode}>
      <header className="dfo-org-head">
        <button type="button" className="df-icon-btn" aria-label="Back to the desktop" onClick={onBack}>
          <ArrowLeft size={15} strokeWidth={2.4} />
        </button>
        <span className="dfo-title">Organise your desktop</span>
        <span className="dfo-org-promise">Nothing moves until you say so</span>
        <Segmented<OrganiseMode>
          label="Cleanup mode"
          value={mode}
          onChange={setMode}
          className="dfo-seg dfo-mode"
          options={[
            { id: "simple", label: "Simple" },
            { id: "advanced", label: "Advanced" },
          ]}
        />
      </header>

      {mode === "simple" ? (
        <div className="dfo-org-body dfo-org-body-simple">{result ? <section className="dfo-org-main">{doneView}</section> : simpleBody}</div>
      ) : (
      <div className="dfo-org-body">
        {/* Left: the choices */}
        <aside className="dfo-org-side">
          <div className="dfo-step">1 · Sort by</div>
          <div className="dfo-methods" role="radiogroup" aria-label="How to sort">
            {METHODS.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={method === m.id} className="dfo-method" data-magic={m.id === "magic" ? "true" : undefined} onClick={() => setMethod(m.id)}>
                <span className="dfo-method-icon">{m.icon}</span>
                <span className="dfo-method-text">
                  <b>{m.title}</b>
                  <span>{m.sub}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="dfo-step">2 · Put them in</div>
          <div className="dfo-methods" role="radiogroup" aria-label="Where things go">
            {TARGETS.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={target === t.id} className="dfo-method dfo-target" onClick={() => setTarget(t.id)}>
                <span className="dfo-method-icon">{t.icon}</span>
                <span className="dfo-method-text">
                  <b>{t.title}</b>
                  <span>{t.sub}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="dfo-step">3 · Leave where they are</div>
          <div className="dfo-rules">
            <button type="button" className="dfo-rule" aria-pressed={opts.keepShortcuts} onClick={() => setOpts({ ...opts, keepShortcuts: !opts.keepShortcuts })}>
              {opts.keepShortcuts && <Check size={11} strokeWidth={3} aria-hidden />}
              Shortcuts
            </button>
            <button type="button" className="dfo-rule" aria-pressed={opts.keepFolders} onClick={() => setOpts({ ...opts, keepFolders: !opts.keepFolders })}>
              {opts.keepFolders && <Check size={11} strokeWidth={3} aria-hidden />}
              Folders
            </button>
          </div>

          {recent.length > 0 && (
            <>
              <div className="dfo-step">Recent changes</div>
              <div className="dfo-recent">
                {recent.map((r) => (
                  <div key={r.id} className="dfo-recent-row" data-undone={r.undone ? "true" : undefined}>
                    <span className="dfo-recent-text">
                      <b>{r.label}</b>
                      <span>{r.undone ? "Undone" : r.detail}</span>
                    </span>
                    {!r.undone && (
                      <button type="button" className="dfo-btn dfo-btn-sm" aria-label={`Undo ${r.label}`} onClick={r.undo}>
                        <Undo2 size={11} strokeWidth={2.6} aria-hidden />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </aside>

        {/* Right: the preview */}
        <section className="dfo-org-main" aria-label="Preview">
          {result ? (
            doneView
          ) : method === "magic" && !plan ? (
            <div className="dfo-magic">
              <span className="dfo-magic-orb">
                <Sparkles size={20} strokeWidth={2.2} aria-hidden />
              </span>
              <h3>Let Lens Magic suggest folders</h3>
              {gate === "no-provider" || gate === "needs-key" || gate === "handoff" ? (
                <>
                  <p>
                    {gate === "handoff"
                      ? "Your Lens Magic answers in the Claude app, and suggesting folders needs an answer back here. Pick a local model or add an API key, or sort by type instead."
                      : gate === "needs-key"
                      ? `${provider?.label ?? "Your AI"} needs a key before it can help.`
                      : "Lens Magic is off. Pick any AI in Settings. A local model keeps everything on this PC."}
                  </p>
                  <button type="button" className="dfo-btn dfo-btn-primary" onClick={() => void invoke("open_dock_popout_tab_cmd", { tab: "ai" }).catch(oops("open AI settings"))}>
                    Open AI settings
                  </button>
                </>
              ) : gate === "blocked" ? (
                <p>Your AI privacy setting keeps everything on this PC, and no local model is running. Start one, or sort by type instead.</p>
              ) : (
                <>
                  <p>
                    It reads the names of {Math.min(eligible.length, MAGIC_MAX_ITEMS)} items, never what's inside them, and suggests folders. You check every
                    move before anything happens.
                  </p>
                  <p className="dfo-fine">{cloud ? `Uses ${providerName} in the cloud: the names are sent to it.` : `Runs on this PC with ${providerName}.`}</p>
                  <textarea
                    className="dfo-input dfo-hint"
                    value={hint}
                    maxLength={300}
                    rows={2}
                    onChange={(e) => setHint(e.target.value)}
                    placeholder="Anything it should know? For example: keep school and work apart"
                    aria-label="Anything Lens Magic should know"
                  />
                  {busy ? (
                    <div className="dfo-thinking" role="status">
                      <Loader2 size={14} strokeWidth={2.5} className="dfo-spin" aria-hidden />
                      Thinking about {Math.min(eligible.length, MAGIC_MAX_ITEMS)} names…
                      <button type="button" className="dfo-btn dfo-btn-sm" onClick={() => ai.cancel()}>
                        Stop
                      </button>
                    </div>
                  ) : (
                    <button type="button" className="dfo-btn dfo-btn-primary" disabled={eligible.length === 0} onClick={askMagic}>
                      <Sparkles size={12} strokeWidth={2.5} aria-hidden />
                      {consentNeeded ? `Send names to ${provider?.label ?? "the AI"} and suggest` : "Suggest folders"}
                    </button>
                  )}
                  {magicError && <p className="dfo-error">{magicError}</p>}
                </>
              )}
            </div>
          ) : plan ? (
            <>
              <div className="dfo-preview-head">
                <b>Preview</b>
                <span>
                  {s.moving === 0
                    ? "Nothing is set to move."
                    : `${s.moving === 1 ? "1 item" : `${s.moving} items`} into ${s.folders === 1 ? "1 folder" : `${s.folders} folders`}${target === "groups" ? " (groups)" : ""} · ${s.staying} stay`}
                </span>
                {method === "magic" && (
                  <button type="button" className="dfo-btn dfo-btn-sm" onClick={askMagic} disabled={busy}>
                    <Sparkles size={11} strokeWidth={2.6} aria-hidden />
                    Ask again
                  </button>
                )}
              </div>
              <div className="dfo-cards">
                {plan.folders.map((f, i) => {
                  const rows = plan.entries.filter((e) => e.dest === f.name);
                  const exists = target === "groups" ? existingGroups.has(f.name.toLowerCase()) : target === "desktop" && existingDirs.has(f.name.toLowerCase());
                  return (
                    <div key={f.name} className="dfo-card">
                      <div className="dfo-card-head">
                        <span className="df-group-dot dfo-dot" style={tint(folderColor(f.name, i))} />
                        <input
                          className="dfo-card-name"
                          defaultValue={f.name}
                          key={f.name}
                          aria-label={`Rename ${f.name}`}
                          maxLength={60}
                          onBlur={(e) => setPlan(renameFolder(plan, f.name, e.target.value))}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          }}
                        />
                        <span className="dfo-card-count">{rows.length}</span>
                        <button type="button" className="df-icon-btn" aria-label={`Don't make ${f.name}`} onClick={() => setPlan(dropFolder(plan, f.name))}>
                          <X size={12} strokeWidth={2.6} />
                        </button>
                      </div>
                      {exists && <div className="dfo-card-note">{target === "groups" ? "Adds to your existing group" : "Adds to the folder already on your Desktop"}</div>}
                      {f.why && <div className="dfo-card-why">{f.why}</div>}
                      {rows.length === 0 && <div className="dfo-card-note">Empty: pick this folder for any item below.</div>}
                      {(openCards.has(f.name) ? rows : rows.slice(0, CARD_ROWS)).map((e) => entryRow(e.path, e.dest))}
                      {rows.length > CARD_ROWS && (
                        <button
                          type="button"
                          className="dfo-card-more"
                          aria-expanded={openCards.has(f.name)}
                          onClick={() =>
                            setOpenCards((cur) => {
                              const next = new Set(cur);
                              if (next.has(f.name)) next.delete(f.name);
                              else next.add(f.name);
                              return next;
                            })
                          }
                        >
                          <ChevronDown size={12} strokeWidth={2.5} aria-hidden />
                          {openCards.has(f.name) ? "Show fewer" : `Show all ${rows.length}`}
                        </button>
                      )}
                    </div>
                  );
                })}
                <div className="dfo-card dfo-card-add">
                  <FolderPlus size={14} strokeWidth={2.4} aria-hidden />
                  <input
                    className="dfo-card-name"
                    value={newFolder}
                    maxLength={60}
                    placeholder="Add a folder…"
                    aria-label="New folder name"
                    onChange={(e) => setNewFolder(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        setPlan(addFolder(plan, newFolder));
                        setNewFolder("");
                      }
                    }}
                  />
                </div>
                <div className="dfo-card dfo-card-stay">
                  <div className="dfo-card-head">
                    <Layers size={13} strokeWidth={2.4} aria-hidden />
                    <span className="dfo-card-title">Stays on the Desktop</span>
                    <span className="dfo-card-count">{s.staying}</span>
                  </div>
                  {plan.entries
                    .filter((e) => !e.dest)
                    .map((e) => {
                      const item = byPath.get(e.path);
                      const why = item ? leftAlone(item, opts, target) : null;
                      if (!why) return entryRow(e.path, null);
                      return (
                        <div key={e.path} className="dfo-prow" data-locked="true">
                          <span className="dfo-tick dfo-tick-off" aria-hidden />
                          {item && <ItemIcon item={item} size={14} />}
                          <span className="dfo-prow-name">{item?.name}</span>
                          <span className="dfo-prow-lib">{why}</span>
                        </div>
                      );
                    })}
                </div>
              </div>
            </>
          ) : null}

          {!result && plan && (
            <footer className="dfo-approve">
              <span className="dfo-fine">
                {target === "groups" ? "Files stay exactly where they are." : "Nothing is deleted or overwritten. Undo puts everything back."}
              </span>
              <button type="button" className="dfo-btn" onClick={onBack}>
                Cancel
              </button>
              <button type="button" className="dfo-btn dfo-btn-primary" disabled={s.moving === 0 || applying} onClick={() => void approve(plan, target, plan ? LABEL[plan.method] : "")}>
                {applying && <Loader2 size={12} strokeWidth={2.5} className="dfo-spin" aria-hidden />}
                {verb}
              </button>
            </footer>
          )}
        </section>
      </div>
      )}
    </div>
  );
};
