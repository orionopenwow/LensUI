// "Connect Claude to Lens Magic": the pop-out that opens when you pick Claude anywhere in
// Settings (Simple's engine cards, Advanced's "Who answers", the orb's engine pill). It shows the
// three ways Magic can reach Claude, how each one connects and who pays, and does the connecting
// in one press. A second tab gives copy-ready setup for other AI apps (Codex, VS Code, Cursor…).
// Words and decisions: connectAi.ts. Why there's no Claude sign-in here: see that file's header.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowRight, Check, ChevronDown, Copy, ExternalLink, KeyRound, Lock, MonitorSmartphone, Sparkles, TerminalSquare } from "lucide-react";
import type * as Gen from "../types/generated";
import type { LensConfig } from "../types/lens";
import { DEFAULT_AI_CONFIG, type AiConfig, type ClaudeVia } from "../ai/contract";
import { aiSetSecret, aiStatus } from "../ai/client";
import { openExternal } from "../ai/open";
import { runClaudeConnect } from "../bridge/ConnectClaudeCard";
import { LensCloud } from "../presence/LensCloud";
import { Segmented } from "../ui";
import { FlyoutClose } from "../ui/FlyoutClose";
import { growFrom, returnTo } from "../ui/motion/flow";
import type { Box } from "../ui/motion/flip";
import { failText, oops } from "../ui/oops";
import { quiet } from "../failsafe/calls";
import {
  CLAUDE_CODE_URL,
  CLAUDE_DOWNLOAD_URL,
  CLAUDE_ROUTES,
  CONSOLE_KEYS_URL,
  POLICY_URL,
  otherApps,
  routeChangesPrivacy,
  routePatch,
  routeState,
  startRoute,
  type OtherApp,
} from "./connectAi";
import "./connectAi.css";

const ROUTE_ICON: Record<ClaudeVia, React.ReactNode> = {
  app: <MonitorSmartphone size={16} strokeWidth={2.4} aria-hidden="true" />,
  code: <TerminalSquare size={16} strokeWidth={2.4} aria-hidden="true" />,
  key: <KeyRound size={16} strokeWidth={2.4} aria-hidden="true" />,
};

type Tab = "claude" | "other";
type Done = { route: ClaudeVia; text: string };

