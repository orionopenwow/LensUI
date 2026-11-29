# Hold to size: a window-size flyout on the maximise button (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md)._

## The idea

Click the green (maximise) dot and the window maximises, as today. **Press and hold** it and a
small flyout opens under the pointer with every way to size and place that window. Release over a
choice (or click one) and the window goes there. It should feel as quick as a context menu and as
visual as Windows 11's snap layouts, but do more.

Today the green dot already opens Windows' own snap layouts (Win+Z) after a 650 ms hover
(`SNAP_HOVER_MS` in `win_caption_engine.rs`). The flyout replaces that hover when it is on; Windows'
snap layouts stay one row away inside the flyout.

## What the flyout offers

Top to bottom, in one compact card (about 320 × 300 px at 100 %):

1. **Layouts grid** (the main thing). Miniature screens you click into:
   halves, thirds, two-thirds + one-third, quarters, top/bottom, centred (2/3 × 4/5, as
   `snap_rect("center")` today) and **almost maximised** (maximised with the gutter, Dock and Top
   Bar kept visible). Each miniature has the real proportions of the monitor the window is on,
   and is drawn with the theme's accent.
2. **Draw your own.** Drag across a 6 × 4 grid on the miniature screen to pick any span (the
   FancyZones gesture). Hold Shift for an 8 × 6 grid. The last three custom spans are kept as
   "Recent".
3. **Exact sizes.** A row of chips: 1280 × 720, 1600 × 900, 1920 × 1080, and "Custom…" (two
   number fields). Useful for screen recording, screenshots and testing. The size is the visible
   window (DWM extended frame bounds), not the invisible resize border.
4. **Fill the rest.** After you pick a half/third/quarter, the remaining slots light up with
   thumbnails of your other open windows, the way Windows' Snap Assist does, so one gesture lays
   out two to four windows. Esc keeps just the first.
5. **Other monitor.** One button per other monitor (a tiny outline in its real position), which
   moves the window there keeping its relative size and place, scaled for DPI.
6. **Window extras** (a slim bottom row): Keep on top, Opacity (a short slider, using the same
   per-window rule as Window rules), Restore to the size before Lens moved it, Remember for this
   app, and Windows snap layouts (opens Win+Z for people who prefer it).

Keyboard: arrows move between choices, Enter applies, 1–9 pick the first nine layouts, Esc closes.
Everything in the flyout is reachable without the mouse, and screen readers get each layout's
name ("Left third").

### Ways in (same flyout everywhere)

- Press and hold the green dot (300 ms; a ring fills around the dot while you hold).
- Right-click the green dot.
- A hotkey for the active window (proposal: **Win+Alt+Z**; Lens does not use it, check Windows and Game Bar before shipping; changeable).
- The Dock's app menu: "Size and place…".
- Command and voice: "put this on the left third", "make it 1080p" reuse the same layout ids.

### Remember for this app

