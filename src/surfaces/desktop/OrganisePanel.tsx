// Organise: the full view for tidying the Desktop. Pick how (file type, date or Lens Magic) and
// where (Lens groups, Desktop folders or your Windows folders), see every single move, change
// anything, then approve. Nothing moves before the button, and every run can be undone.
import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  ArrowRightLeft,
  CalendarDays,
  Check,
  FolderPlus,
  FolderSearch,
  Layers,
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

const TARGET_NOTE: Record<Target, string> = {
  groups: "Nothing moves. Lens shows your items in these groups.",
  desktop: "Makes these folders on your Desktop and moves the items in.",
  library: "Moves items into Pictures, Documents, Videos, Music or Downloads, in a folder of this name.",
};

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
  const approve = async () => {
    if (!plan || s.moving === 0) return;
    if (target === "groups") {
      onGroups(planToGroups(groups, plan), LABEL[plan.method]);
      setResult({ groups: s.folders });
      return;
    }
    const moves = planToMoves(plan, items, target);
    setApplying(true);
    try {
      const outcome = await organiseApply(moves, LABEL[plan.method]);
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

  return (
    <div className="dfo-org">
      <header className="dfo-org-head">
        <button type="button" className="df-icon-btn" aria-label="Back to the desktop" onClick={onBack}>
          <ArrowLeft size={15} strokeWidth={2.4} />
        </button>
        <span className="dfo-title">Organise your desktop</span>
        <span className="dfo-org-promise">Nothing moves until you approve it · Every change can be undone</span>
      </header>

      <div className="dfo-org-body">
        {/* Left: the choices */}
        <aside className="dfo-org-side">
          <div className="dfo-step">How</div>
          <div className="dfo-methods" role="radiogroup" aria-label="How to organise">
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

          <div className="dfo-step">Where</div>
          <Segmented<Target>
            label="Where things go"
            value={target}
            onChange={setTarget}
            className="dfo-seg dfo-seg-full"
            options={[
              { id: "groups", label: "Groups", ariaLabel: "Lens groups only" },
              { id: "desktop", label: "Folders" },
              { id: "library", label: "Windows", ariaLabel: "Your Windows folders" },
            ]}
          />
          <p className="dfo-fine">{TARGET_NOTE[target]}</p>

          <div className="dfo-step">Leave alone</div>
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
                      {rows.map((e) => entryRow(e.path, e.dest))}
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
              <button type="button" className="dfo-btn dfo-btn-primary" disabled={s.moving === 0 || applying} onClick={() => void approve()}>
                {applying && <Loader2 size={12} strokeWidth={2.5} className="dfo-spin" aria-hidden />}
                {verb}
              </button>
            </footer>
          )}
        </section>
      </div>
    </div>
  );
};