export const ConnectAiSheet: React.FC<{
  config: LensConfig;
  updateConfig: (c: LensConfig) => void;
  /** Where the pop-out grows from and returns to (the Claude button that opened it). */
  from: Box | null;
  onClose: () => void;
}> = ({ config, updateConfig, from, onClose }) => {
  const ai: AiConfig = { ...DEFAULT_AI_CONFIG, ...(config.ai ?? {}) };
  const [tab, setTab] = useState<Tab>("claude");
  const [route, setRoute] = useState<ClaudeVia>(() => startRoute(config.ai));
  const [status, setStatus] = useState<Gen.ClaudeConnectStatus | null>(null);
  const [mcp, setMcp] = useState<{ command: string; args: string[] } | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState<ClaudeVia | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [why, setWhy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closing = useRef(false);

  const refresh = useCallback(() => {
    // Background polls: they run again in a few seconds, so a miss stays quiet.
    invoke<Gen.ClaudeConnectStatus>("claude_connect_status").then(setStatus).catch(quiet);
    aiStatus()
      .then((s) => setHasKey(!!s.providers.find((p) => p.kind === "claude")?.has_key))
      .catch(quiet);
  }, []);

  useEffect(() => {
    refresh();
    invoke<{ command: string; args: string[] }>("get_mcp_status_cmd")
      .then((s) => setMcp({ command: s.command, args: s.args }))
      .catch(oops("find this copy of Lens"));
    // Back from installing Claude in the browser: look again.
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    const t = window.setInterval(refresh, 8000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(t);
    };
  }, [refresh]);

  // Grows out of the button that opened it (DESIGN.md §5.3), on the open spring (§5.0).
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const r = from ?? { left: window.innerWidth / 2 - 40, top: window.innerHeight / 2 - 20, width: 80, height: 40 };
    growFrom(el, r);
    // Focus moves into the dialog (Tab starts at its first control) without a ring on open.
    el.focus({ preventScroll: true });
  }, [from]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const el = panel.current;
    const r = from ?? (el ? { left: el.getBoundingClientRect().left + el.offsetWidth / 2 - 40, top: el.getBoundingClientRect().top + 40, width: 80, height: 40 } : null);
    if (el && r) void returnTo(el, r).finished.then(onClose, onClose);
    else onClose();
  }, [from, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [close]);

  const state = routeState(route, status, hasKey, connected === route);

  const choose = async () => {
    setError(null);
    if (state.step === "install") {
      openExternal(route === "app" ? CLAUDE_DOWNLOAD_URL : CLAUDE_CODE_URL);
      return;
    }
    if (state.step === "checking") return;
    setBusy(true);
    try {
      let next: LensConfig = { ...config, ai: routePatch(ai, route) } as LensConfig;
      if (route === "key") {
        if (!hasKey) {
          if (!key.trim()) {
            setError("Paste your Anthropic API key first.");
            return;
          }
          await aiSetSecret("claude", key.trim());
          setKey("");
          setHasKey(true);
        }
        updateConfig(next);
        setDone({ route, text: "Lens Magic now asks Claude right inside Lens. Lens asks before it sends anything." });
        return;
      }
      if (state.step === "connect" || state.step === "fix") {
        // One config write: Magic uses this route, and Lens's connector is on.
        next = { ...next, mcp: { ...(config.mcp ?? {}), enabled: true } } as LensConfig;
        updateConfig(next);
        const needsAdd = route === "app" ? !status?.state.desktopConnected || !status?.state.desktopCurrent : true;
        if (needsAdd) await runClaudeConnect(route === "app" ? "claude-desktop" : "claude-code", true);
        setConnected(route);
      } else {
        updateConfig(next);
      }
      setDone({
        route,
        text:
          route === "app"
            ? "Lens Magic now opens Claude with your question typed, on your Claude plan. If Claude was already open, quit it from its tray icon and open it again once, so it loads Lens."
            : "Lens Magic now opens Claude Code with your question typed, on your Claude plan. New Claude Code sessions can use Lens.",
      });
    } catch (e) {
      setError(failText("connect Claude", e));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const tryIt = async () => {
    if (!done || done.route === "key") {
      void invoke("toggle_surface", { label: "lensmagic" }).catch(oops("open Lens Magic"));
      return;
    }
    setError(null);
    try {
      await invoke("claude_app_try", { via: done.route });
    } catch (e) {
      setError(String(e));
    }
  };

  const copy = async (app: OtherApp) => {
    try {
      await navigator.clipboard.writeText(app.text);
      setCopied(app.id);
      window.setTimeout(() => setCopied((c) => (c === app.id ? null : c)), 1800);
    } catch {
      setError("Couldn't copy. Select the text and press Ctrl+C.");
    }
  };

  return (
    <div className="cai-scrim" role="presentation" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={panel} tabIndex={-1} className="cai" role="dialog" aria-modal="true" aria-labelledby="cai-title" aria-describedby="cai-sub">
        <header className="cai-head">
          <span className="cai-orb" aria-hidden="true">
            <LensCloud />
          </span>
          <div className="cai-head-text">
            <h2 id="cai-title" className="cai-title">
              Connect AI to Lens Magic
            </h2>
            <p id="cai-sub" className="cai-sub">
              Pick how Magic reaches your AI. You can change it any time.
            </p>
          </div>
          <FlyoutClose onClose={close} pinned inline />
        </header>

        {!done && <Segmented<Tab>
          value={tab}
          label="Which AI"
          className="cai-tabs"
          options={[
            { id: "claude", label: "Claude" },
            { id: "other", label: "Other AI apps" },
          ]}
          onChange={setTab}
        />}

        {tab === "claude" && done ? (
          <div className="cai-done" role="status">
            <span className="cai-done-mark" aria-hidden="true">
              <Check size={18} strokeWidth={2.8} />
            </span>
            <div className="cai-done-text">
              <div className="cai-done-title">{done.route === "key" ? "Claude is answering in Lens" : done.route === "app" ? "Claude app connected" : "Claude Code connected"}</div>
              <p className="cai-desc">{done.text}</p>
            </div>
            <div className="cai-foot">
              <button type="button" className="cc-btn-ghost" data-weight="medium" onClick={() => setDone(null)}>
                Change
              </button>
              <button type="button" className="cc-btn-ghost" data-weight="medium" onClick={close}>
                Done
              </button>
              <button type="button" className="cc-btn cc-btn-primary" data-weight="heavy" onClick={() => void tryIt()}>
                <Sparkles size={13} strokeWidth={2.4} aria-hidden="true" /> {done.route === "key" ? "Open Lens Magic" : "Try it in Claude"}
              </button>
            </div>
          </div>
        ) : tab === "claude" ? (
          <>
            <div className="cai-routes" role="radiogroup" aria-label="How Lens Magic reaches Claude">
              {CLAUDE_ROUTES.map((r) => {
                const on = r.id === route;
                const st = routeState(r.id, status, hasKey, connected === r.id);
                return (
                  <div key={r.id} className={`cai-route${on ? " is-on" : ""}`}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className="cai-route-pick"
                      data-weight="light"
                      onClick={() => {
                        setRoute(r.id);
                        setError(null);
                      }}
                    >
                      <span className="cai-route-icon">{ROUTE_ICON[r.id]}</span>
                      <span className="cai-route-main">
                        <span className="cai-route-title">
                          {r.title}
                          <span className={`cai-plan${r.id === "key" ? " is-key" : ""}`}>{r.plan}</span>
                          {r.badge && <span className="cai-badge">{r.badge}</span>}
                        </span>
                        <span className="cai-route-status">
                          <span className={`cai-dot is-${st.step}`} aria-hidden="true" />
                          {st.line}
                        </span>
                      </span>
                      <span className="cai-radio" aria-hidden="true" />
                    </button>
                    {on && (
                      <div className="cai-route-body">
                        <p className="cai-desc">{r.lead}</p>
                        <div className="cai-path" aria-label={`How it connects: ${r.path.join(", then ")}`}>
                          <span className="cai-path-label">How it connects</span>
                          <span className="cai-path-steps">
                            {r.path.map((p, i) => (
                              <React.Fragment key={p}>
                                {i > 0 && <ArrowRight size={12} strokeWidth={2.4} className="cai-path-arrow" aria-hidden="true" />}
                                <span className="cai-path-step">{p}</span>
                              </React.Fragment>
                            ))}
                          </span>
                        </div>
                        <p className="cai-sees">
                          <Lock size={11} strokeWidth={2.6} aria-hidden="true" /> {r.sees}
                        </p>
                        {r.id === "key" && !hasKey && (
                          <div className="cai-key">
                            <input
                              className="cc-input"
                              type="password"
                              autoComplete="off"
                              spellCheck={false}
                              placeholder="sk-ant-…"
                              aria-label="Anthropic API key"
                              value={key}
                              onChange={(e) => setKey(e.target.value)}
                              onKeyDown={(e) => e.key === "Enter" && void choose()}
                            />
                            <button type="button" className="md-link" onClick={() => openExternal(CONSOLE_KEYS_URL)}>
                              Get a key <ExternalLink size={10} strokeWidth={2.4} aria-hidden="true" />
                            </button>
                          </div>
                        )}
                        {r.id === "key" && routeChangesPrivacy(ai, "key") && (
                          <p className="cai-note">Your privacy is set to Local only. Using an API key switches it to Ask each time, so Lens asks before each send.</p>
                        )}
                        {r.id === "app" && st.step === "install" && (
                          <p className="cai-note">Install Claude for Windows, sign in once, then come back here. This page notices by itself.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="cai-why">
              <button type="button" className="cai-why-btn" data-weight="light" aria-expanded={why} onClick={() => setWhy(!why)}>
                Why not just sign in to Claude here?
                <ChevronDown size={13} strokeWidth={2.4} className={why ? "is-open" : ""} aria-hidden="true" />
              </button>
              {why && (
                <p className="cai-desc cai-why-text">
                  Anthropic lets your Claude plan be used only in Anthropic's own apps, and asks other apps not to handle Claude sign-ins. So
                  Lens uses your plan the approved way: it opens the Claude app on your PC with your question ready, and Claude reaches your
                  desktop through Lens's connector. Lens never sees your Claude password or tokens.{" "}
                  <button type="button" className="md-link" onClick={() => openExternal(POLICY_URL)}>
                    Anthropic's policy <ExternalLink size={10} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </p>
              )}
            </div>

            {error && (
              <p className="cai-error" role="alert">
                {error}
              </p>
            )}
            <div className="cai-foot">
              <button type="button" className="cc-btn-ghost" data-weight="medium" onClick={close}>
                Cancel
              </button>
              <button
                type="button"
                className="cc-btn cc-btn-primary"
                data-weight="heavy"
                data-pending={busy ? "" : undefined}
                aria-busy={busy}
                disabled={busy || state.step === "checking"}
                onClick={() => void choose()}
              >
                {busy ? "Connecting…" : state.action}
                {state.step === "install" && <ExternalLink size={12} strokeWidth={2.4} aria-hidden="true" />}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="cai-desc">
              These apps can use Lens through the same connector as Claude. Lens can't add itself to them, so paste this once. Every change
              they ask for still shows Lens's approval card.
            </p>
            {!config.mcp?.enabled && (
              <div className="cai-note cai-row">
                <span>Lens's connector is off, so these apps can't reach Lens yet.</span>
                <button type="button" className="cc-btn" data-weight="medium" onClick={() => updateConfig({ ...config, mcp: { ...(config.mcp ?? {}), enabled: true } } as LensConfig)}>
                  Turn it on
                </button>
              </div>
            )}
            <div className="cai-apps">
              {mcp ? (
                otherApps(mcp.command, mcp.args).map((a) => (
                  <div key={a.id} className="cai-app">
                    <div className="cai-row">
                      <div className="cai-app-text">
                        <div className="cai-route-title">{a.name}</div>
                        <div className="cai-desc">{a.where}</div>
                      </div>
                      <button type="button" className="cc-btn-ghost" data-weight="medium" onClick={() => void copy(a)} aria-label={`Copy setup for ${a.name}`}>
                        {copied === a.id ? <Check size={13} strokeWidth={2.6} aria-hidden="true" /> : <Copy size={13} strokeWidth={2.4} aria-hidden="true" />}
                        {copied === a.id ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <pre className="cai-code">{a.text}</pre>
                  </div>
                ))
              ) : (
                <p className="cai-desc">Looking up this copy of Lens…</p>
              )}
            </div>
            {error && (
              <p className="cai-error" role="alert">
                {error}
              </p>
            )}
            <div className="cai-foot">
              <button type="button" className="cc-btn cc-btn-primary" data-weight="heavy" onClick={close}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
