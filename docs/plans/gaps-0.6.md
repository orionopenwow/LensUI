# Rounding out Lens for 0.6: the gaps (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md)._

The other plans add features. This one looks for holes: things a stranger will hit that no plan
covers yet. It is checked against the 1.0 bar in docs/brain/SCOPE.md §6, docs/brain/BUGS.md,
docs/BUG_REPORT.md and the code on `main` (counts measured on 2026-11-29).

## Where Lens stands against the 1.0 bar

| SCOPE §6 line | Today | 0.6 target |
| ------------- | ----- | ---------- |
| 1. Every agent action passes one gate | The safety gate (`agentsafe`) is called from the AI runner, Lens Control, MCP and the browser, but **not from voice, Snip, Magic or the bridge**. | All entry points, before voice commands, gestures and automations add new ways to act. |
| 2. Remove all is complete and tested | Strong: a registry of every OS change with an undo (`changes.rs`), incl. native-messaging hosts, `lens://`, Explorer verbs, Spicetify. No CI job yet that applies everything and diffs. | The CI apply-everything-then-Remove-all diff job. |
| 3. No DLL injection by default | Done (`injected_hook: false`). | Keep. |
| 4. One of each (approval card, clipboard, settings writer…) | Lens Browser still has its own `ApprovalCard.tsx`. | One shared approval card everywhere. |
| 5. Performance budgets | Theme-switch rig and soak exist; idle CPU and an 8-hour soak are not tracked. | Idle CPU < 1 % measured; nightly 8-hour soak with no listener leaks. |
| 6. Accessibility | axe allowlist is empty; switches and menus named (B-16). No high-contrast support. No Narrator pass on a real PC. | High contrast and a real screen-reader pass. |
| 7. Design tokens only | **288** hard-coded hex colours in TSX outside theme packs (was 421). | Under 100, and none in shared `src/ui`. |
| 8. Errors are visible | **394** silent `.catch(() => {})`-style handlers (was 425), plus 103 `catch(quiet)`. | Zero on user-started actions; the rest reviewed. |
| 9. Signed release, checksums, updater, crash reports | Unsigned; download checksums still placeholders; crash capture is local only. | Covered by M1 and M7, plus opt-in crash reports below. |
| 10. Docs match the product | FEATURES.md has no "not wired" rows. User guide and site predate 0.5. | Guide and site refreshed for 0.5 and 0.6. |

## The gaps, by area

### G1. Safety gate everywhere (Must)

Voice, Snip (OCR text sent to AI), Magic actions and the bridge (`lens://`, Explorer verb, scripts)
go straight to their actions. 0.6 adds more ways to act (voice commands, gestures, automations,
Claude with more tools), so the gate has to come first: `control_preview → agentsafe check →
shared approval → apply → audit` for every one of them, and an E2E test with an injected page and
an injected OCR snip proving a hidden instruction is caught. Swap Lens Browser's local approval
card for `src/approval` at the same time.

### G2. Errors you can see (Must, user actions only)

394 silent catches remain. Pass 1 (0.6): every handler on a click, key, voice or gesture path
shows a toast or an inline state with what failed and a next step, using the one toast bus (the
Dock already does this through `dock/act.ts`). A lint rule fails CI on a new silent catch in UI
code. Background polls may stay quiet but must log.

### G3. Multi-monitor that just works (Must, with M2)

- **Live, not after a restart:** per-monitor Top Bars are off by default and apply after restart.
  Make them live, and react to monitors being plugged in, unplugged, rearranged or changing DPI
  (laptop docking) without restarting Lens.
- **Dock choice:** one Dock on the main monitor (today), one per monitor, or a Dock that follows
  the pointer's monitor.
- **Windows' own taskbar on other monitors** stays hidden while Lens runs and comes back on exit.
- **Pop-ups open where you are:** setup, Lens Browser, Command and toasts open on the monitor with
  the pointer (or the focused window), never off-screen after a monitor is removed.
- Tested on Campton's three monitors (100 %, 175 %, a negative-coordinate layout) and by unplugging
  one while Lens runs.

### G4. Accessibility (Should)

