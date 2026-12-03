import { describe, expect, test } from "bun:test";
import { micHeard, offerLine, startPatch, stepAfterLook, tryHint, TRY_COMMANDS } from "../voice/setupFlow";

const found = (server: string | null, model: string | null, ids: string[]) => ({ server, model, downloadIds: ids, folder: "C:\\Lens\\tools\\whisper" });
const plan = { items: [], destination: "x", totalApproxMb: 152, verified: true };

describe("Turn on voice", () => {
  test("nothing to download goes straight to the microphone", () => {
    expect(stepAfterLook(found("a.exe", "m.bin", []))).toBe("mic");
    expect(stepAfterLook(found(null, "m.bin", ["whisper-cpp"]))).toBe("offer");
  });

  test("the offer says what it fetches and how big", () => {
    expect(offerLine(found(null, null, ["whisper-cpp", "model-base-en"]), plan)).toContain("whisper.cpp and a speech model (about 152 MB)");
    expect(offerLine(found("a.exe", null, ["model-base-en"]), null)).toContain("a speech model into");
    expect(offerLine(found("a.exe", "m.bin", []), null)).toContain("already on this PC");
  });

  test("mic heard, start choice and hints", () => {
    expect(micHeard(0.01)).toBe(false);
    expect(micHeard(0.2)).toBe(true);
    expect(micHeard(Number.NaN)).toBe(false);
    expect(startPatch("ptt")).toEqual({ enabled: true, activation: "ptt" });
    expect(tryHint({ activation: "ptt", wake_phrase: "Lens" }, "Ctrl+Alt+V", "open Notepad")).toBe("Hold Ctrl+Alt+V and say “open Notepad”.");
    expect(tryHint({ activation: "both", wake_phrase: "" }, "x", "open Notepad")).toBe("Say “Lens, open Notepad”.");
    expect(TRY_COMMANDS).toContain("open Notepad");
  });
});
