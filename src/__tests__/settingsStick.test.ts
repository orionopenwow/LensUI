// "I clicked a setting and it didn't stick": a control holding an older copy of the settings (a
// slider's late commit, a picker that applies once clicks settle) used to put back values changed
// since. Edits are now compared with the copy they were made from (src/hooks/configPatch.ts).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { diffConfig, freshTop, pickBase, rebaseEdit } from "../hooks/configPatch";
import { chooseTheme, type ThemeChoiceRun } from "../themes/choiceUndo";
import { applyThemePack } from "../themes/packs";
import type { LensConfig } from "../types/lens";
import { sampleConfig } from "./fixtures";

type Cfg = { dock: { autoHide: boolean; iconSize: number }; topBar: { enabled: boolean; hideDelayMs: number }; theme: { preset: string } };
const root = join(import.meta.dir, "../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

/** A window: the copies it has shown, and updateConfig as useLensState does it. */
function windowWith(first: Cfg) {
  const copies: Cfg[] = [first];
  const saved: unknown[] = [];
  return {
    get config() {
      return copies[copies.length - 1];
    },
    saved,
    update(incoming: Cfg) {
      const prev = copies[copies.length - 1];
      const next = freshTop(rebaseEdit(incoming, prev, copies));
      saved.push(diffConfig(prev, next));
      copies.push(next);
    },
  };
}

const start: Cfg = { dock: { autoHide: false, iconSize: 48 }, topBar: { enabled: true, hideDelayMs: 350 }, theme: { preset: "obsidian" } };

describe("settings stick", () => {
  test("a late slider commit doesn't undo a switch clicked meanwhile", () => {
    const w = windowWith(structuredClone(start));
    const sliderSaw = w.config; // the slider's onCommit closure
    w.update({ ...w.config, dock: { ...w.config.dock, autoHide: true } }); // the switch
    w.update({ ...sliderSaw, topBar: { ...sliderSaw.topBar, hideDelayMs: 600 } }); // 140 ms later
    expect(w.config.dock.autoHide).toBe(true);
    expect(w.config.topBar.hideDelayMs).toBe(600);
    expect(w.saved[1]).toEqual({ topBar: { hideDelayMs: 600 } });
  });

  test("a stale edit in the same group keeps the other field", () => {
    const w = windowWith(structuredClone(start));
    const old = w.config;
    w.update({ ...w.config, dock: { ...w.config.dock, iconSize: 56 } });
    w.update({ ...old, dock: { ...old.dock, autoHide: true } });
    expect(w.config.dock).toEqual({ autoHide: true, iconSize: 56 });
  });

  test("switching off what was just switched on still saves", () => {
    const w = windowWith(structuredClone(start));
    w.update({ ...w.config, dock: { ...w.config.dock, autoHide: true } });
    w.update({ ...w.config, dock: { ...w.config.dock, autoHide: false } });
    expect(w.config.dock.autoHide).toBe(false);
    expect(w.saved[1]).toEqual({ dock: { autoHide: false } });
  });

  test("a reset that puts back recent changes still puts them back", () => {
    const w = windowWith(structuredClone(start));
    w.update({ ...w.config, dock: { ...w.config.dock, iconSize: 60 } });
    w.update({ ...w.config, dock: { autoHide: false, iconSize: 48 }, theme: { preset: "obsidian" } });
    expect(w.config.dock.iconSize).toBe(48);
  });

  test("putting back objects from an older copy (going back to the first theme) is kept", () => {
    const w = windowWith(structuredClone(start));
    const first = w.config;
    w.update({ ...w.config, theme: { preset: "catppuccin-mocha" } });
    w.update({ ...w.config, theme: first.theme });
    expect(w.config.theme.preset).toBe("obsidian");
  });

  test("theme picks then back to the first restore it, even when copies share objects", () => {
    const copies: LensConfig[] = [freshTop(applyThemePack(sampleConfig(), "obsidian"))];
    const run = { run: null as ThemeChoiceRun | null };
    for (const id of ["catppuccin-mocha", "alabaster-daylight", "obsidian"]) {
      const prev = copies[copies.length - 1];
      copies.push(freshTop(rebaseEdit(chooseTheme(prev, (c) => applyThemePack(c, id), run), prev, copies)));
      // A backend echo that shares untouched objects with the first copy (the headless mock does).
      copies.push(freshTop({ ...copies[0], theme: copies[copies.length - 1].theme }));
    }
    expect(copies[copies.length - 1].theme.preset).toBe("obsidian");
  });

  test("a deep copy falls back to the newest settings", () => {
    const shown = [freshTop(start), freshTop(start)];
    expect(pickBase(structuredClone(start), shown)).toBeNull();
    expect(pickBase({ ...shown[0], theme: { preset: "x" } }, shown)).toBe(shown[0]);
    expect(pickBase({ ...shown[1] }, shown)).toBe(shown[1]);
  });

  test("useLensState diffs each edit against the copy it came from", () => {
    const src = read("src/hooks/useLensState.ts");
    const fn = src.slice(src.indexOf("const updateConfig = useCallback"), src.indexOf("return { config, winTheme, updateConfig }"));
    expect(fn).toContain("resolveEdit(incoming, prev, copies.current)");
    expect(src).toContain("rebaseEdit(incoming, prev, shownCopies)");
    expect(src).toContain("return freshTop(next)");
  });

  test("debounced pickers and sliders still commit when their page closes", () => {
    const slider = read("src/settings/ui/primitives.tsx");
    expect(slider).not.toContain("useEffect(() => () => window.clearTimeout(timer.current), []);");
    expect(read("src/dock/useStylePick.ts")).toContain("queued.current");
  });
});
