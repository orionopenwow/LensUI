# Lens Browser for 0.6: speed audit, requested features, and the new layout (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md). Goes with
[desktop-browser.md](desktop-browser.md) (the browser as the hub)._

Read from the code on `main` (`src/browser/*`, `src-tauri/src/browser/*`), docs/BENCHMARKS.md,
docs/BROWSER_AAA.md, docs/LENS_BROWSER.md and docs/research/BROWSER_DELTA.md. Nothing here was run
on a real PC; the numbers are the CI benchmark from 2026-11-27.

---

## 1. The new layout: functions on the left, Lens on the right

### Today

One sidebar on the left (spaces, tabs, folders, the Lens row) and **one shared side panel on the
right** that switches between eight things: Ask, Transcript, Downloads, History, Bookmarks, Notes,
Make it yours and Import (`Panel` in `BrowserSurface.tsx`). A single toolbar button shows and
hides it. So the AI competes with Downloads and History for the same space, and "where is X" has
no fixed answer.

### Proposed

```
┌───────────────┬──────────────────────────────────────────────┬───────────────┐
│ LEFT PANE     │  ‹ › ⟳  address bar              ⇣  ⋯   (◉ Lens)│ RIGHT PANE    │
│ (functions)   │                                               │ (AI only)     │
│ Spaces        │                                               │ Lens          │
│ Tabs          │                 the page                      │  Ask          │
│ ─ Lens ─      │                                               │  Agent runs   │
│ Apps          │                                               │  Transcript   │
│ PDFs          │                                               │  approval card│
│ Messages      │                                               │               │
│ Notes         │                                               │               │
│ Places        │                                               │               │
│ ─ Library ─   │                                               │               │
│ History       │                                               │               │
│ Bookmarks     │                                               │               │
│ Downloads     │                                               │               │
│ ⚙ Make it yours                                               │               │
└───────────────┴──────────────────────────────────────────────┴───────────────┘
```

- **Left pane = everything you do.** Spaces and tabs as now, then a **Lens** section (Apps, PDFs,
  Messages, Notes, Places: built-in tabs from the hub plan) and a **Library** section (History,
  Bookmarks, Downloads) that open as full built-in tabs or, with Alt-click, as a slide-over above
  the tab list. Make it yours and Import move to a gear at the bottom of the pane. The left pane
  can collapse to an icon rail (Ctrl+B) and auto-expand on hover, as Arc and Zen do.
