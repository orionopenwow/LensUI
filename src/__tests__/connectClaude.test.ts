import { describe, expect, test } from "bun:test";
import { clientLine, lastUsedLabel, PRESETS } from "../bridge/ConnectClaudeCard";
import type * as Gen from "../types/generated";

const base = (over: Partial<Gen.ClaudeConnectStatus> = {}, state: Partial<Gen.ClaudeConnectState> = {}): Gen.ClaudeConnectStatus => ({
  serverOn: true,
  seen: [],
  presetDesktop: "ask_before_changes",
  presetCode: "ask_before_changes",
  ...over,
  state: { desktopInstalled: true, desktopConnected: true, desktopCurrent: true, codeInstalled: true, codePath: "C:\\x\\claude.exe", ...state },
});

describe("Connect Claude card", () => {
  test("says what each client needs, in order", () => {
    expect(clientLine("claude-desktop", null).text).toBe("Checking…");
    expect(clientLine("claude-desktop", base({}, { desktopInstalled: false })).state).toBe("missing");
    expect(clientLine("claude-desktop", base({}, { desktopConnected: false })).state).toBe("ready");
    expect(clientLine("claude-desktop", base({}, { desktopCurrent: false })).state).toBe("fix");
    expect(clientLine("claude-desktop", base({ serverOn: false })).state).toBe("off");
    expect(clientLine("claude-code", base({}, { codeInstalled: false })).state).toBe("missing");
  });

  test("connected shows when Claude last used Lens", () => {
    const now = 1_000_000_000;
    const s = base({ seen: [{ client: "claude-desktop", lastSeenMs: now - 120_000 }] });
    expect(clientLine("claude-desktop", s, now).text).toBe("Connected · last used 2 min ago");
    expect(lastUsedLabel(undefined)).toBe("not used since Lens started");
    expect(lastUsedLabel(now - 5_000, now)).toBe("last used just now");
    expect(lastUsedLabel(now - 3 * 3600_000, now)).toBe("last used 3 h ago");
  });

  test("three presets with the backend's ids", () => {
    expect(PRESETS.map((p) => p.id)).toEqual(["look_only", "ask_before_changes", "trusted_with_undo"]);
  });
});
