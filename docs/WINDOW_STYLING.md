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

## Lens sets the colour, then paints (the window-button makeover)

The overlay used to *guess* each title bar's colour by reading the screen, and every wrong guess
(a fade, an open animation, title text, Mica, a repaint) showed as a strip or lines around the
dots. On Windows 11 Lens already sets every standard title bar's colour itself
(`DWMWA_CAPTION_COLOR`, `win_dwm_engine::style_hwnd`), so the guess was never needed there.
`caption_known.rs` (pure, unit-tested) now decides per window:

| Title bar | Lens's colour known? | What happens |
|---|---|---|
| Drawn by Windows (`caption_known::title_bar_kind`: the client area starts at least 18 px × scale below the frame) | Yes (Windows 11, frame styling on) | `win_dwm_engine::overlay_caption_rgb` sets `DWMWA_CAPTION_COLOR` and the overlay paints exactly that colour. No screen reading for colour. |
| Drawn by the app (browsers, Electron, VS Code, Terminal, Store/WinUI apps, the new File Explorer) | No: apps ignore `DWMWA_CAPTION_COLOR` | Read from a picture of the app's own window (below). `windowControls.customTitleBars` (on by default, Settings › Windows & Keys › Apps and window buttons) switches this off. |
| Windows 10 or frame styling off | No | Same as an app-drawn title bar (if the picture of a classic frame doesn't match the screen, the dots stay hidden). |

**Check, don't guess.** The screen is still read, but only to *confirm*: up to four strips beside
the overlay, middle rows of the caption, strips that belong to the window (`check_known`,
`caption_known::judge`). A new overlay shows once a read confirms the colour (or after 0.4 s when
nothing beside it can be read). A read that disagrees hides the overlay at once (Windows' buttons
show), and three disagreeing reads in a row give the window up until it is resized or a setting
or theme changes (`caption_known::Check`). So the overlay is either exactly the title bar's colour
or not on screen at all.

**App-drawn title bars: read from the app's own picture, never guessed.** Browsers, Electron
apps, Store and WinUI apps, Terminal and the tabbed File Explorer (`caption_known::APP_DRAWN_CLASSES`
plus the client-area rule) ignore the colour Lens sets, so `windowControls.customTitleBars` (on by
default) reads it: `PrintWindow(PW_RENDERFULLCONTENT)` gives a picture of just that window, with no
Lens dots and no other window in it, and each overlay row takes its colour from the picture under
the dots (`caption_known::picture_rows`). The picture is used only when every row under the dots is
one plain colour apart from the native glyphs (an image theme or a hovered native button is not),
and when it agrees with the screen beside the dots (`caption_known::picture_agrees`; some apps hand
back a blank picture). A hung app is asked first (WM_NULL, 60 ms) so PrintWindow can't stall the
engine. A new picture is taken after every focus, move, resize or maximise, whenever the screen
beside the dots changes, and at least every 0.7 s; any doubt hides the dots at once and Windows'
own buttons show. Clicks on the dots send the real window its own system commands (minimise,
maximise/restore, close), the same as on any other app.

**Checked all the time.** Every shown known-colour overlay is re-checked on every 220 ms tick and
on every focus, move, resize, maximise, DPI or theme change, and hides on the first read that
disagrees. On a window that isn't maximised the overlay keeps 1 px clear of the top and outer edge,
so the window's own border line shows instead of a line of caption colour.

Real windows in CI: `tests/e2e/caption.mjs` (Windows E2E job) opens Notepad, Registry Editor, a
console, System Information, Chrome (light, dark, incognito), Edge (light, InPrivate), Firefox
(normal, private) and VS Code with Lens running. Visual, active and inactive: every app must get its
buttons, and every overlay row must match the real title bar beside it within 2 per channel
(`tools/e2e/caption.ps1 scan`). Function: the real cursor clicks yellow (minimised), green
(maximised), green again (restored) and red (closed) on every app. Store apps can't be installed on
the Windows Server runner, so they are covered by the class rule and unit tests only. Display scaling can't be changed on the runner, so 125-250 % is covered by the unit
and parity tests only.

Tests: `caption_known::tests` (title-bar kind at 6 DPIs, maximised captions, the decision table,
the check on the reported screenshot's colours, give-up and recovery), and a `known` mode for every
app scene × 3 scales in `tools/parity/caption/run.mjs` (exact paint when confirmed; plain title
bars must confirm; a wrong colour must be rejected).

Real-PC checks for this change: Notepad (classic), Paint, Task Manager, Control Panel, Registry
Editor and an MMC console show dots with no strip, active and inactive, maximised and restored, at
100/125/150 %; Chrome, Edge, VS Code, Terminal, Calculator and File Explorer show Windows' own
buttons; turning the new switch on brings dots back on those.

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
