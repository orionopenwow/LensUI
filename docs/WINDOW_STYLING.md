# Window styling 2.0

Wave 5 package W5-C (docs/FEATURE_RESEARCH.md, Linux ideas 6 and 13, §2.2 #3–#6 and #11).

Everything here is **off by default**. With the defaults, windows look exactly as they did before.

| Feature | Where | Windows 10 | Windows 11 |
|---|---|---|---|
| Focus dimming (0–40 %) | `win_focus_dim.rs` overlay | Yes | Yes |
| Active border, **Styled**: 1–8 px, solid or 2–4 colour gradient, glow | `win_focus_dim.rs` overlay | Yes, with square corners | Yes, corners follow the window (8 / 4 / 0 px) |
| Active border, **Thin (native)**: DWM border colour, 1 px | `win_dwm_engine.rs` | Greyed out ("Needs Windows 11") | Yes |
| Inactive opacity per app | `WindowRule.inactiveOpacity` | Yes | Yes |
| Never-decorate list, skip fullscreen | `WindowStyling.exclusions`, `skipFullscreen` (default on) | Yes | Yes |
| Hover peek API (for the Dock) | `peek_window_cmd` / `end_peek_cmd` | Yes | Yes |
| Pin on top, tracked and undone on quit | `set_window_pinned_cmd` | Yes | Yes |
| Window picker ("click a window") | `pick_window_cmd` | Yes | Yes |

## How it stays safe and reversible

- **No other process is modified for dimming, borders or peek.** These effects are Lens' own native
  Win32 windows. They are click-through (`WS_EX_LAYERED | WS_EX_TRANSPARENT`), never activate, and are
  not WebViews, so they cost almost no RAM.
  - The dim layer is one black layered window per monitor. It sits directly **below** the focused
    window, with a hole cut where that window is.
  - The border is four thin per-pixel-alpha strips directly **above** the focused window. Four strips
    use a fraction of the memory of one window drawn around the whole app.
  - Peek is a dark backdrop plus a live DWM thumbnail of the target, so the target window is never
    raised or recoloured. If the thumbnail fails, the backdrop gets a hole cut at the target instead.
  - Peek always ends on its own after a timeout (default 3 s, at most 10 s), so a missed mouse-out
    can never leave the screen dark.
- **Restore is hiding Lens' own windows.** `win_focus_dim::shutdown()` hides every overlay and unpins
  every window Lens pinned. It runs from:
  - `win_dwm_engine::revert_dwm_theme()`, which every quit path calls (tray Quit, `quit_lens`,
    `RunEvent::Exit`, uninstall);
  - the panic hook in `lib.rs`.
- **Pin on top** is the only change to another window. Lens records each window it pins and sends
  `HWND_NOTOPMOST` back on quit. Windows that were already topmost are not recorded, so the app's own
  choice is never undone.
- **Never decorated:**
  - protected processes (`win_rules::SHELL_PROCESS_FRAGMENTS` — Lens and the Windows shell hosts —
    and `win_rules::ANTI_CHEAT_FRAGMENTS` — anti-cheat services, their launchers and protected games);
  - the never-decorate list;
  - apps with a "Leave alone" rule;
  - fullscreen windows. A window counts as fullscreen when it covers its monitor and has no caption,
    so a maximised app is not treated as a game even when the taskbar is hidden. (The window-button
    overlay uses its own, stricter rule: see "Window buttons: which windows" below.)
  - Precedence is in that order: `win_rules::decorate_decision`, which is tested.
- **No hooks into other processes.**
  - Focus changes arrive through the existing out-of-process WinEvent tracker (`win_events.rs`).
  - Moves of the focused window come from a `LOCATIONCHANGE` hook scoped to that window's process,
    which is re-scoped on every focus change.
  - The picker only watches `GetForegroundWindow()`, since clicking a window focuses it. There is no
    mouse hook.

## Storage

Settings live in `%APPDATA%\LensUI\window-styling.json`, next to `window-rules.json`. **`config.rs` is
not touched.** Older rule files load unchanged, because `inactiveOpacity` defaults to `null`.

## IPC

| Command | Args | Returns |
|---|---|---|
| `get_window_styling_cmd` | — | `{ settings: WindowStyling, caps: StylingCaps }` |
| `set_window_styling_cmd` | `{ settings }` | cleaned `WindowStyling` (applies at once) |
| `peek_window_cmd` | `{ hwnd, durationMs? }` | `()`, or an error for fullscreen / excluded / minimised windows |
| `end_peek_cmd` | — | `()` |
| `set_window_pinned_cmd` | `{ hwnd, pinned }` | `bool` (pinned now) |
| `list_pinned_windows_cmd` | — | `PinnedWindow[]` |
| `pick_window_cmd` | `{ timeoutMs? }` (default 20 s) | `PickedWindow \| null` |
| `cancel_pick_window_cmd` | — | `()` |

Types are in `src/types/generated.ts`, which is regenerated.

## Shared-file edits made in this PR (minimal, needed to compile)

- `src-tauri/src/lib.rs`:
  - adds `mod win_focus_dim;`;
  - adds the 8 `commands::rules::*` entries in `generate_handler!`;
  - adds `win_focus_dim::shutdown();` in the panic hook.
- `src-tauri/src/commands/mod.rs`: adds `pub(crate) mod rules;`.
- `src/types/generated.ts`: regenerated.
- `tools/parity/mock/core.ts`: adds mocks for the new commands. `?styling=demo` shows the feature
  switched on and `?styling=w10` simulates a Windows 10 PC.

Not touched: `config.rs`, `lens.ts`, `useLensState.ts`, `ControlCenterSurface.tsx`.
`WindowRulesCard` now renders the **Focus & Borders** card followed by the existing rules card, so the
existing mount in Settings › Windows shows both.

## Snippets for the integrator

**1. Dock hover peek (W5-A, `DockSurface.tsx` / `DockPreviewStrip.tsx`).** Start the peek after
`peekDelayMs` of hovering a preview thumbnail, re-call it to extend, and end it on mouse-out:

```ts
const { settings } = await invoke<Gen.WindowStylingState>("get_window_styling_cmd");
let peekTimer: ReturnType<typeof setTimeout> | null = null;
const onThumbEnter = (hwnd: number) => {
  peekTimer = setTimeout(() => invoke("peek_window_cmd", { hwnd, durationMs: 4000 }).catch(() => {}), settings.peekDelayMs);
};
const onThumbLeave = () => {
  if (peekTimer) clearTimeout(peekTimer);
  invoke("end_peek_cmd").catch(() => {});
};
```

**2. Dock context menu "Pin on top"** (replaces the untracked `window_action_cmd("toggle_topmost")`,
so Lens can undo it on quit):

```ts
invoke<boolean>("set_window_pinned_cmd", { hwnd, pinned: !isPinned });
```

**3. Optional full-size preview page (`src/main.tsx`).** Not needed for the feature; useful for docs:

```ts
focusdim: lazy(() => import("./surfaces/FocusDimSurface").then((m) => ({ default: m.FocusDimSurface }))),
```

**4. Backup / "Remove all Lens changes" (`commands/backup.rs`).**
- Include `window-styling.json` in the export, next to `window-rules.json`.
- In `remove_all_lens_changes_cmd`, call `crate::win_focus_dim::shutdown();` before
  `win_dwm_engine::revert_dwm_theme()`. That call already shuts the overlays down too, so this
  only makes it explicit.

**5. After PR #5 (Windows 10 and 11) merges.** Swap `win_focus_dim::os_build()` for
`win_theme::windows_build()`, and set `caps()` from `win_theme::os_features()`. The registry read
here only exists so this branch does not depend on #5.

## Tests

- Rust, `tests/win_focus_dim.rs`:
  - fullscreen detection;
  - dim and DPI maths, and corner radii by OS and rule;
  - gradient interpolation and rounded-rect SDF signs;
  - ring pixels: never over the window, premultiplied glow, gradient direction;
  - strips cover every visible pixel, never overlap, and use less than the full overlay;
  - spec from settings.
- Rust, `tests/win_rules.rs`:
  - inactive opacity: resolves, is clamped, and never makes a window more opaque;
  - old files still load;
  - styling cleaning;
  - `decorate_decision` precedence (protected → list → rule → fullscreen).
- Frontend, `src/__tests__/windowStyling.test.ts`: the UI's copy of the cleaning rules, the preview
  border per OS, and the Windows 10 note.
- Screenshots in `docs/screenshots/window-styling/`:
  - the card in its default, styled, light and Windows 10 states;
  - the rules card with the new **Inactive** row;
  - the dim and border preview.


## The legacy in-app hook (experimental, off by default)

Lens styles windows from outside their process. One optional extra, **Legacy In-App Window Styling**
(`func.injectedHook`), installs a global `WH_CALLWNDPROC` hook so a small DLL can restyle a window
that keeps its old titlebar. Because Windows loads a global hook's DLL into every app with a window,
this stays an explicit experimental switch and is fenced in (`win_hook_guard.rs`, docs/brain/BUGS.md
B-05, B-06):

- **Kept out when it could do harm.** While the switch is on, the engine re-checks every 1.5 s. If
  an anti-cheat service or a protected game is running, or a fullscreen app is in front, the hook is
  removed at once; it returns only after about six clear seconds.
- **Removed, not abandoned.** Switching it off, quitting, the tray's Exit and Remove all Lens changes
  all call `stop_dwm_hook_engine()`: the hook is removed, apps are nudged to unload the DLL, and the
  thread ends. No restart needed.
- **The DLL on disk is the one built into this Lens.** It is named by its content hash and compared
  byte for byte before each load; a different, partial or altered copy is replaced, and nothing is
  loaded if a matching copy can't be guaranteed.
- **The DLL refuses excluded processes.** Its `DllMain` returns FALSE in shell hosts, anti-cheat
  services and protected games, so nothing of Lens stays in them. Lens's own process loads it (to
  install the hook) and does nothing with it. The committed `lens_dwm_hook.dll` predates this change;
  release installers are rebuilt from source by CI.

