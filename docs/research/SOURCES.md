# Research sources catalogue

Where the daily research lookout and the twice-weekly combinator scan look, ranked by how often each source has something Lens can use. It's living: each run may add sources that proved useful, demote ones that didn't, and record what it couldn't reach. The scans read this file first.

| | |
|---|---|
| Used by | Daily research lookout (05:13 Phoenix), combinator scan (Mon/Thu 03:47 Phoenix) |
| Rules | Public pages only, no logging in, no scraping behind sign-ins. Quotes under 15 words, at most one per source; paraphrase the rest. Say when something couldn't be verified or reached. Credit the author when an idea comes from a post |
| Owner | Campton; the scans keep "Last useful" current |

## 1. How to read social signals

A post matters for Lens when it shows **demand** ("how do I…", "I wish Windows…", "is there an app that…"), **delight** (a desktop setup or feature people share widely), or **pain** (a bug or change people complain about). Rank what you find by:

- **Velocity:** reactions or comments in the first 24–48 h, relative to that community's usual numbers.
- **Spread:** the same idea showing up in two or more communities (X and Reddit and HN, say).
- **Fit:** it touches a Lens area (dock, bar, themes, windows, Magic, browser, music, widgets, agents, capture, privacy).
- **Recency:** last 7 days for the daily lookout; last 30 for the combinator scan.

A demand post with high fit beats a viral post with low fit. Record each signal as one line: source, date, what people want, Lens status, link.

## 2. X (Twitter)

X needs a sign-in to browse, so search for posts through web search:
- query `site:x.com <terms>` with a recent date range;
- fetch the individual post URLs that come back;
- if a post can't be read, look for it quoted on Reddit, HN or in news, and say it was unread.

| Search | Finds |
|---|---|
| `site:x.com "windows 11" (rice OR riced OR setup OR desktop) customization` | Viral desktop setups, what people show off |
| `site:x.com (dock OR taskbar) windows (app OR mod) -crypto` | Dock and taskbar tools going viral |
| `site:x.com ("seelen" OR "windhawk" OR "startallback" OR "explorerpatcher")` | Talk about direct alternatives |
| `site:x.com ("raycast windows" OR "powertoys" OR "command palette")` | Launcher and command-bar demand |
| `site:x.com ("arc browser" OR "dia browser" OR "zen browser" OR "comet") windows` | Browser switching moments |
| `site:x.com ("claude code" OR "codex" OR "mcp") (desktop OR "computer use" OR browser)` | Agent-on-the-desktop demand and demos |
| `site:x.com ("open source" alternative) (mac OR windows) app` | "Open-source X for Y" announcements (combinator leads) |
| `site:x.com (widgets OR "menu bar" OR "notch") app windows` | Widget and bar ideas from the Mac world that Windows lacks |

Accounts worth checking each week (verify each still posts; add or prune as runs find better ones): Windows Insider and Microsoft Windows official accounts, the PowerToys team, Tauri, Anthropic, Raycast, Zen Browser, The Browser Company, Seelen UI, Windhawk, Rainmeter.

## 3. Reddit

Use web search with `site:reddit.com/r/<sub>` plus recent terms. The read-only mirror `https://r.datuan.dev/r/<sub>` loaded r/unixporn on 8 Dec (added 2026-12-08: the only Reddit page read in two weeks; ages may be stale). If fetching is allowed, fetch `https://www.reddit.com/r/<sub>/top/?t=day` (or `t=week`). Count comments as well as upvotes: long threads mean real pain.

