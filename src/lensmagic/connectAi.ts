// Connect Claude (and other AI apps) to Lens Magic: the words and decisions behind the pop-out,
// kept pure so they're tested (connectAi.test.ts). The pop-out is ConnectAiSheet.tsx.
//
// Why there's no "Sign in with Claude" button: Anthropic lets a Claude plan be used only in
// Anthropic's own apps, and asks other apps not to offer Claude sign-in, handle Claude tokens or
// route requests through a plan (code.claude.com/docs/en/legal-and-compliance). So Lens Magic
// uses your plan the sanctioned way: it opens your Claude app with the question typed (the app's
// documented claude:// link), and Claude uses Lens through the Lens connector (MCP) on this PC.
import type { AiConfig, ClaudeVia, PrivacyMode } from "../ai/contract";
import type * as Gen from "../types/generated";

export const POLICY_URL = "https://code.claude.com/docs/en/legal-and-compliance";
export const CLAUDE_DOWNLOAD_URL = "https://claude.ai/download";
export const CLAUDE_CODE_URL = "https://code.claude.com/docs/en/overview";
export const CONSOLE_KEYS_URL = "https://console.anthropic.com/settings/keys";

export interface ClaudeRoute {
  id: ClaudeVia;
  title: string;
  /** Who pays, in words. */
  plan: string;
  badge?: string;
  lead: string;
  /** "How it connects", left to right. */
  path: string[];
  /** One line on what Lens can and can't see. */
  sees: string;
}

export const CLAUDE_ROUTES: readonly ClaudeRoute[] = [
  {
    id: "app",
    title: "Claude app",
    plan: "Your Claude plan",
    badge: "Recommended",
    lead: "Ask anywhere in Lens Magic and Claude opens with your question typed. Press Enter there and Claude answers, using Lens to see and arrange your desktop.",
    path: ["Lens Magic", "Claude for Windows", "Lens connector on this PC"],
    sees: "Lens never sees your Claude sign-in. Claude asks Lens before every change.",
  },
  {
    id: "code",
    title: "Claude Code",
    plan: "Your Claude plan",
    lead: "For people who live in a terminal. Magic opens Claude Code with your question typed, and it uses Lens the same way.",
    path: ["Lens Magic", "Claude Code", "Lens connector on this PC"],
    sees: "Lens never sees your Claude sign-in. Claude asks Lens before every change.",
  },
  {
    id: "key",
    title: "Inside Lens",
    plan: "API key · billed per use",
    lead: "Claude answers right in the Magic flyout without opening another app. Needs an Anthropic API key, which is billed separately from a Claude plan.",
    path: ["Lens Magic", "Anthropic API over HTTPS", "answer in Lens"],
    sees: "Your key is encrypted on this PC and never shown again. Lens asks before it sends anything.",
  },
];

export const routeOf = (id: ClaudeVia): ClaudeRoute => CLAUDE_ROUTES.find((r) => r.id === id) ?? CLAUDE_ROUTES[0];

export type RouteStep = "checking" | "install" | "connect" | "fix" | "restart" | "key" | "ready";

export interface RouteState {
  step: RouteStep;
  /** Status line under the route. */
  line: string;
  /** The main button's words. */
  action: string;
}

/** Where a route stands and what its main button does. Pure. */
export function routeState(route: ClaudeVia, s: Gen.ClaudeConnectStatus | null, hasKey: boolean, justConnected = false): RouteState {
  if (route === "key") {
    return hasKey
      ? { step: "ready", line: "Key saved · encrypted on this PC", action: "Use Claude inside Lens" }
      : { step: "key", line: "Paste an Anthropic API key to start", action: "Save key and use it" };
  }
  if (!s) return { step: "checking", line: "Checking this PC…", action: "Checking…" };
  const st = s.state;
  if (route === "app") {
    if (!st.desktopInstalled) return { step: "install", line: "Claude for Windows isn't on this PC yet", action: "Get Claude for Windows" };
    if (!st.desktopConnected) return { step: "connect", line: "Installed · not connected to Lens yet", action: "Connect and use Claude app" };
    if (!st.desktopCurrent) return { step: "fix", line: "Connected to an older copy of Lens", action: "Fix and use Claude app" };
  } else {
    if (!st.codeInstalled) return { step: "install", line: "Claude Code isn't installed (no claude command)", action: "How to get Claude Code" };
    const seen = s.seen.some((c) => c.client === "claude-code");
    if (!seen && !justConnected && !s.serverOn) return { step: "connect", line: "Installed · not connected to Lens yet", action: "Connect and use Claude Code" };
  }
  if (!s.serverOn) return { step: "connect", line: "Connected, but Lens's connector is off", action: route === "app" ? "Turn on and use Claude app" : "Turn on and use Claude Code" };
  const seen = s.seen.find((c) => c.client === (route === "app" ? "claude-desktop" : "claude-code"));
  if (route === "app" && justConnected && !seen) {
    return { step: "restart", line: "Connected · quit Claude from its tray icon and open it again so it loads Lens", action: "Use Claude app" };
  }
  return { step: "ready", line: seen ? "Connected · Claude has used Lens" : "Connected", action: route === "app" ? "Use Claude app" : "Use Claude Code" };
}

/** The route the pop-out starts on: what's chosen now, else the Claude app. */
export function startRoute(ai: Partial<AiConfig> | null | undefined): ClaudeVia {
  if (ai?.provider === "claude" && (ai.claude_via === "app" || ai.claude_via === "code" || ai.claude_via === "key")) return ai.claude_via;
  return "app";
}

/** The AI settings after choosing a route. An API key needs the cloud: Local only becomes Ask
 *  each time (Lens asks before sending), which the pop-out says beforehand. Pure. */
export function routePatch(ai: AiConfig, route: ClaudeVia): AiConfig {
  const privacy: PrivacyMode = route === "key" && ai.privacy === "local_only" ? "ask_each_time" : ai.privacy;
  return { ...ai, enabled: true, provider: "claude", claude_via: route, privacy };
}

/** True when choosing `route` would change the privacy mode (so the pop-out says so first). */
export const routeChangesPrivacy = (ai: AiConfig, route: ClaudeVia) => route === "key" && ai.privacy === "local_only";

// ------------------------------------------------------------------------------- other apps

export interface OtherApp {
  id: string;
  name: string;
  /** Where to paste it. */
  where: string;
  kind: "command" | "json";
  text: string;
}

const winPath = (p: string) => p.replace(/"/g, "");

/** Copy-ready setup for AI apps Lens can't connect by itself. Each runs Lens's connector
 *  (`lens-ui.exe --mcp-stdio`) on this PC; the app then asks Lens's approval card like Claude. */
export function otherApps(command: string, args: string[]): OtherApp[] {
  const exe = winPath(command);
  const server = { command: exe, args };
  return [
    {
      id: "codex",
      name: "Codex CLI (OpenAI)",
      where: "Run once in a terminal",
      kind: "command",
      text: `codex mcp add lens-ui -- "${exe}" ${args.join(" ")}`.trim(),
    },
    {
      id: "vscode",
      name: "VS Code (Copilot agent)",
      where: "Paste into .vscode/mcp.json, or MCP: Open User Configuration",
      kind: "json",
      text: JSON.stringify({ servers: { "lens-ui": { type: "stdio", ...server } } }, null, 2),
    },
    {
      id: "any",
      name: "Cursor, Windsurf, LM Studio, Gemini CLI and most MCP apps",
      where: "Paste into the app's MCP settings file (mcpServers)",
      kind: "json",
      text: JSON.stringify({ mcpServers: { "lens-ui": server } }, null, 2),
    },
  ];
}