Settings shows whether the helper is in use right now or paused.

## Window buttons: which windows, which look, which side

One decision per window, `caption_rules::skip_reason` (pure, tested on any machine), strongest
reason first:

1. **Protected** — Lens itself, Windows shell hosts and every name on
   `win_rules::ANTI_CHEAT_FRAGMENTS`, matched against the process's full path, plus any process
   Windows will not name. The engine has no list of its own. Two source tests in
   `tests/win_rules.rs` fail the build if any file under `src-tauri/src` names an anti-cheat
   process itself, or if an engine that touches other apps' windows (window buttons, DWM styling,
   dimming, tiling, Alt+drag, the key hook, pointer effects) stops asking `win_rules`.
2. **Excluded** — `windowControls.excludedProcesses` (Settings › Windows & Keys › Window styling ›
   Apps and window buttons). "Notepad.exe", "notepad" and a full path all mean the same app; whole
   names only, so excluding Notepad does not exclude Notepad++.
3. **Left alone by a rule** — a per-app rule with `exclude`.
4. **Fullscreen** — the window covers its whole monitor and is not maximised
   (`caption_rules::is_fullscreen`), whether or not it kept a caption style. A maximised app is
   never treated as fullscreen: with the taskbar hidden it covers the monitor too.

| Setting | What the engine does | Where it is drawn |
|---|---|---|
| `windowControls.order` | Order of the three buttons, left to right | `caption_paint::slot_buttons` |
| `windowControls.style` | `traffic-classic`, `traffic-muted` (soft fill, 1 px outline), `minimal-dots` (smaller, slightly see-through), `accent-pills` (18 × 10 pills); the colours of the in-app buttons in `global.css` | `caption_paint::render_with` |
| `windowControls.position` | `top-left` puts the buttons 18 px in from the window's left edge and lays a plain title-bar patch over the native buttons on the right | `render_with` mirrored, `render_cover` |
| `windowControls.excludedProcesses` | No overlay for those apps | `caption_rules::clean_exclusions` |

