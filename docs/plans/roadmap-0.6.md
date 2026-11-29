# Lens 0.6.0 roadmap (draft)

_Drafted 2026-11-29, while 0.5.0 is being published. For review: nothing here is committed to yet._

## Theme: "easy to install, easy to control"

0.5.0 added a lot of surface (full-screen setup, Lens Browser welcome, update channels, live
previews). 0.6.0 makes that dependable on a stranger's PC (easy install, correct multi-monitor
behaviour, a quiet CI, open PRs landed or closed) and adds new ways to control Lens:
**hold the maximise button for a window-size flyout**, **voice you can turn on in a minute** with
your own Lens commands, **camera gestures** as a preview, and the **browser desktop-wide**
as the one hub (Lens Apps moves inside it, Places shortcuts to docs, mail and messages, a free
PDF editor with your chosen AI, and connecting Claude in one click), so Lens feels like one app,
not a row of separate programs.

Deep plans for the new features:
- [window-size-flyout.md](window-size-flyout.md)
- [voice-setup.md](voice-setup.md)
- [camera-gestures.md](camera-gestures.md)
- [desktop-browser.md](desktop-browser.md)
- [browser-audit-0.6.md](browser-audit-0.6.md)
- [search-0.6.md](search-0.6.md)
- [backdrops-0.6.md](backdrops-0.6.md)
- [customise-0.6.md](customise-0.6.md)
- [gaps-0.6.md](gaps-0.6.md) (holes found against the 1.0 bar)
- [shell-mode-future.md](shell-mode-future.md) (a safe "Lens desktop" instead of Shell Mode)
- [office-0.6.md](office-0.6.md) (docs, slides and sheets in Lens Browser)
- [trust-0.6.md](trust-0.6.md) (privacy policy, legal, truth of function)
- [readme-hero-0.6.md](readme-hero-0.6.md) (the README retitled "Lens Desktop", draft ready)

## Must (0.6.0 does not ship without these)

