// "Meet Lens Magic": the in-app explainer. The top of Settings › Lens Magic, and the page the orb
// flyout's "About Lens Magic" opens. Words come from brand.ts; the longer version is
// docs/LENS_MAGIC.md (also in Help).
import React from "react";
import { Cpu, KeyRound, ShieldCheck, Sparkles } from "lucide-react";
import { LensCloud } from "../presence/LensCloud";
import { MAGIC_NAME, MAGIC_PLACES, MAGIC_PROMISES, MAGIC_SUBLINE, MAGIC_TAGLINE, type MagicPromise } from "./brand";
import { openSettingsAt } from "../update/useLensUpdate";
import "./meetMagic.css";

const ICON: Record<MagicPromise["id"], React.ReactNode> = {
  everywhere: <Sparkles size={15} strokeWidth={2.4} aria-hidden="true" />,
  "any-model": <KeyRound size={15} strokeWidth={2.4} aria-hidden="true" />,
  local: <Cpu size={15} strokeWidth={2.4} aria-hidden="true" />,
  "no-telemetry": <ShieldCheck size={15} strokeWidth={2.4} aria-hidden="true" />,
};

export const MeetMagic: React.FC<{
  /** Which AI answers now, in words ("Claude", "Local · Ollama", "Off"). */
  engine?: string;
  /** Hide the "where it lives" list (setup shows a shorter version). */
  compact?: boolean;
  onPickEngine?: () => void;
}> = ({ engine, compact, onPickEngine }) => {
  const [proof, setProof] = React.useState<string | null>(null);
  return (
    <div className="mm" data-guide-id="lensmagic.meet">
      <div className="mm-hero">
        <span className="mm-orb" aria-hidden="true">
          <LensCloud />
        </span>
        <div className="mm-hero-text">
          <div className="mm-name">{MAGIC_NAME}</div>
          <div className="mm-tagline">{MAGIC_TAGLINE}</div>
          <div className="mm-subline">{MAGIC_SUBLINE}</div>
        </div>
        {engine !== undefined && (
          <button type="button" className="mm-engine" onClick={onPickEngine} aria-label={`AI that answers: ${engine}. Change it`}>
            <span className={`mm-engine-dot ${engine === "Off" ? "" : "on"}`} aria-hidden="true" />
            {engine}
          </button>
        )}
      </div>

      <ul className="mm-promises" aria-label="The Lens Magic promise">
        {MAGIC_PROMISES.map((p) => (
          <li key={p.id} className="mm-promise">
            <span className="mm-promise-icon">{ICON[p.id]}</span>
            <span className="mm-promise-body">
              <span className="mm-promise-title">{p.title}</span>
              <span className="mm-promise-text">{p.text}</span>
              <button
                type="button"
                className="mm-proof-btn"
                aria-expanded={proof === p.id}
                onClick={() => setProof(proof === p.id ? null : p.id)}
              >
                How we know
              </button>
              {proof === p.id && <span className="mm-proof">{p.proof}</span>}
            </span>
          </li>
        ))}
      </ul>

      {!compact && (
        <div className="mm-places">
          <div className="mm-places-title">Where Magic lives</div>
          <div className="mm-places-grid">
            {MAGIC_PLACES.map((pl) => (
              <button key={pl.id} type="button" className="mm-place" onClick={() => void openSettingsAt(pl.settings)}>
                <span className="mm-place-name">{pl.name}</span>
                <span className="mm-place-how">{pl.how}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