| Subreddit | Why | Sort |
|---|---|---|
| r/desktops | Setups that go viral; what people are copying | top/day |
| r/unixporn (Windows and "OC" posts) | The aesthetic bar to beat; ideas from Hyprland and KDE to bring to Windows | top/week |
| r/Windows11 | Pain with Windows changes, "how do I" posts | top/day + new "how do I" |
| r/Windows10 | People not moving to 11, and their reasons | top/week |
| r/WindowsHelp | Repeated problems Lens could solve | search "taskbar", "start menu", "dock" |
| r/Rainmeter, r/windhawk (if active) | Customisers, widget demand | top/week |
| r/PowerToys | Feature requests Microsoft hasn't shipped | top/week |
| r/browsers, r/ArcBrowser, r/zen_browser | Browser switching, Arc users moving | top/day |
| r/opensource, r/selfhosted, r/software | New open-source tools (combinator leads) | top/week |
| r/LocalLLaMA, r/ClaudeAI, r/ChatGPTPro | Local models, MCP servers, computer-use agents | top/day |
| r/productivity, r/ADHD (productivity threads) | Focus, notes, quick-capture demand | top/week |
| r/battlestations, r/MechanicalKeyboards | Desk and setup culture; hotkey and macro ideas | top/week |
| r/SteamDeck, r/Controller | ThumbDesk-adjacent demand (desktop from a controller) | top/week |

## 4. Launch and tech communities

