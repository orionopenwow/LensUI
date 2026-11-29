# Lens Search for 0.6: ideas from launcher apps, done the Lens way (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md)._

Campton shared the release video of a popular Windows launcher (Fluent Search 1.5). These are the
features from it worth having, checked against what Lens already does, and designed for Lens's
own search (Launcher, Command, Dock search and the Top Bar search all share
`src/search/engine.ts`). Treat the video as inspiration only: no copied look, names or layout.

**QW** marks a quick win (a few days, mostly frontend, low risk).

## What Lens already has

One ranking engine for every search box, fuzzy matching with learned ranking (`usage.ts`), apps,
windows, files and folders from Lens's own index (`win_search.rs`), Settings search
(`settingsIndex.ts`), calculator and unit conversion, `>` shell commands with confirmation, `?`
web search, user scripts, an "NL" plan row that hands a sentence to Command's Do mode, app-summon
hotkeys (`win_summon.rs`, off by default), the selection bar, Magic Search, and English, German and
Spanish.

## What to add

### A. Searching

| # | Feature | Lens design | Size |
| - | ------- | ----------- | ---- |
| A1 | **Tab to complete** | As you type, the best match shows as quiet ghost text after the cursor plus a `Tab` key chip ("ma" → "Tab · Lens Music"). Tab accepts it; for a category name it turns into a filter chip (A2). | **QW** |
| A2 | **Filter chips as you type** | Type a category and press Tab to turn it into a chip at the start of the box: Apps, Windows, Tabs, Files, Folders, Settings, Commands, Bookmarks, History, PDFs, Downloads, plus file kinds (Documents, Presentations, Spreadsheets, Images, Video, Code). Then stack conditions as chips: `size>10MB`, `modified:today`, `in:Downloads`, `ext:pdf`. Backspace on an empty box removes the last chip. Chips are part of the query model in `engine.ts`, so every search box gets them. | Phase 1 kinds **QW**; conditions M |
| A3 | **Search by meaning, on this PC** | "make text bigger" finds Text size, Accessibility › Text size, Display scale. Phase 1 (**QW**): a hand-written synonym and intent table for Windows and Lens settings ("bigger" → size/scale, "dark" → theme/colour). Phase 2: a small local embedding model (a few tens of MB, ONNX, opt-in download like voice) over settings, commands and app names. Never sends the query anywhere. | QW, then M |
| A4 | **Browser tabs in results, without an extension** | Lens Browser tabs straight from its state; Chrome and Edge tabs read from the window's accessibility tree (tab strip names), so "azure cli" finds the open docs tab and Enter switches to that window and tab. Extension route (Lens's existing browser extension) for exact URLs where installed. | M |
| A5 | **Faster file index** | Today: a full folder walk every 15 minutes and a linear scan per query. Change to: a persisted compact index, a prefix/trigram lookup so queries stay under 2 ms with 500k files, and live updates from directory change notifications instead of rewalks. Pins and index entries survive an unplugged drive (marked "offline", not dropped). | M |
| A6 | **Instant answers with more precision** | The calculator card shows the exact value as well as the rounded one, Copy as number / as expression, and "Run in Terminal" for shell-like input. Adds dates ("days until 25 Dec"), time zones ("3pm Tokyo in London") and percentages. | **QW** |
| A7 | **Screen search** | A hotkey labels the clickable things and visible text in the window in front (UI Automation, with Windows OCR as a fallback via `snip/ocr.rs`); type a few letters to click or copy one without the mouse. Respects the voice safety rules (no password fields, no elevated windows). | M |
| A8 | **Better history search** | Search box history with ↑/↓, plus Lens Browser history as a filter chip (A2). | **QW** |

### B. Results you can act on