**The left side has a limit that cannot be removed from outside the app.** The left end of a title
bar is where apps put their icon, title, tabs and tools. Lens asks the window what is there
(`WM_NCHITTEST`, `caption_paint::left_side_is_free`) and only uses the left where every point is
plain caption or the window icon. Browsers, File Explorer, Terminal, Notepad and most Windows 11
apps answer "client" (tabs or tools) and keep their buttons on the right. On a classic title bar
the buttons cover the icon and the start of the title text. The patch on the right takes clicks
and does nothing with them. Needs a look on a real PC before it is offered more widely.

Tests: `caption_rules::tests` (all 42 names in four spellings each, shell hosts, exclusions,
precedence, fullscreen), `caption_paint::tests` (every style blends on both sides, each style's
colours in the configured order, the mirror, the cover, the left-side probe), and
`tools/parity/caption/run.mjs` now runs every style on both sides over every title bar.

## Window buttons blend into every title bar

Lens's coloured window buttons on other apps' windows are drawn by `win_caption_engine.rs`: a small
layered window laid over each window's own minimise/maximise/close buttons. It has to be opaque
(the native buttons are underneath), so it only blends if every pixel that is not one of the three
dots is exactly the title bar's colour on that row. The pixels come from
`src-tauri/src/caption_paint.rs`, which is pure and tested on any machine.

Why a strip used to show (the "new window options don't blend" report):

