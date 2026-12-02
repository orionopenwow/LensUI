import React, { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type * as Gen from "../types/generated";
import type { LensConfig } from "../types/lens";
import { failText } from "../ui/oops";
import "./connectClaude.css";

/**
 * Connect Claude in one click (docs/plans/desktop-browser.md §3). One button per Claude app:
 * it turns on "Connections from AI apps", adds Lens to Claude Desktop's config (the same
 * surgical, backed-up edit as before) or runs `claude mcp add --scope user` for Claude Code,
 * then shows a live check. "What Claude may do" sets three presets over the per-tool grants.
 */

export type PresetId = "look_only" | "ask_before_changes" | "trusted_with_undo";

export const PRESETS: { id: PresetId; label: string; desc: string }[] = [
  { id: "look_only", label: "Look only", desc: "Reads windows, settings and tabs. Changes nothing." },
  { id: "ask_before_changes", label: "Ask before changes", desc: "Reading runs; every change waits for your OK on the approval card." },
  { id: "trusted_with_undo", label: "Trusted with undo", desc: "Small changes run and can be undone. Closing apps, typing, sending and deleting still ask." },
];

/** "connected · last used 2 min ago" from the last hello Lens saw. */
export function lastUsedLabel(ms: number | undefined, now = Date.now()): string {
  if (!ms) return "not used since Lens started";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "last used just now";
  const m = Math.round(s / 60);
  if (m < 60) return `last used ${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `last used ${h} h ago` : "last used over a day ago";
}

export type ClientId = "claude-desktop" | "claude-code";

/** What one client's line says, in plain words. Pure, for tests. */
export function clientLine(id: ClientId, s: Gen.ClaudeConnectStatus | null, now = Date.now()): { state: "missing" | "off" | "fix" | "ready" | "connected"; text: string } {
  if (!s) return { state: "off", text: "Checking…" };
  const seen = s.seen.find((c) => c.client === id)?.lastSeenMs;
  if (id === "claude-desktop") {
    if (!s.state.desktopInstalled) return { state: "missing", text: "Claude Desktop isn't on this PC." };
    if (!s.state.desktopConnected) return { state: "ready", text: "Installed, not connected." };
    if (!s.state.desktopCurrent) return { state: "fix", text: "Connected to an older copy of Lens. Fix points it here." };
  } else {
    if (!s.state.codeInstalled) return { state: "missing", text: "Claude Code isn't installed (no claude command)." };
    if (!seen && !s.serverOn) return { state: "ready", text: "Installed. Connect adds Lens to Claude Code." };
  }
  if (!s.serverOn) return { state: "off", text: "Connected, but Connections from AI apps is off. Connect turns it on." };
  return { state: "connected", text: `Connected · ${lastUsedLabel(seen, now)}` };
}

/** Adds (or removes) Lens in one Claude app: Claude Desktop's config (previewed, backed up,
 *  then written) or `claude mcp add` for Claude Code. Doesn't touch Lens's own config: the
 *  caller turns the connector on. Shared with the Connect Claude pop-out (ConnectAiSheet). */
export async function runClaudeConnect(id: ClientId, install: boolean): Promise<{ text: string; detail?: string }> {
  if (id === "claude-desktop") {
    const cmd = install ? "mcp_install_claude_desktop" : "mcp_uninstall_claude_desktop";
    const preview = await invoke<Gen.ClaudeConfigPreview>(cmd, { confirmHash: null });
    const r = preview.changed ? await invoke<Gen.ClaudeConfigPreview>(cmd, { confirmHash: preview.hash }) : preview;
    return {
      text: install ? (preview.changed ? "Added Lens to Claude Desktop. Restart Claude Desktop to load Lens's tools." : r.message) : r.message,
      detail: [r.diff, r.backupPath ? `Backup: ${r.backupPath}` : ""].filter(Boolean).join("\n") || undefined,
    };
  }
  const out = await invoke<string>("claude_code_connect", { install });
  return { text: install ? "Added Lens to Claude Code. New Claude Code sessions can use it." : "Removed Lens from Claude Code.", detail: out || undefined };
}

export const ConnectClaudeCard: React.FC<{ config: LensConfig | null; updateConfig: (c: LensConfig) => void }> = ({ config, updateConfig }) => {
  const [status, setStatus] = useState<Gen.ClaudeConnectStatus | null>(null);
  const [busy, setBusy] = useState<ClientId | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean; detail?: string } | null>(null);

  const refresh = useCallback(() => {
    invoke<Gen.ClaudeConnectStatus>("claude_connect_status")
      .then(setStatus)
      .catch((e) => setNote({ text: failText("check the Claude connection", e), error: true }));
  }, []);
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, 15000);
    return () => window.clearInterval(t);
  }, [refresh]);

  const serverOn = () => {
    if (config && !config.mcp?.enabled) updateConfig({ ...config, mcp: { ...config.mcp, enabled: true } } as LensConfig);
  };

  const connect = async (id: ClientId, install: boolean) => {
    setBusy(id);
    setNote(null);
    try {
      if (install) serverOn();
      setNote(await runClaudeConnect(id, install));
    } catch (e) {
      setNote({ text: failText(install ? "connect Claude" : "disconnect Claude", e), error: true });
    } finally {
      setBusy(null);
      refresh();
    }
  };

  const setPreset = async (id: ClientId, preset: PresetId) => {
    try {
      await invoke("control_grants_preset", { client: id, preset });
      refresh();
    } catch (e) {
      setNote({ text: failText("change what Claude may do", e), error: true });
    }
  };

  const client = (id: ClientId, name: string) => {
    const line = clientLine(id, status);
    const preset = (id === "claude-desktop" ? status?.presetDesktop : status?.presetCode) ?? null;
    const linked = line.state === "connected" || line.state === "off" || line.state === "fix";
    return (
      <div className="lcc-client" key={id}>
        <div className="lcc-head">
          <span className={`lcc-dot is-${line.state}`} aria-hidden />
          <div className="lcc-text">
            <div className="cc-label">{name}</div>
            <div className="cc-desc" role="status">{line.text}</div>
          </div>
          {line.state === "missing" ? null : linked && line.state !== "fix" ? (
            <button type="button" className="cc-btn-ghost" disabled={busy !== null} onClick={() => void connect(id, false)}>Disconnect</button>
          ) : (
            <button type="button" className="cc-btn cc-btn-primary" disabled={busy !== null} onClick={() => void connect(id, true)}>
              {busy === id ? "Connecting…" : line.state === "fix" ? "Fix" : "Connect"}
            </button>
          )}
        </div>
        {linked ? (
          <div className="lcc-presets" role="radiogroup" aria-label={`What ${name} may do`}>
            {PRESETS.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={preset === p.id} className={`lcc-preset${preset === p.id ? " is-on" : ""}`} onClick={() => void setPreset(id, p.id)}>
                <span className="lcc-preset-label">{p.label}</span>
                <span className="lcc-preset-desc">{p.desc}</span>
              </button>
            ))}
            {preset === null && status ? <div className="cc-desc">Custom: you picked tools one by one in Permissions.</div> : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="cc-card lcc">
      <div className="cc-label">Claude Desktop and Claude Code</div>
      <div className="cc-desc">
        One click lets Claude see and arrange your desktop through Lens. Every change goes through Lens's approval card and the safety check, and is logged.
      </div>
      {client("claude-desktop", "Claude Desktop")}
      {client("claude-code", "Claude Code")}
      {status && !status.state.desktopInstalled && !status.state.codeInstalled ? (
        <div className="cc-desc">Neither Claude app is installed. Get Claude Desktop from claude.ai/download.</div>
      ) : null}
      {note ? (
        <div className={`lcc-note${note.error ? " is-error" : ""}`} role={note.error ? "alert" : "status"}>
          <div>{note.text}</div>
          {note.detail ? <pre className="lcc-detail">{note.detail}</pre> : null}
        </div>
      ) : null}
    </div>
  );
};
