# A safe "Lens desktop" instead of Shell Mode (research and plan)

_Draft, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md). Plan only: no code here touches
the Windows shell or sign-in._

## Why this exists

The old Shell Mode wrote the per-user `Winlogon\Shell` value so Windows started Lens instead of
Explorer at sign-in. It was removed in PR #160 after Campton's sign-in failed ("The User Profile
Service failed the sign-in", a temporary profile, a `.bak` ProfileList entry). The root cause was
never proven, but anything on the sign-in path is now off limits (see `Check-Windows-Sign-In.bat`
and docs/SHELL_MODE.md).

Campton still wants Lens to *feel* like your desktop from the moment you sign in. This plan gets
that feeling without ever being the shell.

## What the research says

- **Being the shell means owning sign-in.** Windows runs the `Shell` value (machine-wide under
  HKLM, or per-user under HKCU) through Userinit right after the profile loads. If that program
  hangs, exits or is missing, the result is a black screen after sign-in; Microsoft's own recovery
  steps are to reset the graphics driver, check that `Winlogon\Shell` is `explorer.exe`, then do a
  clean boot ([Microsoft: black screen after sign-in](https://learn.microsoft.com/en-us/troubleshoot/windows-client/shell-experience/scenario-guide-black-screen-after-sign-in)).
  An ordinary user can't do those steps from a black screen.
- **Microsoft's supported way to replace the shell is Shell Launcher**, and it is for kiosks: it
  needs Enterprise, Education or IoT Enterprise, is configured by an administrator per user or
  group, and restarts the shell if it exits ([Shell Launcher](https://learn.microsoft.com/windows/configuration/shell-launcher)).
  It is not available on Home or Pro, where most Lens users are.
- **Custom shells cause hard-to-recover problems** around sign-in, lock, sleep/resume and shutdown
  even on the supported path ([custom logon troubleshooting](https://learn.microsoft.com/en-us/windows/iot/iot-enterprise/customize/troubleshooting-custom-logon)).
- **Explorer does more than draw the taskbar**: tray icons, notifications and Action Center, the
  Start menu, file dialogs' shell services, desktop icons and the wallpaper. A replacement shell
  has to recreate all of it or lose it (docs/SHELL_MODE.md's own table).
- **The popular customisers run on top of Explorer.** Start menu and taskbar replacements and dock
  apps hide or restyle Explorer's taskbar and draw their own, rather than replacing the shell
  ([TechSpot on taskbar customisation](https://www.techspot.com/article/3187-windows-taskbar-customization/),
  [alternative shells roundup](https://windowsforum.com/threads/best-windows-11-alternative-shells-seelen-ui-cairo-desktop-start11.399866/)).
  True shell replacements such as Cairo Desktop exist ([Cairo](https://www.github.com/dremin/cairoshell),
  [list of Windows shell replacements](https://Www.wikipedia.org/wiki/Windows_shell_replacement)),
  but they remain niche for exactly the reasons above. (How each one handles recovery was not
  verified here.)

**Conclusion:** the value people want (Lens is what I see and use after signing in) is reachable
as an overlay on a running Explorer. Replacing Explorer adds risk on the one path a user can't
fix themselves, for features (tray, notifications, Start) Lens would then have to rebuild.

## The rules (never broken, in every phase)

1. **Never write** `Winlogon` (Shell, Userinit), `ProfileList`, any HKLM key, or files in the
   profile root. Never start before Explorer. The one existing exception stays as it is: the
   cleanup in `win_shell.rs` / `app/signin_gate.rs` that removes a leftover Lens value from the old
   Shell Mode.
2. **Only per-user, documented autostart**: the existing `HKCU\...\CurrentVersion\Run` value
   `LensUI` (already registered in `changes.rs` with an undo), or the Startup folder. Nothing else.
3. **Explorer always runs underneath.** Every Lens takeover (taskbar, desktop icons, keys) is
   reversible in one step, and quitting or crashing Lens gives Windows back as it was.
4. **Lens waits for Windows, not the other way round.** It starts only after the taskbar
   (`Shell_TrayWnd`) exists and sign-in has settled, so it never competes with profile loading.
5. **Doubt means don't.** If Lens detects a temporary profile, a recent crash loop, a dev build,
   Windows Safe Mode or low disk, it does not open the Lens desktop; it shows (at most) one
   explanation and a link to `Check-Windows-Sign-In`.
6. **Proven in CI:** a static check fails the build if Rust code names `Winlogon`, `ProfileList`
   or `Userinit` outside an allow list (today `win_shell.rs`, `app/signin_gate.rs`, `changes.rs`:
   the leftover cleanup); the Remove-all diff job (gaps-0.6.md G6) confirms
   only listed keys change.

## Phases

### Phase 0 (0.6): "Open your Lens desktop?"

What the person sees after signing in, with Start with Windows on:

- Windows starts normally with Explorer. A few seconds after the taskbar appears, a **small Lens
  card** fades in near the middle of the screen (Lens's look, the orb, keyboard-ready):
  **"Open your Lens desktop?"** with **Open** (Enter), **Not now** (Esc), and a quiet
  **Always open without asking** / **Don't ask at startup** choice under it.
- Nothing else of Lens is running yet: the card is a tiny window in a light process mode. **Open**
  starts the Dock, Top Bar and the rest, exactly as launching Lens does today. **Not now** exits
  and Lens is a click away in the Start menu.
- If the person ignores it, it fades after 20 seconds and does nothing (Explorer as usual).
- **Always open** skips the card next time (and still respects rule 5). **Don't ask** removes the
  autostart value.
- First run after an update or a crash: the card says so ("Lens was updated" / "Lens closed
  unexpectedly last time · Open in safe mode?").

How it's built:
- `lens-ui.exe --startup-prompt` from the existing Run value. The flag runs only the prompt
  window: no hooks, no taskbar changes, no other surfaces, so a fault there can't affect
  anything.
- Waits for `Shell_TrayWnd` and a short idle settle (with a cap), checks rule 5, then shows.
- Settings › Startup: Ask me / Open automatically / Don't start, replacing the current single
  switch; setup's Extras slide offers the same three.
- Tests: the decision function (each rule-5 condition, each choice, timeout) is pure and
  unit-tested; E2E starts with `--startup-prompt` and checks no hook or taskbar change happens
  before Open.

### Phase 1 (0.7): a full Lens desktop session, still on Explorer

"Open" can go further when the person wants it: a **Lens desktop session** where Lens owns what
you see, while Explorer still runs underneath for tray icons, notifications, file dialogs and
recovery.

- The Windows taskbar is hidden (existing, reversible), desktop icons are tucked into the Lens
  desktop folder view, the Dock, Top Bar, widgets and Backdrop Lab wallpaper come up together with
  a short entrance, and the Win key opens Lens search (existing, opt-in).
- **Leave Lens desktop** (Top Bar menu, tray, a hotkey such as Ctrl+Win+Esc, or Command) restores
  Windows' own taskbar and icons instantly; so does Lens closing or crashing.
- An **emergency combo** handled by Windows' own hotkey registration (not a hook) always restores
  the taskbar, even if Lens's pages are frozen.
- Per-session, not permanent: next sign-in asks again (or opens, if chosen), so a bad state never
  carries over.

### Phase 2 (0.7–0.8): deeper, still in-session

Optional pieces that make the session feel complete, each off by default, each with a kill switch
in `failsafe/features.rs` and a row in `changes.rs`:
- Lens hosts tray icons in the Top Bar (exists, opt-in) and reads Windows notifications once Lens
  has package identity (gaps-0.6.md G5).
- Alt+Tab and Win+Tab views (Overview exists).
- Start-menu replacement on the Win key (exists as an option).
- A "Lens session" account picture and lock-screen-safe behaviour (nothing runs over the lock
  screen; Lens hides on Win+L and returns on unlock).

### Phase 3 (research only; not planned)

If true shell replacement is ever reconsidered, the only acceptable shapes are:
- **A separate Windows account** dedicated to Lens ("Lens desktop" account), so the person's
  main account is never touched and signing in to their normal account always gives Explorer;
- or **Shell Launcher** on Enterprise/Education editions, configured by an administrator;
- tested in a VM for weeks, with a recovery path that works from the sign-in screen.

Never the per-user `Winlogon\Shell` on someone's everyday account again. This phase needs
Campton's explicit decision before any work.

## Recovery, in every phase

- Quit or crash = Windows as it was (Explorer never stopped).
- Crash-loop guard (exists, `failsafe/boot.rs`): two failed starts bring the taskbar back and
  offer Safe Mode; the startup card adds "Open in safe mode".
- `Restore-Windows-Taskbar.bat`, `Check-Windows-Sign-In.bat` and Remove all Lens changes keep
  working; the startup card links to Troubleshoot (gaps-0.6.md G6).
- Lens never runs in a temporary profile; it tells the person their profile didn't load and how to
  check it, and changes nothing.

## Order

Phase 0 ships in 0.6 (small, low risk, mostly a new tiny window and the Startup setting).
Phase 1 is the headline for 0.7 alongside "first strangers". Phase 2 follows feature by feature.
Phase 3 stays a note.
