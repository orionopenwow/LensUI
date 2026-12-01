// Settings › Lens Magic › Make it yours: routines (plain steps Lens runs in order, each through the
// usual approvals) and skills (instructions you turn on). Your own / commands live in Lens
// Command and are linked from here. Nothing in this card learns from you or sends anything.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Check, Download, FileUp, Play, Plus, Trash2, X } from "lucide-react";
import { useRoutineRun } from "./useRoutineRun";
import { openSettingsAt } from "../update/useLensUpdate";
import {
  EMPTY_STORE,
  MAGIC_UPDATED,
  MAX_ROUTINE_STEPS,
  STARTER_ROUTINES,
  STARTER_SKILLS,
  magicGet,
  magicPreviewSteps,
  magicReset,
  magicSave,
  magicSkillMarkdown,
  magicSkillParse,
  newId,
  skillFileName,
  type MagicRoutine,
  type MagicSkill,
  type MagicStore,
  type StepPreview,
} from "./magicApi";
import { oops } from "../ui/oops";
import "./meetMagic.css";

const allIds = (s: MagicStore) => [...s.routines.map((r) => r.id), ...s.skills.map((k) => k.id)];

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const RoutineEditor: React.FC<{
  routine: MagicRoutine;
  onChange: (r: MagicRoutine) => void;
  onDelete: () => void;
  onRun: () => void;
  running: boolean;
}> = ({ routine, onChange, onDelete, onRun, running }) => {
  const [preview, setPreview] = useState<StepPreview[]>([]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      magicPreviewSteps(routine.steps).then(setPreview).catch(() => setPreview([]));
    }, 250);
    return () => window.clearTimeout(t);
  }, [routine.steps]);
  const setStep = (i: number, v: string) => onChange({ ...routine, steps: routine.steps.map((s, j) => (j === i ? v : s)) });
  return (
    <div className="ms-item">
      <div className="ms-item-row">
        <input
          className="cc-input"
          aria-label="Routine name"
          value={routine.name}
          maxLength={60}
          onChange={(e) => onChange({ ...routine, name: e.target.value })}
          data-strong="1"
        />
        <button type="button" className="cc-btn" onClick={onRun} disabled={running || routine.steps.every((s) => !s.trim())}>
          <Play size={12} strokeWidth={2.6} aria-hidden="true" /> Run
        </button>
        <button type="button" className="cc-btn-ghost ms-icon-btn" aria-label={`Delete ${routine.name}`} onClick={onDelete}>
          <Trash2 size={13} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
      <div className="ms-steps">
        {routine.steps.map((s, i) => {
          const p = preview[i];
          const known = p && p.text === s;
          return (
            <React.Fragment key={i}>
              <div className="ms-step">
                <span className={`ms-step-check ${known ? (p.ok ? "ok" : "bad") : ""}`} aria-hidden="true">
                  {known ? p.ok ? <Check size={13} strokeWidth={2.8} /> : <X size={13} strokeWidth={2.8} /> : <span className="ms-item-sub">{i + 1}</span>}
                </span>
                <input
                  className="cc-input"
                  aria-label={`Step ${i + 1}`}
                  value={s}
                  maxLength={160}
                  placeholder="e.g. do not disturb for an hour"
                  onChange={(e) => setStep(i, e.target.value)}
                />
                <button
                  type="button"
                  className="cc-btn-ghost ms-icon-btn"
                  aria-label={`Remove step ${i + 1}`}
                  onClick={() => onChange({ ...routine, steps: routine.steps.filter((_, j) => j !== i) })}
                >
                  <X size={12} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>
              {known && s.trim() && (
                <div className={`ms-step-sum ${p.ok ? "" : "bad"}`}>{p.ok ? p.summary : "Lens doesn't understand this step yet. Try simpler words."}</div>
              )}
            </React.Fragment>
          );
        })}
        {routine.steps.length < MAX_ROUTINE_STEPS && (
          <button type="button" className="cc-btn-ghost ms-start" onClick={() => onChange({ ...routine, steps: [...routine.steps, ""] })}>
            <Plus size={12} strokeWidth={2.6} aria-hidden="true" /> Add a step
          </button>
        )}
      </div>
    </div>
  );
};

