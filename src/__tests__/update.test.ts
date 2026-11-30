import { describe, expect, test } from "bun:test";
import { IDLE, RELEASES_URL, applyStatus, installingPill, mayReplace, notesLines, updateNotice, viewOf, type UpdateStatus } from "../update/model";

const st = (state: string, newVersion: string | null = "0.3.1"): UpdateStatus => ({
  state,
  currentVersion: "0.3.0",
  newVersion,
  notes: null,
  message: "",
  progress: null,
});

describe("update state", () => {
  test("follows check → download → ready → installing", () => {
    let s = IDLE;
    for (const next of ["available", "downloading", "ready", "installing"]) {
      s = applyStatus(s, st(next));
      expect(s.state).toBe(next);
    }
  });

  test("a ready update is never hidden by a later check", () => {
    const ready = st("ready");
    expect(applyStatus(ready, st("up-to-date", null)).state).toBe("ready");
    expect(applyStatus(ready, st("available")).state).toBe("ready");
    expect(applyStatus(ready, st("not-configured", null)).state).toBe("ready");
    expect(applyStatus(ready, st("error")).state).toBe("error");
    expect(applyStatus(ready, st("ready", "0.3.2")).newVersion).toBe("0.3.2");
  });

  test("installing only gives way to an error", () => {
    expect(mayReplace("installing", "ready")).toBe(false);
    expect(mayReplace("installing", "error")).toBe(true);
    expect(mayReplace("error", "available")).toBe(true);
  });

  test("a build without an update key says releases aren't signed yet and points at the Releases page", () => {
    for (const state of ["idle", "up-to-date", "available", "downloading", "ready", "installing", "error"]) {
      expect(updateNotice(st(state))).toBeNull();
    }
    const fromBackend = updateNotice({ ...st("not-configured", null), message: "This is a development build, so it has no update key." });
    expect(fromBackend?.text).toContain("development build");
    const bare = updateNotice(st("not-configured", null));
    expect(bare?.text).toContain("aren't signed yet");
    expect(bare?.releasesUrl).toBe(RELEASES_URL);
    expect(RELEASES_URL).toBe("https://github.com/orionopenwow/LensUI/releases");
  });

  test("the pill appears only when there is something to do", () => {
    expect(viewOf(IDLE).pill).toBeNull();
    expect(viewOf(st("up-to-date", null)).pill).toBeNull();
    expect(viewOf(st("not-configured", null)).pill).toBeNull();
    expect(viewOf(st("error", null)).pill).toBeNull();
    expect(viewOf(st("error"))).toEqual({ pill: "Update didn't finish", action: "open", busy: false, progress: null });
    expect(viewOf(st("ready"))).toEqual({ pill: "Update ready", action: "restart", busy: false, progress: null });
    expect(viewOf(st("available"))).toEqual({ pill: "Update available", action: "download", busy: false, progress: null });
    expect(viewOf(st("downloading")).busy).toBe(true);
    expect(viewOf(st("installing")).action).toBe("none");
  });

  test("getting an update shows a ring with the percentage", () => {
    expect(viewOf({ ...st("downloading"), progress: 42 })).toEqual({ pill: "Updating 42%", action: "open", busy: true, progress: 42 });
    expect(viewOf({ ...st("downloading"), progress: 140 }).progress).toBe(100);
    expect(viewOf({ ...st("downloading"), progress: 12.6 }).pill).toBe("Updating 13%");
    const unknown = viewOf(st("downloading"));
    expect(unknown.pill).toBe("Getting the update…");
    expect(unknown.progress).toBe(0);
    expect(viewOf(st("ready")).progress).toBeNull();
  });

  test("a source update says which step it is on", () => {
    expect(installingPill("Getting the latest changes from GitHub…")).toBe("Getting the update…");
    expect(installingPill("Building the new Lens: compiling (a few minutes; keep working)…")).toBe("Building the update…");
    expect(installingPill("The new Lens is built. Restarting…")).toBe("Switching…");
    expect(installingPill("Switching to the new Lens…")).toBe("Switching…");
    expect(installingPill("Installing Lens 0.5.1…")).toBe("Updating…");
    expect(viewOf({ ...st("installing"), message: "Building the new Lens…" }).pill).toBe("Building the update…");
  });

  test("release notes become short lines", () => {
    expect(notesLines(null)).toEqual([]);
    expect(notesLines("## Added\n- **Lens Browser** permissions\n\n\n- Faster dock")).toEqual(["Added", "- Lens Browser permissions", "", "- Faster dock"]);
    expect(notesLines("a\n".repeat(100), 5)).toHaveLength(5);
  });
});
