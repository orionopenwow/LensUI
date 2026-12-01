<!-- The feature tour below is generated from tools/site/content/features.mjs by
     tools/site/gen-readme.mjs. Edit that file, then re-run the script. -->
<div align="center">
  <picture><source srcset="./docs/brand/lens-logo-anim.webp" media="(prefers-reduced-motion: no-preference)"><img src="./docs/brand/lens-logo.svg" alt="Lens logo: a silver lens holding a rainbow nebula" width="112" /></picture>
  <h1>Lens</h1>
  <p><strong>The everything desktop.</strong> The open-source desktop where look, apps and AI finally work as one.</p>
  <p>
    <a href="https://github.com/orionopenwow/LensUI/actions/workflows/build.yml"><img src="https://github.com/orionopenwow/LensUI/actions/workflows/build.yml/badge.svg" alt="build status" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-09090b?style=flat-square" alt="MIT license" /></a>
  </p>
  <p><a href="https://orionopenwow.github.io/LensUI/">Website</a> · <a href="https://orionopenwow.github.io/LensUI/#stage">Try it in your browser</a> · <a href="./docs/guide-for-users/README.md">User guide</a> · <a href="./docs/MASTERPLAN.md">Plan</a></p>
</div>

<p align="center"><img src="./docs/media/dock-magnify.gif" alt="The Lens dock on a dark desktop: icons grow under the pointer and an app bounces as it launches" width="720"></p>

> **Status: beta, not yet tested on many real machines.** Everything compiles and runs its tests on Windows in CI, and every surface renders in automated screenshot tests, but most features have only been tried on a few PCs. The installers are not yet code-signed, so Windows may show "Windows protected your PC": choose **More info › Run anyway** (signing is planned for 0.7). New features are off by default, and apart from the update check (which you can turn off) Lens sends nothing anywhere unless you turn something on: see [PRIVACY.md](./PRIVACY.md). Keep [`Restore-Windows-Taskbar.bat`](./Restore-Windows-Taskbar.bat) handy while you try it.
>
> The clips in this README are rendered from the real Lens interface in a headless browser; the Windows side (other apps, the real desktop) is simulated in them. Recordings from real Windows machines will replace them.

## What Lens is

