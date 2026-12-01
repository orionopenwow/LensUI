// "File and folder icons" (src/icons/fileIcons.tsx, src-tauri/src/shell_icons.rs): the setting,
// where it lives, which lists use it, and that the real icons never come from the main thread.
import { describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const calls: { path: string; size: number; thumb: boolean }[] = [];
mock.module("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, args: { path: string; size: number; thumb: boolean }) => {
    if (cmd === "get_shell_icon") {
      calls.push(args);
      return `data:image/png;base64,${args.size}`;
    }
    return null;
  },
  transformCallback: () => 0,
}));
mock.module("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));

const { FILE_ICON_CHOICES, iconBucket, isShellPath, normalizeFileIcons, requestShellIcon } = await import("../icons/fileIcons");
const ROOT = join(import.meta.dir, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("the setting", () => {
  test("Windows is the default; only minimal turns it off", () => {
    expect(normalizeFileIcons(undefined)).toBe("windows");
    expect(normalizeFileIcons("windows")).toBe("windows");
    expect(normalizeFileIcons("bogus")).toBe("windows");
    expect(normalizeFileIcons("minimal")).toBe("minimal");
    expect(FILE_ICON_CHOICES.map((c) => c.id)).toEqual(["windows", "minimal"]);
  });

  test("lives in func (a theme pack never resets it) and defaults to windows in Lens Core", () => {
    const cfg = read("src-tauri/src/config.rs");
    expect(cfg).toContain("pub file_icons: String");
    expect(cfg).toMatch(/fn default_file_icons\(\) -> String \{\s*"windows"\.into\(\)/);
    expect(read("src/themeux/ThemeTab.tsx")).toContain('label="File and folder icons"');
  });
});

describe("requests", () => {
  test("sizes round up to the buckets Lens Core fetches", () => {
    expect(iconBucket(16)).toBe(16);
    expect(iconBucket(18)).toBe(24);
    expect(iconBucket(32 * 1.5)).toBe(48);
    expect(iconBucket(999)).toBe(128);
    const rs = read("src-tauri/src/shell_icons.rs");
    expect(rs).toContain("const SIZES: [u32; 7] = [16, 24, 32, 48, 64, 96, 128];");
  });

  test("only absolute paths are asked about", () => {
    expect(isShellPath("C:\\Users\\me\\Desktop\\a.zip")).toBe(true);
    expect(isShellPath("\\\\nas\\share\\a")).toBe(true);
    expect(isShellPath("lens-app:timer")).toBe(false);
    expect(isShellPath("notepad.exe")).toBe(false);
    expect(isShellPath(undefined)).toBe(false);
  });

  test("one request per icon, then the cache answers", async () => {
    const got: (string | null)[] = [];
    const p = "C:\\Users\\me\\Desktop\\AULA HUB.zip";
    await new Promise<void>((done) => requestShellIcon(p, 32, true, (u) => (got.push(u), done())));
    await new Promise<void>((done) => requestShellIcon(p.toUpperCase(), 32, true, (u) => (got.push(u), done())));
    expect(calls.filter((c) => c.path === p)).toHaveLength(1);
    expect(got).toEqual(["data:image/png;base64,32", "data:image/png;base64,32"]);
  });
});

describe("wiring", () => {
  test("every flyout file list draws through FileIcon", () => {
    for (const f of [
      "src/surfaces/desktop/ItemIcon.tsx",
      "src/search/ResultIcon.tsx",
      "src/dock/DockSearchDrawer.tsx",
      "src/surfaces/LauncherSurface.tsx",
      "src/surfaces/CommandPaletteSurface.tsx",
    ]) {
      expect(read(f)).toContain("<FileIcon");
    }
  });

  test("Lens Core fetches off the main thread, on COM worker threads, with a time limit", () => {
    const cmd = read("src-tauri/src/commands/dock.rs");
    expect(cmd).toMatch(/async fn get_shell_icon[\s\S]{0,200}spawn_blocking/);
    const rs = read("src-tauri/src/shell_icons.rs");
    expect(rs).toContain("recv_timeout(WAIT)");
    expect(rs).toContain("COINIT_APARTMENTTHREADED");
    expect(rs).not.toContain("run_on_main_thread");
  });
});