- **One colour for the whole overlay.** The old engine read five pixels and painted their median
  everywhere. A gradient or Mica title bar, a caption shorter than the overlay (maximised windows,
  apps with a thin caption) or title text near the sample points left a visible box.
- **Read once, too early.** Colours were re-read only at activation and at the end of a move.
  DWM fades the caption between its active and inactive colours, a new window often paints its
  caption after it first shows, and Lens's own frame restyle runs on a debounced worker after a
  theme change, so the single read could catch a colour the title bar was only passing through
  and keep it until the next activation.
- **A fixed caption height** (31 px, 38 for Chromium) that ignored maximised windows.

What is guaranteed now:

- The colour is read **per row** (one screen capture per read; a row only counts where
  `WindowFromPoint` says the pixel belongs to that window), so gradients, tab strips and a caption
  that ends above the overlay's bottom edge match row by row.
- **Calibrated, not guessed** (the "olive box" report: a green pill beside the buttons coloured the
  whole overlay). While the overlay is hidden (a new window, and after every maximise, snap or
  resize) the engine reads the area *under* it: the native buttons sit on the title bar's own
  colour and the row median ignores their glyphs. For each row it then picks the nearest of up to
  10 strips beside the overlay that matches (`caption_paint::calibrate`). While the overlay shows,
  only those strips are followed (`caption_paint::follow`): when most rows change together the
  title bar changed (activation, theme, Mica) and rows without a clean strip move by the average
  change; when only a few rows change, app content moved into their strip (a hover, longer title
  text) and those rows drop that strip instead of taking its colour.
