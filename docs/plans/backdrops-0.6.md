# One way to animate your desktop: Backdrop Lab (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md). Decided by Campton._

## The decision

In 0.6 an animated desktop means **Backdrop Lab**, and nothing else. Today there are four
overlapping ways to get one, each with its own settings:

| Today | What it is | 0.6 |
| ----- | ---------- | --- |
| **Backdrop Lab** (Appearance › Creator, `src/studio/backdrop/`) | Animated gradients, light and glass; presets Lens Nebula, Lagoon, Gallery Beam, Polar Curtain, Moon Sea, Afternoon Wall, Midnight Tiles, Night Drive (plus 35 more and one per theme pack); Set as live wallpaper; Make a theme; Inspire. | **Kept: the one animated option.** |
| **Playground scenes** (`src/playground/scenes/*`, docs/PLAYGROUND.md) | Falling Sand, Ink, Flow Field, Constellation (interactive, follow the mouse) and Aurora, Rain on Glass, Starfield, Sky Clock. | **Retired.** The interactive ones and their desktop mouse hook go away entirely. |
| **Living themes** (`src/playground/living/`, `src/themes/living/`, docs/LIVING_THEMES.md) | Sky, Moonlight, Seasons, Golden Hour, Weather Window, Tides of Light, City Night, Northern Lights, Desert Day: packs plus wallpapers that follow the real Sun and Moon, with Also set the living wallpaper, Preview time, Location, Motion, and Tint Lens with the sky. | **Retired.** |
| **Theme glow** (`ambient` scene, docs/AMBIENT.md) | A faint motion in the theme's colours. | **Folded into Backdrop Lab**, which already has a preset per theme pack. |

Pictures and video loops of your own (the **Wallpaper Switcher**, docs/WALLPAPER_SWITCHER.md) are
not animation in this sense and stay, but its separate picker card is **tucked away**: it moves
under Wallpaper › "Use my own pictures" instead of being its own card, and Command/search still
find it.

So Wallpaper has three clear choices: **Windows wallpaper** (Lens draws nothing), **My pictures**,
or **Backdrop Lab**.

## Why

- One place to learn, one engine to keep fast (Backdrop Lab's WebGL2 renderer has compile
  checks, loop seams, context-loss recovery and parity tests; the Playground scenes and living
  scenes each have their own loops).
- **No global mouse hook for wallpapers.** The interactive scenes are the only reason
  `win_desktop_input.rs` claims the mouse on the shared input service. Retiring them removes a hook
  and its risk.
- Less code: nine living packs, eight Playground scenes and the ambient module are a lot of
  surface for a beta, and the sun/location features need a location the user may not want to give.

## What Backdrop Lab gains so nothing good is lost

- **Presets inspired by the retired favourites**, made in Backdrop Lab's own engine: an aurora,
  a rainy glass, a starfield drift, a moonlit sea (exists: Moon Sea), a warm afternoon (exists:
  Afternoon Wall), a city at night. Written for Lens, as Backdrop Lab's presets already are.
- **Optional day and night variants** for a backdrop (two palettes) that follow Lens's existing
  theme Schedule (light by day, dark at night), so "follows the time of day" survives without a
  location or a separate system.
- Keeps the wallpaper extras that still make sense: **a backdrop per Lens workspace**, **idle
  mode** (a backdrop full screen after N minutes), **Calm** (still frame), the 30/60 fps cap, and
  pausing under fullscreen apps and battery saver.
- Drops: click ripples on the desktop and every cursor interaction.

## Migration (first start of 0.6)

A one-time, pure `migrate_backdrops(config, wallpaper)` step, unit-tested, with a backup:

1. **Back up** the wallpaper settings and theme choice to
   `%APPDATA%\LensUI\backups\pre-0.6-wallpaper.json` (kept for one release for Undo).
