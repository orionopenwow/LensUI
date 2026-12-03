// Settings › Lens Magic › AI engine: the other cloud AIs (OpenAI, Gemini, OpenRouter, Groq,
// Mistral) with your own key. One key per service, encrypted on this PC (DPAPI) and never shown
// again. The address of each service is fixed in Lens (src-tauri/src/ai/providers/cloud.rs).
import React, { useEffect, useState } from "react";
import { ExternalLink, KeyRound, Lock } from "lucide-react";
import { aiClearSecret, aiCloudPresets, aiSetSecret, type CloudPreset } from "../ai/surfaceApi";
import type { KeyedProvider } from "../ai/client";
import { openExternal } from "../ai/open";
import { oops } from "../ui/oops";
import "./meetMagic.css";

export const CloudAiPicker: React.FC<{
  /** The preset the "cloud" row uses now. */
  current: string;
  model: string;
  enabled: boolean;
  onPick: (preset: string) => void;
  onModel: (model: string) => void;
  /** After a key is saved or removed, so the provider list refreshes. */
  onChanged: () => void;
}> = ({ current, model, enabled, onPick, onModel, onChanged }) => {
  const [presets, setPresets] = useState<CloudPreset[]>([]);
  const [key, setKey] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [draftModel, setDraftModel] = useState(model);
  const load = () => aiCloudPresets().then(setPresets).catch(oops("list the AI services"));
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => setDraftModel(model), [model, current]);
  const p = presets.find((x) => x.id === current) ?? presets[0];
  if (!p) return null;

  const save = async () => {
    if (!key.trim()) return;
    try {
      await aiSetSecret(p.id as KeyedProvider, key.trim());
      setKey("");
      setNote(`${p.label} key saved`);
      await load();
      onChanged();
    } catch (e) {
      setNote(String(e));
    }
  };
  const remove = async () => {
    try {
      await aiClearSecret(p.id as KeyedProvider);
    } catch (e) {
      setNote(String(e));
      return;
    }
    setNote(`${p.label} key removed`);
    await load();
    onChanged();
  };

  return (
    <div className={`ms-col ${enabled ? "" : "is-dim"}`} data-guide-id="lensmagic.anymodel">
      <div className="cc-label ms-inline">
        <KeyRound size={13} strokeWidth={2.4} aria-hidden="true" /> Other AI, with your own key
      </div>
      <div className="tux-seg ms-wrap" role="radiogroup" aria-label="Other AI service">
        {presets.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={x.id === p.id}
            className={x.id === p.id ? "active" : ""}
            disabled={!enabled}
            onClick={() => {
              setNote(null);
              onPick(x.id);
            }}
          >
            {x.label}
            {x.has_key ? " · key saved" : ""}
          </button>
        ))}
      </div>
      {p.has_key ? (
        <div className="cc-row">
          <div className="cc-desc ms-inline">
            <Lock size={12} strokeWidth={2.4} aria-hidden="true" /> {p.label} key saved · encrypted on this PC, never shown again
          </div>
          <button type="button" className="cc-btn-ghost" onClick={remove} disabled={!enabled}>
            Remove key
          </button>
        </div>
      ) : (
        <div className="cc-row ms-gap8">
          <input
            className="cc-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={`${p.label} API key`}
            aria-label={`${p.label} API key`}
            value={key}
            disabled={!enabled}
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
            data-flex="1"
          />
          <button type="button" className="cc-btn" onClick={save} disabled={!enabled || !key.trim()}>
            Save
          </button>
        </div>
      )}
      <div className="cc-row ms-gap8">
        <span className="cc-desc ms-nowrap">
          Model
        </span>
        <input
          className="cc-input"
          aria-label={`${p.label} model`}
          spellCheck={false}
          placeholder={p.default_model}
          value={draftModel}
          disabled={!enabled}
          onChange={(e) => setDraftModel(e.target.value)}
          onBlur={() => draftModel !== model && onModel(draftModel.trim())}
          onKeyDown={(e) => e.key === "Enter" && draftModel !== model && onModel(draftModel.trim())}
          data-flex="1"
        />
      </div>
      <div className="cc-desc">
        Lens talks to {p.label} only when you pick it above and your privacy setting allows cloud. Your key is stored with Windows DPAPI
        and never logged or exported.{" "}
        <button type="button" className="md-link" onClick={() => openExternal(p.key_url)}>
          Get a {p.label} key <ExternalLink size={10} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
      {note && (
        <div className="cc-desc" role="status">
          {note}
        </div>
      )}
    </div>
  );
};
