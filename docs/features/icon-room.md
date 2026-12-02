# Keep desktop icons clear

Desktop drawer › **Keep icons clear of the Dock** (`func.keepIconsClear`, **off by default**: Lens never
touches someone's own icon layout unless they ask). 0.6 first shipped it on by default as
`iconsClearOfBars`; that field is ignored now, so everyone starts with it off and Lens puts back any
icons it had moved.

## The problem

Lens hides the Windows taskbar, so Windows gives desktop icons the whole screen. The Dock and the
Top Bar then sit on top of the first and last rows, and icons under them can't be seen or clicked.

## What Lens does

- Every 1.5 s the `icon-room` thread looks at where each Dock pill and Top Bar is on screen (an
  auto-hiding Dock counts where it last showed: it comes back over the same icons).
- When a bar moved and held still for a moment, when the setting changed, and every 30 s while it
  is on, Lens reads the desktop icons from Explorer and plans (`icon_room/plan.rs`):
  - only an icon a bar covers by at least 15 % of its grid cell moves;
  - it goes to the nearest free grid cell on its **own display** (same column first), never under a
    bar, never onto another icon;
  - each display's grid (pitch and origin) is read from its own icons, so mixed scaling works;
  - every move is written to `%APPDATA%\LensUI\icon_room.json`.
- An icon goes back where the person had it when its bar no longer covers that spot, when the
  setting is turned off, and when Lens quits (every exit path, through
  `win_taskbar::restore_taskbar_for_exit`). It only goes back if it is still where Lens put it and its
  old spot is free.
- An icon the person moves after Lens moved it is theirs; one they drag back under a bar stays there.
- A packed desktop with no free cell: nothing moves, and Settings says how many icons are still
  covered and points to Organise your desktop.
- Windows' **Auto arrange icons** on: Explorer places every icon itself, so Lens leaves them and says so.
- Icons Lens has hidden (Condense, a plain virtual desktop) are skipped.
- Swapping into an updated Lens keeps the icons where they are; the new Lens takes the journal over.

## How it touches Windows

Only through the documented shell interfaces (`icon_room/win.rs`): `IShellWindows` finds the
desktop view, `IFolderView::GetItemPosition` reads positions and
`IFolderView::SelectAndPositionItems(SVSI_POSITIONITEM)` moves one icon, the same as dragging it.
No injection, no writes into Explorer's memory, no files or registry keys. Explorer saves positions
itself. "Remove all Lens changes" turns the setting off, which puts the icons back
(`changes.rs`, `desktop-icon-room`).

## Tests

- `icon_room/plan.rs`: covered-only moves, nearest free cell, no stacking, packed desktops, going
  back when the Dock moves or the setting is off, icons the person moved, three displays at mixed
  scaling with negative coordinates.
- `src/__tests__/iconsClear.test.ts`: the Settings line.
- Windows end-to-end `icon-room` (`tests/e2e/run.mjs`): puts a test file's icon under the real Dock
  on the CI desktop, waits for Lens to move it clear onto a free spot, turns the setting off and
  checks it is back exactly where it was, then deletes the file.
