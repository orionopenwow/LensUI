# Lens setup

The setup is a set of full-screen slides in its own window (`setup`, `src/setup/SetupSurface.tsx`,
styles in `src/setup/setup.css`). Rust builds that window at start-up only when the setup is due and
opens it by itself; Settings › Setup Wizard, About › Setup and Command "setup" open it any time.
It opens:

* on the **first launch** after installing or downloading Lens;
* **once after every new version** (Lens compares the running version with `setupSeenVersion`
  in its config); and
* when **Launch-Lens-UI.bat** sees that the folder was updated since the last launch (it sets
  `LENS_SHOW_SETUP=1`).

You can also open it from **Settings › About & Testing › Setup** or by typing **setup** in Command.

## Nothing changes until Finish

Every choice is a draft. The previews draw from it, and only **Finish** writes, through the one
settings writer. It writes only what you picked (`applyChoices` in `src/setup/flow.ts`):

* **Skip setup** (or Esc) on any page writes only `onboardingCompleted` and `setupSeenVersion`, so
  the setup doesn't come back for this version. A new install keeps its defaults: the floating
  Dock and the default theme.
* **Skip this step** forgets what you picked on that page.
* A colour look never changes the Dock. The Dock changes only if you picked one on the Make your desktop page.

Anything that touches Windows (Start with Windows, hiding the taskbar) goes through the same
config switches as Settings, so **Remove all Lens changes** undoes it.

## Layout

Every page fills the screen. **Skip setup** is a quiet button top right; **Back** and **Next** sit in
the bottom corners with one slim tab per page between them (the current one a white line, with its
name; click any tab to jump). The space backdrop's stars lean a few pixels toward the pointer, and
stay put under reduced motion.

## Pages

First launch is one sweep: the choices, plus a hands-on tour where every page is something to try
(`src/setup/Tour.tsx`, styles in `src/setup/tour.css`). The tour pages change nothing on the PC: the
power buttons, toggles, searches and AI plans on them only answer on the slide. Welcome offers
**The full tour** (default) or **Quick setup**, which leaves out the tour pages (`TOUR_PAGES`,
`pagesFor` in `src/setup/flow.ts`).

| First launch / Run setup again | Tour page? | After an update |
|---|---|---|
| Welcome: "Lens is installed", the Lens icon, full tour or quick setup | | What's new in *version*: a screen-wide rainbow banner, cards for what was **Added** (`whatsNewView`) with their details and a × to hide each, the rest folded under "Everything else" |
| Colours: Dark / Light / Day & night, the featured looks, the accent | | Extras added since the last setup that are still off (skipped when there are none) |
| Make your desktop (`src/setup/DesktopStudio.tsx`): six small steps, each with one line of help, beside one live preview of the desktop (your own Windows wallpaper or the picked living one, the Top Bar, widgets, a window and the Dock wearing its finish at its edge). Dock style · Finish and edge (the shared `DockFinishPicker`) · Position (side of the screen, every display or the main one) · Wallpaper (`WALLPAPER_CHOICES`, one live canvas) · Top Bar (on/off, full width or floating, hiding, music controls) · Widgets (`magicWaves.desktopWidgets`, on by default on the first setup) | | Done |
| Top Bar: Search (with sums), Quick Settings with Sleep / Restart / Shut down / Lock, the calendar, the Desktop tab | yes | |
| Lens Apps: on the Dock (on by default on the first setup), on the desktop (off), open it when setup finishes | | |
| Lens Browser: spaces, vertical tabs, reader view, transcripts, the agent's stop rule, and "Open Lens Browser now" | yes | |
| Magic Mouse: a practice pad driven by the real gesture rules (`src/magic/mouse/gesture.ts`): click, hold and let go, hold and drag | yes | |
| Lens Music: a player with lyrics, like, and "Theme follows the music" | yes | |
| Your apps: tick Lens's own apps to pin them to the Dock | | |
| AI: Command with example asks and their plans; off by default, local by default | yes | |
| Optional extras (all off), plus where to set up Windhawk styling and voice transcription | | |
| Done: what Finish will change, and where everything lives | | |

### Live wallpaper

The pick is not part of the Lens config. At Finish the setup reads the wallpaper settings and turns on
the scene (`withWallpaperScene`: `enabled`, `scene`, `interactive`; everything else stays). It draws
in Lens's own wallpaper window behind the icons; the Windows wallpaper is never changed, and
Settings › Appearance › Wallpaper turns it off. A picked scene wins over the "Animated backdrop"
extra (the same window). Skip writes nothing.

### Look and cost

The backdrop (`Cosmos`) is three star layers drawn once as box-shadows plus a nebula of gradients;
only `transform` and `opacity` animate. The wallpaper page runs one live canvas (30 fps, preview
quality, DPR 1); thumbnails are warmed up once and stay still. Everything stops under reduced motion
(the Windows setting and Lens's own). The setup window itself is unchanged (not maximised, 8 MB
stack on Windows).

## After the first setup

On the very first setup (the config has never been through setup), Lens Apps opens in its own
window when setup closes, whether by Finish or Skip, so the free tools are the first thing people
see. The switch on the Apps page turns that off. "Run setup again" leaves it off unless you turn it on.

Other first-run welcomes wait their turn: `lens://setup/first-run-done` (`FIRST_RUN_DONE` in
`src/apps/desktopIcon.ts`, payload `{ via: "setup-closed" | "apps-closed" }`) is emitted once,
when the first setup closes with "Open Lens Apps" off, or when the Lens Apps window it opened is
closed or hidden.

The **Lens Apps icon on the desktop** is opt-in. Finish asks Rust to write one shortcut,
`Lens Apps.lnk` (`src-tauri/src/desktop_shortcut.rs`); Settings › Lens Apps turns it on and off
later, and Remove all Lens changes (change registry row `lens-apps-shortcut`) and the uninstaller
remove it. It runs `lens-ui.exe --open-apps`, which asks a running Lens to open Lens Apps or starts
Lens and opens it.

"Day & night" turns on the theme schedule: a light look from 7:00, a dark look from 19:00.

## Adding an extra

Add it to `EXTRAS` in `src/setup/flow.ts` with `since` set to the version it first ships in.
People who update see it once on the extras page of that version's setup; new installs see every
extra. Handle it in `extraIsOn` and `applyChoices`, and add a test.

## What's new

`src/setup/whatsNew.ts` is generated from `CHANGELOG.md` by `node tools/setup/whats-new.mjs`
(`bun run gen:whatsnew`). `src/__tests__/setupFlow.test.ts` fails when it is out of date. Each line
is the first sentence of a changelog bullet, so write the bullets with a plain first sentence.

## Checks

* `bun test src/__tests__/setupFlow.test.ts`: when the setup opens; Skip changes only the seen
  markers; Finish writes only the chosen keys; a look doesn't move the Dock.
* `bun run parity:setup`: screenshots every page of both flows in a dark and a light theme and fails
  on a page error or a page that doesn't render (CI: the Visual parity job).
* Rust: `commands::setup_flow` tests when the setup is due.