- **High contrast / forced colours:** respect Windows contrast themes on every surface (CSS
  `forced-colors`, system colours for borders and focus), which also depends on G7.
- **Windows text size:** honour Settings › Accessibility › Text size across Lens surfaces.
- **A real Narrator pass** on a PC for setup, Dock, Top Bar, Settings, Command and Lens Browser,
  with fixes. Extend the axe run to the new surfaces (full-screen setup, size flyout, Lens pane,
  PDF, Places).
- **Keyboard everywhere:** every new 0.6 surface works without a mouse (each plan lists its keys).

### G5. Notification centre that reads Windows toasts (Should)

Reading other apps' notifications needs **package identity**, so on an unpacked install the
notification centre can only show Lens's own. Fix: register a small **sparse package** at install
(gives an unpackaged app identity without becoming a Store app). It needs Authenticode signing, which moved to 0.7, so this lands in 0.7.
Until then, the pane says plainly why it is limited. Also: sync Do Not Disturb with Windows Focus,
group by app, and act on a toast (open, dismiss, reply where Windows supports it).

### G6. Troubleshoot, reset and repair in the app (Should)

- **Settings › Troubleshoot:** health checks (the checks `Check-Windows-Sign-In.bat` does, plus
  Lens's own: config readable, WebView2 version, hooks running, updater state), **Export logs**,
  **Start in safe mode** (Lens with only Dock and Top Bar, no hooks, no plug-ins), and **Repair**
  (re-run first-start fixes).
- **Reset Lens to defaults:** keep my data (themes, pins, notes, voice commands) or start clean,
  with a backup first and Undo. It doesn't exist today; Remove all is the only big hammer.
- **Remove all, proven:** the CI job from SCOPE line 2 (apply every OS-changing feature on a clean
  runner, Remove all, diff registry and files).
- Check the uninstaller runs Remove all for the current user and leaves nothing in HKCU.

### G7. Design tokens (Should)

Bring hard-coded colours from 288 to under 100, starting with shared components and anything a
high-contrast theme would break. The token ratchet test (like the inline-style ratchet) stops new
ones.

### G8. Performance you can trust (Should)

Measure idle CPU for all Lens processes (target under 1 % with nothing happening), add a nightly
8-hour soak (listener and memory leaks), measure Lens's own cold start, and publish the numbers in
docs/BENCHMARKS.md the way the browser ones are. Browser-specific work is in browser-audit-0.6.md.

### G9. Translations: finish the groundwork first (Should)

Only about 134 strings are extracted (`src/i18n/locales/*.ts`); most of the UI is still English
text in components. Extract the strings for setup, Dock, Top Bar, Settings, Command and Lens
Browser first, then add languages (the search plan's six). Otherwise new languages only translate
a fraction of Lens.

### G10. Crash reports and feedback (Should)

Crash capture is local. Add an opt-in **Report a problem** that bundles the last crash, logs and
system info (scrubbed like backups are, no keys or tokens), shows exactly what will be shared,
and opens a pre-filled GitHub issue. No Lens server. The Tester Hub uses the same bundle.

### G11. Moving to a new PC (Could)

One **Export my Lens** file with settings, themes, Dock pins, voice commands, automations,
Places pins and Lens Apps list, and an Import in setup ("Coming from another PC?"). Check how much
the existing backup (`win_backup.rs`) already covers and extend it.

### G12. Security hygiene (Must, folded into M5)

`cargo audit` and `bun audit` in CI, Dependabot for both, secret scanning on, and a minimum
WebView2 runtime version check at start with a clear message.

### G13. Docs for 0.6 (Should)

Refresh the user guide (`docs/guide-for-users/`) and the site for everything in 0.5 and 0.6
(setup, Lens Browser hub, PDF, voice, gestures, size flyout, search), replace UI-preview clips with
real recordings, and retire the stale ROADMAP.md / NEXT_STEPS.md in favour of this plan folder.

## Order

G1 and G12 first (safety and supply chain before new ways to act), G3 with M2, G2 alongside every
feature PR (new code must not add silent catches), then G6, G4, G5 (after signing), G8, G7, G9,
G10, G13 at the end of the cycle.
