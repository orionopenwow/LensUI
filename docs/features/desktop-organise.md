# Desktop drawer and Organise

The Desktop tab (left edge by default) opens a drawer with everything on your Desktop. Code:
`src/surfaces/DesktopFolderSurface.tsx` (tab, drawer window, motion), `src/surfaces/desktop/`
(drawer view, Organise view, plans), `src-tauri/src/commands/desktop_organise.rs` (moves, journal,
undo).

## The drawer

The drawer is kept calm (DESIGN.md P2, P8): a header, one search row, then plain sections of tiles
with no box around each one, four to a row, names shown as File Explorer shows them (no `.exe` or
`.lnk`).

- **Icons button (header).** "Tuck away" hides the Windows desktop icons; they stay in the drawer
  and nothing moves. "Show icons" brings them back. The line under "Desktop" says which. Right-
  clicking the tab does the same.
- **Keep icons clear of the Dock.** One line with a switch under the header while the icons are on
  the desktop; its explanation is a tooltip, and a second line appears only when Lens has something
  to report (see icon-room.md).
- **View menu (beside search).** Show as Groups (your Lens groups), Types (one section per kind) or
  List (with kind, size and date); sort by name, date changed, size or kind; in Groups, "New items
  join matching groups" and "Show Everything else"; fold or unfold every section. Choices are
  remembered.
- **Right-click an item.** Open, Show in File Explorer, Copy path, or show it in a group.
- **Group editor (the … on a group).** Rename, colour, which kinds it collects, order, remove.
  Groups are only a view: files never move.
- **Undo.** The last Organise run (for 24 hours) or group change is offered in the footer.

## Organise

Organise opens in **Simple** mode; the switch in its header goes to **Advanced** and Lens remembers
the choice.

### Simple

One sensible tidy-up: loose files go into a folder for each type (Images, Documents, Installers…)
right on the Desktop; shortcuts and folders stay where they are. It shows a **Now → After** count of
items on the Desktop and one tile per folder with a few of its files. Tap a tile to leave that
folder's files where they are, then **Tidy N files**. The last tidy-up can be undone from the same
screen. A desktop with no loose files says it is already tidy. "Choose how and where" opens Advanced.

### Advanced

1. **Sort by:** by file type, by date (a folder per month this year, per year before), or Lens Magic.
2. **Put them in:** folders on your Desktop, your Windows folders (each item into Pictures,
   Documents, Videos, Music or Downloads, in a folder of the plan's name), or Lens groups only
   (nothing moves).
3. **Leave where they are:** shortcuts and folders stay put by default. Items on the shared Public Desktop
   never move (Windows needs an admin for them).
4. **Preview:** every item and where it goes (long names wrap; folders with more than six items
   fold behind "Show all"). Untick to keep it, change its folder, rename, merge,
   drop or add folders. Nothing happens until **Move N items** / **Make N groups**.

### Lens Magic

Only item names (plus kind and month) are sent, never contents, to the AI you picked in
Settings › AI, with tools off: it can only suggest. Off when no AI is set up; a cloud AI follows the
privacy setting (blocked under "this PC only"). The answer is JSON mapped back to real items;
unknown names are ignored and an answer with no usable plan is reported, never guessed at.

## Safety (Lens Core checks every move again)

- The item must sit directly in the person's own Desktop folder (resolved, so links can't point
  elsewhere); `desktop.ini` never moves.
- Destinations are a folder at most two levels inside the Desktop or a known folder, with names
  Windows accepts (no `..`, separators or device names).
- Never overwrites: a taken name becomes `name (2).ext`. Never deletes.
- Every run is journalled in `%APPDATA%\LensUI\desktop_organise.json` (last 30 runs). Undo moves
  each item back unless its old place is taken again or it moved on, and removes only the folders
  the run made that are empty again.

## Screenshots

`node tools/robust/build.mjs && node tools/parity/desktop/shoot.mjs` (in the cloud set
`ROBUST_PLAYWRIGHT=/opt/node22/lib/node_modules/playwright/index.mjs`). The harness has a sample
cluttered desktop; `?ai=on` answers Lens Magic with a fixed suggestion.
