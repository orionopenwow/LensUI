import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { DEFAULT_AI_CONFIG } from "../ai/contract";
import { cardSettingsToConfig } from "../ai/surfaceApi";
import { isHandoff, sendGate } from "../ai/context";
import { engineLabel } from "../lensmagic/engine";
import { CLAUDE_ROUTES, otherApps, routeChangesPrivacy, routePatch, routeState, startRoute } from "../lensmagic/connectAi";
import type * as Gen from "../types/generated";

const status = (over: Partial<Gen.ClaudeConnectStatus> = {}, state: Partial<Gen.ClaudeConnectState> = {}): Gen.ClaudeConnectStatus => ({
  serverOn: true,
  seen: [],
  presetDesktop: "ask_before_changes",
  presetCode: "ask_before_changes",
  ...over,
  state: { desktopInstalled: true, desktopConnected: true, desktopCurrent: true, codeInstalled: true, codePath: "C:\\x\\claude.exe", ...state },
});

describe("Connect AI to Lens Magic", () => {
  test("three routes, the Claude app first and recommended, each says who pays and how it connects", () => {
    expect(CLAUDE_ROUTES.map((r) => r.id)).toEqual(["app", "code", "key"]);
    expect(CLAUDE_ROUTES[0].badge).toBe("Recommended");
    expect(CLAUDE_ROUTES.filter((r) => r.plan === "Your Claude plan").map((r) => r.id)).toEqual(["app", "code"]);
    for (const r of CLAUDE_ROUTES) {
      expect(r.path.length).toBeGreaterThanOrEqual(3);
      expect(r.path[0]).toBe("Lens Magic");
    }
  });

  test("the main button follows what this PC has", () => {
    expect(routeState("app", null, false).step).toBe("checking");
    expect(routeState("app", status({}, { desktopInstalled: false }), false).step).toBe("install");
    expect(routeState("app", status({}, { desktopConnected: false }), false).step).toBe("connect");
    expect(routeState("app", status({}, { desktopCurrent: false }), false).step).toBe("fix");
    expect(routeState("app", status({ serverOn: false }), false).step).toBe("connect");
    expect(routeState("app", status(), false, true).step).toBe("restart");
    expect(routeState("app", status({ seen: [{ client: "claude-desktop", lastSeenMs: 1 }] }), false, true).step).toBe("ready");
    expect(routeState("code", status({}, { codeInstalled: false }), false).step).toBe("install");
    expect(routeState("key", null, false).step).toBe("key");
    expect(routeState("key", null, true).step).toBe("ready");
  });

  test("choosing a route turns Magic on with Claude; a key moves Local only to Ask each time", () => {
    const ai = { ...DEFAULT_AI_CONFIG };
    expect(routePatch(ai, "app")).toMatchObject({ enabled: true, provider: "claude", claude_via: "app", privacy: "local_only" });
    expect(routePatch(ai, "key").privacy).toBe("ask_each_time");
    expect(routeChangesPrivacy(ai, "key")).toBe(true);
    expect(routeChangesPrivacy({ ...ai, privacy: "allow_cloud" }, "key")).toBe(false);
    expect(routePatch({ ...ai, privacy: "allow_cloud" }, "key").privacy).toBe("allow_cloud");
    expect(startRoute(null)).toBe("app");
    expect(startRoute({ provider: "claude", claude_via: "key" })).toBe("key");
    expect(startRoute({ provider: "local", claude_via: "code" })).toBe("app");
  });

  test("the engine label and the AI card keep the route", () => {
    const on = { ...DEFAULT_AI_CONFIG, enabled: true, provider: "claude" as const };
    expect(engineLabel({ ...on, claude_via: "app" })).toBe("Claude app");
    expect(engineLabel({ ...on, claude_via: "code" })).toBe("Claude Code");
    expect(engineLabel({ ...on, claude_via: "key" })).toBe("Claude");
    expect(cardSettingsToConfig({ ...on, claude_via: "app" }, { active: "claude" }).claude_via).toBe("app");
    expect(cardSettingsToConfig(on, { claudeVia: "code" }).claude_via).toBe("code");
  });

  test("Claude through the app: typed asks hand off with no privacy card; inline features get a clear gate", () => {
    const app = { id: "claude", kind: "claude", label: "Claude app · your Claude plan", available: true, model: "", is_local: false, needs_key: false, has_key: false } as const;
    const key = { ...app, label: "Claude (Anthropic)", needs_key: true, has_key: true };
    expect(isHandoff(app)).toBe(true);
    expect(isHandoff(key)).toBe(false);
    expect(sendGate("local_only", app, false, true)).toBe("ok");
    expect(sendGate("ask_each_time", app, false, true)).toBe("ok");
    expect(sendGate("allow_cloud", app)).toBe("handoff");
    expect(sendGate("local_only", key)).toBe("blocked");
  });

  test("only asks the person typed may open Claude (Lens Command and the Ask panel)", () => {
    expect(readFileSync(new URL("../command/request.ts", import.meta.url), "utf8")).toContain("handoff: true");
    expect(readFileSync(new URL("../ai/AskPanel.tsx", import.meta.url), "utf8")).toContain("handoff: true");
    expect(readFileSync(new URL("../../src-tauri/src/commands/ai.rs", import.meta.url), "utf8")).toContain("via_app && !req.handoff");
  });

  test("other AI apps get copy-ready setup that runs this copy of Lens", () => {
    const apps = otherApps('"C:\\Program Files\\Lens UI\\lens-ui.exe"', ["--mcp-stdio"]);
    expect(apps.map((a) => a.id)).toEqual(["codex", "vscode", "any"]);
    expect(apps[0].text).toBe('codex mcp add lens-ui -- "C:\\Program Files\\Lens UI\\lens-ui.exe" --mcp-stdio');
    expect(JSON.parse(apps[1].text).servers["lens-ui"]).toEqual({ type: "stdio", command: "C:\\Program Files\\Lens UI\\lens-ui.exe", args: ["--mcp-stdio"] });
    expect(JSON.parse(apps[2].text).mcpServers["lens-ui"].args).toEqual(["--mcp-stdio"]);
  });

  test("no Claude sign-in or token handling anywhere in the pop-out (Anthropic's policy)", () => {
    const src = readFileSync(new URL("../lensmagic/ConnectAiSheet.tsx", import.meta.url), "utf8") + readFileSync(new URL("../lensmagic/connectAi.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/oauth|access_token|sessionKey|claude\.ai\/login|\.credentials\.json/i);
    expect(src).toContain("legal-and-compliance");
  });
});