| # | Item | Why / what "done" means |
| - | ---- | ----------------------- |
| M1 | **Easy install** | One download that just works, shipped **unsigned** in 0.6 (Campton's decision, 2026-11-29; Authenticode signing moves to 0.7): updater signing key set so the in-app update channels actually run, a winget manifest, and clear docs and a download page that walk through SmartScreen's "More info → Run anyway". Done = an installed 0.5.x updates itself to 0.6.0 and a new user installs without getting stuck. |
| M2 | **Extra Top Bars respect auto-hide, and multi-monitor just works** | Bars on secondary monitors stay up when the main one hides. Also (gaps G3): per-monitor bars live instead of after a restart, hot-plug and DPI changes handled, a Dock per monitor or one that follows the pointer, pop-ups on the right monitor. Fix in the per-monitor path (`win_monitors.rs`, watcher), test on 3 monitors at mixed DPI (100 % / 175 %), add a `perMonitorBars` case. |
| M3 | **Failsafe stays green with first-run windows** | The failsafe chaos suite (kill-switch, crash-loop, registry-denied) lost the Lens process when setup or the Browser welcome auto-opened at start-up. Confirm the root cause behind "no DevTools port" in crash-loop and keep 10/10 with setup pending. A start-up crash is what broke a real Windows profile once, so this is not a flake. |
| M4 | **Land or close the open PRs** | #174 (Dock hover cards closing; root cause found from a real log), #151 (Dock quick wins; decide the Ctrl+Alt+D vs Magnifier clash, B-154), #148 (Settings Recently changed + Undo), #156 (widget flyout, see S1). Nothing older than a release stays open. |
| M5 | **`Cargo.lock` refreshed, CI builds `--locked`** (B-153) | Needs one `cargo update -w` on Windows. Add `cargo audit`, `bun audit`, Dependabot and a minimum WebView2 version check (gaps G12). |
| M6 | **Hold to size** (flyout phase 1) | Press and hold (or right-click) the green dot: layouts grid (halves, thirds, quarters, centred, almost maximised), exact sizes (720p/900p/1080p/custom), move to another monitor, Restore; plus a hotkey. A plain click still maximises. [Plan](window-size-flyout.md). |
| M7 | **Turn on voice in a minute** (voice phase 1) | Voice works today but needs `whisper-server.exe` and a model picked by hand. Pin the verified downloads (also unblocks Transcription), add a one-minute Turn on voice flow (download, mic test, how to start talking, try three commands), give Voice its own Settings page and a clear mic state on the Dock. [Plan](voice-setup.md). |
| M8 | **Connect Claude in one click** | Today it takes three steps in different places. One card (setup, Settings, Places) detects Claude Desktop and Claude Code, turns on Lens's MCP server, writes the config or runs `claude mcp add` for you, shows a live "connected" check, and offers three permission presets (Look only, Ask before changes, Trusted with undo). [Plan](desktop-browser.md#3-connect-claude-to-lens-in-one-click). |
| M9 | **Search quick wins** | One PR series of small, safe search upgrades every search box gets: Tab to complete, filter chips (Apps, Windows, Files, Settings, file kinds), search settings by meaning (synonym table), richer instant answers (dates, time zones), pin/hide results, a useful empty state (pinned apps, chips, pick up where you left off), browse all settings/apps, a selection-aware quick menu, "Set a hotkey" on any app, numbered actions on results, crash-safe settings files, keyboard-first Settings. [Plan](search-0.6.md). |
| M10 | **Safety gate everywhere** (gaps G1) | Voice, Snip, Magic and the bridge still act without the shared safety gate; wire them in, and swap Lens Browser's own approval card for the shared one, before voice commands, gestures and automations add new ways to act. [Plan](gaps-0.6.md#g1-safety-gate-everywhere-must). |
| M11 | **Errors you can see** (gaps G2) | 394 silent catches remain; zero on anything a person clicks, says or gestures, and a lint rule against new ones. [Plan](gaps-0.6.md#g2-errors-you-can-see-must-user-actions-only). |
| M12 | **Backdrop Lab is the one animated desktop** | Playground scenes (incl. the interactive ones and their mouse hook), Living themes and Theme glow retire; Backdrop Lab gains look-alike presets and day/night variants. Migration maps every old scene and living pack, with one notice and Undo. Setup's wallpaper step shows Backdrop presets. Your own pictures stay, tucked under Wallpaper. [Plan](backdrops-0.6.md). |
| M13 | **Customise you can understand** | Plain titles that say what each row changes, a description always shown, a live mini preview of the current choice, human summaries (no "Y-G-R" or "Squircle"), options chosen by picture, grouped into Lens itself / Your desktop / Your theme, Accessibility moved out. [Plan](customise-0.6.md). |
| M14 | **Privacy, legal and truth of function** | A real privacy policy (there is none today) listing every network connection; a CI-enforced network inventory (≈200 hosts in the code today); generated third-party notices and a licence check (no GPL/AGPL in the bundle); trademark and beta notices; a claims register so every "never/only/nothing leaves this PC" in the UI and docs is backed by a test. Covers the new camera, mic, AI, PDF and Office features. [Plan](trust-0.6.md). |
| M15 | **README and site: "Lens Desktop"** | Retitle to Lens Desktop with a new hero: one promise line, three pillars (a desktop that feels like yours, one place for everything, AI you control), real recordings, release/Windows badges, a Download button, and an honest beta box. Every line kept only if its feature shipped. Draft ready in [readme-hero-0.6.md](readme-hero-0.6.md). |

## Should (planned, can slip to 0.6.x)

| # | Item | Notes |
| - | ---- | ----- |
| S1 | **Desktop widget flyout** | PR #156 is built (Alt+W flies widgets out and back, Calendar widget top-left), off by default under Magic (preview). Rebase on 0.5, check it on a real PC, ship it still opt-in. |
| S2 | **Lens Browser first run and flyouts** | Polish the welcome that opens after setup, make the browser's flyouts (menus, downloads, AI side panel) open and close as reliably as the Dock's. |
| S3 | **Show Lens Apps and widgets during setup** | The Lens Apps and Widgets slides should show the real things live, not just describe them, and leave them where the user put them. |
| S4 | **CI flakes to zero known** | Theme-switch timing (perf p95 is runner variance: measure over more runs or relax to a median), dock-search e2e, selection-bar and magic-start. Goal: a red check always means a real bug. |
| S5 | **Click-through end-to-end test** | Top Bar click-through never worked on a real PC before PR 172 and no test caught it. Add one e2e scenario that clicks an empty part of the bar and checks the app behind gets it. |
| S6 | **Lens commands page** (voice phase 2) | Everything you can say, grouped and searchable with Try buttons; your own phrases with a test box and clash warnings; then your own commands (a phrase that runs a recipe, e.g. "work mode") that also work typed in Command. |
| S7 | **Camera gestures, preview** (gestures phase 1) | Off by default, local only (MediaPipe hand landmarks in a hidden WebView, no frames leave memory), camera on only while media plays or a key is held, always-visible Top Bar dot. Raise a hand to wake, swipe for desktops, pinch for play/pause, fist to pause. [Plan](camera-gestures.md). |
| S8 | **Places** | A Top Bar / Dock / Command menu that gets you to Documents (recent, pinned, search), Mail (your web mail space or mail app, unread count, compose with selection), Messages, PDFs and your own pins. [Plan](desktop-browser.md#1-places-your-docs-mail-and-messages-one-step-away). |
| S9 | **Lens PDF** (phase 1) | Free PDF editor: view, mark up, fill forms, sign, reorder/rotate/combine/split, safe save with backups, and Ask/Summarise/Explain/Translate with your chosen AI (local by default), OCR for scans, and "Make Lens your PDF app". Built on PDF.js and pdf-lib. [Plan](desktop-browser.md#2-lens-pdf-a-free-pdf-editor-with-your-ai). |
| S10 | **Lens Browser is the hub** | Lens Apps (the store) moves into the browser as `lens://apps`, with PDF, Messages and Notes as built-in tabs in a Lens sidebar section. Every Lens Apps entry point opens the tab, setup ends with one window instead of two, and "Open in its own window" keeps a pop-out for those who want it. [Plan](desktop-browser.md#4-one-hub-lens-apps-and-friends-inside-lens-browser). |
| S11 | **Browser layout: functions left, Lens right** | The left pane holds spaces, tabs, a Lens section (Apps, PDFs, Messages, Notes, Places) and the Library (History, Bookmarks, Downloads). A top-right **Lens** button with the Lens orb opens a right-side pane that is only for AI: Ask, agent runs, transcripts and approvals (the orb billows while working and shows a badge when an approval waits). [Plan](browser-audit-0.6.md#1-the-new-layout-functions-on-the-left-lens-on-the-right). |
| S12 | **Browser speed pass** | Lazy-load panels, replace the frame's 300–600 ms polling with WebView2 events (instant shortcuts), trim hidden tabs' memory and wake recent tabs instantly, pre-warm so opening feels instant, real sub-resource ad/tracker blocking, and release-build plus real-PC benchmarks with budgets (≤ 200 MB one tab, tab switch ≤ 16 ms). [Plan](browser-audit-0.6.md#2-speed-and-weight-audit). |
| S13 | **Search, bigger pieces** | Preview pane with file previews, browser tabs (Lens Browser, Chrome, Edge) in results without an extension, a much faster live-updating file index, automations from templates (snippets, keyword sites, scripts, layouts; shared with voice commands), then filter conditions (`size>10MB`, `modified:today`), screen search, near-zero idle CPU and six more languages. [Plan](search-0.6.md). |
| S14 | **Round out the holes** (gaps G4–G11, G13) | High contrast, Windows text size and a Narrator pass; Windows notifications via package identity; Settings › Troubleshoot with safe mode, Reset to defaults and Export logs; colour tokens (288 → under 100); idle CPU and 8-hour soak budgets; finish string extraction before adding languages; opt-in Report a problem; guide and site refresh. [Plan](gaps-0.6.md). |
| S15 | **"Open your Lens desktop?" at sign-in** (safe shell, phase 0) | With Start with Windows on, Windows starts normally; once the taskbar is up, a small Lens card asks "Open your Lens desktop?" (Open / Not now / Always / Don't ask). Only the card runs until you say yes; it never shows in a temporary profile, after a crash loop or in a dev build. Never touches Winlogon or sign-in. Phase 1 (a full Lens desktop session on top of Explorer) is the 0.7 headline. [Plan](shell-mode-future.md). |
| S16 | **Lens Office: docs, slides and sheets** | Built-in tabs in the browser hub: a fast doc editor, slides with Lens layouts and presenter view, and a real spreadsheet (formulas, XLSX/CSV, charts). Export to PDF/Lens PDF, Word/PowerPoint/Excel, Google Docs/Slides/Sheets, email; AI from your chosen provider as accept/reject suggestions. Light: lazy chunks with size budgets, permissive open-source pieces only (ProseMirror/Tiptap, mammoth, docx, PptxGenJS, IronCalc), PDF via WebView2. [Plan](office-0.6.md). |

## Could (only if the above is done)

- **"Next wallpaper" in the Top Bar** and the wallpaper folder picker dialog (left from #148).
- **Docs tidy (see gaps G13):** retire `SHELL_MODE.md` and `Restore-Windows-Shell.bat` wording now Shell Mode is gone; refresh `ROADMAP.md` / `NEXT_STEPS.md`, which still describe early-November waves.
- **Flyout phase 2:** draw-your-own grid, Fill the rest with other windows, Keep on top, Opacity.
- **Gestures phase 2:** pinch for volume, point to talk, thumbs up/down on approval cards.
- **Requested browser features:** password managers with Windows Hello, Peek for links from other apps, split view beyond two, curated extensions (needs a yes), keymap editor, page archive, define/translate ([list](browser-audit-0.6.md#3-requested-features-what-exists-and-what-to-add)).
- **More for Claude:** MCP tools for your chosen folders, PDFs, Shelf, Notes and Matrix messages; MCP resources and prompts; a one-click `Lens.mcpb` Claude Desktop extension.
- **Lens PDF phase 2:** fill this form for me (with approval), true redaction, compare versions.
- **Ideas backlog picks** from the daily research PR (#47): Lens MCP tools for Shelf / clipboard / pins behind approval, agent progress on the Dock.
- **Real screen recordings** for the site in place of UI-preview clips.

## Out of scope for 0.6.0

New browser packages (Peek, Split view, Boosts, Spaces, Routines), phone companion, plugin
marketplace, Microsoft Store listing, Linux/macOS.

## Suggested next step after 0.6: 0.7 "first strangers"

With install, multi-monitor and the new controls solid, 0.7 is the first release meant for people who didn't build
it: Microsoft Store and Scoop listings, an opt-in crash/problem report from the Tester Hub, a
10-PC real-hardware pass (Windows 10 22H2 and 11 24H2/25H2, 100–200 % scaling), and then one
headline feature: the **Lens desktop session** (shell-mode-future.md phase 1: Lens owns what you
see after sign-in while Explorer keeps running underneath), with Split view or desktop-wide
Spaces as the alternative.

## Order of work

1. M5 and M3 first (they make every other PR's CI trustworthy), then M10 (safety before new ways to act). M11 runs alongside every PR.
2. M4: merge #174, decide B-154 and merge #151, merge #148.
3. M2, M6 and S5 together (all need Campton's 3-monitor PC at 100 % and 175 %).
4. M12 and M13 together (same Appearance code), and M9 (search quick wins, independent of everything else, so it can run in parallel from day one).
5. M8 (small, builds on the existing MCP server), then M7 (needs one pinning run on Windows), then S6.
6. M14 starts with item 1 and grows with every feature PR (each new feature adds its privacy row and claims).
7. M1, then S1–S4, S11 + S12 with S10 (layout, speed and hub touch the same frame code, so do them together and before PDF lands as a tab), S8, S9, S16, S13 and S7.
