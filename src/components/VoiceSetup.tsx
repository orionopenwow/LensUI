// "Turn on voice": find or download the speech engine, test the microphone, choose how to start,
// then try a command. Shown in Settings › Voice until the engine is set (docs/VOICE.md, "Setting up").

import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { prettyKeys, voiceRunText, voiceTestMic, type VoiceConfig, type VoiceStatus } from "../voice/contract";
import {
  SETUP_STEPS,
  TRY_COMMANDS,
  micHeard,
  offerLine,
  startPatch,
  stepAfterLook,
  tryHint,
  type DownloadPlan,
  type SetupStep,
  type VoiceSetupFound,
} from "../voice/setupFlow";
import { oops, quiet } from "../ui/oops";
import { fillStyle } from "../ui/motion";

export interface VoiceSetupProps {
  cfg: VoiceConfig;
  level: number;
  save: (patch: Partial<VoiceConfig>) => void;
  onStatus: (s: VoiceStatus) => void;
  onClose: () => void;
}

export function VoiceSetup({ cfg, level, save, onStatus, onClose }: VoiceSetupProps) {
  const [step, setStep] = useState<SetupStep>("look");
  const [found, setFound] = useState<VoiceSetupFound | null>(null);
  const [plan, setPlan] = useState<DownloadPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [peak, setPeak] = useState(0);
  const [tried, setTried] = useState("");
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    invoke<VoiceSetupFound>("voice_setup_find")
      .then(async (f) => {
        if (!live.current) return;
        setFound(f);
        if (f.downloadIds.length > 0) {
          // Without the plan the offer still works; it just can't show sizes.
          try {
            const p = await invoke<DownloadPlan>("transcribe_setup_plan", { ids: f.downloadIds });
            if (live.current) setPlan(p);
          } catch (e) {
            console.warn("[lens] voice setup: no download plan", e);
          }
        }
        setStep(stepAfterLook(f));
        if (f.downloadIds.length === 0) await adoptFound();
      })
      .catch((e) => live.current && setError(String(e)));
    return () => {
      live.current = false;
      voiceTestMic(false).catch(quiet);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (step === "mic") setPeak((p) => Math.max(p, level));
  }, [level, step]);

  useEffect(() => {
    if (step !== "mic") return;
    voiceTestMic(true).catch(oops("start the microphone test"));
    return () => {
      voiceTestMic(false).catch(quiet);
    };
  }, [step]);

  async function adoptFound() {
    const s = await invoke<VoiceStatus>("voice_setup_use_found");
    if (live.current) onStatus(s);
  }

  const download = async () => {
    if (!found) return;
    setError(null);
    setStep("downloading");
    try {
      await invoke("transcribe_setup_download", { ids: found.downloadIds, confirm: true });
      await adoptFound();
      setStep("mic");
    } catch (e) {
      setError(String(e));
      setStep("offer");
    }
  };

  const chooseStart = (choice: "ptt" | "both") => {
    save(startPatch(choice));
    setStep("try");
  };

  const runTyped = (command: string) => {
    setTried(command);
    voiceRunText(`Lens, ${command}`).catch(oops("run that command"));
  };

  const current = SETUP_STEPS.findIndex((s) => s.id === (step === "downloading" || step === "look" ? "offer" : step));

  return (
    <div className="lvc-setup" role="group" aria-label="Turn on voice">
      <ol className="lvc-setup-steps">
        {SETUP_STEPS.map((s, i) => (
          <li key={s.id} className={i < current || step === "done" ? "done" : i === current ? "now" : ""} aria-current={i === current ? "step" : undefined}>
            {s.label}
          </li>
        ))}
      </ol>

      {error && <div className="lvc-note warn">{error}</div>}

      {step === "look" && <p className="cc-desc">Looking for whisper.cpp on this PC…</p>}

      {(step === "offer" || step === "downloading") && found && (
        <>
          <p className="cc-desc">{offerLine(found, plan)}</p>
          {plan && (
            <ul className="lvc-setup-list">
              {plan.items.map((i) => (
                <li key={i.id}>
                  {i.label} · about {i.approxMb} MB · {i.license}
                </li>
              ))}
            </ul>
          )}
          <p className="cc-desc">Folder: {found.folder}</p>
          <div className="lvc-actions">
            <button type="button" className="cc-btn" disabled={step === "downloading" || plan?.verified === false} onClick={download}>
              {step === "downloading" ? "Downloading…" : "Download and set up"}
            </button>
            <button type="button" className="cc-btn-ghost" onClick={onClose}>
              I'll choose files myself
            </button>
          </div>
        </>
      )}

      {step === "mic" && (
        <>
          <p className="cc-desc">Say something. The bar moves when Lens can hear you. Nothing is recorded.</p>
          <div className="lvc-meter" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
            <span style={fillStyle(level)} />
          </div>
          <div className="lvc-actions">
            <button type="button" className="cc-btn" onClick={() => setStep("start")}>
              {micHeard(peak) ? "Lens can hear me" : "Continue"}
            </button>
          </div>
          {!micHeard(peak) && <p className="cc-desc">Nothing heard yet. Check the microphone under “Microphone” below if the bar stays still.</p>}
        </>
      )}

      {step === "start" && (
        <>
          <p className="cc-desc">How should you start a command?</p>
          <div className="lvc-actions">
            <button type="button" className="cc-btn" onClick={() => chooseStart("ptt")}>
              Hold {prettyKeys(cfg.ptt_hotkey)} while I talk
            </button>
            <button type="button" className="cc-btn-ghost" onClick={() => chooseStart("both")}>
              Also listen for “{cfg.wake_phrase || "Lens"}”
            </button>
          </div>
          <p className="cc-desc">With the wake phrase the microphone stays on and Windows shows its microphone icon. You can change this any time below.</p>
        </>
      )}

      {step === "try" && (
        <>
          <p className="cc-desc">Voice is on. Try one of these:</p>
          <ul className="lvc-setup-list">
            {TRY_COMMANDS.map((c) => (
              <li key={c}>
                {tryHint(cfg, prettyKeys(cfg.ptt_hotkey), c)}{" "}
                <button type="button" className="cc-btn-ghost" onClick={() => runTyped(c)}>
                  Run it typed
                </button>
              </li>
            ))}
          </ul>
          {tried && <p className="cc-desc">Ran “Lens, {tried}”.</p>}
          <div className="lvc-actions">
            <button type="button" className="cc-btn" onClick={() => {
                setStep("done");
                onClose();
              }}>
              Done
            </button>
          </div>
        </>
      )}
    </div>
  );
}
