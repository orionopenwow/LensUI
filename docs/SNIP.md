# Lens Snip

Capture anything on screen, then do more with it **before** it's saved: mark it up, hide private
details (suggested by local OCR), copy its text, translate it in place, frame it — and with one key
copy, save, pin, put it on the Shelf, paste it to Claude, ask about it, share it, or hand it to an
app. Research and the feature ranking are in [SNIP_RESEARCH.md](SNIP_RESEARCH.md).

Everything is **off until you turn it on** (Settings › Lens Snip), local, and reversible.

## What's in it

| Area | What it does |
|---|---|
| Capture | Works like Windows Snipping Tool: the screen freezes and dims at once, a toolbar at the top of the display under the pointer picks **Rectangle**, **Window**, **Full screen** (click a screen, Enter for all) or **Freeform**, plus Lens's **Scrolling** and **Record**. Esc, a right-click or ✕ cancels. The snip goes straight to the clipboard and opens in the editor. Also: last region, 3/5/10 s delay, optional pointer, Tab or 1–6 to switch modes. See [the overlay](#the-selection-overlay-native). |
| Studio (before save) | Arrow, box, highlight, text, numbered steps (renumber on delete), pixelate, blur, spotlight, pen, crop; 7 colours, 4 widths; undo/redo (100 steps); select + Delete. |
| Hide sensitive details | Windows OCR on this PC → suggestions for emails, phone numbers, card numbers (Luhn), API keys/tokens (known prefixes, `key=value`, `Bearer x`, high-entropy strings), IPv4/IPv6, links with secrets. Each one ticks on/off; **Hide all** takes the likely ones. Hidden areas are burned into the exported pixels, and the words under them become `•••` in every text Lens copies or sends. |
| Live text | The **Select text** tool (L): the words OCR found are selectable on the image. Drag across words, double-click a line, Shift+click to extend, or use the arrow keys (Shift extends, Home/End, Ctrl+A). A small bar follows the selection: **Copy** (Ctrl+C or Enter), **Highlight** and **Hide**, each snapped to the words and one undo step. Links, email addresses, phone numbers and sign-in codes found in the snip are listed as one-press copies. Words under a hidden area copy as `•••` and never produce a chip. |
| Text | Only the text the exported image still shows: words cropped away or outside a freeform outline are left out of every copy and hand-off. OCR text panel, **Copy text** (2), translate in place (8) through Lens Intelligence — local model by default; cloud only through the AI privacy setting, with a "Needs your OK" card. |
| Frame | Off · Soft · Vivid · Mono · Theme (gradient from the active theme), padding, rounded corners, shadow. |
| Actions bar | `1` Copy · `2` Copy text · `3` Save · `4` Pin · `5` Shelf · `6` Paste to Claude · `7` Ask · `8` Translate · `9` Share · `0` Send to…, plus Ctrl+C / Ctrl+Shift+C / Ctrl+S, arrows + Enter, Esc. **Recent** chips for the targets you used last. A drag handle drops the PNG into any app. |
| Paste to Claude | **Claude Desktop**: image on the clipboard, Claude brought forward — you press Ctrl+V; Lens sends nothing. **Lens Command**: opens Command with the snip attached (image path + OCR text); Command's AI privacy rules decide where it's answered. |
| Share / Send to… | Windows share sheet (Nearby Share, Phone Link, Mail, any share target) over the Lens window; "Send to…" copies the image and brings an app forward (or starts it). **Lens never sends a message** — you press Send. |
| Magic | The Magic snip moves for what's in the picture, read from its own text on this PC: text → Copy text, Summarise, Translate, Explain; code → Copy code, Explain, Check for bugs; links → Open, Copy; tables → Copy as CSV, Summarise. Ask moves go to Lens Magic with the snip (only when a model is on). `src/snip/studioMagic.ts`. |
| Pins | Always-on-top windows: drag to move, Ctrl+wheel zoom, Ctrl+0 reset, opacity, click-through (turn off from the card: "Make pins clickable"), copy, Esc / double-click to close. Up to 12. |
| Recording | Region recording through ffmpeg `gdigrab` (the ffmpeg Lens already uses for transcription) to MP4 or GIF; mic off by default; border and control bar excluded from capture (`WDA_EXCLUDEFROMCAPTURE`) so they never appear in the video; the hotkey stops; trim after stopping (stream copy, new file). |
| Scrolling capture | Experimental: wheel messages posted only to the chosen window (pointer never moves), frames stitched by row matching that ignores sticky headers/footers and the scrollbar; stops at the end, 40 steps or 20 000 px. |
| History | Local library of every snip you copy, save, pin, share or send: OCR-searchable, `#tags`, keep (pin) to protect from retention, reopen in the studio. Index and images sealed with DPAPI under `%APPDATA%\LensUI\snip\history`. Never synced. Retention by days, count and size. |
| Print Screen | Optional. Sets `HKCU\Control Panel\Keyboard\PrintScreenKeyForSnippingEnabled` to 0 and registers Print Screen; the original value — including "didn't exist" — is backed up once and restored exactly when you turn it off, turn Snip off, or close Lens. A machine policy can still keep the key; Lens says so and your own shortcut keeps working. |