2. **Retired wallpaper scene → Backdrop Lab preset**, same for the idle-mode scene and every
   per-workspace scene:

   | Retired scene | Becomes |
   | ------------- | ------- |
   | Aurora, Northern Lights | Polar Curtain |
   | Starfield, Constellation, Moonlight | Lens Nebula |
   | Tides of Light, Rain on Glass | Moon Sea |
   | Golden Hour, Desert Day, Seasons | Afternoon Wall |
   | City Night | Midnight Tiles |
   | Flow Field, Ink | Lagoon |
   | Falling Sand | Night Drive |
   | Sky, Sky Clock, Weather Window | Lens Nebula with day/night variants on |
   | Theme glow (`ambient`) | The current theme pack's Backdrop Lab preset |

   (Final mapping picked by eye once the new presets exist; the rule is "closest mood".)
3. **`interactive` is turned off** and the desktop input hook is never started for wallpapers.
4. **Living theme packs → the nearest regular pack**: each `living-*` pack id maps to a regular
   dark or light pack with the closest palette (computed with `themes/distance.ts`, then checked
   by hand). If "Also set the living wallpaper" was on, the wallpaper gets the matching preset from
   step 2. "Tint Lens with the sky" is dropped; if the theme Schedule was off and the person used a
   living pack, offer (not force) Schedule so light/dark still follows the day.
5. **Location** stored only for living themes is deleted (it was "stored on this PC only"; now not
   at all). Anything else that uses location (the theme Schedule's sunrise times) keeps its own.
6. **One notice**, once: "Live wallpapers now come from Backdrop Lab. Yours is now *Polar Curtain*."
   with **Pick another** (opens Backdrop Lab) and **Undo for now** (restores the backup and keeps
   Lens on the retired scene until next update; the code is still present in 0.6.0 behind a
   compatibility flag, removed in 0.6.1).
7. `.lenstheme` files and share links that name a living pack or a retired scene import through
   the same mapping, with a line saying what was swapped.
8. Command, voice and MCP: `set_wallpaper_scene` accepts the old names and maps them, so old
   habits ("Lens, aurora wallpaper") still work.

## Setup (onboarding)

The wallpaper step in setup changes from scene tiles (Aurora, Starfield, Constellation, Flow, Ink,
Rain, Sky clock, Theme glow) to:

- **Backdrop Lab presets as live tiles**, rendered by the same engine at low resolution: the eight
  in the Creator row, and the current theme's own preset first ("Matches your colours").
- **Keep my Windows wallpaper** (default when nothing is picked) and **Use my own pictures**.
- A big live preview behind the step (as the What's new slide does), still under reduced motion.
- `WALLPAPER_CHOICES` in `src/setup/flow.ts` becomes Backdrop preset ids; `withWallpaperScene`
  writes `scene: "backdrop"` with the preset; the interactive-hint code in `Tour.tsx` goes.
- What's new for 0.6 gets a card explaining the change for people who used a retired scene.

## Code and docs

- Remove `src/playground/scenes/*`, `src/playground/living/*`, `src/themes/living/*` and the
  Living themes UI; fold `src/playground/ambient` into Backdrop presets. The Playground card goes
  from Settings.
- Remove the wallpaper use of `win_desktop_input.rs` (and the module if nothing else claims the
  mouse through it), plus its entry in `changes.rs`.
- `win_wallpaper.rs` keeps hosting; its scene list becomes `backdrop` (and the picture/file mode).
- Retire docs/PLAYGROUND.md, docs/LIVING_THEMES.md, docs/AMBIENT.md (moved to `docs/retired/`
  with a pointer), update docs/BACKDROP_LAB.md and the user guide's "living desktop" page.

## Phases

| Phase | Ships |
| ----- | ----- |
| 0.6.0 | New presets, day/night variants, migration + notice + Undo, setup step, retired UI hidden, code kept behind the compatibility flag. |
| 0.6.1 | Retired code deleted. |

## Tests

- `migrate_backdrops`: every retired scene, idle scene and workspace scene maps; living packs map
  to a real pack; interactive off; location removed; running it twice changes nothing; Undo
  restores byte-for-byte.
- `.lenstheme` import and `set_wallpaper_scene` with old names.
- Setup flow: choices are Backdrop presets; Keep my wallpaper writes nothing.
- Parity: the setup step and the Wallpaper section in dark and light; backdrop parity tests for
  the new presets (compile, seams, no blank frames).
- E2E: no low-level mouse hook is installed with a backdrop wallpaper running.