const SkillEditor: React.FC<{ skill: MagicSkill; onChange: (s: MagicSkill) => void; onDelete: () => void }> = ({ skill, onChange, onDelete }) => {
  const [open, setOpen] = useState(!skill.instructions);
  return (
    <div className="ms-item">
      <div className="ms-item-row">
        <button type="button" className="ms-item-name ms-item-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {skill.name || "New skill"}
          <span className="ms-item-sub ms-plain">
            {"  "}
            {skill.description || (skill.source === "imported" ? "Imported" : "")}
          </span>
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={skill.enabled}
          aria-label={`Use ${skill.name}`}
          className={`cc-toggle ${skill.enabled ? "on" : ""}`}
          onClick={() => onChange({ ...skill, enabled: !skill.enabled })}
        />
        <button
          type="button"
          className="cc-btn-ghost ms-icon-btn"
          aria-label={`Export ${skill.name}`}
          onClick={() => magicSkillMarkdown(skill).then((md) => download(skillFileName(skill), md)).catch(oops("export the skill"))}
        >
          <Download size={13} strokeWidth={2.4} aria-hidden="true" />
        </button>
        <button type="button" className="cc-btn-ghost ms-icon-btn" aria-label={`Delete ${skill.name}`} onClick={onDelete}>
          <Trash2 size={13} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
      {open && (
        <>
          <div className="ms-item-row">
            <input className="cc-input" aria-label="Skill name" placeholder="Name" value={skill.name} maxLength={60} onChange={(e) => onChange({ ...skill, name: e.target.value })} data-flex="1" />
            <input
              className="cc-input"
              aria-label="When to use it"
              placeholder="When to use it"
              value={skill.description}
              maxLength={200}
              onChange={(e) => onChange({ ...skill, description: e.target.value })}
              data-flex="2"
            />
          </div>
          <textarea
            className="cc-input ms-textarea"
            aria-label="Instructions"
            placeholder="What Lens Magic should do, in your words."
            value={skill.instructions}
            maxLength={6000}
            onChange={(e) => onChange({ ...skill, instructions: e.target.value })}
          />
        </>
      )}
    </div>
  );
};