## The selection overlay (native)

Since 0.6 the selection is not a web page. Snip used to open a transparent, top-most WebView over
the screen; on Campton's multi-display, mixed-DPI PC that froze Lens's main thread, every Lens
window stopped answering and Windows dropped Lens's mouse hook, so the whole desktop seized (B-151).
Now it works the way Snipping Tool does:

1. **Freeze.** One `BitBlt` of the virtual desktop (no `CAPTUREBLT`), on a worker thread.
2. **Overlay.** `snip/overlay_win.rs` opens one plain Win32 popup per display at its exact physical
   rect, on its own thread with its own message loop, per-monitor-DPI aware, ignoring
   `WM_DPICHANGED`. It draws the frozen frame dimmed (GDI), the selection bright with a white
   outline and a size label, and the toolbar. No WebView, no Tauri, no main-thread calls, nothing
   sent to other apps.
3. **Pick.** All the logic is pure (`snip/overlay.rs`, unit tested): Rectangle (drag), Window
   (click; cut from the frozen frame so a hung app can't hang the snip), Full screen (click a
   screen, Enter for all), Freeform (lasso; outside becomes transparent white), Scrolling, Record.
4. **Deliver.** The snip goes on the clipboard (CF_DIB + PNG), then the editor opens as an ordinary
   window sized to the snip on its display (`geom::studio_placement`). Lens's main thread is only
   used after the overlay is gone.

Ways out, always: Esc (from the window and polled with `GetAsyncKeyState`, so it works without
focus), right-click, ✕, closing the window, 3 idle minutes, 15 minutes at most. A panic cancels the
snip. If the overlay can't open at all, Windows' own Snipping Tool (`ms-screenclip:`) opens instead.
`overlay_win.rs`'s test opens the real overlay over two made-up displays (100 % and 150 %) on CI
and drives it with window messages, failing if it ever stops answering.

On a real Windows desktop, `tests/e2e/snip.mjs` (CI, End-to-end on Windows) checks every promise
above with the real cursor, keyboard and clipboard: the shortcut and a click open the overlay at
once, each mode snips exactly what it should, the toolbar, ✕, right-click and Esc (also without
focus) work, the editor opens with markup, blur, undo, Magic and copy, the shortcut pressed five
times opens one overlay, and twenty snips in a row stay fast. A freeze detector runs through every
check: every 100 ms Lens's Dock and Top Bar (its main thread) and each overlay window must answer
`WM_NULL` (1 s and 250 ms budgets) and the sampler must never be starved (400 ms). The job prints
a truth score; anything under 100 % fails.

