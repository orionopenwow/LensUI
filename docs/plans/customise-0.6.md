# Customise you can understand at a glance (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md). Goes with
[backdrops-0.6.md](backdrops-0.6.md)._

## What's wrong today

Settings › Appearance › **Customise** (`src/themeux/ThemeTab.tsx`) is a list of nine collapsed
rows. Each shows a title and a one-line summary built from internal labels:

| Row | Summary today | Problem |
| --- | ------------- | ------- |
| Window frames & buttons | "Hairline frame · Classic buttons · Y-G-R" | "Y-G-R" is the button order as colour initials. Nothing says these are *other apps'* windows, or that some of it needs Windows 11 / window styling to be on. |
| Icons & folders | "Obsidian · Squircle · Matte folders" | "Obsidian" here is an icon backdrop, not the Obsidian theme; "Squircle" is jargon. Which icons? (Dock and launcher app icons.) |
| Shape style | "Classic · Lens's standard shapes." | Sounds like Icon shape; it actually changes cards, tiles and the clock across Lens. |
| Fonts & scale | "Rounded Arial · 100% (Standard)" | OK, but "scale" of what? |
| Schedule | "Off · one theme all day" | Fine, but it's a theme setting sitting among looks. |
| Wallpaper | "Off · using your Windows wallpaper" | Contains three different cards (switcher, theme glow, wallpaper host). |
| Accessibility | "Motion: Follow Windows · Standard contrast" | Fine, but buried in a looks list. |
| Mouse pointer | "Pointer look, behaviour and effects" | Describes the row, not the current state. |
| Saved & shared themes | "Save, export and import .lenstheme files" | File extension as UX. |

Nothing shows what an option *looks like* until you open it, and the rows are in no particular
order.

## The redesign

### 1. Group by what it changes, with a picture on every row

Three small groups with plain headings, in this order:

**Lens itself**
- **Shape of Lens** (was Shape style): "How cards, tiles and the clock look across Lens."
- **Text size and font** (was Fonts & scale): "The font Lens uses and how big text and panels are."
- **Dock and app icons** (was Icons & folders): "The tile behind each app icon on the Dock and in
  the launcher, its shape, and the colour of Dock folders."

**Your desktop**
- **Wallpaper**: "What's behind your desktop icons: your Windows wallpaper, your own pictures, or
  a moving backdrop from Backdrop Lab." (see backdrops-0.6.md)
- **Mouse pointer**: "Pointer style, size and trail."
- **Other apps' windows** (was Window frames & buttons): "Borders, title-bar buttons and their
  order on your apps' windows, not just Lens's."

**Your theme**
- **Light and dark through the day** (was Schedule): "Switch between a light and a dark theme
  automatically."
- **Save or share your look** (was Saved & shared themes): "Keep this look to come back to, or
  send it to someone as a file."

**Accessibility** moves out of Customise to the top of Appearance as its own always-visible strip
(Reduce motion, Contrast, Text size), and is also in Settings › Accessibility, because it isn't a
matter of taste.

### 2. Rows say what they change and show it

Each row, closed, has:
- a **title** in plain words (above), and a **one-line description** under it that says what it
  affects (always shown, not only when open);
- on the right, a **mini preview of the current choice**, drawn live with the real tokens, not
  text: three tiny window buttons in their order and style for Other apps' windows; an app icon on
  its tile for Dock and app icons; a card corner and clock digit for Shape of Lens; "Aa" in the
  font at its size; a tiny moving backdrop thumbnail for Wallpaper; the pointer itself; a half-sun
  half-moon with the two theme swatches for the schedule;
- the **current value in words**, human ones: "Mac-style buttons on the left · thin border",
  "Rounded square tiles · soft matte folders", "Lens default shapes", "Lens font · normal size",
  "Your Windows wallpaper", "Off".

### 3. Inside each row: choose by picture

- Options are **visual cards**, not chips of names: each shows the option applied (a sample
  window title bar for each button style and order; sample Dock icons for each tile and shape;
  sample cards for each Lens shape). Hover previews it live on the real Lens for a moment
  (the theme picker already does this), click keeps it.
- Every option has a one-line "what it does" under its picture.
- Requirements are said up front, not discovered: "Needs Windows 11" or "Needs window styling
  on · Turn on" with the button right there.
- **Reset this section** in each row, and the Recently changed strip (PR #148) shows Undo for
  anything changed here.

### 4. Wording rules for this area

- No internal names, codes or file extensions in titles or summaries (no "Y-G-R", "Squircle",
  ".lenstheme", "Hairline").
- Name the thing it changes (Dock icons, other apps' windows, Lens's cards) in every title.
- Summaries describe the current state, never the row ("Pointer look, behaviour and effects" →
  "Windows pointer · normal size").
- Same names in Settings search, Command, voice and the guide (they share `settingsIndex.ts` and
  the control catalogue, so the labels change in one place).

### 5. Wallpaper row (reflects the Backdrop Lab decision)

One row, three big choices as cards: **Windows wallpaper** · **My pictures** · **Backdrop Lab**.
- Backdrop Lab shows its preset strip (Lens Nebula, Lagoon, Gallery Beam, Polar Curtain, Moon
  Sea, Afternoon Wall, Midnight Tiles, Night Drive, and "Matches your theme") and Open Backdrop
  Lab; the Creator section merges into this row, so there is one place for moving wallpapers.
- My pictures shows the folder, Change automatically and the picker button (the switcher, tucked
  in here).
- No Living themes block, no Playground, no Theme glow (retired or folded in).

## How it's built

- Split `ThemeTab.tsx` (792 lines) so each row is its own component with `title`, `description`,
  `Preview` and `summary(config)`; the grouping is data, so search and the guide index read it.
- Previews are small React components using the live tokens (no images), sharing code with the
  theme picker's live preview.
- Labels move into one table (with i18n keys, see gaps-0.6.md G9).

## Tests

- Every row has a title, description, preview and a summary with no internal ids (a test bans
  patterns like `/[A-Z]-[A-Z]-[A-Z]/`, `.lenstheme`, `squircle` in summaries).
- Summaries for representative configs read as expected.
- Settings search finds each row by its old and new names.
- Parity scenes for the closed list and each open row, dark and light; axe on the page.