- **Right pane = the AI, and only the AI.** Opened by a **top-right "Lens" button with the Lens
  circle (orb) as its icon**, the rightmost item in the toolbar.
  - Name: **Lens** on the button (short, the product's name, and what voice already answers to:
    "Lens, …"). Tooltip and screen-reader label: "Ask Lens (Ctrl+J)". Inside the pane the input
    says "Ask Lens about this page…".
  - The orb is the existing rainbow cloud: still at rest, softly billowing while Lens is thinking
    or an agent run is going, with a small count badge when an approval is waiting (that replaces
    today's separate approve pill).
  - The pane holds Ask (chat about the page, tab, selection or PDF), **Agent** runs (the timeline,
    steer/pause/take over), Transcript, and the approval card. It is resizable (280–560 px),
    remembers its width, and can **pin** (stays open across tabs) or follow the tab.
  - With AI switched off the Lens button is not shown at all (AI off means off, as today).
  - Ctrl+J toggles it, Esc returns focus to the page. In split view the pane answers about the
    focused side.
- The page gets the space in between; both panes push the page rather than covering it, so
  nothing is ever hidden under a panel.

### Build notes

- Split the `Panel` union into `LeftView` (library views) and `LensPane` (`ask | agent |
  transcript | null`), so the two sides open independently. The host's content rectangle
  (`browser_set_viewport`) already handles any inset, so the core needs no change.
- New `LensButton.tsx` (orb, states, badge) and `LensPane.tsx` (wraps the current `AiPanel`,
  `AgentPanel`, `TranscriptPanel`).
- Every place that does `setPanel("ask")` today (right-click, Ask-on-Find, Reader's Summarise,
  quick asks) opens the Lens pane instead; tests check each entry point.
- Parity scenes: both panes open, collapsed rail, AI off (no Lens button), approval badge, light
  and dark, narrow window (below 1000 px the left pane collapses to the rail first).

---

## 2. Speed and weight audit

### Where it stands (CI, debug build, no GPU)

| Measure | Now | Target (LENS_BROWSER.md) |
| ------- | --: | -----: |
| Cold open, frame painted | 1,689 ms | — |
| Cold open, first page complete | 2,278 ms | — |
| RAM, 1 live tab | 275 MB | ≤ 180 MB |
| RAM, 10 tabs (9 asleep) | 324 MB | ≤ 220 MB |
| Tab switch | 53 ms median | — |

### Findings and fixes, biggest win first

| # | Finding (from the code) | Fix | Expected win |
| - | ----------------------- | --- | ------------ |
| P1 | **Everything loads up front.** `BrowserSurface.tsx` imports all panels eagerly (Agent, Import, Customise, Bookmarks, Lists, Transcript, Setup, Pages). | `React.lazy` for every panel and page except the sidebar, tab strip and address bar; the panes in section 1 make this natural. | Faster first paint; smaller frame bundle. |
| P2 | **Polling instead of events.** The frame asks the core for nav state every 600 ms, the shield state every 1.5 s, and page events (right-click choices, shortcuts) every few hundred ms; the page agent queues shortcuts that the UI polls every 300 ms. | Push: the core emits `lens://browser/nav` on `NavigationStarting/Completed`, `SourceChanged`, `HistoryChanged`; `AcceleratorKeyPressed` for shortcuts; `ContextMenuRequested` for the Lens menu (all in the planned `browser-native` work). Keep one slow safety poll. | Shortcuts react at once instead of up to 300 ms late; idle CPU near zero; fewer frame re-renders. |
| P3 | **Hidden live tabs keep full memory, and a sleeping tab wakes with a full reload.** | `MemoryUsageTargetLevel = LOW` for hidden live tabs (trims their memory); a two-step sleep: recently hidden tabs are `TrySuspend`ed (no CPU, instant `Resume`), and only tabs idle for longer are closed as today (WebView2's own guidance). | Less RAM per hidden live tab; recently used tabs wake instantly instead of reloading. |
| P4 | **Cold open builds the WebView2 environment from scratch.** | Create the shared environment and the hidden `browser-ui` webview a few seconds after Lens starts (idle priority, skipped on battery saver), and keep the frame alive (hidden) after the window closes. | Opening the browser feels instant after the first time. |
| P5 | **Ad blocking only stops top-level navigations** (`filter.rs`), so heavy pages still load every tracker script. | Turn on WebView2 **strict tracking prevention** per space profile, then add a compiled sub-resource filter through `WebResourceRequested` with narrow URI filters (only third-party script/image/xhr), keeping the per-request check off the hot path. | Faster, lighter pages; the shield means what people think it means. |
| P6 | **No real-PC or release-build numbers.** | Run `browser-bench` on a release build, add a page-load bench on 3 heavy pages (news site, YouTube, a web app) and private-bytes memory, and record results on Campton's PC. | Honest targets; regressions caught per PR. |
| P7 | Tab switch is a round trip plus re-placing native webviews. | Keep the two most recent tabs placed and toggle visibility instead of moving bounds; measure in release. | Tab switch under one frame (≤ 16 ms) for recent tabs. |
| P8 | `BrowserSurface.tsx` is 1,258 lines with many `useState`s at the top, so any change re-renders the whole frame. | Split into `Toolbar`, `LeftPane`, `LensPane`, `Content`, with the nav/tab model in one store and selectors. | Smoother typing in the address bar and smoother panel motion. |

Budgets for 0.6 (release build, real PC): cold open ≤ 600 ms after warm-up, first open ≤ 1.2 s,
≤ 200 MB with one tab, ≤ 240 MB with ten (nine asleep), tab switch ≤ 16 ms for recent tabs, idle
CPU ≈ 0 with no media playing.

---

## 3. Requested features: what exists and what to add

Requests come from the research in BROWSER_DELTA.md (Arc/Zen migrants, Firefox top-voted ideas,
AI-browser reviews) and from Campton's 0.6 asks.

### Already there (keep, polish, make visible)

Spaces and vertical tabs, pinned tiles, split view (two tabs), Glance link previews (Alt+click),
Tidy and auto-archive, space lock with Windows Hello, reader view, Ask-on-Find, real favicons,
tab sleep with savings, session restore, import from other browsers, YouTube transcripts,
picture-in-picture, the agent with steer/pause/take over and approval cards, default-browser
registration, media mini-player in the sidebar. Many people won't find these, so the new left pane
and the Lens pane should surface them (for example "Split with…" and "Peek" on tab right-click).

### Gaps worth closing in 0.6

| Request | Why people ask | Plan |
| ------- | -------------- | ---- |
| **Password manager that unlocks with Windows Hello** | Top Arc-migrant ask; WebView2 has autofill off by default | Phase 1: support the big managers' web vaults and passkeys (WebAuthn works in WebView2) plus Bitwarden's desktop app; turn on WebView2's built-in password autosave per profile behind a Hello unlock. A full Lens vault is not in scope. |
| **Extensions** | Ad blockers, dark mode, password managers | WebView2 loads unpacked content-script extensions per profile but shows no toolbar or popups. Offer a short **curated list** (uBlock Origin Lite, Dark Reader, Bitwarden) with Lens drawing their toolbar button. Needs a product yes. |
| **Peek (links from other apps open small)** | Arc's Little Arc keeps people on Arc | Links from other apps open in a small floating Lens window: read, close, or promote to a tab with one key. Builds on Glance and default-browser registration. |
| **Split view: more than two, and saved pairs** | Zen/Vivaldi users rely on it | Stacked and 2×2, saved pairs, and snapping the browser window with the size flyout. |
| **Ask this PDF / annotate** | Chrome added PDF markup this year | Covered by Lens PDF (desktop-browser.md) as a built-in tab. |
| **Download progress in bytes, Ask where to save** | Basic expectation | `ICoreWebView2DownloadOperation` (part of the native work in P2). |
| **Customisable shortcuts** | Firefox's #2 idea | A keymap page shared with Lens's global shortcuts, with clash checks. |
| **Page archive to Shelf** | Link rot | Save a page as MHTML into the Shelf with its source and date. |
| **Double-click to define / translate** | Firefox top idea | Bubble with an offline dictionary and the local model for translation. |
| **Site Boosts (Lens theme on any site)** | Arc Boosts | 0.7: needs CSS injection per site, reversible. |

### Order for 0.6

1. The layout (section 1) and P1, P2 together, since they touch the same frame code.
2. P3–P5 (the `browser-native` COM work), then P6 to measure.
3. Password managers and Peek, then curated extensions if approved.
4. Split view extras, keymap, archive, define/translate as time allows; Boosts in 0.7.

## Tests

- Layout: both panes open independently; every old "ask" entry opens the Lens pane; AI off hides
  the Lens button; the rail collapse below 1000 px; keyboard (Ctrl+J, Ctrl+B, Esc).
- Speed: `browser-bench` gains release-build, page-load and private-bytes runs; the bench fails
  a PR that regresses a median by more than 15 % over three runs.
- Native: unit tests for the event-to-state mapping (nav, downloads), and the existing permission
  rules; a robust scenario that sends Ctrl+L while the page has focus and expects focus in the
  address bar within one frame.