**Full-screen games.** When a full-screen app is in front (Windows reports a Direct3D full-screen
app, or a borderless window covers its whole display), Snip puts up no overlay and opens no
editor: both would pull the game out of focus (AGENTS.md: no overlays over full-screen games).
It snips that display straight to the clipboard and says so beside the Dock. If Windows hands back
a black picture (games it won't let other apps read), nothing is copied and the note says why.
The E2E checks this with a borderless stand-in window, and checks that the game keeps the
foreground. The editor must also have the keyboard when it opens: the E2E presses a real Esc.

## Live text: where it comes from

Rewrite-light of an idea several tools share, built from their public behaviour and docs only (no
code copied): Live Text in macOS, **Text actions** in the Windows Snipping Tool, and PowerToys
Text Extractor (MIT, [microsoft/PowerToys](https://github.com/microsoft/PowerToys)). Lens goes
further in two places: a selection can be highlighted or hidden exactly, and it follows the
studio's rules (hidden words stay hidden, cropped words are gone). Model: `src/snip/liveText.ts`;
UI: `src/snip/LiveTextLayer.tsx`. Windows OCR runs on this PC; nothing is sent.

## What Lens Snip won't do

- Upload anything, make links, or send messages on its own.
- Capture in the background or on a timer you didn't start.
- Work around windows that protect themselves from capture (`SetWindowDisplayAffinity`) — they come out black or missing, as Windows intends.
- Keep an unredacted copy of a snip you redacted (history stores what you exported).

## Files

| Path | What |
|---|---|
| `src-tauri/src/snip/geom.rs` | Region maths in physical virtual-desktop pixels, mixed-DPI safe (property tests). |
| `src-tauri/src/snip/redact.rs` | Auto-redact detectors (table tests incl. false-positive guards). |
| `src-tauri/src/snip/stitch.rs` | Scrolling-capture stitching (synthetic page tests). |
| `src-tauri/src/snip/template.rs` | File names, Windows-safe, never overwriting. |
| `src-tauri/src/snip/{config,recent,printscreen,record,history,image,service}.rs` | Settings, Recent targets, Print Screen plan, ffmpeg args, library, PNG/DIB, state + storage. |
| `src-tauri/src/snip/{win,ocr,share}.rs` | Windows: capture, windows, UI Automation, clipboard, registry; Windows OCR; share sheet. |
| `src-tauri/src/commands/snip.rs` | 32 commands, hotkeys, recording, pins, scrolling capture. |
| `src/snip/{liveText.ts,LiveTextLayer.tsx,keys.ts,historyModel.ts,StudioPopover.tsx,studioShapes.tsx}` | Live text model and layer, studio key routing, history ordering and Undo, the hand-off cards and shape helpers split out of `Studio.tsx`. |
| `src-tauri/src/snip/{overlay,overlay_win}.rs` | The native selection overlay: pure logic (modes, toolbar, drag, lasso) and the Win32 windows. |
| `src/snip/*` | Editor window (`Overlay` hosts `Studio`; the old WebView `Select` stays for screenshots), `studioMagic` (Magic chips), `Pin`, `Record`, `HistoryView`, pure models (`geom`, `annotations`, `actions`), `render` (burn-in), `api`. |
| `src/components/SnipCard.tsx` | Settings card. |
| `tools/parity/snip/*` | Screenshot gallery (15 scenes × 2 themes) — runs in CI. |

## Shared-file edits made in this PR (kept minimal)

| File | Change | Why |
|---|---|---|
| `src-tauri/Cargo.toml` | `windows` features: `ApplicationModel_DataTransfer`, `Globalization`, `Graphics_Imaging`, `Media_Ocr`, `Storage`, `Win32_Storage_Xps`, `Win32_System_DataExchange`, `Win32_System_SystemInformation` | Share sheet, OCR, PrintWindow, clipboard, local time. No new crates. |
| `src-tauri/src/lib.rs` | `mod snip;` + 32 `commands::snip::*` entries | Registration. |
| `src-tauri/src/commands/mod.rs` | `pub(crate) mod snip;` | Registration. |
| `src-tauri/src/app/integration.rs` | `commands::snip::init(&handle)` in `setup`; `commands::snip::shutdown()` in `shutdown` | Hotkey at startup; Print Screen handed back and recording stopped on exit. |
| `src-tauri/capabilities/default.json` | windows `"snip"`, `"snip-*"` | The overlay, pins and recording frame call commands. |
| `src/main.tsx` | `snip` surface | Route for the Snip windows. |
| `src/types/generated.ts` | regenerated | IPC types. |
| `.github/workflows/build.yml` | "Render Lens Snip scenes" step + artifact path | Gallery in CI. |
| `.gitignore` | `tools/parity/snip/{out,shots}/` | Build output. |

## Snippets for other packages (not applied here)

1. **Control Center** — `src/surfaces/ControlCenterSurface.tsx`, Theme & Look… or a "Capture" section next to `<ClipboardCard />`:
   ```tsx
   import { SnipCard } from "../components/SnipCard";
   // …
   <SnipCard />
   ```
2. **Dock** — a Snip button in the Dock menu / system area and a right-click menu on it:
   ```ts
   import { snipStart } from "../snip/api";
   // click: snipStart()            right-click items: snipStart("window"), snipStart("all"), snipStart("last")
   // "Record a region…": snipStart("record")   "Snip history": open Control Center › Lens Snip
   ```
3. **Lens Command** — `/snip` built-in (in `src/command/parse.ts` builtins) running `snipStart()`; and render the
   `attach` field that `snip_to_claude` sends with `lens://command/open`, in the open listener of
   `CommandSurface.tsx`:
   ```ts
   const a = (e.payload as any)?.attach;
   if (a?.kind === "snip") {
     addChip({ ...textChip("file", a.title, a.ocrText ?? ""), detail: `${a.width}×${a.height} snip`, key: `snip-${a.path}` });
     // When ai-core gains image inputs, pass `a.path` as an image attachment; until then the OCR text goes as context.
   }
   ```
4. **Voice** (feature/voice, `ai/intent.rs`): intents `snip_region`, `snip_window` ("Lens, snip this window" → `snip_start("window")` then commit the foreground window), `snip_screen`, `snip_record`, `snip_stop` (→ `snip_record_stop`). Risk: low (they only open the overlay).
5. **Right-click catalogue** (feature/rightclick-context, `src/context/actions.ts`): `{ id: "snip-window", label: "Snip this window", contexts: ["window", "app"], run: () => snipStart("window") }`, `{ id: "snip-region", label: "Snip a region", contexts: ["desktop"] }`, `{ id: "record-region", label: "Record a region", contexts: ["desktop"] }`. Explorer verb on images: "Open in Lens Snip studio" → a small `snip_open_file(path)` command (decode PNG/JPEG → `put_snip` → `open_studio`), not built here.
6. **Lens Mini** tile: `{ id: "snip", label: "Snip", icon: "Camera", run: () => snipStart() }`.
7. **Guide** anchors (`data-guide-id`): `snip-card` (on the card), plus lesson "Snip anything" steps: press the shortcut → pick Window → hide a suggestion → press `4` to pin. Completion check: `snip_history().length > 0`.
8. **Claude control** (feature/claude-control): register `snip_start` (low), `snip_record_start` (confirm), `snip_history` (read). Never expose `snip_open_in` / `snip_share` to agents — they hand content to other apps.
9. **Backup / uninstall** — `win_uninstall.rs` "Remove all Lens changes": call `crate::commands::snip::shutdown()` (restores Print Screen). `win_backup.rs`: include `%APPDATA%\LensUI\snip\settings.json` (not `history/`, which is DPAPI-sealed to this user and PC).
10. **Approval card** (feature/claude-control `src/approval/*`): the studio's "Paste to Claude" and "Translate" cards follow the same pattern; swap `PopoverCard` for the shared component when it lands.

## Needs real hardware

- The native overlay on mixed-DPI multi-monitor setups (one window per display, physical pixels), drags across displays, negative coordinates, HDR displays (BitBlt returns SDR).
- `PrintWindow(PW_RENDERFULLCONTENT)` on Chromium, UWP and DirectX apps; fallback to on-screen pixels.
- UI Automation element snapping latency (150 ms budget) on heavy apps.
- Live text: OCR word boxes line up with the words at 100 %, 150 % and 200 % scale; drag-select across two columns; highlight and hide land on the words.
- Windows OCR language packs and accuracy on small text; auto-redact false positives in real screenshots.
- Clipboard image paste into Office, Discord, Slack, Claude Desktop (CF_DIB + PNG).
- Share sheet from the overlay window (desktop-app `IDataTransferManagerInterop`), targets that only accept files.
- Print Screen takeover with and without the "Make Print Screen key yieldable" policy.
- ffmpeg `gdigrab` recording at 60 fps, mic devices, `WDA_EXCLUDEFROMCAPTURE` keeping the border out of the video (Windows 10 2004+).
- Scrolling capture in browsers, Office and chat apps (smooth scrolling, lazy-loaded content).
- Pin click-through and dragging; WebView2 drag-out of the PNG (`DownloadURL`) into Explorer/Discord.