"Remember for this app" stores the layout id or rectangle (as fractions of the work area, plus the
monitor's device name) in the per-app window rules. The next time the app opens a top-level
window, Lens puts it there once. Off by default per app; a rule shows in Settings › Window rules
with a Forget button.

## How it works

### Press-and-hold in the caption engine (Rust)

`caption_wnd_proc_guarded` only handles `WM_LBUTTONUP` today. Add:

- `WM_LBUTTONDOWN` on the maximise slot: `SetCapture`, start a 300 ms timer (`HOLD_TIMER_ID`) and
  paint a "pressed" state. Moving more than 6 px cancels the hold and lets it become a plain click.
- Timer fires while still down: emit `lens://size-flyout` with `{ hwnd, button rect (physical),
  monitor id, dpi, isMaximized, protected }` and mark the press as consumed so `WM_LBUTTONUP` does
  not also maximise.
- Release before 300 ms: the existing click path (maximise/restore). The click stays exactly as
  fast as now.
- `WM_RBUTTONUP` on the maximise slot opens the flyout too.
- When the flyout setting is on, the 650 ms hover no longer sends Win+Z.
- The pure part (down, move, timer, up → click | flyout | cancel) is a small state machine with
  unit tests, like `voice/state.rs`.

Windows where Lens does **not** draw the buttons (native caption buttons, apps Lens leaves alone):
phase 2 uses the existing low-level mouse hook plus `nc_hit` (`HTMAXBUTTON`) to detect the same
hold on the native button. The native button would still get its own click, so this needs care;
it ships behind its own switch after the Lens-dot version is proven.

### The flyout window (React)

- A new lightweight surface `?surface=sizeflyout` (lazy import in `main.tsx`, own CSS imported in
  its own tree; see the setup-window lesson), created hidden at start like the other flyouts so it
  opens in one frame.
- Placed with `app/place.rs::place_window` next to the button on the button's monitor, flipped to
  stay on-screen, DPI-aware. It takes focus so Esc and arrows work, and closes on focus loss or a
  click outside (the same outside-click rule as Dock menus, see #174).
- The miniatures come from a pure `layouts.ts` (layout id → fractional rect), shared with the
  Rust side through generated types so both agree.

### Applying a layout (Rust)

- Extend `win_tiler::snap_rect` with thirds, two-thirds, almost-maximised and arbitrary
  fractional spans (`span(x0,y0,x1,y1)` in grid cells). Pure and unit-tested like today.
- One command, `window_place_cmd { hwnd, target }`, where `target` is a layout id, a span, an
  exact size, or a monitor. It:
  - un-maximises first (`SW_RESTORE`) when needed and remembers the old rect for Restore;
  - compensates for the invisible resize border using `DWMWA_EXTENDED_FRAME_BOUNDS`, so the
    visible edge lands on the gutter;
  - respects the app's minimum size (reads `WM_GETMINMAXINFO`) and says so if it can't fit;
  - uses the work area minus Lens's Dock and Top Bar reservations;
  - refuses elevated windows (UIPI blocks it) and protected/anti-cheat processes with a clear
    note in the flyout instead of failing silently.
- **Automatic tiling on:** the flyout shows tiler layouts and "Float this window" instead, and
  picks go through `run_tiling_action`, so the two systems never fight.
- Fill the rest: after the first pick, the flyout asks the backend for candidate windows on that
  monitor (the running-windows list already has thumbnails from `win_previews.rs`) and places each
  pick with the same command.

### Settings

Settings › Windows › **Hold the green button for sizes** (on by default once it has passed a real
PC; off in the first preview build), hold delay (200–600 ms), the hotkey, and "Hover the green
button: Windows snap layouts / nothing".

## Phases

| Phase | Ships | Done when |
| ----- | ----- | --------- |
| 1 | Hold + right-click on Lens's green dot, layouts grid, exact sizes, other monitor, Restore. Hotkey. | Works on Campton's 3 monitors (100 % and 175 %), Notepad, Chrome, Explorer, VS Code, an elevated window (refused cleanly). |
| 2 | Draw your own grid, Fill the rest, Keep on top, Opacity, Dock menu entry, Command/voice phrases. | Parity scenes for the flyout and a robust test that applies every layout to a mock window. |
| 3 | Remember for this app; the same hold on native caption buttons (own switch). | A week of daily use with no stuck capture or double maximise. |

## Tests

- Rust: hold state machine; `snap_rect`/span maths at 100/150/175 % and on a monitor left of and
  above the primary (negative coordinates); frame-border compensation; min-size clamping.
- JS: `layouts.ts` ids and rects; keyboard map; the flyout flips at every screen edge.
- Parity: the flyout in dark and light themes, with and without tiling.
- E2E (Windows CI): press-and-hold on a Notepad green dot via `SendInput`, pick "Left third",
  check the window's frame bounds. Click without holding still maximises.

## Risks

- **Double actions:** a hold that also maximises on release. The consumed flag and a test cover it.
- **Capture stuck** if the target window dies mid-hold: release capture on `WM_CAPTURECHANGED`
  and on target destroy.
- **Win+Z habit:** people who like Windows' snap layouts keep them through the hover setting and
  the row in the flyout.