| Source | How | Finds |
|---|---|---|
| Hacker News | `https://news.ycombinator.com/front`, plus "Show HN" via `site:news.ycombinator.com "Show HN" <terms>` | Open-source launches, performance talk, honest critiques |
| Lobsters | `https://lobste.rs/` (tags: release, show) | Technical open-source releases |
| Product Hunt | `site:producthunt.com <terms> windows` | Polished consumer tools, launch copy that works |
| GitHub Trending | `https://github.com/trending?since=daily` and by language (Rust, TypeScript, C#, C++) | Fast-rising repos (combinator leads) |
| windhawk-mods new PRs | `gh api -X GET search/issues -f q='repo:ramensoftware/windhawk-mods is:pr created:>DATE'` | Which shell mods people are building this week (added 2026-12-10: 104 new mods in five days, the clearest Windows-customiser demand signal while X and Reddit are unreachable) |
| GitHub search API | `search/repositories?q=topic:windows-customization+pushed:>DATE&sort=stars` (also `topic:dock`, `topic:tiling-window-manager`, `topic:mcp-server`, `topic:local-llm`, `topic:screenshot`, `topic:launcher`) | Rising projects by topic |
| GitHub issue search for competitors | `gh api -X GET search/issues -f q='repo:ShareX/ShareX is:issue created:>DATE' ` (also greenshot/greenshot, flameshot-org/flameshot, microsoft/PowerToys) | Fresh, countable demand and regression signals when Reddit and X return nothing (added 2026-11-27: it carried the whole Snip-day social section) |
| German/EU Windows news (Deskmodder, TutKit) | web search `<app> <version>` | Often the first dated write-up of Windows tool releases when GitHub releases are unreachable (added 2026-12-04: ShareX 22.5 came from these) |
| Steam store search (`site:store.steampowered.com dock windows`) | Fetch the store page; check the canonical app ID | Paid indie docks and bars and what they sell (added 2026-12-07: Dockable) |
| Vendor release pages (seelen.io, raycast.com/changelog/windows) | Fetch directly | Dated, full release notes when GitHub releases are out of reach (added 2026-12-05: Seelen 2.8.12 and Raycast 2.13–2.15) |
| Release mirrors (Releasebot, newreleases.io) | web search `<app> release notes` | Dated release notes for apps whose own pages block fetches (added 2026-12-03: Zen 1.25b came only from these); newreleases.io dates are relative, so confirm against the GitHub tag date |
| HN mirrors (`hn.svelte.dev/item/<id>`, `zeli.app/story/<id>.md`) and `news.ycombinator.com/shownew` | Fetch item pages by id; `shownew` lists the newest 30 Show HN posts | Points, comment counts and commenters' requests when `/front` and `/show` are refused (added 2026-12-09: BetterWispr and Yap dictation threads) |
| releases.sh (`releases.sh/<app>.md`) | Fetch directly | Dated release summaries when Releasebot is refused (added 2026-12-09: Ollama 0.40.17–0.40.22-rc0; summaries are third-party) |
| Mastodon (fosstodon.org) | `https://fosstodon.org/tags/opensource`, `/tags/rust` | Open-source maintainers' announcements |
| Bluesky | web search `site:bsky.app <terms>` | Design and dev community chatter |
| YouTube | search "windows 11 customization 2026", "best windows apps"; channels that review Windows tools | What reaches non-developers; which features demo well |

## 5. Primary sources (always check for the area of the day)

| Area | Sources |
|---|---|
| Windows platform | Windows Insider blog and flight notes; Microsoft Learn PowerToys docs (added 2026-12-07: the Command Palette Dock page states its AppBar behaviour); Windows Developer blog; WinUI and Windows App SDK release notes; PowerToys releases |
| Shells and customisers | Releases of Seelen UI, Windhawk (and windhawk-mods), StartAllBack, ExplorerPatcher, Rainmeter, TranslucentTB, Lively Wallpaper, komorebi, GlazeWM, Nilesoft Shell |
| Browsers | Arc, Dia, Zen, Comet, Opera Neon, Edge and Chrome AI release notes; Ardia (Learn only, GPL); WebView2 release notes; Tauri releases and blog |
| AI and agents | Anthropic news and API changelog; the MCP spec repository; Ollama, LM Studio, llama.cpp, whisper.cpp releases; Raycast changelog |
| Capture and media | ShareX, Flameshot, Greenshot releases; Cider (Learn only); Spicetify; LRCLIB |
| Security | GitHub advisories for Tauri, WebView2, reqwest and every crate in `src-tauri/Cargo.toml`; RustSec; OpenCVE's Tauri vendor page (one list of every Tauri and plugin CVE, added 2026-12-06); **this repo's own scheduled `audit` and `robustness` runs** (read the job logs: on 8 Dec they held two findings no web source had) |

## 6. News (background and confirmation, not primary evidence)

- Windows Mode (windowsmode.com): dated roundups of each Insider flight with every build number in one page (added 2026-12-07).
- Windows IT Pro blog monthly "Windows news you can use" (techcommunity.microsoft.com): Microsoft's own roundup of what reached the release channel each month (added 2026-12-03).

Windows Central, Neowin, XDA Developers, The Verge (Windows and AI), gHacks, BetaNews, WindowsForum, Ars Technica, 9to5Mac (for Mac ideas that Windows lacks), Tom's Hardware (performance).

## 7. Design inspiration (for the site and UI, never copied)

Godly, Land-book and Awwwards (site patterns); Mobbin (app flows); Dribbble and Behance (searches such as "dock", "widgets", "music player", "browser sidebar"). Pages of well-loved open-source apps: Ardia, Cider, Zen, Raycast, Linear's changelog style. These go into ideas only, never assets.

## 8. Rotation (daily lookout emphasis by weekday)

| Day | Emphasis | Lead sources |
|---|---|---|
| Mon | Dock and taskbar | r/desktops, r/Windows11, X searches 1–3, Seelen/Windhawk/StartAllBack releases |
| Tue | Themes, window styling, wallpaper | r/unixporn, r/Rainmeter, Lively and Wallpaper Engine news, design sites |
| Wed | AI, voice, Command, Shelf, clipboard | r/LocalLLaMA, r/ClaudeAI, Anthropic/MCP, Raycast, whisper.cpp |
| Thu | Browser, right-click, context tools | r/browsers, r/ArcBrowser, browser release notes, X search 5 |
| Fri | Snipping and capture | ShareX/Flameshot releases, r/software, Product Hunt |
| Sat | Productivity and window management | r/productivity, r/PowerToys, GlazeWM/komorebi, HN |
| Sun | Security and Windows Insider changes | Insider blog, RustSec, GitHub advisories, r/Windows11 "broke" threads |

Every day also gets a quick pass over HN front page, GitHub Trending and the X searches for big news.

## 9. Ledger (kept by the scans)

| Source | Last useful | Hits (30 days) | Reachable? | Note |
|---|---|---|---|---|
| GitHub issue search (competitor repos) | 2026-12-10 | 9 | Yes (public search API; queries need `is:issue` or `is:pr`; Seelen-Inc/slu, rocksdanister/lively and Mica For Everyone repos can't be searched) | 10 Dec: Zen #17139/#17102/#17076, Nilesoft Shell #859, WebView2Feedback #5842/#5844/#5847, Tauri #16758, Flow Launcher #4821, PowerToys #52637/#52645. 9 Dec: CopyQ #3820/#3821, Flow Launcher #4808/#4809, whisper.cpp #4235/#4239/#4243, WebView2Feedback #5844, Ollama #20292. Earlier: see daily notes. Carried the social section a sixth time. Issue bodies are refused (fetch permission), so judge from titles |
| ShareX releases (GitHub) | 2026-12-04 | 2 | Partly: releases endpoint refused; TutKit, Deskmodder and The Outpost covered it | 22.4 HDR tone mapping; 22.5 PaddleOCR (26 Nov) |
| ElevenForum | 2026-11-27 | 1 | Partly (some thread fetches fail) | ShareX user feedback, PowerToys 0.102 notes; 3 Dec PowerToys 0.103.3151 post was undated |
| CleanShot X changelog | 2026-11-27 | 1 | Yes | 5.0.3/5.0.4 |
| RustSec advisories index | 2026-12-06 | 7 | Yes | 3–6 Dec: calamine and 20 wasmtime advisories; none in Lens's crates |
| Microsoft support KB pages | 2026-11-27 | 2 | Yes | KB5132265, KB5127936 |
| Windows Insider blog (RSS feed and posts) | 2026-12-08 | 6 | Partly: feed refused 9 Dec (fetch permission not answered); Microsoft Learn release-note pages show up in search instead | 4 Dec: five builds, improved autohide taskbar back in 26340.10147 |
| Windows IT Pro blog ("Windows news you can use") | 2026-12-03 | 1 | Yes | Monthly roundup; confirmed the context-menu rollout with the Nov security update |
| WinCentral / Pureinfotech | 2026-12-03 | 1 | Yes | KB5132061 classic-menu tweak breakage |
| Raycast for Windows changelog (`/changelog/windows`, `/changelog/windows/<ver>.md`) | 2026-12-09 | 3 | Yes (the `.md` pages read cleanly) | 9 Dec: 2.15 free Dictation, clipboard marks deleted files. 2.13 MCP server, 2.14 browser use |
| Dia changelog (`diabrowser.com/updates`) | 2026-12-10 | 3 | Yes (long page truncated at ~40k characters; newest entries read verbatim) | 10 Dec: Windows 1.7.0–1.9.0 (Peek, `@` keywords, Arc unpinned-tab import), Mac 1.60.0 auto floating video |
| Releasebot (Zen, Ollama) | 2026-12-08 | 3 | Partly: Ollama page refused 9 Dec (fetch permission not answered); use releases.sh | Zen 1.25b notes; Ollama 0.40.17/0.40.18 on 27 Nov |
| newreleases.io (GitHub release mirror) | 2026-12-03 | 1 | Yes, but dates are relative ("2 months ago") | Zen 1.25b, Tauri 2.12, PowerToys 0.103 |
| PiunikaWeb | 2026-12-10 | 2 | Yes | 10 Dec: Dia 1.9.0 Peek on Windows (4 Dec), Zen 1.25b Little Zen (30 Nov), Comet with no desktop changes (3 Dec) |
| Topedia blog | 2026-12-03 | 1 | Yes | Copilot app browsing and Edge sync; single secondary source |
| MCP blog (`/posts/index.xml`) | 2026-12-09 | 2 | Yes (feed is large; first ~40k characters read) | 9 Dec: Events and Skills over MCP beta, next spec 30 Mar 2027, file-upload draft |
| Chrome Releases blog | 2026-11-27 | 1 | Yes | 158 critical fix |
| Reddit via `site:reddit.com` search | — | 0 | Not tried 10 Dec (returned no Reddit pages 6–9 Dec) | Direct `/top/?t=week` fetches tried 5 Dec: refused by the fetch permission check |
| X via `site:x.com` search | — | 0 | No posts returned (again 10 Dec: news pages and 2024 Product Hunt pages) | Unread; look for quotes on HN/news instead |
| GitHub Trending (via search API: `created:>DATE stars:>200`, `topic:screenshot`, `windows (taskbar OR dock OR alt-tab)`, `topic:windows-customization pushed:>DATE`) | 2026-12-10 | 6 | Trending page untried; search API Yes; repo pages of other owners refused | 10 Dec: PixelPerch (island + dock, 83★ in a day), Nectar 258★, RustyFiles-X via `topic:windows-customization` and `created:>DATE stars:>150`. 9 Dec: DictaZero, Hex Windows guide, ClipVault (`dictation windows`, `clipboard manager` with `created:>`); several fast risers today had random owners and mismatched descriptions, so don't cite them unread. 8 Dec: Azr, MacGlass, Oriel, FontWizard via `topic:windows-customization`; `windows theme created:>DATE` returns look-alike lure repos, ignore. 6 Dec: clipy, WSM, Nectar, Flylet. 5 Dec: Wireless-Device-Battery-Monitor (6.3k stars), WinRust, tuios |
| Hacker News (Show page; hn.nuxt.dev mirror) | 2026-12-09 | 2 | `shownew` refused 10 Dec (fetch permission not answered); `/front` and `/show` refused 5 and 9 Dec. Times are relative | Screenpipe Launch HN via mirror (absolute date unverified) |
| Lobsters | — | 0 | No (permission not granted 3 Dec) | |
| Product Hunt | 2026-11-27 | 1 | Yes | Only months-old screenshot launches (again 4 Dec, undated) |
| AlternativeTo news | 2026-12-07 | 2 | Yes | 7 Dec: Start11 v3 feature list and comments (6 Nov). Shottr 1.10 (12 Nov) |
| TechSmith support (Snagit version history) | 2026-12-04 | 1 | Yes | Snagit 2026.4 (6 Oct) is latest; nothing new |
| WebView2 runtime release notes (`/release-notes/runtime/`) | 2026-12-04 | 1 | Yes (titles and dates only) | 158 stable and 159 preview, 21 Nov |
| GitLab advisory DB / lilting.ch (crate CVEs) | 2026-12-06 | 2 | Yes | 6 Dec: Tauri CVE-2026-42184 range; 4 Dec: zip CVE fixed versions |
| Seelen UI release pages (seelen.io) | 2026-12-07 | 2 | Yes (dated by asset list) | 2.8.12: Dock per workspace, Bluetooth battery, WinUI 3 topmost fix |
| PR Newswire via Morningstar (Stardock press releases) | 2026-12-05 | 1 | Yes | Start11 v3 preview (4 Nov) |
| Stardock product and news pages | 2026-12-05 | 1 | Yes | AltTabby features and beta date |
| NT Compatible | 2026-12-05 | 1 | Yes (secondary) | Insider build roundup with items not in Microsoft's notes; mark them unverified |
| Microsoft Tech Community discussions | 2026-12-05 | 1 | Yes | Old, low-engagement posts; weak evidence only |
| newreleases.io (GlazeWM, komorebi) | — | 0 | Yes, relative dates | Nothing new for either on 5 Dec |
| OpenCVE vendor page (`app.opencve.io/cve/?vendor=tauri`) + SentinelOne CVE pages | 2026-12-06 | 1 | Yes | One page lists every Tauri CVE with severity; SentinelOne gives affected ranges and opt-in mitigations (updater `requireSignedVersion`) |
| WindowsForum news | 2026-12-06 | 1 | Partly: 7 Dec two articles refused (fetch permission not granted); windowsnews.ai links redirect here | Copilot Code preview details with Microsoft citations |
| Microsoft release health (26H1 status page) | 2026-12-06 | 1 | Yes | No taskbar/Explorer/WebView2 known issues open (updated 25 Nov) |
| MakeUseOf | 2026-12-06 | 1 | Yes (secondary) | KB5132057 Show Desktop and pointer bugs from Reddit reports |
| Windows Mode (`windowsmode.com`) Insider roundups | 2026-12-07 | 1 | Yes | Dated one-page summary of all five 4 Dec builds with exact numbers (autohide taskbar, preview corner fix) |
| Microsoft Learn PowerToys docs (Command Palette Dock) | 2026-12-07 | 1 | Yes | AppBar space reservation, per-monitor bands, auto-hide fallback; docs, not a release |
| Steam store (dock apps: Dockable, MyDockFinder) | 2026-12-07 | 1 | Yes (app IDs can resolve to a different app) | Paid indie docks and their selling points |
| Tauri release pages (`v2.tauri.app/release/tauri/<ver>/`) | 2026-12-07 | 1 | Yes | Dated full notes for 2.13.0 (28 Nov) |
| Pureinfotech Substack | 2026-12-07 | 1 | Yes (stored copy) | Weekly Windows roundup; source for the taskbar "previews as a list" build |
| HelpDeskGeek | 2026-12-08 | 1 | Yes on 8 Dec (undated articles) | Insider Beta notes: capture indicator turns red |
| This repo's scheduled CI (`audit`, `robustness` job logs via `gh api …/actions/jobs/<id>/logs`) | 2026-12-10 | 3 | Yes | 10 Dec: robustness red an eighth night (theme-switch card jump); the "control (must be flagged)" FAIL line is the test's own control. 8 Dec: `serde_json` advisories. Check every day |
| Reddit mirror `r.datuan.dev/r/<sub>` | 2026-12-08 | 1 | Partly: r/unixporn read (stored copy, ages unverified, no comment counts or links); r/desktops and r/Windows11 refused (fetch permission) | Only Reddit page read in two weeks |
| Lively Wallpaper changelog (rocksdanister.com/lively/changelog) | 2026-12-08 | 1 | Yes, but undated | WebView2 web wallpapers, dark/light, per-screen pause |
| Cybersecurity News / Shazoo (Wallpaper Engine malware) | 2026-12-08 | 1 | Yes | Jun–Jul 2026 Workshop malware and the end of .exe wallpapers |
| Stardock WindowBlinds history | 2026-12-08 | 0 | Yes | Still 11.07 (Sep 2025); nothing new |
| Phoronix | 2026-12-08 | 1 | Partly: Hyprland 0.57 read; Plasma 6.8.4 site error | |
| Windows Latest | 2026-12-08 | 1 | Yes | Microsoft won't add transparency controls (10 Aug) |
| LM Studio changelog (`lmstudio.ai/changelog`) | 2026-12-09 | 1 | Yes (the default tab is the "Bionic" app; `/changelog/lmstudio` is LM Studio itself) | Bionic 1.2.4–1.2.5 (3–5 Dec): connectors, post-quantum TLS for MCP |
| releases.sh (Ollama) | 2026-12-09 | 1 | Yes (stored copy) | 0.40.21 (4 Dec) Qwen4-35B-A3B; third-party summaries |
| HN mirrors (hn.svelte.dev, zeli.app) | 2026-12-09 | 1 | Yes | BetterWispr 204 pts / 124 comments; Yap 104 pts |
| Anthropic news (`anthropic.com/news`) | 2026-12-09 | 0 | Yes (stored copy; one 8 Dec item had no visible title) | Nothing desktop- or MCP-related 1–9 Dec |
| Pureinfotech (Windows update write-ups) | 2026-12-10 | 1 | Yes | 26H1 December update KB5135564 (8 Dec): redesigned right-click menu with "Customize menu"; URL slug and KB number differ |
| windhawk-mods PR search (`repo:ramensoftware/windhawk-mods is:pr created:>DATE`) | 2026-12-10 | 1 | Yes | New mods are countable demand: 104 PRs 5–10 Dec (Peek Desktop, click-through taskbar dock, desktop icon tint) |
| Neowin / TechPowerUp | — | 0 | No on 10 Dec (Neowin site error; TechPowerUp robots-disallowed) | Use Pureinfotech or Microsoft Learn instead |
| Windows Central ("December Insider update") | — | 0 | Yes | The top search hit is from Dec 2025; check the date before citing |
