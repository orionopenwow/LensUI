# Open-source combinator catalogue

Every open-source project Lens links to, bridges, rebuilds light, or learns from. One row per project, ranked by score (see [COMBINATOR.md §4](../brain/COMBINATOR.md#4-how-a-project-comes-in-the-four-modes)). The twice-weekly combinator scan keeps it current on branch `research/combinator`; the monthly review promotes rows into dossiers.

Columns: **Mode** is Link, Bridge, Rewrite light or Learn. **Score** is 0–100 (blank until scored). **Status** is Discovered, Catalogued, Proposed, Dossier, Built, or Shipped. **Agent hooks** names the intents, controls and MCP tools that exist or are planned.

Seeded on 26 November 2026 from the Lens Apps catalogue (`catalog/apps/catalog.json`). Seeded rows are Link mode until a scan scores them (10 per run). Rows for libraries, data and filter lists Lens bundles or fetches are filed under **Bridge** until the plan has a separate dependency mode (open). Unscored Learn rows are credits for ideas already used. Last scan: 2026-12-03 ([report](scan/2026-12-03.md)).

| Project | Repo | Licence | Mode | Score | Status | Agent hooks | Last seen |
|---|---|---|---|---|---|---|---|
| Defuddle | [kepano/defuddle](https://github.com/kepano/defuddle) | MIT | Rewrite light | 80 | Catalogued | intent "clean copy of this page"; MCP `browser.page_markdown`; Magic › Copy as Markdown | 2026-12-03 |
| PowerToys | [microsoft/PowerToys](https://github.com/microsoft/PowerToys) | MIT | Link | 76 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Ollama | [ollama/ollama](https://github.com/ollama/ollama) | MIT | Link | 74 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| whisper.cpp | [ggml-org/whisper.cpp](https://github.com/ggml-org/whisper.cpp) | MIT | Link | 72 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Zen Browser | [zen-browser/desktop](https://github.com/zen-browser/desktop) | MPL-2.0 | Link | 72 | Catalogued | install via Lens Apps; intent "install Zen" | 2026-12-03 |
| Playnite | [JosefNemec/Playnite](https://github.com/JosefNemec/Playnite) | MIT | Bridge | 72 | Catalogued | intent "play <game>"; MCP `games.list` / `games.launch`; Magic › Games | 2026-12-03 |
| Dark Reader | [darkreader/darkreader](https://github.com/darkreader/darkreader) | MIT | Rewrite light | 71 | Catalogued | control `browser.darkPages`; intent "dark mode for this site" | 2026-12-03 |
| Readability.js | [mozilla/readability](https://github.com/mozilla/readability) | Apache-2.0 | Learn | 70 | Catalogued | parity corpus for reader view; no new hook | 2026-12-03 |
| FreshRSS | [FreshRSS/FreshRSS](https://github.com/FreshRSS/FreshRSS) | AGPL-3.0 | Bridge | 69 | Catalogued | Feeds connector (Google Reader API); MCP `feeds.sync` | 2026-12-03 |
| Ferdium (recipes) | [ferdium/ferdium-app](https://github.com/ferdium/ferdium-app) | Apache-2.0 | Learn | 68 | Shipped | Messages web-app spaces (title badges), already learned | 2026-12-03 |
| VLC | [https://code.videolan.org/videolan/vlc](https://code.videolan.org/videolan/vlc) | GPL-2.0 | Link | 67 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Miniflux | [miniflux/v2](https://github.com/miniflux/v2) | Apache-2.0 | Bridge | 67 | Catalogued | Feeds connector (Miniflux / Fever API); MCP `feeds.sync` | 2026-12-03 |
| SDL_GameControllerDB | [mdqinc/SDL_GameControllerDB](https://github.com/mdqinc/SDL_GameControllerDB) | Zlib | Bridge | 66 | Catalogued | controller mappings for ThumbDesk and controller navigation; control `input.controller` | 2026-12-03 |
| OBS Studio | [obsproject/obs-studio](https://github.com/obsproject/obs-studio) | GPL-2.0 | Link | 63 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| ShareX | [ShareX/ShareX](https://github.com/ShareX/ShareX) | GPL-3.0 | Link | 63 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| adblock-rust | [brave/adblock-rust](https://github.com/brave/adblock-rust) | MPL-2.0 | Bridge | 63 | Catalogued | Lens Browser blocking engine (unmodified crate); control `browser.blocking` | 2026-12-03 |
| Excalidraw | [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw) | MIT | Link | 62 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Flow Launcher | [Flow-Launcher/Flow.Launcher](https://github.com/Flow-Launcher/Flow.Launcher) | MIT | Link | 62 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Thunderbird | [thunderbird/thunderbird-desktop](https://github.com/thunderbird/thunderbird-desktop) | MPL-2.0 | Link | 62 | Catalogued | install via Lens Apps; Messages notification mirror | 2026-12-03 |
| Equalizer APO | [sourceforge.net/projects/equalizerapo](https://sourceforge.net/projects/equalizerapo/) | GPL-2.0 | Bridge | 58 | Shipped | Lens Music › Equalizer (one `Include:` line; Remove all) | 2026-12-03 |
| Vimium | [philc/vimium](https://github.com/philc/vimium) | MIT | Learn | 57 | Catalogued | link-hint overlay idea for Command and the page agent | 2026-12-03 |
| ThumbDesk | [orionopenwow/ThumbDesk](https://github.com/orionopenwow/ThumbDesk) | MIT | Link | 56 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| SponsorBlock | [ajayyy/SponsorBlock](https://github.com/ajayyy/SponsorBlock) | GPL-3.0 | Bridge | 54 | Catalogued | public segments API only, opt-in; control `browser.skipSegments` | 2026-12-03 |
| Folo | [RSSNext/Folo](https://github.com/RSSNext/Folo) | AGPL-3.0 | Learn | 53 | Catalogued | ideas for Feeds AI digest and timeline (no code) | 2026-12-03 |
| Mailspring | [Foundry376/Mailspring](https://github.com/Foundry376/Mailspring) | GPL-3.0 | Link | 53 | Catalogued | install via Lens Apps | 2026-12-03 |
| VSCodium | [VSCodium/vscodium](https://github.com/VSCodium/vscodium) | MIT | Link | 52 | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Heroic Games Launcher | [Heroic-Games-Launcher/HeroicGamesLauncher](https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher) | GPL-3.0 | Link | 52 | Catalogued | install via Lens Apps; games shelf hand-off | 2026-12-03 |
| Fluent Reader | [yang991178/fluent-reader](https://github.com/yang991178/fluent-reader) | BSD-3-Clause | Learn | 52 | Catalogued | Fluent-style reading pane ideas for Feeds | 2026-12-03 |
| FeedFlow | [prof18/feed-flow](https://github.com/prof18/feed-flow) | Apache-2.0 | Learn | 50 | Catalogued | sync-provider list for Feeds | 2026-12-03 |
| Glance | [glanceapp/glance](https://github.com/glanceapp/glance) | AGPL-3.0 | Learn | 50 | Shipped | widget density ideas (Dashboard), already learned | 2026-12-03 |
| AntiMicroX | [AntiMicroX/antimicrox](https://github.com/AntiMicroX/antimicrox) | GPL-3.0 | Link | 49 | Catalogued | install via Lens Apps (controller → keyboard/mouse) | 2026-12-03 |
| RSS Guard | [martinrotter/rssguard](https://github.com/martinrotter/rssguard) | GPL-3.0 | Link | 48 | Catalogued | install via Lens Apps | 2026-12-03 |
| Moonlight | [moonlight-stream/moonlight-qt](https://github.com/moonlight-stream/moonlight-qt) | GPL-3.0 | Link | 47 | Catalogued | install via Lens Apps | 2026-12-03 |
| Thorium | [Alex313031/thorium](https://github.com/Alex313031/thorium) | BSD-3-Clause | Link | 45 | Catalogued | install via Lens Apps | 2026-12-03 |
| NetNewsWire | [Ranchero-Software/NetNewsWire](https://github.com/Ranchero-Software/NetNewsWire) | MIT | Learn | 45 | Shipped | OPML folders idea for Feeds, already learned (macOS only) | 2026-12-03 |
| Vesktop | [Vencord/Vesktop](https://github.com/Vencord/Vesktop) | GPL-3.0 | Link | 45 | Catalogued | install via Lens Apps | 2026-12-03 |
| Helium | [imputnet/helium](https://github.com/imputnet/helium) | GPL-3.0 | Learn | 40 | Catalogued | privacy-default ideas for Lens Browser (no code) | 2026-12-03 |
| CtrlUI | [dumbie/CtrlUI](https://github.com/dumbie/CtrlUI) | Unverified | Learn | 40 | Catalogued | controller launcher ideas for ThumbDesk (no code until licence is clear) | 2026-12-03 |
| Cinny | [cinnyapp/cinny-desktop](https://github.com/cinnyapp/cinny-desktop) | AGPL-3.0 | Link | 40 | Catalogued | install via Lens Apps (Matrix client) | 2026-12-03 |
| ArtCraft | [storytold/artcraft](https://github.com/storytold/artcraft) | MIT OR Apache-2.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Craft Launcher | [storytold/craft-launcher](https://github.com/storytold/craft-launcher) | Permissive (per app; see each repo) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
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
| Concat | [jub0t/Concat](https://github.com/jub0t/Concat) | AGPL-3.0-or-later | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| degenview | [degenview/degenview](https://github.com/degenview/degenview) | GPL-3.0-only | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| OpenCharts | [dylanpersonguy/OpenCharts](https://github.com/dylanpersonguy/OpenCharts) | MIT | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| OpenStock | [Open-Dev-Society/OpenStock](https://github.com/Open-Dev-Society/OpenStock) | AGPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| AFFiNE | [toeverything/AFFiNE](https://github.com/toeverything/AFFiNE) | MIT (Community Edition) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| AppFlowy | [AppFlowy-IO/AppFlowy](https://github.com/AppFlowy-IO/AppFlowy) | AGPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| ONLYOFFICE Desktop Editors | [ONLYOFFICE/DesktopEditors](https://github.com/ONLYOFFICE/DesktopEditors) | AGPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| LibreOffice | [https://git.libreoffice.org/core](https://git.libreoffice.org/core) | MPL-2.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Penpot | [penpot/penpot](https://github.com/penpot/penpot) | MPL-2.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Krita | [https://invent.kde.org/graphics/krita](https://invent.kde.org/graphics/krita) | GPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Inkscape | [https://gitlab.com/inkscape/inkscape](https://gitlab.com/inkscape/inkscape) | GPL-2.0-or-later | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Blender | [https://projects.blender.org/blender/blender](https://projects.blender.org/blender/blender) | GPL | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Kdenlive | [https://invent.kde.org/multimedia/kdenlive](https://invent.kde.org/multimedia/kdenlive) | GPL | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Shotcut | [mltframework/shotcut](https://github.com/mltframework/shotcut) | GPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Audacity | [audacity/audacity](https://github.com/audacity/audacity) | GPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| darktable | [darktable-org/darktable](https://github.com/darktable-org/darktable) | GPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Typst | [typst/typst](https://github.com/typst/typst) | Apache-2.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Slidev | [slidevjs/slidev](https://github.com/slidevjs/slidev) | MIT | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Marp | [marp-team/marp](https://github.com/marp-team/marp) | MIT | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Obsidian | — | Proprietary (free for personal use) (not open source) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Logseq | [logseq/logseq](https://github.com/logseq/logseq) | AGPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Joplin | [laurent22/joplin](https://github.com/laurent22/joplin) | AGPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Zed | [zed-industries/zed](https://github.com/zed-industries/zed) | GPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| HandBrake | [HandBrake/HandBrake](https://github.com/HandBrake/HandBrake) | GPL-2.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| Everything | — | Freeware (not open source) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| 7-Zip | — | LGPL-2.1 (+ unRAR restriction) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| LM Studio | — | Proprietary (free) (not open source) | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-11-26 |
| ComfyUI | [Comfy-Org/ComfyUI](https://github.com/Comfy-Org/ComfyUI) | GPL-3.0 | Link | — | Shipped (Lens Apps) | install via Lens Apps | 2026-12-03 |
| Obsidian Web Clipper | [obsidianmd/obsidian-clipper](https://github.com/obsidianmd/obsidian-clipper) | MIT | Learn | — | Shipped | clipper template syntax (own parser) | 2026-12-03 |
| Phanpy | [cheeaun/phanpy](https://github.com/cheeaun/phanpy) | MIT | Learn | — | Shipped | Feeds repost collapse, grouped notifications (ideas) | 2026-12-03 |
| Elk | [elk-zone/elk](https://github.com/elk-zone/elk) | MIT | Learn | — | Shipped | Feeds compose with target chips (ideas) | 2026-12-03 |
| Dashy | [Lissy93/dashy](https://github.com/Lissy93/dashy) | MIT | Learn | — | Shipped | Dashboard widget tiles (ideas) | 2026-12-03 |
| Homepage | [gethomepage/homepage](https://github.com/gethomepage/homepage) | GPL-3.0 | Learn | — | Shipped | Dashboard service badges (ideas) | 2026-12-03 |
| Cider | [cider.sh](https://cider.sh) | Unclear (no reuse) | Learn | — | Shipped | Lens Music Immersive mode (ideas only) | 2026-12-03 |
| Ardia | [ardia.dev](https://ardia.dev) | GPL-3.0 | Learn | — | Shipped | Lens Browser ideas only | 2026-12-03 |
| QR Code generator (Project Nayuki) | [nayuki/QR-Code-generator](https://github.com/nayuki/QR-Code-generator) | MIT | Learn | — | Shipped | `src/music/qr.ts` structure | 2026-12-03 |
| MediaPipe Tasks Vision | [google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe) | Apache-2.0 | Bridge | — | Shipped | camera gestures (bundled, unmodified) | 2026-12-03 |
| EasyList / EasyPrivacy | [easylist.to](https://easylist.to/) | GPL-3.0 or CC BY-SA 3.0 | Bridge | — | Shipped | Lens Browser ad and tracker blocking (lists fetched at runtime) | 2026-12-03 |
| Simple Icons | [simple-icons/simple-icons](https://github.com/simple-icons/simple-icons) | CC0-1.0 | Bridge | — | Shipped | website demo dock only | 2026-12-03 |