| # | Feature | Lens design | Size |
| - | ------- | ----------- | ---- |
| B1 | **Preview pane with numbered actions** | The selected result shows on the right: icon, path, size and date for files (with a thumbnail or first lines of text), and an actions list where each action has a key: Enter open, Ctrl+1 open folder, Ctrl+2 open with…, Ctrl+3 copy path, Ctrl+4 open terminal here, Ctrl+Shift+S share, Ask Lens about it, Add to Shelf. Windows get Switch, Close, Close all of this app, Open new window, Open file location, End task (confirms). Collapses below a set width. | M (actions list **QW** without previews) |
| B2 | **Pin and hide results** | Pin any result so it always comes first for that query; hide one you never want. Both undoable from Settings. | **QW** |
| B3 | **More file previews** | Images, PDFs (first page via Lens PDF's renderer), text and code with syntax colour, audio/video posters. | M |

### C. Home: before you type

| # | Feature | Lens design | Size |
| - | ------- | ----------- | ---- |
| C1 | **A useful empty state** | Opening search with nothing typed shows: your pinned apps as a grid (the Dock's pins by default, editable), a row of filter chips to browse by category, and **Pick up where you left off** (the last file, folder, tab or setting you used, from `recent_rank.rs`). | **QW** |
| C2 | **Browse a category** | Choosing a chip with no text lists everything in it, grouped: all Windows settings ("Every setting on this PC"), all apps A–Z, every open window, every Lens command. | **QW** for Settings and Apps |

### D. Context menu that knows what you're on

| # | Feature | Lens design | Size |
| - | ------- | ----------- | ---- |
| D1 | **Selection-aware quick menu** | The selection bar already appears for selected text. Add a hotkey that opens a small menu at the pointer anywhere: with text selected it offers Copy, Search, Search the web, Translate, Ask Lens, Add to Shelf, Read aloud; with nothing selected it shows favourites and recent files. One menu, also reachable from Magic Mouse. | **QW** (reuses selection bar actions) |

### E. Hotkeys and automations

| # | Feature | Lens design | Size |
| - | ------- | ----------- | ---- |
| E1 | **A hotkey for every app, easy to set** | App summon exists but is buried. Add "Set a hotkey" to every app result's actions and the Dock app menu, a press-the-keys recorder with clash checks, and "Don't use Lens hotkeys in…" (a list of apps, for games and remote desktops). | **QW** |
| E2 | **Automations from templates** | A small Automations page with ready-made recipes, each a trigger plus steps from existing low-risk Lens actions: a hotkey types a text snippet; a hotkey runs a script and shows its output as a toast; read my selection aloud; tidy the clipboard (strip formatting, tracking parameters); a keyword opens a site with what you typed ("yt cats"); a hotkey sets a window layout (size flyout). Shares the recipe model with voice "Your commands" (voice-setup.md), so a recipe can be spoken, typed in Command, or bound to a key. Scripts reuse the existing user-scripts sandbox and confirmations; Python joins PowerShell where it is installed. | M (snippets + keyword sites **QW**) |

### F. Quality

| # | Feature | Lens design | Size |
| - | ------- | ----------- | ---- |
| F1 | **Near-zero idle CPU** | Audit every timer and poll across Lens (the browser ones are in browser-audit-0.6.md), replace polls with events where possible, and add an idle-CPU check to the perf rig. | M |
| F2 | **Crash-safe settings** | Every settings file written via temp file + rename with a last-good copy, and a repair on start if a file is unreadable. Check which stores already do this; finish the rest. | **QW** |
| F3 | **Keyboard-first Settings** | Settings search already exists; add Ctrl+F to focus it, arrows through results, and Enter to jump to and highlight the control. | **QW** |
| F4 | **More languages** | Lens has English, German and Spanish, but only about 134 strings are extracted, so first finish extraction (gaps-0.6.md G9). Then add French, Portuguese (Brazil), Italian, Japanese, Simplified Chinese and Korean using the extraction tooling in `src/i18n/EXTRACTION.md`, with a language badge in the search box when the input language differs. | M |
| F5 | **Faster startup, smaller updates** | Measure Lens's own cold start and updater download size; delta updates are 0.7. | measure only |

## Order for 0.6

1. Quick wins first, as one "search quick wins" PR series: A1, A2 (kinds), A3 phase 1, A6, A8, B2,
   C1, C2, D1, E1, F2, F3, and the B1 actions list.
2. Then B1 previews, A4 browser tabs, A5 index, E2 automations.
3. Then A2 conditions, A7 screen search, B3, F1, F4. A3 phase 2 (local embeddings) can slip to 0.6.x.

## Tests

- `engine.ts`: chip parsing (kinds and conditions), Tab completion choice, pinned/hidden results,
  synonym table hits for 40 natural phrases ("make text bigger", "turn off notifications").
- Index: query time under 2 ms on a 500k-entry fixture; change notifications update one entry;
  an unplugged drive keeps entries as offline.
- Browser tabs: UIA tab-name parsing from recorded trees for Chrome and Edge; switching activates
  the right window.
- Automations: recipe validation shared with voice; a hotkey snippet never types into a password
  field.
- Parity: empty state, chips, preview pane, quick menu, in dark and light.
