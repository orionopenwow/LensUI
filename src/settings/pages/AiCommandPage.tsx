import React from "react";
import { invoke } from "@tauri-apps/api/core";
import { AiCard } from "../../components/AiCard";
import { CommandCard } from "../../components/CommandCard";
import { ClipboardCard } from "../../components/ClipboardCard";
import { ConnectionsCard } from "../../bridge/ConnectionsCard";
import { ConnectClaudeCard } from "../../bridge/ConnectClaudeCard";
import { BridgeInbox } from "../../bridge/BridgeInbox";
import { TranscriptionCard } from "../../media/TranscriptionCard";
import { McpCard } from "../../components/McpCard";
import { AgentsPane } from "../../components/AgentsPane";
import { VoiceCard } from "../../components/VoiceCard";
import { MagicCard } from "../../components/MagicCard";
import { SelectionBarCard } from "../../magic/selection/SelectionBarCard";
import { ContextMenuCard } from "../../context/ContextMenuCard";
import { PackEditor } from "../../context/PackEditor";
import { ClipperCard } from "../../context/templates/ClipperCard";
import { PermissionsCard } from "../../approval/PermissionsCard";
import { AgentSafetyCard } from "../../agentsafe/AgentSafetyCard";
import { GuideCard } from "../../components/GuideCard";
import { BrowserCard } from "../../components/BrowserCard";
import { SnipCard } from "../../components/SnipCard";
import { PresenceCard } from "../../presence/PresenceCard";
import { Section, StateNote } from "../ui/primitives";
import type { PageProps } from "./common";
import { oops } from "../../ui/oops";
import { MeetMagic } from "../../lensmagic/MeetMagic";
import { engineLabel } from "../../lensmagic/engine";
import { openSettingsAt } from "../../update/useLensUpdate";
import { MagicStudio } from "../../lensmagic/MagicStudio";

/** Lens › Lens Magic (docs/LENS_MAGIC.md): Meet Lens Magic, Make it yours, then the engine and
 *  every place Magic lives. Agents used to be a separate tab; it's a section here now. */
export const AiCommandPage: React.FC<PageProps> = ({ section, config, updateConfig }) => (
  <>
    <Section id="meet" title="Meet Lens Magic" summary="Helpful everywhere · any model · local by default · no telemetry" defaultOpen={!section || section === "meet"} forceOpen={section === "meet"}>
      <MeetMagic engine={engineLabel(config?.ai)} onPickEngine={() => void openSettingsAt("ai#engine")} />
    </Section>
    <BridgeInbox />
    <Section id="claude" title="Connect Claude" summary="Claude Desktop and Claude Code, one click each" defaultOpen={section === "claude"} forceOpen={section === "claude"}>
      <ConnectClaudeCard config={config} updateConfig={updateConfig} />
    </Section>
    <Section id="engine" title="AI engine" summary="Claude, OpenAI, Gemini, local models and more · privacy · keys" forceOpen={section === "engine"}>
      <AiCard onTryIt={() => invoke("toggle_surface", { label: "palette" }).catch(oops("open Command"))} />
    </Section>
    <Section id="make" title="Make it yours" summary="Routines, skills and your own commands" defaultOpen={section === "make"} forceOpen={section === "make"}>
      <MagicStudio />
    </Section>
    <Section id="command" title="Lens Command" summary="Hotkey, Mini, slash commands" forceOpen={section === "command"}>
      <CommandCard config={config} onUpdateConfig={updateConfig} />
    </Section>
    <Section id="clipboard" title="Clipboard history" summary="Encrypted, password-safe" defaultOpen={section === "clipboard"} forceOpen={section === "clipboard"}>
      <ClipboardCard />
    </Section>
    <Section id="connections" title="Connections" summary="Browser, File Explorer, Claude Desktop" defaultOpen={section === "connections"} forceOpen={section === "connections"}>
      <ConnectionsCard />
    </Section>
    <Section id="transcription" title="Transcription" summary="whisper.cpp, local" defaultOpen={section === "transcription"} forceOpen={section === "transcription"}>
      <TranscriptionCard />
    </Section>
    <Section id="mcp" title="AI apps (MCP)" summary="Let Claude Desktop and Claude Code use Lens" defaultOpen={section === "mcp"} forceOpen={section === "mcp"}>
      <McpCard config={config} onUpdateConfig={updateConfig} />
    </Section>
    <Section id="presence" title="Lens at work" summary="See each step Lens or Claude takes; Esc, the orb or the pause key stops it" defaultOpen={section === "presence"} forceOpen={section === "presence"}>
      <PresenceCard />
    </Section>
    <Section id="voice" title="Voice" summary="Hold to talk, “Lens…” commands, conversation mode" defaultOpen={section === "voice"} forceOpen={section === "voice"}>
      <VoiceCard />
    </Section>
    <Section id="magic" title="Magic right-click" summary="Ctrl+Alt+right-click anywhere" defaultOpen={section === "magic"} forceOpen={section === "magic"}>
      <MagicCard config={config} />
    </Section>
    <Section id="selectionbar" title="Selection bar" summary="Select text → Cut, Copy, Paste, Magic Search, your actions" defaultOpen={section === "selectionbar"} forceOpen={section === "selectionbar"}>
      <SelectionBarCard config={config} updateConfig={updateConfig} advanced={config?.settingsMode !== "simple"} />
    </Section>
    <Section id="rightclick" title="Right-click menu" summary="Order, pins, custom actions" defaultOpen={section === "rightclick"} forceOpen={section === "rightclick"}>
      <ContextMenuCard />
    </Section>
    <Section id="packs" title="Context packs & clipper" summary="Bundles for Claude, Markdown templates" defaultOpen={section === "packs"} forceOpen={section === "packs"}>
      <PackEditor />
      <ClipperCard />
    </Section>
    <Section id="snip" title="Lens Snip" summary="Capture, redact, pin, paste to Claude" defaultOpen={section === "snip"} forceOpen={section === "snip"}>
      <SnipCard />
    </Section>
    <Section id="browser" title="Lens Browser" summary="Spaces, tabs, agent approvals" defaultOpen={section === "browser"} forceOpen={section === "browser"}>
      <BrowserCard />
    </Section>
    <Section id="permissions" title="Permissions" summary="What each AI app may do" defaultOpen={section === "permissions"} forceOpen={section === "permissions"}>
      <PermissionsCard />
    </Section>
    <Section id="safety" title="Agent safety" summary="Sandbox profile, scam and injection guards" defaultOpen={section === "safety"} forceOpen={section === "safety"}>
      <AgentSafetyCard />
    </Section>
    <Section id="guide" title="Guide" summary="Lessons and “how do I…” help" defaultOpen={section === "guide"} forceOpen={section === "guide"}>
      <GuideCard />
    </Section>
    <Section id="agents" title="Agents" summary="Automations and macros" defaultOpen={section === "agents"} forceOpen={section === "agents"}>
      <AgentsPane config={config} onUpdateConfig={updateConfig} />
    </Section>
  </>
);