Lens is the everything desktop for Windows 10 and 11: macOS's docks, Linux's theming, a launcher like Raycast and an AI co-pilot, rebuilt as one open-source app. That means a dock with real magnification, theme packs that restyle every surface (including other apps' window frames), a launcher that understands plain requests, and **Lens Magic**: helpful AI woven through the whole desktop, with the model you choose (Claude, OpenAI, Gemini, a local model and more), local by default, and free of telemetry. It sits on top of Windows Explorer instead of patching it: features stay off until you turn them on, and every change undoes.

Built with [Tauri 2](https://tauri.app) (Rust and Win32) and React. Try the dock and themes on the [website](https://orionopenwow.github.io/LensUI/).

## Feature tour

### Lens Magic

A little magic across your desktop. Any model. Your PC. No telemetry, ever.

<p align="center"><img src="./docs/media/ai-dock.gif" alt="Ask from the dock: local model first, the cloud only when you allow it" width="720"></p>

- Helpful everywhere: the Magic orb on the Top Bar, Lens Command, the Magic menu on right-click, Magic snip in Lens Browser and asking from the dock.
- Any model you choose: Claude, OpenAI, Gemini, OpenRouter, Groq or Mistral with your own key, a local model through Ollama or LM Studio, or the built-in offline engine.
- Off until you turn it on and local by default. Every cloud request shows exactly what it would send, and the usage log never stores your text.
- Make it yours with routines (a few plain steps, one press) and skills you can share as SKILL.md files. Risky steps still wait for your OK.

More: [LENS_MAGIC.md](./docs/LENS_MAGIC.md) · [AI.md](./docs/AI.md) · [MCP.md](./docs/MCP.md)

### Dock

Six dock styles with the same physics, and search that opens inside the dock.

<p align="center"><img src="./docs/media/dock-magnify.gif" alt="Dock: hover magnification and a bounce launch" width="720"></p>

- Floating, Slim, Taskbar (a Windows 11-style bar), Studio, Minimal and Split, on any screen edge.
- Optional macOS-style magnification, bounce or jelly launch animations, app labels and a minimise pulse.
- Search spreads out of the magnifier inside the dock, and your icons stay visible.

More: [DOCK_STYLES.md](./docs/DOCK_STYLES.md)

### Themes & look

Twenty-one theme packs that restyle the dock, bar, panels and app window frames together.

<p align="center"><img src="./docs/media/themes.gif" alt="Theme packs restyle every surface at once" width="720"></p>

- Catppuccin, Tokyo Night, Nord, Dracula, Gruvbox, Solarized, Rosé Pine and more, using their real palettes.
- Every pack passes a 4.5:1 contrast check for body text. Day and night schedules switch packs for you.
- Export your look as a .lenstheme file and share it. Importing checks every value first.

More: [THEMES_ROADMAP.md](./docs/THEMES_ROADMAP.md)

### Windows

Window frames, focus dimming, hot corners and Alt+drag, all off until you turn them on.

<p align="center"><img src="./docs/media/focus-borders.gif" alt="Dim inactive windows and a gradient border on the active one" width="720"></p>

- Dim inactive windows and put a solid or gradient border on the active one. Pin any window on top.
- Hot corners, Alt+drag to move and Alt+right-drag to resize any window, and summon-an-app hotkeys.
- Workspaces with an Overview you can drag windows between. Full-screen apps and games are left alone.

More: [WINDOW_STYLING.md](./docs/WINDOW_STYLING.md) · [PRODUCTIVITY.md](./docs/PRODUCTIVITY.md)

### Moving desktop

Backdrop Lab looks play as your wallpaper: animated gradients, light and glass.

- Lens Nebula, Lagoon, Gallery Beam, Polar Curtain, Moon Sea, Afternoon Wall, Midnight Tiles, Night Drive and more, or one in your theme's colours.
- Make your own in Backdrop Lab: press Inspire, tweak it, then set it live or turn it into a theme.
- Moving wallpapers pause when a window fills the screen or you're on battery, and always rest while battery saver is on.

More: [BACKDROP_LAB.md](./docs/BACKDROP_LAB.md)

### Pointer suite

Six pointer families drawn in your accent colour, every Windows mouse setting, and pointer effects.

<p align="center"><img src="./docs/media/cursor-effects.gif" alt="Pointer effects: glow trail and click ripples in your accent" width="720"></p>

- Obsidian, Accent, Glass, Minimal dot, Outline and Retro pixel, sharp from 32 to 128 px.
- Click ripples, glow and comet trails, a spotlight, shake to find and an on-screen shortcut display.
- Your original pointers and mouse settings are saved first, and one button puts them back.

More: [CURSORS.md](./docs/CURSORS.md)

### Lens Command, Shelf & right-click

One place for context: a standing clipboard, a pocket command bar and the same right-click menu everywhere.

<p align="center"><img src="./docs/media/command-mini.gif" alt="Lens Mini opens at your pointer and expands into Lens Command" width="720"></p>

- Lens Mini opens at your pointer and expands into Lens Command: one thread for answers, actions and approvals.
- The Shelf keeps selections, pages, files and transcripts. Clipboard history is encrypted and skips password managers.
- Right-click in the browser and File Explorer: summarise, translate, add to Shelf or pack it as context for Claude.

More: [COMMAND.md](./docs/COMMAND.md) · [SHELF.md](./docs/SHELF.md) · [BROWSER_BRIDGE.md](./docs/BROWSER_BRIDGE.md)

### Voice

"Lens, minimise this." Push-to-talk by default, recognised on your PC.

<p align="center"><img src="./docs/media/voice.gif" alt="Voice: &quot;Lens, minimise this&quot; with live transcript, confirm and undo" width="720"></p>

- Windows, apps, workspaces, themes, volume, timers, the Shelf and questions, with confirm and undo.
- Speech is recognised locally with whisper.cpp. Audio is never saved or sent anywhere. Setup can download whisper.cpp and a speech model, checked against pinned SHA-256 fingerprints.
- "Hey Lens" is opt-in and pauses in calls, games, full-screen apps and on the lock screen.

### Lens Mobile & gestures

Your phone becomes a trackpad, keyboard and remote. Scan a QR code, no app to install.

- Trackpad with multi-finger gestures, a keyboard that types into any app, music and slide remotes, and your apps and windows.
- Paired once by QR code, home Wi-Fi only, and every message is encrypted with a key that never crosses the network.
- Camera gestures (preview): wake with an open palm, then swipe or pinch. Recognised on your PC; video frames are never saved or sent anywhere.
- Lens Arcade: three party games for phones, hands or the keyboard.

More: [MOBILE.md](./docs/MOBILE.md) · [GESTURES.md](./docs/GESTURES.md)

### Lens Browser

A light WebView2 browser with spaces, vertical tabs and an agent that stops for your OK.

<p align="center"><img src="./docs/media/browser-agent.gif" alt="Lens Browser: vertical tabs, spaces and an agent that asks first" width="720"></p>

- Spaces with their own profiles, vertical tabs that sleep when idle, reader view and picture-in-picture.
- YouTube transcripts with timestamps you can click, summarise or add to the Shelf.
- Submit, book, send and delete always ask first. Passwords, card numbers and CAPTCHAs are never touched, and paying is blocked unless you allow it for one task.

### Lens Snip

Capture, then do the useful part before anything is saved.

<p align="center"><img src="./docs/media/snip.gif" alt="Lens Snip: annotate, redact and send before anything is saved" width="720"></p>

- Region, window or screen, with a loupe. Annotate, blur and number steps before you save.
- Auto-redaction suggests blurring e-mails, API keys and card-like numbers it finds in the image.
- One key to copy, copy text, pin to screen, add to the Shelf or paste to Claude with what is sent shown first.

### Ask Lens

"How do I…?" answered from Lens's own settings, with Show me.

<p align="center"><img src="./docs/media/guide.gif" alt="Lens Guide answers &quot;how do I…&quot; and shows you where" width="720"></p>

- An offline index of every setting, theme, dock style, command and shortcut. It only knows things that exist.
- Show me opens the right Settings tab and highlights the setting.
- Eleven short lessons that notice when you have done each step.

### Tester Hub

For people testing Lens builds: what changed, what to test today and a report you can send.

<p align="center"><img src="./docs/media/tester-hub.gif" alt="Tester Hub: what's new, today's checklist and a redacted report" width="720"></p>

- What's new in this build, grouped by area, and today's checklist with Pass, Fail and Skip.
- A session log with personal details hidden, and Mark moment (Ctrl+Alt+M) while you test.
- Export one zip with results and PC details. API keys, paths and clipboard contents are stripped.

More: [TESTER_HUB.md](./docs/TESTER_HUB.md)

## Trust model

- **Off until you turn it on.** New features ship disabled. Your desktop only changes when you ask it to.
- **Every change can be undone.** Lens records what it changes and puts it back. Remove all Lens changes is one button.
- **Games are left alone.** By default Lens loads nothing into other apps, and its overlays pause for full-screen apps and anti-cheat games. Two optional window-styling extras (the experimental styling hook and the Windhawk mod) do load into other apps; both stay off until you turn them on and skip known anti-cheat games. Leave them off if you play online games with anti-cheat.
- **Local first.** The command engine and Guide work offline. Cloud AI is opt-in and shows what it would send.
- **Open source.** MIT licensed, and you can build every part yourself. Updates are signed; the installers are not yet code-signed, so Windows SmartScreen warns the first time you run one.

Restore scripts work even when Lens isn't running: [`Restore-Windows-Taskbar.bat`](./Restore-Windows-Taskbar.bat), [`Restore-Windows-Shell.bat`](./Restore-Windows-Shell.bat) and [`Uninstall-Lens-UI.bat`](./Uninstall-Lens-UI.bat). No telemetry and no account.

**Seeing "Hmmm… can't reach this page / localhost refused to connect" windows over your desktop?** A development build of Lens was started without its dev server. Run [`Fix-My-Desktop.bat`](./Fix-My-Desktop.bat): it closes Lens, stops it starting at sign-in and brings Explorer back. Then build the standalone version with `Build-Lens-UI.bat` and turn on Start with Windows from that copy.

## Works on

| Feature | Windows 10 | Windows 11 |
| :--- | :--- | :--- |
| Dock, Top Bar, themes, Backdrop Lab, Command, Shelf | Windows 10 (1809+) and 11 | Windows 10 (1809+) and 11 |
| Dark title bars on other apps | Yes (1809+) | Yes |
| Window frame colours and rounded corners | No | Yes |
| Glass backdrops (Mica / acrylic) | No | 22H2 and later |
| Pointer size (CursorBaseSize) | 1903+ | Yes |

Expected support, based on the Windows features each part uses; real-machine testing is ongoing. Linux and macOS: the interface runs and CI compile-checks the Rust on both, but real support needs a platform layer (see the [plan](./docs/MASTERPLAN.md)).

## Install

1. Download **`Lens UI_<version>_x64-setup.exe`** from the latest [GitHub Release](https://github.com/orionopenwow/LensUI/releases/latest).
2. Run it. The installers are not code-signed yet, so Windows SmartScreen may say "Windows protected your PC": choose **More info › Run anyway**.
3. It installs for your account only (no administrator prompt) and adds Lens to the Start menu. If the Microsoft Edge WebView2 Runtime is missing (rare on Windows 10, built into Windows 11), the installer fetches it.
4. Lens opens a short setup on first launch. Nothing changes until you press **Finish**.

To remove Lens, uninstall it from **Settings › Apps** like any app. The uninstaller first puts back everything Lens changed in Windows (taskbar, desktop icons, start-with-Windows, shell mode, folder icons and the rest of the list in Settings › Remove all Lens changes) and writes what it did to `%TEMP%\LensUI-uninstall.log`. Tick **Delete the application data** to also remove your Lens settings.

The `.msi` on the same page is for IT deployment (per-machine, needs admin). It doesn't run the clean-up step, so use **Remove all Lens changes** in Settings before uninstalling it. winget and a portable `.zip` come later.

### Build from source

You only need this to change Lens. Requirements:

- Windows 10 (1809 or newer) or Windows 11, 16 GB of RAM recommended (8 GB works with `-LowMemory`), about 10 GB free disk space
- [Rust](https://rustup.rs) (stable, MSVC toolchain, 1.80 or newer) and [Bun](https://bun.sh)
- Visual Studio C++ Build Tools with the Windows SDK:
  `winget install Microsoft.VisualStudio.2022.BuildTools --override "--quiet --wait --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"`

```bat
git clone https://github.com/orionopenwow/LensUI
cd LensUI
Build-Lens-UI.bat
```

`Build-Lens-UI.bat` checks every requirement first and says what to install, builds the installer into `src-tauri\target\release\bundle\nsis`, and keeps the full log in `build-logs\`. If the build fails it names the problem and the fix (missing linker or SDK, out of memory, a running Lens locking the exe, disk space, network). Options: `-CheckOnly` (just the check), `-LowMemory`, `-Msi` (also the .msi), `-Full` (exactly the shipping profile; slowest).

The first build compiles about 530 packages and takes 10 to 30 minutes. The last one, `lens-ui` itself (`530/532`), is one large compile that can be silent for several minutes. That is normal; the build script prints a line every minute while it works.

For development, `bun install` then `bun run tauri dev`, or double-click `Launch-Lens-UI.bat`.

After the first launch, open Settings and press **Run self-test**. If anything looks wrong, attach the report to an [issue](https://github.com/orionopenwow/LensUI/issues). Testers: Settings › About & Testing has today's checklist and a one-click report.

## Documentation

- [User guide](./docs/guide-for-users/README.md): short how-tos for every area, generated from Lens's own settings.
- [Website](https://orionopenwow.github.io/LensUI/): the real dock with super search, a guided tour, live themes, Ask Lens and the open-source apps.
- Reference: [Dock styles](./docs/DOCK_STYLES.md) · [Window styling](./docs/WINDOW_STYLING.md) · [Productivity](./docs/PRODUCTIVITY.md) · [Backdrop Lab](./docs/BACKDROP_LAB.md) · [Pointers](./docs/CURSORS.md) · [AI](./docs/AI.md) · [Command](./docs/COMMAND.md) · [Shelf](./docs/SHELF.md) · [Browser bridge](./docs/BROWSER_BRIDGE.md) · [Transcription](./docs/TRANSCRIPTION.md) · [MCP](./docs/MCP.md) · [Plugins](./docs/PLUGINS.md)
- Project: [Master plan](./docs/MASTERPLAN.md) · [Roadmap](./docs/ROADMAP.md) · [Design system](./DESIGN.md) · [Releasing](./docs/RELEASING.md) · [Tester Hub](./docs/TESTER_HUB.md) · [Media](./docs/media/README.md)

## Contributing

Issues and pull requests are welcome. Before opening a pull request:

- Read [AGENTS.md](./AGENTS.md): never touch user files outside `%APPDATA%\LensUI\` without confirmation, and keep every OS change reversible.
- Run `bun run build` and `bun run test`, and on Windows `cargo clippy` and `cargo test` in `src-tauri`.
- CI renders every surface in a headless browser and fails on crashes or console errors; look at its screenshots for visual changes.

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE). Lens is not affiliated with Microsoft or Anthropic.