- **The read under the overlay is checked before it is painted** (the "light lines behind the
  dots" report). It is only the title bar if the screen showed the title bar at that moment; a
  window still animating into a maximise or snap, an app repainting or an overlay the screen had
  not dropped yet put other pixels there, and a row no strip confirmed kept that colour for good.
  Now a row is painted from that read only when a strip beside the overlay matched it, when no
  strip could be read on that row (a window in front), or when it sits within 6 per channel of
  the checked rows around it (gradients, Mica). Any other row takes the colour between its checked
  neighbours (`caption_paint::checked_truth`).
- **Never a guessed colour, and no drift** (the "dark box" and "covers keep degrading" reports).
  Rows nothing could be read under take the colour most strips beside the overlay agree on
  (`caption_paint::strip_consensus`). When nothing at all can be read (the screen capture failed,
  or no pixel under or beside the overlay belongs to the window) the engine keeps the colours it
  already has, or keeps the overlay hidden so the native buttons show; it no longer paints its
  built-in dark grey. Rows without a clean strip are worked out from the colours painted right
  after calibration plus the title bar's whole change since (`caption_paint::follow_from`), not
  shifted again from the last read, so rounding and clamping at black or white can no longer pile
  up into a darker block over time.
- **Every live read starts again from the title bar beside the overlay** (the "lines still there"
  report, with the first two fixes in). Calibration keeps up to 4 matching strips per row
  (`caption_paint::calibrate`), and each live read lets them vote (`caption_paint::follow`): the
  colour most of a row's strips agree on is the row's colour, and rows without a vote are the
  calibrated colour moved by the title bar's median change. The old follow kept a row's colour
  whenever only a few rows changed and stopped reading that row, so a colour caught from
  something passing over the title bar (an animation, a layered window `WindowFromPoint` looks
  through) stayed for good. Nothing now depends on the previous read.
- **Live proof on real Windows:** the `caption-pixels` E2E scenario (DESIGN.md §10) compares
  every non-dot overlay pixel with the title bar beside it on Notepad and a dark title bar,
  through focus, maximise, snap, hover and a layered window sweeping over the title bar.
- **No churn under a resting pointer:** the overlay is only re-stacked when the first visible,
  unowned, uncloaked window above the target is not the overlay, and at most once a second (an
  owned window such as a dialog legitimately sits between them). Before, it re-stacked on every
  sync, and each re-stack under a still pointer sent mouse-leave/move/set-cursor messages: the
  pointer stuttered and the dots flashed their hover state. False WM_MOUSELEAVEs (pointer still on
  the overlay) are ignored, the hand cursor is only set when it is not already the cursor, and
  WM_DPICHANGED is swallowed so Windows does not resize the overlay behind the engine's back. The
  `rest` step of `caption-pixels` counts z-order changes, overlay events, pointer changes and
  flashing frames during a 2.5 s rest on a dot.
- **Snap layouts hover:** the green dot sends Win+Z only after the pointer rests on it
  (`SNAP_HOVER_MS`, restarted when it moves more than 4 px), and when the timer fires it re-checks
  the screen through `caption_rules::snap_hover_may_open`: pointer still on the dot, no click since,
  window unchanged, in front, not minimised or fullscreen. The `snaplayouts` step counts injected
  Win+Z presses for each case.
- **Fullscreen:** a maximised window that dropped `WS_CAPTION` and covers its monitor (a browser
  video, F11) counts as fullscreen and gets no dots (`caption_rules::is_fullscreen`). The
  `fullscreen` and `minimize` steps fail if any overlay is left showing.
- **Wide native buttons** (an extra button, wider touch buttons): the probed width is covered with
  plain title bar on the overlay's outer side (`caption_paint::render_padded`, `pad_for`); the dots
  keep the window's scale and place, and a click on the padding counts as the nearest button.
- **Behaviour**: events from child windows are ignored and the rest are coalesced into one posted
  sync (a message, not a timer: WM_TIMER starves under a steady event stream, which made the
  dots flicker) (bursts used to queue a full sync each, so the dots trailed and tore); a window that is
  hidden, closed, minimised or cloaked (moved to another virtual desktop) hides its dots at once,
  after checking the window really is gone (events arrive late, and some apps send them while
  staying on screen).
- After a new window, activation, a move or resize, the colour is re-read on every 220 ms tick for
  1.4 s; after a setting or theme change, for 2.5 s. One settled window is re-read per tick in
  turn, so a caption that changes later is caught within a few seconds.
- A new overlay stays hidden (the native buttons show) until two reads agree or 0.9 s passes, so it
  never appears in a colour the title bar is passing through.
- The caption height comes from DWM's caption-button bounds when they look like real buttons
  (this follows maximised windows), else the known Chromium height, else 31 px.
- `caption_paint` unit tests: every non-button pixel equals the row's title-bar colour (opaque)
  for 6 DPIs × 3 caption heights × 3 orders × hover × 3 corner radii × 7 title-bar colours; the
  feathered left edge and the rounded corner carry the same colour at partial alpha; each row of a
  gradient gets its own colour; the median ignores title text and rows of other windows.
- `caption_paint` sampling tests: calibration skips app content beside the buttons, a read under
  the overlay that is not the title bar (the reported light lines) is not painted, a real
  caption change is followed on every row (including rows with no clean strip), content moving
  into a strip is not taken for the title bar, covered rows; padding covers wide buttons without
  moving the dots and clicks land on the right slot.
- App scenes in `tools/parity/caption/run.mjs`: the whole read pipeline over 10 title bars with
  app content beside the buttons (green pill, toolbar icons with a hover, search box, account
  picture, title text, a browser's new-tab button, accent and Mica title bars) at 3 scales; the
  window opens active with the overlay hidden and then deactivates. It fails if any pixel outside
  the dots differs by more than 2, checks that the old single-strip read fails, and writes a
  before/after sheet to `tools/parity/caption/out/apps.html`.
- `tools/parity/caption/run.mjs` (robustness CI job): the real code over every theme pack's title
  bar plus Windows' dark, light, accent, Mica-dark, Mica-light and Chromium title bars × active and
  inactive × normal, maximised, maximised without DWM bounds and Chromium caption heights × all
  three button orders × 100/125/150/200/250 % (hover on a subset), composited over a simulated
  title bar with title text in the sampled strip. It fails if any pixel outside the buttons
  differs by more than 2 per channel, and checks that the old single-colour overlay would have
  failed. `node tools/parity/caption/run.mjs` writes before/after strips and per-scale contact
  sheets to `tools/parity/caption/out/`.

Lens's own windows don't use this overlay: their title-bar buttons sit on the surface itself
(`.traffic-lights` has no background of its own).

Only checkable on a real PC (the CI Windows runner has no visible desktop to read pixels from):

1. Open a new Notepad, Explorer and Settings window in dark and light mode: the dots appear
   within a second with no box around them.
2. Click between two windows: active and inactive title bars both blend after the fade.
3. Maximise and restore: no strip below a shorter maximised caption.
4. Turn on Settings › Personalisation › Colours › "Show accent colour on title bars": the
   accent title bar blends, active and inactive.
5. Switch Lens theme packs with windows open: every title bar blends within about 3 s.
6. Move a window between monitors at different scaling (100 % and 150 %): size and colour follow.
7. Chrome, Edge, VS Code, Windows Terminal and a UWP app (Calculator): no strip; where an app
   draws its own caption the dots sit on its tab strip without a box.
8. Hover the dots: glyphs appear, the background does not change.
