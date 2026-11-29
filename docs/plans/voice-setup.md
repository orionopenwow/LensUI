# Voice you can actually turn on, and Lens commands you can set up (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md)._

## Where it stands

Voice is built and deep (docs/VOICE.md): local whisper.cpp, hold Right Ctrl to talk, the Dock morphs
into the voice UI, early firing under 400 ms, undo, safety rules, aliases. But almost nobody can
turn it on:

- It hides in **Settings › AI & Command** inside a long `VoiceCard`.
- It needs the user to find and choose **`whisper-server.exe` and a `ggml-*.bin` model** by hand
  (`voice/whisper.rs::check_paths`). The verified-download route used by Transcription exists
  (`media/setup.rs`), but its SHA-256 pins are still placeholders, so the Download button is
  disabled and setup's Extras slide says "Off until its downloads are pinned".
- There is no place that shows **what you can say**, and aliases (`voice.json` › `aliases`) have no
  real editor or test.

So the work is not new recognition; it is a front door.

## The new front door

### 1. One "Turn on voice" flow (about a minute)

The same flow opens from: the setup Extras slide, a **Voice** page of its own in Settings (moved out
of AI & Command), the Dock mic button when voice is off, the Top Bar, and Command "turn on voice".

Steps, one screen each, with Back/Skip:

1. **What it is.** "Talk to Lens. Speech stays on this PC; nothing is recorded or uploaded."
2. **Get speech recognition.** One button: **Download (≈ 150 MB)**, listing exactly what is fetched
   (whisper.cpp release zip and `ggml-base.en` model; URL, size, licence, destination) before
   anything happens, then a progress bar. Checked against pinned SHA-256s; a mismatch deletes the
   file. "I already have whisper.cpp" keeps the manual route (and auto-finds files in
   `%APPDATA%\LensUI\tools\whisper\` or on `PATH`). Model choice is an "Advanced" line:
   tiny (fastest), base (default), small (most accurate, English and multilingual variants).
3. **Pick your microphone.** A list with a live level meter and "Say something": a green tick
   when Lens hears you. Calibrates the voice-activity threshold (`voice/audio.rs`).
4. **How to start talking.** Choose: **Hold a key** (Right Ctrl, with a "try it now" box that
   lights up while held), **Say "Lens"** (wake word, with the always-listening note and its
   auto-pause rules), **Click the mic on the Dock**, or (when camera gestures are on) **Point at
   the camera**. Several may be on.
5. **Try three commands.** Cards that tick off when done: "Lens, open Notepad", "Lens, dark mode",
   "Lens, minimise this". If one is misheard, the card shows what Lens heard and a Try again.
6. **Done.** Where the Voice page is, and a link to Lens commands.

Turning voice off is one switch on the Voice page and the Dock mic menu; it stops whisper-server
and the key hook immediately.

### 2. Always-clear status

- The Dock mic button shows three states: off (outlined, click to set up), ready (filled), and
  listening (the existing morph). The Top Bar gets the same as an optional chip.
- If something breaks (model missing, mic unplugged, whisper-server crashed), the mic shows a small
  warning dot and one click explains and fixes it (re-run step 2 or 3), instead of a silent failure.

### 3. Lens commands page (what you can say, and your own)

A new page, Settings › Voice › **Lens commands**, also reachable by saying "what can I say?":

- **Built-in commands**, grouped (Windows, Apps, Media, Look, Desktop, Lens, Dictation), searchable,
  from the voice catalogue (`voice/catalog.rs`) so the list is never out of date. Each row: example
  phrases, risk badge (runs at once / asks first), a switch (`disabled_commands`), and **Try**.
- **Your phrases** (aliases, already in `voice.json`): "When I say *lights out*, do *dark mode*".
  An editor with a test box that shows what the phrase would run before you save, and a warning if
  it clashes with a built-in phrase or another alias.
- **Your commands** (new): a phrase that runs a small recipe of existing low-risk actions: open an
  app or a website, a Lens action (theme, wallpaper, layout from the size flyout, workspace), or a
  chain ("work mode" → open VS Code + Slack, left/right halves, Do Not Disturb on). Stored in
  `voice.json` › `commands`, validated and clamped like aliases. Chains follow the existing rule:
  every step low-risk, or it asks once for the whole chain.
- The same aliases and commands work **typed in Command** (the palette's Do mode), so people who
  never talk still benefit.
- A **test box** at the top: type or hold-to-say a phrase and see "This would: Minimise · Google
  Chrome (runs at once)". Nothing runs from the test box unless you press Run.

## How it works (changes)

| Area | Change |
| ---- | ------ |
| Downloads | Fill the real SHA-256 pins in `media/setup.rs` for whisper.cpp (server + cli, same zip) and the models; voice reuses that downloader. This unblocks Transcription too. A pinning run on Windows is needed (the cloud sandbox can't reach the release hosts). |
| Voice config | `voice.json` gains `commands: [{ phrase, steps[] }]` and `startMethods[]`; migration keeps existing settings. Validation in `voice/config.rs` with tests. |
| Grammar | Custom commands are matched before built-ins only on an exact or near-exact phrase (fuzzy score threshold), so they can't hijack normal speech. Clash detection is a pure function shared by the editor and the grammar. |
| Settings | New `VoicePage` (own page in the registry, keywords already exist) and `LensCommandsPage`; `VoiceCard` is split up. A `VoiceSetupFlow` surface reuses setup's slide components. |
| Health | A `voice_health_cmd` returns `{ recognizer, model, mic, hook }` with a fix-it hint for each, used by the Dock mic state and the Voice page. |

## Phases

| Phase | Ships | Done when |
| ----- | ----- | --------- |
| 1 (0.6 must) | Pinned downloads, Turn on voice flow, Voice page, mic states, health. | A fresh install goes from "voice off" to a working "Lens, open Notepad" in under 2 minutes without choosing a file. |
| 2 (0.6 should) | Lens commands page: built-in list, alias editor with test box and clashes. | |
| 3 (0.6.x) | Your commands (recipes), the same in Command's Do mode, "what can I say?". | |

## Tests

- Rust: config migration and validation; clash detection; custom-command matching never fires on
  near-miss speech (phrase table like the existing 158-phrase one); health states.
- JS: the flow's step logic (skip, back, already-downloaded), the commands page filters and the
  test box wording.
- E2E: the flow with a mocked downloader and mic (no real audio in CI). The real latency bench
  (`voice::bench`) stays a manual Windows run.

## Risks

- **Download size** (≈ 150 MB with base): say it up front; tiny is ≈ 75 MB.
- **Pinning** must happen before this ships; with placeholders the download stays disabled by
  design.
- **Wake word false triggers:** keep it opt-in, with the existing auto-pause rules.
