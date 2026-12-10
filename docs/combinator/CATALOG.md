# Open-source combinator catalogue

Every open-source project Lens links to, bridges, rebuilds light, or learns from. One row per project, ranked by score (see [COMBINATOR.md §4](../brain/COMBINATOR.md#4-how-a-project-comes-in-the-four-modes)). The twice-weekly combinator scan keeps it current on branch `research/combinator`; the monthly review promotes rows into dossiers.

Columns: **Mode** is Link, Bridge, Rewrite light or Learn. **Score** is 0–100 (blank until scored). **Status** is Discovered, Catalogued, Proposed, Dossier, Built, or Shipped. **Agent hooks** names the intents, controls and MCP tools that exist or are planned.

Seeded on 26 November 2026 from the Lens Apps catalogue (`catalog/apps/catalog.json`). Seeded rows are Link mode until a scan scores them (10 per run). Rows for libraries, data and filter lists Lens bundles or fetches are filed under **Bridge** until the plan has a separate dependency mode (open). Unscored Learn rows are credits for ideas already used. Last scan: 2026-12-10 ([report](scan/2026-12-10.md)).

| Project | Repo | Licence | Mode | Score | Status | Agent hooks | Last seen |
|---|---|---|---|---|---|---|---|
| Defuddle | [kepano/defuddle](https://github.com/kepano/defuddle) | MIT | Rewrite light | 80 | Catalogued | intent "clean copy of this page"; MCP `browser.page_markdown`; Magic › Copy as Markdown | 2026-12-10 |
| Super Productivity | [super-productivity/super-productivity](https://github.com/super-productivity/super-productivity) | MIT | Rewrite light | 78 | Catalogued | control `today.tasks`; intent "add a task for tomorrow"; MCP `tasks.add` / `tasks.list`; Magic › Today | 2026-12-10 |
| PowerToys | [microsoft/PowerToys](https://github.com/microsoft/PowerToys) | MIT | Link | 76 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| Files | [files-community/Files](https://github.com/files-community/Files) | MIT | Link | 76 | Catalogued | install via Lens Apps; intent "open this folder in Files"; Peek hand-off | 2026-12-10 |
| HaloBattery | [HeyOkay/HaloBattery](https://github.com/HeyOkay/HaloBattery) | MIT | Rewrite light | 75 | Catalogued | control `topbar.deviceBatteries`; intent "how charged is my headset"; MCP `devices.batteries`; Magic › Devices | 2026-12-10 |
| Ollama | [ollama/ollama](https://github.com/ollama/ollama) | MIT | Link | 74 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| whisper.cpp | [ggml-org/whisper.cpp](https://github.com/ggml-org/whisper.cpp) | MIT | Link | 72 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| Zen Browser | [zen-browser/desktop](https://github.com/zen-browser/desktop) | MPL-2.0 | Link | 72 | Catalogued | install via Lens Apps; intent "install Zen" | 2026-12-10 |
| Playnite | [JosefNemec/Playnite](https://github.com/JosefNemec/Playnite) | MIT | Bridge | 72 | Catalogued | intent "play <game>"; MCP `games.list` / `games.launch`; Magic › Games | 2026-12-10 |
| FluentFlyout | [unchihugo/FluentFlyout](https://github.com/unchihugo/FluentFlyout) | GPL-3.0 | Learn | 72 | Catalogued | clean-room Lens flyouts (volume, brightness, media, lock keys); control `shell.flyouts` | 2026-12-10 |
| QuickLook | [QL-Win/QuickLook](https://github.com/QL-Win/QuickLook) | GPL-3.0 | Learn | 72 | Catalogued | clean-room parity list for Lens Peek; intent "preview this file" | 2026-12-10 |
| Dark Reader | [darkreader/darkreader](https://github.com/darkreader/darkreader) | MIT | Rewrite light | 71 | Catalogued | control `browser.darkPages`; intent "dark mode for this site" | 2026-12-10 |
| Readability.js | [mozilla/readability](https://github.com/mozilla/readability) | Apache-2.0 | Learn | 70 | Catalogued | parity corpus for reader view; no new hook | 2026-12-10 |
| LibreOffice | [https://git.libreoffice.org/core](https://git.libreoffice.org/core) | MPL-2.0 | Link | 70 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| FreshRSS | [FreshRSS/FreshRSS](https://github.com/FreshRSS/FreshRSS) | AGPL-3.0 | Bridge | 69 | Catalogued | Feeds connector (Google Reader API); MCP `feeds.sync` | 2026-12-03 |
| Ferdium (recipes) | [ferdium/ferdium-app](https://github.com/ferdium/ferdium-app) | Apache-2.0 | Learn | 68 | Shipped | Messages web-app spaces (title badges), already learned | 2026-12-03 |
| Mica For Everyone | [MicaForEveryone/MicaForEveryone](https://github.com/MicaForEveryone/MicaForEveryone) | MIT | Learn | 68 | Catalogued | DWM engine backdrop per app; control `windows.backdrop`; intent "make this window glassy" | 2026-12-07 |
| EcoPaste | [ayangweb/EcoPaste](https://github.com/ayangweb/EcoPaste) | Apache-2.0 | Learn | 68 | Catalogued | clipboard history ideas (groups, favourites, paste as plain text); control `clipboard.history` | 2026-12-10 |
| VLC | [https://code.videolan.org/videolan/vlc](https://code.videolan.org/videolan/vlc) | GPL-2.0 | Link | 67 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Miniflux | [miniflux/v2](https://github.com/miniflux/v2) | Apache-2.0 | Bridge | 67 | Catalogued | Feeds connector (Miniflux / Fever API); MCP `feeds.sync` | 2026-12-03 |
| WinDynamicDesktop | [t1m0thyj/WinDynamicDesktop](https://github.com/t1m0thyj/WinDynamicDesktop) | MPL-2.0 | Rewrite light | 67 | Catalogued | control `wallpaper.sunCycle`; intent "wallpaper that follows the sun" | 2026-12-07 |
| SDL_GameControllerDB | [mdqinc/SDL_GameControllerDB](https://github.com/mdqinc/SDL_GameControllerDB) | Zlib | Bridge | 66 | Catalogued | controller mappings for ThumbDesk and controller navigation; control `input.controller` | 2026-12-07 |
| Daozai | [Renly1994/xiaotang-daozai](https://github.com/Renly1994/xiaotang-daozai) | MIT | Learn | 65 | Catalogued | Top Bar island lanes (codes, lyrics, device batteries, AI quota) ideas | 2026-12-10 |
| kensaku | [yjid/kensaku](https://github.com/yjid/kensaku) | MIT | Link | 64 | Catalogued | install via Lens Apps; later a Magic Search source if it has a CLI (unverified) | 2026-12-10 |
| phonebox | [ersinkoc/phonebox](https://github.com/ersinkoc/phonebox) | MIT | Bridge | 64 | Discovered | phone deck buttons → Lens intents via MCP (protocol unverified); ThumbDesk neighbour | 2026-12-10 |
| WinShun | [LingCore/WinShun](https://github.com/LingCore/WinShun) | MIT | Learn | 64 | Catalogued | Lens search ideas: double-Ctrl, full-text Office/PDF search, file-dialog search; has an MCP | 2026-12-10 |
| KillerPDF | [SteveTheKiller/KillerPDF](https://github.com/SteveTheKiller/KillerPDF) | GPL-3.0 | Link | 64 | Catalogued | install via Lens Apps; intent "edit this PDF" hands off | 2026-12-10 |
| OBS Studio | [obsproject/obs-studio](https://github.com/obsproject/obs-studio) | GPL-2.0 | Link | 63 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| ShareX | [ShareX/ShareX](https://github.com/ShareX/ShareX) | GPL-3.0 | Link | 63 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| adblock-rust | [brave/adblock-rust](https://github.com/brave/adblock-rust) | MPL-2.0 | Bridge | 63 | Catalogued | Lens Browser blocking engine (unmodified crate); control `browser.blocking` | 2026-12-07 |
| Excalidraw | [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw) | MIT | Link | 62 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Flow Launcher | [Flow-Launcher/Flow.Launcher](https://github.com/Flow-Launcher/Flow.Launcher) | MIT | Link | 62 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| Thunderbird | [thunderbird/thunderbird-desktop](https://github.com/thunderbird/thunderbird-desktop) | MPL-2.0 | Link | 62 | Catalogued | install via Lens Apps; Messages notification mirror | 2026-12-03 |
| Seelen UI | [eythaann/Seelen-UI](https://github.com/eythaann/Seelen-UI) | AGPL-3.0 | Learn | 62 | Catalogued | ideas only (icon-pack editor, autohide/fullscreen regression list) | 2026-12-10 |
| AltSnap | [RamonUnch/AltSnap](https://github.com/RamonUnch/AltSnap) | GPL-3.0 | Learn | 62 | Catalogued | parity list for Lens Alt+drag (`win_altdrag.rs`), clean-room | 2026-12-07 |
| clipy | [clipy-recorder/clipy](https://github.com/clipy-recorder/clipy) | Apache-2.0 | Learn | 62 | Catalogued | Snip recording → agent context ideas (talk-over recordings for Claude) | 2026-12-10 |
| NanaZip | [M2Team/NanaZip](https://github.com/M2Team/NanaZip) | MIT (unverified; GitHub NOASSERTION) | Link | 62 | Catalogued | install via Lens Apps (modern 7-Zip alternative) | 2026-12-10 |
| rustyfiles | [gelenmedya/rustyfiles](https://github.com/gelenmedya/rustyfiles) | MIT | Link | 61 | Discovered | install via Lens Apps; Peek and dual-pane ideas | 2026-12-10 |
| AFFiNE | [toeverything/AFFiNE](https://github.com/toeverything/AFFiNE) | MIT (Community Edition) | Link | 60 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| Nilesoft Shell | [moudey/Shell](https://github.com/moudey/Shell) | MIT | Learn | 60 | Catalogued | Lens › right-click menu grouping and per-type rules | 2026-12-07 |
| Lively Wallpaper | [rocksdanister/lively](https://github.com/rocksdanister/lively) | GPL-3.0 (unverified) | Link | 60 | Catalogued | install via Lens Apps; Wallpaper Switcher hand-off | 2026-12-10 |
| HandBrake | [HandBrake/HandBrake](https://github.com/HandBrake/HandBrake) | GPL-2.0 | Link | 60 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| AppFlowy | [AppFlowy-IO/AppFlowy](https://github.com/AppFlowy-IO/AppFlowy) | AGPL-3.0 | Link | 59 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| Audacity | [audacity/audacity](https://github.com/audacity/audacity) | GPL-3.0 | Link | 59 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| Arke | [Koimsurai/Arke](https://github.com/Koimsurai/Arke) | AGPL-3.0 | Link | 59 | Discovered | install via Lens Apps once binaries are signed | 2026-12-10 |
| Equalizer APO | [sourceforge.net/projects/equalizerapo](https://sourceforge.net/projects/equalizerapo/) | GPL-2.0 | Bridge | 58 | Shipped | Lens Music › Equalizer (one `Include:` line; Remove all) | 2026-12-03 |
| ONLYOFFICE Desktop Editors | [ONLYOFFICE/DesktopEditors](https://github.com/ONLYOFFICE/DesktopEditors) | AGPL-3.0 | Link | 58 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| Blender | [https://projects.blender.org/blender/blender](https://projects.blender.org/blender/blender) | GPL | Link | 58 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| RID-Uninstaller | [Buggo404/RID-Uninstaller](https://github.com/Buggo404/RID-Uninstaller) | MIT | Learn | 58 | Catalogued | Startup & Uninstall: explain each leftover before removal (approval card) | 2026-12-10 |
| Vimium | [philc/vimium](https://github.com/philc/vimium) | MIT | Learn | 57 | Catalogued | link-hint overlay idea for Command and the page agent | 2026-12-03 |
| Craft Launcher | [storytold/craft-launcher](https://github.com/storytold/craft-launcher) | Apache-2.0 (detected) | Link | 57 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| Krita | [https://invent.kde.org/graphics/krita](https://invent.kde.org/graphics/krita) | GPL-3.0 | Link | 57 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| ThumbDesk | [orionopenwow/ThumbDesk](https://github.com/orionopenwow/ThumbDesk) | MIT | Link | 56 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| YASB Reborn | [amnweb/yasb](https://github.com/amnweb/yasb) | MIT (per SignPath; GitHub NOASSERTION) | Learn | 56 | Catalogued | Top Bar widget ideas | 2026-12-07 |
| Kdenlive | [https://invent.kde.org/multimedia/kdenlive](https://invent.kde.org/multimedia/kdenlive) | GPL | Link | 56 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| Memos | [usememos/memos](https://github.com/usememos/memos) | MIT | Bridge | 56 | Discovered | Lens Notes "send to Memos" over its API (unverified), with approval | 2026-12-10 |
| Windhawk | [ramensoftware/windhawk](https://github.com/ramensoftware/windhawk) | GPL-3.0 | Bridge | 55 | Shipped | Lens window-style mod, opt-in, removed by Remove all (`win_windhawk.rs`) | 2026-12-10 |
| Rainmeter | [rainmeter/rainmeter](https://github.com/rainmeter/rainmeter) | GPL-2.0 | Link | 55 | Catalogued | install via Lens Apps | 2026-12-07 |
| clawdcursor | [AmrDab/clawdcursor](https://github.com/AmrDab/clawdcursor) | MIT | Learn | 55 | Catalogued | permission model ideas for Lens MCP desktop control | 2026-12-07 |
| Inkscape | [https://gitlab.com/inkscape/inkscape](https://gitlab.com/inkscape/inkscape) | GPL-2.0-or-later | Link | 55 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| SponsorBlock | [ajayyy/SponsorBlock](https://github.com/ajayyy/SponsorBlock) | GPL-3.0 | Bridge | 54 | Catalogued | public segments API only, opt-in; control `browser.skipSegments` | 2026-12-03 |
| Concat | [jub0t/Concat](https://github.com/jub0t/Concat) | AGPL-3.0-or-later | Link | 54 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| Prism Download Manager | [FortoGraphy/prism-download-manager](https://github.com/FortoGraphy/prism-download-manager) | MIT | Link | 54 | Catalogued | install via Lens Apps; Lens Browser download hand-off | 2026-12-07 |
| Shotcut | [mltframework/shotcut](https://github.com/mltframework/shotcut) | GPL-3.0 | Link | 54 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| Folo | [RSSNext/Folo](https://github.com/RSSNext/Folo) | AGPL-3.0 | Learn | 53 | Catalogued | ideas for Feeds AI digest and timeline (no code) | 2026-12-03 |
| Mailspring | [Foundry376/Mailspring](https://github.com/Foundry376/Mailspring) | GPL-3.0 | Link | 53 | Catalogued | install via Lens Apps | 2026-12-03 |
| Typst | [typst/typst](https://github.com/typst/typst) | Apache-2.0 | Link | 53 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| VSCodium | [VSCodium/vscodium](https://github.com/VSCodium/vscodium) | MIT | Link | 52 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Heroic Games Launcher | [Heroic-Games-Launcher/HeroicGamesLauncher](https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher) | GPL-3.0 | Link | 52 | Catalogued | install via Lens Apps; games shelf hand-off | 2026-12-07 |
| Fluent Reader | [yang991178/fluent-reader](https://github.com/yang991178/fluent-reader) | BSD-3-Clause | Learn | 52 | Catalogued | Fluent-style reading pane ideas for Feeds | 2026-12-03 |
| Penpot | [penpot/penpot](https://github.com/penpot/penpot) | MPL-2.0 | Link | 52 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| GlazeWM | [glzr-io/glazewm](https://github.com/glzr-io/glazewm) | GPL-3.0 | Learn | 52 | Catalogued | stacked/tabbed window ideas | 2026-12-07 |
| CopyQ | [hluk/CopyQ](https://github.com/hluk/CopyQ) | GPL-3.0 | Learn | 52 | Catalogued | clipboard history parity list (clean-room) | 2026-12-10 |
| wisp | [SumirSeth/wisp](https://github.com/SumirSeth/wisp) | MIT | Learn | 52 | Catalogued | dock that grows into the launcher (Alt+Space) idea | 2026-12-10 |
| FeedFlow | [prof18/feed-flow](https://github.com/prof18/feed-flow) | Apache-2.0 | Learn | 50 | Catalogued | sync-provider list for Feeds | 2026-12-03 |
| Glance | [glanceapp/glance](https://github.com/glanceapp/glance) | AGPL-3.0 | Learn | 50 | Shipped | widget density ideas (Dashboard), already learned | 2026-12-03 |
| ArtCraft | [storytold/artcraft](https://github.com/storytold/artcraft) | MIT OR Apache-2.0 | Link | 50 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| waku | [JanDeDobbeleer/waku](https://github.com/JanDeDobbeleer/waku) | MIT | Learn | 50 | Catalogued | Quickshell-on-Windows; H3 cross-platform theme watch | 2026-12-07 |
| Cairo Desktop | [cairoshell/cairoshell](https://github.com/cairoshell/cairoshell) | Apache-2.0 | Learn | 50 | Catalogued | shell-replacement ideas | 2026-12-07 |
| PearUI | [guruswarupa/PearUI](https://github.com/guruswarupa/PearUI) | MIT | Learn | 50 | Catalogued | competitor watch: Mac/Linux/Windows mix on Windows | 2026-12-10 |
| AntiMicroX | [AntiMicroX/antimicrox](https://github.com/AntiMicroX/antimicrox) | GPL-3.0 | Link | 49 | Catalogued | install via Lens Apps (controller → keyboard/mouse) | 2026-12-10 |
| darktable | [darktable-org/darktable](https://github.com/darktable-org/darktable) | GPL-3.0 | Link | 49 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| RSS Guard | [martinrotter/rssguard](https://github.com/martinrotter/rssguard) | GPL-3.0 | Link | 48 | Catalogued | install via Lens Apps | 2026-12-03 |
| breeze-shell | [std-microblock/breeze-shell](https://github.com/std-microblock/breeze-shell) | AGPL-3.0 | Learn | 48 | Catalogued | context-menu ideas (no code) | 2026-12-07 |
| Moonlight | [moonlight-stream/moonlight-qt](https://github.com/moonlight-stream/moonlight-qt) | GPL-3.0 | Link | 47 | Catalogued | install via Lens Apps | 2026-12-07 |
| HandheldCompanion | [Valkirie/HandheldCompanion](https://github.com/Valkirie/HandheldCompanion) | Unverified | Learn | 46 | Catalogued | handheld controls ideas for ThumbDesk (no code until licence is clear) | 2026-12-07 |
| padmate | [wdcyxxycdw/padmate](https://github.com/wdcyxxycdw/padmate) | MIT | Learn | 46 | Catalogued | controller → keyboard shortcuts and macros ideas for ThumbDesk | 2026-12-10 |
| Thorium | [Alex313031/thorium](https://github.com/Alex313031/thorium) | BSD-3-Clause | Link | 45 | Catalogued | install via Lens Apps | 2026-12-07 |
| NetNewsWire | [Ranchero-Software/NetNewsWire](https://github.com/Ranchero-Software/NetNewsWire) | MIT | Learn | 45 | Shipped | OPML folders idea for Feeds, already learned (macOS only) | 2026-12-03 |
| Vesktop | [Vencord/Vesktop](https://github.com/Vencord/Vesktop) | GPL-3.0 | Link | 45 | Catalogued | install via Lens Apps | 2026-12-03 |
| opentaskbar | [alztrk/opentaskbar](https://github.com/alztrk/opentaskbar) | MIT | Learn | 45 | Catalogued | demand signal for floating docks | 2026-12-07 |
| BoilR | [PhilipK/BoilR](https://github.com/PhilipK/BoilR) | Apache-2.0 | Learn | 45 | Catalogued | games shelf: import other launchers' libraries | 2026-12-10 |
| komorebi | [LGUG2Z/komorebi](https://github.com/LGUG2Z/komorebi) | Komorebi License 2.0 (source available, not OSI) | Learn | 44 | Catalogued | ideas only | 2026-12-07 |
| TranslucentTB | [TranslucentTB/TranslucentTB](https://github.com/TranslucentTB/TranslucentTB) | GPL-3.0 | Learn | 44 | Catalogued | taskbar styling ideas | 2026-12-07 |
| Octans | [s0ng1v/Octans](https://github.com/s0ng1v/Octans) | GPL-3.0 | Learn | 44 | Catalogued | device-battery demand signal; brand coverage parity (no code) | 2026-12-10 |
| OpenStock | [Open-Dev-Society/OpenStock](https://github.com/Open-Dev-Society/OpenStock) | AGPL-3.0 | Link | 42 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| Zebar | [glzr-io/zebar](https://github.com/glzr-io/zebar) | GPL-3.0 | Learn | 42 | Catalogued | bar widget ideas | 2026-12-07 |
| Heronite | [RafaelGoulartB/Heronite](https://github.com/RafaelGoulartB/Heronite) | GPL-3.0 | Learn | 42 | Catalogued | games shelf ideas (no code) | 2026-12-10 |
| Helium | [imputnet/helium](https://github.com/imputnet/helium) | GPL-3.0 | Learn | 40 | Catalogued | privacy-default ideas for Lens Browser (no code) | 2026-12-07 |
| CtrlUI | [dumbie/CtrlUI](https://github.com/dumbie/CtrlUI) | Unverified | Learn | 40 | Catalogued | controller launcher ideas for ThumbDesk (no code until licence is clear) | 2026-12-03 |
| Cinny | [cinnyapp/cinny-desktop](https://github.com/cinnyapp/cinny-desktop) | AGPL-3.0 | Link | 40 | Catalogued | install via Lens Apps (Matrix client) | 2026-12-03 |
| OpenCharts | [dylanpersonguy/OpenCharts](https://github.com/dylanpersonguy/OpenCharts) | MIT | Link | 40 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| ExplorerPatcher | [valinet/ExplorerPatcher](https://github.com/valinet/ExplorerPatcher) | GPL-2.0 | Learn | 40 | Catalogued | ideas only (patches Explorer; not linked) | 2026-12-07 |
| degenview | [degenview/degenview](https://github.com/degenview/degenview) | GPL-3.0-only | Link | 38 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| Cedro Modern Dock | [Cedro-Software/cedro-modern-dock](https://github.com/Cedro-Software/cedro-modern-dock) | GPL-3.0 (detected; blog says MIT) | Learn | 38 | Catalogued | dock ideas | 2026-12-07 |
| PhotoCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| VectorCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| FilmCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| LightCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| PdfCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| EffectCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| DesignCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| FigCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| WordCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| DeckCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| GridCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| SoundCraft | — | Permissive (see repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Slidev | [slidevjs/slidev](https://github.com/slidevjs/slidev) | MIT | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| Marp | [marp-team/marp](https://github.com/marp-team/marp) | MIT | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-07 |
| Obsidian | — | Proprietary (free for personal use) (not open source) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Logseq | [logseq/logseq](https://github.com/logseq/logseq) | AGPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| Joplin | [laurent22/joplin](https://github.com/laurent22/joplin) | AGPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| Zed | [zed-industries/zed](https://github.com/zed-industries/zed) | GPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-10 |
| Everything | — | Freeware (not open source) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| 7-Zip | — | LGPL-2.1 (+ unRAR restriction) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| LM Studio | — | Proprietary (free) (not open source) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| ComfyUI | [Comfy-Org/ComfyUI](https://github.com/Comfy-Org/ComfyUI) | GPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Obsidian Web Clipper | [obsidianmd/obsidian-clipper](https://github.com/obsidianmd/obsidian-clipper) | MIT | Learn | — | Shipped | clipper template syntax (own parser) | 2026-12-10 |
| Phanpy | [cheeaun/phanpy](https://github.com/cheeaun/phanpy) | MIT | Learn | — | Shipped | Feeds repost collapse, grouped notifications (ideas) | 2026-12-10 |
| Elk | [elk-zone/elk](https://github.com/elk-zone/elk) | MIT | Learn | — | Shipped | Feeds compose with target chips (ideas) | 2026-12-10 |
| Dashy | [Lissy93/dashy](https://github.com/Lissy93/dashy) | MIT | Learn | — | Shipped | Dashboard widget tiles (ideas) | 2026-12-10 |
| Homepage | [gethomepage/homepage](https://github.com/gethomepage/homepage) | GPL-3.0 | Learn | — | Shipped | Dashboard service badges (ideas) | 2026-12-10 |
| Cider | [cider.sh](https://cider.sh) | Unclear (no reuse) | Learn | — | Shipped | Lens Music Immersive mode (ideas only) | 2026-12-03 |
| Ardia | [ardia.dev](https://ardia.dev) | GPL-3.0 | Learn | — | Shipped | Lens Browser ideas only | 2026-12-03 |
| QR Code generator (Project Nayuki) | [nayuki/QR-Code-generator](https://github.com/nayuki/QR-Code-generator) | MIT (per README; GitHub detects none) | Learn | — | Shipped | `src/music/qr.ts` structure | 2026-12-10 |
| MediaPipe Tasks Vision | [google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe) | Apache-2.0 | Bridge | — | Shipped | camera gestures (bundled, unmodified) | 2026-12-03 |
| EasyList / EasyPrivacy | [easylist.to](https://easylist.to/) | GPL-3.0 or CC BY-SA 3.0 | Bridge | — | Shipped | Lens Browser ad and tracker blocking (lists fetched at runtime) | 2026-12-03 |
| Simple Icons | [simple-icons/simple-icons](https://github.com/simple-icons/simple-icons) | CC0-1.0 | Bridge | — | Shipped | website demo dock only | 2026-12-03 |