export const MagicStudio: React.FC = () => {
  const [store, setStore] = useState<MagicStore>(EMPTY_STORE);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const run = useRoutineRun();
  const saveTimer = useRef<number | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    magicGet().then(setStore).catch(oops("load your routines and skills"));
    const un = listen<MagicStore>(MAGIC_UPDATED, (e) => {
      if (!saveTimer.current) setStore(e.payload);
    });
    return () => {
      void un.then((f) => f());
    };
  }, []);

  /** Edits show at once and save shortly after the last keystroke. */
  const update = useCallback((next: MagicStore) => {
    setStore(next);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined;
      magicSave(next)
        .then(() => setError(null))
        .catch((e) => setError(String(e)));
    }, 500);
  }, []);

  const runRoutine = async (r: MagicRoutine) => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    setRunningId(r.id);
    try {
      await magicSave(store);
    } catch (e) {
      setError(String(e));
    }
    await run.run(r.id);
  };

  const addRoutine = (base?: Omit<MagicRoutine, "id">) =>
    update({ ...store, routines: [...store.routines, { id: newId("r", allIds(store)), name: base?.name ?? "New routine", steps: base?.steps ?? [""] }] });
  const addSkill = (base?: Omit<MagicSkill, "id">) =>
    update({
      ...store,
      skills: [...store.skills, { id: newId("s", allIds(store)), name: "", description: "", instructions: "", enabled: false, source: "you", ...base }],
    });

  const importSkill = async (file: File) => {
    try {
      const text = await file.text();
      const skill = await magicSkillParse(text);
      addSkill(skill);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  };

  const pending = run.asks;

  return (
    <div className="cc-card ms" data-guide-id="lensmagic.studio">
      <div className="ms-head">
        <div>
          <div className="ms-title">Routines</div>
          <div className="cc-desc">A name and a few plain steps. Run one from the Magic orb, Lens Command or here. Anything risky still asks first.</div>
        </div>
        <button type="button" className="cc-btn" onClick={() => addRoutine()}>
          <Plus size={12} strokeWidth={2.6} aria-hidden="true" /> New routine
        </button>
      </div>
      {store.routines.length === 0 && (
        <div className="ms-chips" aria-label="Starter routines">
          {STARTER_ROUTINES.map((r) => (
            <button key={r.name} type="button" className="ms-chip" onClick={() => addRoutine(r)}>
              + {r.name}
            </button>
          ))}
        </div>
      )}
      <div className="ms-list">
        {store.routines.map((r) => (
          <React.Fragment key={r.id}>
            <RoutineEditor
              routine={r}
              running={runningId === r.id && run.state.phase === "streaming"}
              onChange={(nr) => update({ ...store, routines: store.routines.map((x) => (x.id === r.id ? nr : x)) })}
              onDelete={() => update({ ...store, routines: store.routines.filter((x) => x.id !== r.id) })}
              onRun={() => void runRoutine(r)}
            />
            {runningId === r.id && run.state.phase !== "idle" && (
              <div className="ms-run-out" role="status">
                {run.state.text || "Running…"}
                {run.state.error && run.state.phase === "error" ? `\n${run.state.error}` : ""}
                {pending.map((t) => (
                  <span key={t.call_id} className="ms-item-row ms-ask">
                    <span className="ms-grow">{t.summary}</span>
                    <button type="button" className="cc-btn" onClick={() => void run.decide(t.call_id, true)}>
                      Allow
                    </button>
                    <button type="button" className="cc-btn-ghost" onClick={() => void run.decide(t.call_id, false)}>
                      Skip
                    </button>
                  </span>
                ))}
              </div>
            )}
          </React.Fragment>
        ))}
      </div>

      <div className="cc-divider" />

      <div className="ms-head">
        <div>
          <div className="ms-title">Skills</div>
          <div className="cc-desc">
            Instructions Lens Magic follows while a skill is on, with whichever AI you use. They share as SKILL.md files.
          </div>
        </div>
        <div className="ms-btns">
          <button type="button" className="cc-btn-ghost" onClick={() => fileRef.current?.click()}>
            <FileUp size={12} strokeWidth={2.4} aria-hidden="true" /> Import
          </button>
          <button type="button" className="cc-btn" onClick={() => addSkill()}>
            <Plus size={12} strokeWidth={2.6} aria-hidden="true" /> New skill
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".md,.markdown,.txt"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importSkill(f);
            e.target.value = "";
          }}
        />
      </div>
      {store.skills.length === 0 && (
        <div className="ms-chips" aria-label="Starter skills">
          {STARTER_SKILLS.map((k) => (
            <button key={k.name} type="button" className="ms-chip" onClick={() => addSkill(k)}>
              + {k.name}
            </button>
          ))}
        </div>
      )}
      <div className="ms-list">
        {store.skills.map((k) => (
          <SkillEditor
            key={k.id}
            skill={k}
            onChange={(nk) => update({ ...store, skills: store.skills.map((x) => (x.id === k.id ? nk : x)) })}
            onDelete={() => update({ ...store, skills: store.skills.filter((x) => x.id !== k.id) })}
          />
        ))}
      </div>

      <div className="cc-divider" />

      <div className="cc-row">
        <div>
          <div className="ms-title">Your commands</div>
          <div className="cc-desc">Type / in Lens Command for your own commands, like /standup or /tidy. Make and edit them in Lens Command's settings.</div>
        </div>
        <button type="button" className="cc-btn-ghost" onClick={() => void openSettingsAt("ai#command")}>
          Edit commands
        </button>
      </div>

      <div className="cc-row">
        <div className="cc-desc">Routines and skills are kept in one file on this PC (magic.json). Lens Magic never learns from you on its own.</div>
        {confirmReset ? (
          <span className="ms-btns">
            <button
              type="button"
              className="cc-btn"
              onClick={() => {
                setConfirmReset(false);
                window.clearTimeout(saveTimer.current);
                saveTimer.current = undefined;
                magicReset()
                  .then(() => setStore(EMPTY_STORE))
                  .catch((e) => setError(String(e)));
              }}
            >
              Delete all
            </button>
            <button type="button" className="cc-btn-ghost" onClick={() => setConfirmReset(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className="cc-btn-ghost ms-btns" onClick={() => setConfirmReset(true)} disabled={!store.routines.length && !store.skills.length}>
            Reset
          </button>
        )}
      </div>
      {error && (
        <div className="cc-desc" role="alert">
          {error}
        </div>
      )}
    </div>
  );
};
