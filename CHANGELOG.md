# Changelog

All notable changes to Lens are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). Pre-1.0 releases may change settings formats; Lens backs
up and migrates `%APPDATA%\LensUI` where it can.

## [Unreleased]

### Added
- **Sleep, Restart and Shut down from the Dock's gear.** Settings' Quick page has the same quiet
  power row as Quick Settings and Search. Restart and Shut down ask for a second click first.
- **Every flyout wears the Dock's style.** The Dock's finish and rim now dress every menu and
  flyout on the desktop: Quick settings, the launcher, search, widgets, the desktop drawer,
  Overview, notifications, Lens Mini, the edge shelf, Magic, Magic Search, the selection bar, Lens
  Magic, Magic Start and the window size flyout. Pick Saddle and the desktop is stitched leather;
  pick Paper and every flyout is paper, with text and switches fitted to it in a dark or a light
  theme. Classic keeps your theme's own look. Changes show at once, with no restart.
- **Lens Browser is one click away after install.** It is pinned first on the Dock (new installs,
  and once on existing Docks; unpin it like any app and it stays gone), and the installer adds a
  "Lens Browser" shortcut to the Start menu and, on a fresh install, the desktop. The Dock pin shows
  the running mark while the browser is open. `lens-ui.exe --open-browser` opens it from anywhere.
- **Simple and Advanced desktop cleanup.** Organise your desktop now opens in Simple mode: one
  tidy-up that puts loose files into a folder for each type on your Desktop, shown as folder tiles
  with a before and after count. Tap a folder to leave it out, then Tidy. Advanced keeps every
  choice, now in plain steps (Sort by, Put them in, Leave where they are), with full file names and
  long folders folded. Nothing moves until you press the button, and Undo puts everything back.
- **Desktop icons can stay clear of the Dock and Top Bar.** With the Windows taskbar hidden,
  Windows lays desktop icons out under the Dock and the Top Bar. Turn on **Keep icons clear of the
  Dock** in the Desktop drawer and Lens moves only the icons a bar really covers to the nearest free
  spot on the same display, and puts each one back where you had it when the bar moves, when you
  turn it off, or when Lens closes. It is off by default, so your own icon layout is never touched
  unless you ask. Icons you move yourself are left alone, and nothing is ever stacked or sent to
  another display.
- **Connect AI to Lens Magic in one pop-out.** Picking Claude (Settings › Lens Magic, Simple or
  Advanced, or the engine name in the Magic flyout) opens a pop-out that shows each way to reach
  Claude, who pays and exactly how it connects: the **Claude app on your Claude plan** (one press
  adds Lens's connector; every Magic ask then opens Claude with the question typed), **Claude Code
  on your Claude plan**, or **inside Lens with an API key**. Lens never handles your Claude sign-in,
  as Anthropic's terms require. An **Other AI apps** tab gives copy-ready setup for Codex CLI, VS
  Code and any MCP app. Choosing Claude without a way to reach it no longer leaves every ask failing.
- **Theme looks: sixteen complete desktops.** Every look in the website's "Looks people build"
  gallery is now a built-in theme (Settings › Appearance › Browse all › **Looks**): Neon Tiles, Ember
  Terminal, Frost Glass, Quiet Hills, Sky Glass, Meadow Blue, Silk Bloom, Gel Candy, Dune Studio,
  Phosphor, Bevel 95, Vapor Sunset, Pixel Quest, Ink Wave, Riso Bloom and Night Signal. A look goes
  beyond colours: its own fonts (including an original pixel face), scanlines, grain, paper and
  halftone textures, phosphor and neon glows, raised bevels, hard print shadows, gradient and gel
  title bars, and a styled Top Bar and Dock plate. Each comes with a matching Backdrop Lab wallpaper
  and Dock style, offered as one-click buttons on the Current theme card (never applied for you).
  Looks travel in `.lenstheme` files and every field is validated on import; there is still no
  custom CSS. See docs/THEME_LOOKS.md.
- **Six new Backdrop Lab looks:** Layered hills, Print wave, Sunset grid, Night skyline, Silk ribbon
  and Phosphor screen, plus a Looks preset group.
- **Restart to update in Settings.** When a Lens update is available, coming in or ready, Settings
  shows it in a row pinned under the page header on every page, with Get the update or Restart to
  update. It no longer depends on the Top Bar, so people who turn the Top Bar off still see it.
  Works for installed copies and for Lens run from the source folder.
- **Real Windows icons in Lens file lists.** The Desktop drawer, Organise, Dock search, the Launcher
  and the Palette now show the icons File Explorer shows: proper folders, app and file-type icons,
  and previews of pictures and videos. Settings › Appearance › Dock and app icons › **File and folder
  icons** switches back to Lens's minimal line icons. Icons load in the background and are cached,
  so lists never wait on them.
- **Lens Mobile.** Use your phone as a trackpad, keyboard and remote (Settings > Lens Mobile, off
  by default). Scan a QR code and the page opens in the phone's browser, with no app to install
  and no account. It has a trackpad with two- and three-finger gestures, a keyboard that types into
  any app, music and slide remotes, your apps and windows, Lens actions, and hold-to-talk voice.
  It works on your home network only, and every message is encrypted with a key from the QR code.
  Each paired phone gets a fresh key of its own, and a Remote only level blocks the pointer and
  typing. See docs/MOBILE.md.
- **Camera gestures (preview).** Wake Lens with an open palm, then swipe to change desktop, swipe
  up for the Overview, pinch to play or pause, or point to start voice. A fist stops watching for
  10 minutes. Off by default, and by default the camera is only on while media plays. Hands are
  recognised on your PC with the bundled MediaPipe model, and video is never saved or sent. Practice
  shows what Lens sees. See docs/GESTURES.md.
- **Lens Arcade.** Three party games, Star Catcher, Paddle Duel and Lens Says. Play them with phones,
  your hand or the keyboard.
- **A new lesson, Phone & gestures,** walks through pairing, the trackpad, gestures and the Arcade.
- **Lens Magic is Lens's AI, everywhere.** *A little magic across your desktop. Any model. Your PC.
  No telemetry, ever.* One name for the AI across the orb, Lens Command, the Magic menu, Magic snip,
  Magic Search and the dock, and Settings › AI & Command is now **Settings › Lens Magic**, opening on
  **Meet Lens Magic** (the four promises and where Magic lives, each with "How we know").
- **Any model you choose.** Beside Claude and local models, Lens Magic can use OpenAI, Google Gemini,
  OpenRouter, Groq or Mistral with your own key (one encrypted key per service, any model name).
  They count as cloud, so Local only refuses them and Ask each time asks first.
- **Make it yours: routines and skills.** Routines are a name and a few plain steps ("do not
  disturb for 60 minutes", "volume 20"), checked as you type and run from the orb, by typing the
  name in Lens Command, or from Settings; steps that need your OK still ask. Skills are
  instructions Lens Magic follows while they're on, and import and export as SKILL.md files. Both
  live in one file on your PC, and Reset deletes it. Lens Magic doesn't learn from you on its own.
- **Organise your desktop.** The Desktop drawer has an Organise view: sort by file type, by date,
  or with folders Lens Magic suggests from item names (any AI you pick, off until you turn it on,
  names only, never contents). Choose Lens groups (nothing moves), folders on the Desktop, or your
  Windows folders (Pictures, Documents, Videos, Music, Downloads). Every move is shown first; untick
  or retarget any item, rename or add folders, then approve. Nothing is ever overwritten or deleted,
  and every run can be undone from the drawer or Recent changes, even after a restart.
- **A clearer Desktop drawer.** Tucking the desktop icons away is now a labelled card at the top,
  with Groups, Types and List views, sorting by name, date, size or kind, search with Enter to open,
  Show in File Explorer and Copy path on right-click, and a full group editor (rename, colour, what
  it collects, order, remove). Items on a OneDrive Desktop now show up.
- **Lens Magic.** The "?" on the Top Bar is now the Lens orb. It opens a flyout with help and
  actions for what's on screen: commands that fit the app you're in (summarise a page, explain an
  error, review code), window actions (snap, maximise, next display, keep on top, snip it), an Ask
  box with voice, quick actions, the Guide's answers with "Show me", tips and your shortcuts.
  Asking goes through Lens Command, so it uses your chosen AI, the safety check and approvals.
- **Make your desktop, in setup.** One setup page builds your Dock and desktop on a live preview:
  Dock style, finish and edge, which side and which displays, a living wallpaper, the Top Bar and
  widgets. It replaces the separate Dock, Wallpaper and Widgets pages.
- **Help along the way.** Short first-time hints in Lens Magic, Command and Settings that show once
  and can all be turned off with one switch, styled tooltips, and empty screens that say how they
  fill up.
- **Dock finishes, with flat Matte as the new default.** A new Finish setting (Settings > Dock)
  changes what the Dock is made of, with any Dock style: 24 original finishes in four even families
  of six, each clearly different at a glance. Everyday (Matte, Classic, Paper, Slate, Navy,
  Plum), Glass & light (Frost, Smoked Glass, Bare, Hairline, Sky, Prism), Bold (Neon, Pods, Bezel,
  Soft Clay, Tint, Gel) and Materials (Brushed, Carbon, Oak, Saddle leather, Porcelain with gold
  inlay, Enamel pins). New installs start on Matte, a flat plate in the theme's colours (Make your
  desktop still offers every finish on first run); anyone already on Classic, the original glossy
  look, keeps it. The picker shows one family at a time over a colourful stand-in wallpaper, so
  glass and plate-less finishes show what they do. App icons always stay in full colour.
- **Dock finishes everywhere.** The finish picker sits near the top of Appearance, under Current
  theme, and in Simple mode (Appearance and Dock & Bar), as well as in Dock & Bar.
- **Dock & Bar, tidied for new users.** Four quick looks (Lens, Glass, Taskbar, Minimal) with live
  previews come first, then Look (style, finish and rim) is open, and Layout and Behaviour fold
  away behind a one-line summary, with Advanced last. Every setting is still there.
- **Dock icon spacing and running-app marks.** Dock & Bar › Layout adds Icon spacing (compact, normal,
  roomy) and Behaviour adds Running app marks (a line, a dot, or none; an app asking for attention still shows its
  mark). Lens Magic and Command can change both.
- **Dock rims.** Five rim treatments (Chamfer, Pillow, Trench, Groove, Razor) that layer over any
  finish.
- **Dock finishes reach the Dock's flyouts.** Tooltips, the app menu, window and music previews,
  notices, the find chip, the AI drop menu, the voice Dock's cards, the joined search panel and
  Quick Settings opened from the Dock now wear the Dock's finish, edge and text colours, always on a
  solid base so they stay readable over any wallpaper.
- **A claims register.** docs/claims.md lists every "never", "nothing" and "always" in the README, the privacy policy and the website with the test or code that makes it true, and a test fails when one is added without a row. Five claims that had drifted were corrected: speech-model downloads are now checksum-pinned, paying in Lens Browser can be allowed for one task, low-risk AI steps run without a card, and the update check is on by default (hourly on the main channel) and is named in the privacy policy.
- **A privacy policy and a list of every network address.** PRIVACY.md says what stays on your
  PC and every way Lens uses the internet; docs/network.md lists every host in Lens's code with
  what uses it and when, and a test fails the build when code adds a host that isn't listed.
- **Search quick wins.** Every search box understands filter chips (`Files: budget`,
  `Images:`, `Settings:` to browse them all), Tab to complete in the Launcher and Dock, about 40
  everyday phrases that lead to the right Windows setting ("make text bigger"), and new instant
  answers: days until or since a date, time in a city or between cities, and percentages. The
  Launcher's home view offers the chips as buttons under **Search only**. See docs/SEARCH.md.
- **Turn on voice.** Settings › Voice finds whisper.cpp on this PC or downloads checked copies
  (about 150 MB), tests the microphone, asks how you want to start a command and suggests three
  to try. No file picking needed.
- **Connect Claude in one click.** Settings › AI & Command › Connect Claude has one button each
  for Claude Desktop and Claude Code. It turns on Connections from AI apps, adds Lens to Claude
  Desktop's config (the same backed-up edit as before) or runs `claude mcp add` for Claude Code,
  and then shows whether Claude is connected and when it last used Lens. **What Claude may do**
  offers three presets: Look only, Ask before changes (the default) and Trusted with undo.
- **Hold to size (preview, off by default).** Turn on Settings › Windows › Hold the green button
  for sizes. Then press and hold (or right-click) a window's green button to get halves, thirds,
  two thirds, quarters, centred, almost maximised, exact sizes (720p, 900p, 1080p or your own),
  moving it to another monitor, Restore, and Windows' snap layouts. A plain click still maximises.

- **winget manifests with every release.** The release build writes the three winget manifests
  for the installer and attaches them to the release, ready to submit (docs/RELEASING.md).
- **A notice when WebView2 is too old.** Every Lens window is a WebView2 page; if this PC's
  runtime is older than 120, Lens still starts and one notice says so, with where to get the
  current one.
- **The failsafe suite covers a first start.** A new scenario starts Lens with setup pending and
  the real first-run windows (setup, then the Lens Browser welcome), saves settings while they are
  open and checks Lens stays up. The earlier failure there was a main-thread stack overflow on a
  settings save, fixed by the 8 MB stack Windows builds already link.

### Changed
- **No Lens Magic button on the Dock.** Lens Magic lives in the Top Bar orb, its keyboard shortcut
  and Lens Browser; the Dock's sparkle (and dropping files on it) is gone, also from existing Docks.
  Ask in the Dock's search field (Tab) still works.
- **Lens Magic wears the Lens orb.** "Let Lens Magic suggest folders" in the Desktop drawer, its
  method tile, the Magic Search pop-out header, the Ask panel header and the "Lens Magic is on" card
  now show Lens's own orb instead of a generic purple bubble with a white sparkle. The Organise
  "Done" mark is a matte disc with an emerald check. DESIGN.md §2.4; a test keeps gradient icon
  bubbles out of the app.
- **A calmer Desktop drawer.** The big icons card is now one button in the header ("Tuck away" or
  "Show icons"), and the view, sort and group options sit in a single View menu beside search, so
  your desktop starts right under the header. Groups are plain sections instead of boxes, four
  items to a row, with names shown the way File Explorer shows them (no ".exe" or ".lnk"). "Keep
  icons clear of the Dock" is one quiet line, and Organise desktop is a plain button.
- **Smoother animations everywhere.** Pop-outs, flyouts, the Desktop drawer, menus, toasts, Magic,
  Snip, Settings page changes and the Dock and Top Bar sliding back in now open on a gentle spring
  and close softly, instead of snapping open and shut. They still feel quick: everything is readable
  in about a tenth of a second. Reduced motion still turns them off.
- **Every display now means a Dock on every monitor.** Instead of one Dock that flies to whichever
  screen the pointer is on, each display has its own Dock that works there by itself: it auto-hides
  against the windows on that display, and its apps, hover cards, menus and live previews open on
  that screen. Plugging in, unplugging or rescaling a display adds, closes or moves its Dock within
  a couple of seconds, without touching the others. The Top Bars on other displays also stop
  reacting to each other's auto-hide. Settings and Search opened from another display's Dock still
  open on the main display for now.
- **Living themes and Playground leave Settings.** The nine living packs are no longer listed in the theme gallery (old settings and files that name one still load it), the Living desktop section is gone from Settings › Desktop, and the wallpaper library lists Backdrop Lab looks only. The Sky featured look is now Midnight. Lens Command and voice play Backdrop Lab looks by name ("play the lagoon backdrop", "night drive"); old scene names such as "show the aurora scene" play the look that replaced them. The Guide's living desktop lesson now covers Backdrop Lab. The Animated backdrop (Theme glow) switch is gone from Appearance and from setup's extras, and the simple Settings view offers a moving Backdrop Lab wallpaper instead of a living one.
- **Customise reads at a glance.** Settings › Appearance › Customise is now three groups (Lens itself, Your desktop, Your theme). Each row says what it changes under its title and sums up the current choice in plain words, such as "Classic buttons: minimise, maximise, close · thin border" instead of "Hairline · Classic · Y-G-R". Accessibility moved to its own strip above Customise. Theme glow and the Living themes block are gone, now that moving wallpapers live in Backdrop Lab. Search still finds each row by its old name.
- **Backdrop Lab is the one animated desktop.** On the first start of 0.6, a Playground scene,
  Theme glow or living wallpaper becomes the closest Backdrop Lab look (Aurora becomes Polar Curtain,
  Rain becomes Moon Sea, and so on), a living theme becomes the closest regular theme, and the
  cursor-reactive extras go off. One notification says what changed; Settings › Appearance ›
  Wallpaper has **Pick another** and **Undo for now**, which puts the old settings back until the
  next update. Setup's wallpaper step now offers Backdrop Lab looks. Old names ("aurora wallpaper")
  still work and pick the matching look.
- **Dock finish in Customise.** Settings › Appearance › Customise has a Dock finish row under
  Lens itself, with the Everyday finishes and every rim, and a summary such as "Grove · chamfer
  rim". The full list stays in Dock & Bar.
- **Lens Browser and Lens Magic ask with the shared approval card.** The browser agent's "Needs
  your OK" and Magic's assistant steps and "Close this window?" now use the same card as Command,
  voice and the Dock: payments show the amount big with only the card's last four digits and need
  a hold, messages show who they go to and the exact text, and a click shows a drawing of the
  button from the page's own label and colours.

### Security
- **Voice goes through the shared safety check.** Every step a spoken command would run is now
  asked of the same check that MCP clients and the assistant use. Anything it refuses is refused
  out loud, and anything it wants confirmed becomes a "say yes or no" with the reason.
- **`lens://` links from web pages always wait for you.** Any page can open a `lens://` link, so
  a question that arrives that way is scanned like page text (instructions aimed at the AI are set
  aside) and never runs without a click in Lens, even with a local model.
- **Magic Search scans web results.** The snippets it cites now go through the safety check
  before the model reads them.

### Fixed
- **Settings you click stick.** A slider or picker that saves a moment after you let go no longer
  undoes a switch you clicked in that moment, and closing Settings on the Dock (or changing page)
  straight after a change still saves it.
- The window size flyout (hold the green button) now follows your theme; it was always dark.
- **Links from other apps open in a running Lens Browser.** With Lens Browser picked as the Windows
  default browser and Lens already running, a link was refused instead of opening in a new tab.
- **Search finds apps first.** Typing an app's name in the search bubble (or the Dock search) now
  lists the app, open windows, Windows Settings pages and Lens actions above every file and folder,
  however recent the files are or how often you opened them. Microsoft Store apps with no Start-menu
  shortcut, such as Claude, WhatsApp and Calculator, are now found too, with their real icons. The
  app list is kept ready in the background, so apps show the moment you type and files follow below.
- **Snip leaves full-screen games alone.** With a full-screen game in front, Snip no longer puts
  its overlay over it (that knocked the game out of focus). It snips that screen straight to the
  clipboard and says so beside the Dock. If Windows won't let apps read the game, the note says
  so instead. The Snip editor also makes sure it has the keyboard when it opens, so Esc closes it
  straight away.
- **Snip no longer freezes the desktop; it now works like Snipping Tool.** Snip used to put a web
  page over the whole screen, and on multi-display PCs with mixed scaling that locked up Lens,
  stopped every Lens window and the mouse. The selection is now a native overlay, one window per
  display on its own thread: the screen freezes and dims at once, pick Rectangle, Window, Full
  screen or Freeform (plus Scrolling and Record) from the toolbar, and Esc, right-click or ✕ always
  gets out. The snip goes straight to the clipboard and opens in the editor, now an ordinary window
  you can move, with blur, markup, send and a new **Magic** section (copy text, summarise,
  translate, explain code, open links, copy tables as CSV). If the overlay can't open, Windows'
  Snipping Tool opens instead.
- **Opening Lens no longer freezes every Lens window for seconds.** Checking which catalogue
  apps are installed ran winget on Lens's main thread at start-up (5.6 s on Campton's PC); it and
  the installed-app icon lookups now run in the background.
- **Starting Lens is one quiet step.** Windows stays as it was while Lens starts, with only a small
  centred loading bar on screen; every Lens window loads hidden. When the Dock, Top Bar and desktop
  tab are all ready they appear together and the taskbar goes in the same moment, with no pop-in.
  Settings no longer opens by itself on every start, and first-run setup waits for the switch. Each
  update to the main channel now also waits for the full Windows feature run on that commit.
- **Restart to update no longer shakes the desktop.** The new Lens loads hidden while the old one
  stays as it was, then takes its place in one step. Other apps' windows stop jumping: Lens only
  touches the taskbar when it isn't already as asked (each change made Windows re-lay-out every
  maximised window, also on every settings save), and windows keep their styling across the
  switch instead of being restyled twice. A Windows test runs the switch (`restart_lens_cmd`) and
  fails on any moved window, pop-in or gap.
- **Lens no longer gives up on the Dock and Top Bar while the PC is busy.** While a source folder
  rebuilt itself for an update, Lens's main thread stalled, the Dock, Top Bar and desktop tab could
  not answer, and the load guard gave up on them, brought the Windows taskbar back and asked for a
  restart (which failed the same way until the build ended). A stuck main thread no longer counts
  against a page's start-up time, pages get three times as long while Lens is compiling, and after
  giving up the guard keeps retrying quietly and puts the Dock back by itself.
- **Lens starts faster.** The Dock and Top Bar load first; the dozen other start-up windows are
  built once both are ready, instead of all competing at once.
- **A build that doesn't start never reaches anyone.** A Windows start-up smoke (three starts and
  one with every core busy, each within its time budget, no load guard retries) runs on every PR,
  and on the exact exe before the main channel or a release publishes it. Restart to update in a
  source folder only goes as far as the last commit that passed it. DESIGN.md §9 sets out the
  quality gate for every merge and update.
- **Settings stays open while you use it.** Settings opened from the Dock often doesn't take the
  keyboard focus (the app you were in keeps it), and the Dock auto-hid 1.5 s after the pointer left
  it, taking Settings along, even with the pointer on Settings. The Dock now stays while Settings
  sits on it or the pointer is over it, on every display; Settings closes on its own pop-out delay
  as before. Settings dragged off the Dock no longer closes when the Dock hides.
- **The Lens Magic orb in the Top Bar is crisp and colourful.** At 16 px the orb shrank its big
  look, a nebula floating in a dark lens with three sparkles, into a muddy dark smudge. Orbs of 24 px
  and under now take a small pose of their own: colour fills the disc, with no blur, a single glint
  and a thin rim. The orb sheet visual test now also covers 200 % scaling.
- **Things open on the display you opened them from.** Clicking Settings on another display's Dock
  opened it on the main display. Settings, Quick settings, Search, the Widget drawer, the Launcher,
  Overview, Lens Command, Lens setup, the Arcade and the other Lens windows now open on the display
  you clicked or pressed from, and pop-outs join that display's own Dock (which keeps itself shown
  while they are open). DESIGN.md is reworked around ten principles, with a new section on many
  displays.
- **Settings stays open with a Dock on every display.** The Dock on another monitor, while hidden,
  closed Settings a moment after it opened (often just as you moved the pointer over it). Only the
  Dock Settings was opened from, as it hides, closes Settings now.
- **The Dock keeps seeing new windows while a Lens flyout is busy.** Refreshing the window list
  read the titles of Lens's own windows, which waits on Lens's main thread; while Settings or Search
  was busy (for example while you hovered it), the list stopped updating and windows opened from
  there never showed up. Lens's own windows are now skipped before any title is read, and restyling
  other apps' windows moved off the tracking thread, so a slow app can't stall it either.
- **A change in Settings no longer gets undone by another Lens window.** Each window used to save
  its whole copy of the settings, so the Dock, Top Bar or a flyout holding an older copy could put
  back a switch you had just flipped. Windows now save only what they changed.
- **One busy moment no longer reloads the Dock, Top Bar and desktop tab.** When Lens's main thread
  was held up (after a snip, for example), the load guard took every page for dead and reloaded
  them, losing their state. It now waits the stall out, and Lens's log names what held the main
  thread. Stopping a recording, trimming it and listing microphones no longer freeze every Lens
  window while ffmpeg runs.
- **No more stray lines behind the window buttons.** Lens's coloured dots on other apps' title
  bars could sit on light lines or a darker band when Lens read the title bar's colour while the
  window was still animating (after a maximise or snap). Lens now checks that read against the title
  bar beside the buttons and only paints colours that match it.
- **No dark flash on the theme you pick.** Clicking a theme card no longer briefly darkens the
  card as it springs back.
- **Updating a dev build no longer stops at 5%.** Moving the folder to main made `tauri dev` kill
  Lens and recompile while every window reloaded. The new version is now checked out and built
  beside the dev build while it keeps running, then Update ready switches to it in a second.
- **An update cut short leaves a Lens that starts.** If the PC signed out or slept during an update
  build, the source folder was left with no `lens-ui.exe`. A copy of the running Lens now stays in
  place until the new one replaces it, and the build no longer stops when Lens goes away.
- **Updating looks steady from start to finish.** The Top Bar update pill keeps the same width
  while the percentage climbs, fades in instead of popping up, and stays at full strength while
  Lens switches over. If an update can't finish, the pill says "Update didn't finish" and opens
  Updates instead of showing a long error. The Updates page counts up in step with the Top Bar
  ring, and the ring's time estimate is now remembered after the first update.
- **Lens Magic and Lens Mini open in the right place on every display.** On a display set with
  mixed scaling, the Lens Magic flyout on another display's Top Bar (and Lens Mini from another
  display's Dock) worked out the button's position wrongly and opened at the display's edge.
- **Lyrics on the desktop work.** The lyrics line window wasn't allowed to call Lens, so it never
  got the song or its lyrics. A test now checks that every Lens window is allowed.
- **Snip no longer freezes a multi-display PC.** The snip overlay used to open as one window over
  every display, and its page asked for the frozen picture on Lens's main thread, so on a big
  display set Lens stalled under an always-on-top window that took every click. Snip now opens on
  the display under the pointer (All screens still captures every display), the heavy work runs
  off the main thread, Esc always closes it, and the overlay takes itself down if its page doesn't
  answer within a few seconds.
- **Window buttons on other apps no longer pick up a wrong-coloured box or glitch.** The coloured
  dots read their background from a strip of title bar beside them, and where an app put a button,
  pill, search box, account picture or tab there, the whole box took that element's colour (an
  olive box on a dark title bar). The overlay now reads the title bar under itself while hidden
  (new windows, after every maximise, snap or resize), learns which strips beside it are plain
  title bar row by row, and only follows those; content appearing in a strip later is ignored.
  Native buttons wider than Windows' standard three are fully covered (no sliver beside the dots),
  the dots keep the window's scale, child-window event storms no longer make the dots trail, and
  the dots hide the moment a window is hidden, closed or moved to another virtual desktop.
  The dots no longer flicker: a coalesced update is posted rather than timed (timers starved under a
  steady stream of window events), and a late or spurious hide event no longer blinks them off.
- **Settings › Appearance no longer jumps when you change theme.** A longer icon name in a light theme wrapped the Current theme facts onto a second line, and "Also use this accent in Windows" appeared and disappeared with the accent type. The facts stay on one line and the option stays put (greyed out with Windows' own accent). Found by the theme-switch check, which failed on main too.
- **The theme-switch perf check failed on slower CI runners** (main too): its baseline came from a fast runner (0 long tasks per switch, 51 ms). It is re-baselined from the slower runner's numbers (2 long tasks, 77 ms per switch at 4x CPU throttle), as the budget file's rule says.
- **Four Command and voice actions said they were done but changed nothing:** switching the Dock style ("make the dock slim"), showing all windows, playing a wallpaper look and calm mode. Each now does what it says, and a test fails if an action is added without a handler.
- **Errors you can see.** Buttons that failed without a word (open a folder, switch to a window,
  approve a step in Command, pack and wallpaper actions, and others) now say what went wrong.
  Windows without their own message area (Top Bar, Command) send the error to Lens notifications.
  A new check stops silent error handlers from being added.

## [0.5.0] - 2026-11-28

### Security
- **Shell Mode removed.** It wrote the per-user Winlogon `Shell` value that Windows reads while it
  signs you in; a Lens that was slow, killed or crashing at that moment could leave you with no
  desktop. Lens can no longer turn it on, and every start (including a sign-in that still launches
  Lens as the shell) removes a leftover override and hands the session to Explorer.
- **Folder icons only inside your user folder.** Lens refuses to write a desktop.ini or set the
  read-only bit on your profile folder itself, anything in AppData, drive roots or system folders.
- **Check-Windows-Sign-In.bat.** Reports a temporary profile, a `.bak` profile-list entry, a missing
  NTUSER.DAT, non-default HKLM Shell/Userinit, low disk space and recent User Profile Service errors,
  and removes a Lens shell override. It never writes HKLM or the profile list.

### Fixed
- **Updating a source folder is quiet and shows its progress.** It used to close Lens, open a
  PowerShell window and run `git pull`, which failed (with git's reason hidden) whenever the folder
  had a local edit, a file the build rewrites, or was on another branch. Now the Top Bar says
  **Update available**; one click gets and builds it in the background while you keep working, with
  a small ring and the percentage in the pill (no console window), then **Update ready**: clicking
  that restarts Lens into the new build in a few seconds. Lens sorts the folder out itself without
  losing anything (edits go to `git stash`, files in the way to `.dev\update-backup`, commits that
  would be left behind to a `lens-backup/...` branch). If something fails, Lens stays as it was and
  says why. "Get it ready" mode starts the build by itself. Signed updates show their download
  percentage the same way. The build runs at low priority with fewer parallel jobs so the desktop
  stays smooth, the ring glides instead of jumping, and clicking Update ready swaps in place: the
  old Dock stays on screen until the new one is ready (no empty desktop, no taskbar flash). If
  Lens closes while it builds, the new Lens starts by itself when the build is done.
- **Dock window previews you can actually reach.** Hovering an app with several windows showed
  their previews, but the card faded the moment the pointer reached a live picture and a click on it
  did nothing: the picture is a native window and it was taking the mouse. Previews are now
  click-through, the card waits a moment before closing and bridges the gap to its icon on every
  Dock edge, so you can hover, pick and click a window.
- **Switching between an app's windows.** Clicking the icon of an app whose window is in front now
  goes to its next window (as Alt+number did) instead of minimizing only that one.
- **Clicking outside Search, Quick Settings or Settings on the Dock closes it.** Lens now counts
  every click while one is open, so a quick click is never missed, and a click on an empty part of
  the Top Bar (which goes to the app behind) counts as outside.
- **The Top Bar's click-through halo is easier to see:** a soft ring around the see-through circle.
- **Dock previews stay put on the way up.** Moving from an icon up to its open preview card no
  longer swaps the card for the neighbouring app's when the pointer crosses that icon; sliding
  along the Dock still switches.
- **Setup fills the screen again.** The step list, Back and Next were unstyled on a real PC (the setup
  window never loaded its shared styles), so the slides sat in the top half of the screen. They now
  load with it; the footer stays at the bottom, type and demos grow on 1080p and larger screens, and
  What's new gets a big rainbow banner and cards with moving art that fill the screen.
- **Setup's controls sit where you expect.** Back and Next sit at the bottom corners with the steps as
  slim tabs between them (the current one a white line; click one to jump there), Skip setup is a
  quiet button top right, and the doubled Lens badge at the top is gone. The buttons are frosted
  glass, the What's new title is embossed and lifts under the mouse, and the Magic Mouse pad is a
  little Notes window to grab from, with a first hint and a finish.
- **Dock hover cards stay open when you move onto them.** Lens closed Dock menus whenever another
  app was in front, and the app you're using always is while a hover card is open, so the card
  vanished as the pointer reached it. Only an app taking the front after the card opened closes it.
- **A revealed Dock no longer slides away while you reach for it.** It stays while the pointer is
  anywhere in a band along its edge, not only over the Dock itself.
- **Extra Top Bars on other monitors hide and reveal on their own monitor,** instead of all appearing
  when you touch the top of one screen, and a hidden one no longer takes clicks.

### Changed
- **Every window you can see in the preview card is live.** The windows peeking in beside the
  current one are live pictures too, cut to what shows and dimmed. They are drawn by Windows itself:
  nothing is captured or polled.
- **Apps asking for attention glow, like on the Windows taskbar.** A soft glow in the attention
  colour pulses a few times and then stays until you open the app, and an auto-hidden Dock comes out
  for a few seconds so you see it.
- Power actions (Launcher, Search, Quick Settings, Account card) now call Windows directly
  (`LockWorkStation`, `SetSuspendState`, `ExitWindowsEx`) instead of starting `shutdown.exe` or
  `rundll32`. Restart and Shut down are never forced, so apps with unsaved work can still ask
  first, and Sleep no longer turns into hibernate on PCs where hibernation is on.
- **Setup wears Lens's space look.** The real Lens icon, drifting stars that lean a little toward your
  mouse, and a rainbow nebula, all still under reduced motion.
- **Recent files show real files and folders.** The Dock, launcher and palette recent lists no
  longer show Windows protocol shortcuts (`ms-screenclip---source=PrintScreen (428)`,
  `ms-gamingoverlay--…`), system, app-data or temp paths, download leftovers or shortcuts whose
  target is gone. Recent shortcuts are resolved to what they point at, repeats merge, a burst of
  screenshots folds into one Screenshots row, and rows rank by recency plus how often you went
  there, favouring files and named or project folders. Read only: Recent items are never changed.
- **Cleaner window titles.** Recent window rows drop browser and profile suffixes, notification
  counters and raw links, and cut long titles at a word with a closing quote; long file names keep
  their extension visible.
- **Themes: three dark and three light recommended,** including the new Lilac Dawn. Appearance
  (and Simple mode) opens on a Current theme card, Dock style previews show the real music card and
  glows, and light themes no longer lose the Quick settings icon.
- **The Desktop tab no longer hides your desktop icons when Lens starts.** Icons are tucked away only
  when you ask. Drag the tab anywhere (it snaps to edges and remembers its place), hold Alt to click
  through it to an icon underneath, and watch items fly out of the tab when the drawer opens.
- **"Every display" is the new name for "Follow the pointer", and the default.** Push the pointer into
  the bottom (or top) edge of any display and the Dock and Top Bar come there. Existing setups switch
  to it once unless you picked a specific display; Main display is still in Settings.

### Added
- **Lens Music says when it's off, and can cover Spotify.** Now Playing with Music off says so and
  offers Turn on Lens Music instead of "Nothing is playing". The Dock music card's glow pulses with
  the music at any volume, and the first time Spotify opens Lens asks once whether to cover it with
  Lens Music (Settings › Music has the switch).
- **Setup is now full-screen slides.** It opens by itself on the first launch in its own window,
  with big animated slides: Welcome, Dock, Colours, Lens Apps, Widgets, Your apps, Extras and
  Done. The Lens Apps slide puts a Lens Apps button on your Dock and says where else to find it;
  the Widgets slide puts widgets on your desktop; the last slide shows where everything lives,
  with Open buttons for Lens Apps and Lens Browser.
- **Lens Apps opens after your first setup.** The free tools are the first thing you see once setup
  closes; turn that off on the Apps page.
- **An optional Lens Apps icon on your desktop.** Off until you turn it on, in setup or in Settings ›
  Lens Apps (which also gains an Open window button). It opens Lens Apps, starting Lens first if it
  isn't running, and Remove all Lens changes and uninstalling take it away. `lens://apps` links
  open Lens Apps too.
- **Installed Lens updates on every push to main.** A new update channel, **Every update to main**
  (the default during the beta), checks hourly for a signed build of the latest main and shows
  Restart to update; **Releases only** keeps to published releases. Settings › About & Testing ›
  Updates. Starts once the project's updater signing key is set up (docs/RELEASING.md).
- **Restart to update for Lens run from the source folder.** A build made from a clone of the
  repository checks `origin/main` every 30 minutes; when main has new commits the Top Bar pill and
  Settings › Updates say **Restart to update**, which pulls, rebuilds and starts Lens again.
- **Lens Browser welcomes you.** After your first Lens setup (and the Lens Apps window it opens),
  Lens Browser opens on a new welcome: make it your default browser, take a five-slide tour, bring
  bookmarks and tabs from another browser, and see what's new (the AI beside the page, magic
  right-click, context, your own agents, colour).
- **Lens Browser can be your default browser.** Make it your default registers it with Windows
  (your account only) and opens Default apps on it; links from other apps then open in Lens
  Browser. Remove all Lens changes and the uninstaller take the registration out again.
- **12 stock themes, new-tab backdrops and tab colours** in Lens Browser's Make it yours, and a
  theme pick in setup. The new tab shows the Lens orb.
- **Sleep, Restart and Shut down in Search and Quick Settings.** A quiet row of power buttons now
  sits in the top bar Search panel, the Dock's search panel and the Quick Settings flyout.
  Restart and Shut down ask for a second click within 4 seconds, so a stray click can't end
  your session.
- **A first-run tour you can try.** Setup now sweeps through everything Lens does, with working copies
  on the slides: a Dock that magnifies and bounces, a Top Bar with Search (it does sums), Quick
  Settings and power, the calendar and the Desktop tab, a Magic Mouse practice pad, Lens Browser
  tabs, a Lens Music player with lyrics, and Command with the optional AI. None of them change your PC.
  "Quick setup" on the first slide keeps only the choices.
- **Live wallpapers in setup.** Pick Aurora, Starfield, Constellation, Flow, Ink, Rain, Sky clock or
  Theme glow from previews that run for real; the ones that follow the mouse react to yours. Your
  Windows wallpaper is never changed.
- **A What's new you'll notice.** After an update, setup opens on a screen-wide rainbow banner with
  big cards for what was added, each with a line or two on what it does and a small × to put it away,
  and everything else folded underneath.
- **Like Spotify songs from the Dock.** The music pop-out shows a + beside the song when Spotify is
  playing; it turns into a check once the song is in Liked Songs. Now Playing's heart shows whether
  a song is already liked.
- **Magic snip in Lens Browser: hold right-click, drag over anything.** Hold the right mouse button
  on a page and the pointer turns into the Magic pointer; drag over an area (or let go to use the
  thing under the pointer). Lens reads what's there and offers what fits in one flyout: text gets
  Copy, Summarise, Explain and Translate (moved up for another language); code gets Copy code,
  Explain and Check for bugs; a table copies as CSV or Markdown; a picture gets Copy, Save, Ask and
  Find similar; a video gets Record this clip, Grab this frame and Transcript; links open, preview
  or copy. Screenshot, record, pin and Shelf use Snip on that exact area. A quick right-click is
  unchanged. Every choice goes through the shared safety check, AI choices use your chosen AI
  helper, and a password field in the area is left out. Settings › Lens Browser › Hold right-click
  for Magic (on by default; the hold time is Magic Mouse's).

## [0.4.0] - 2026-11-27

### Installing
- **Download and install, no building needed.** The installer is on GitHub Releases: a per-user
  install with no admin prompt, a new dark Lens look on its pages, and WebView2 fetched when missing.
- **Uninstall puts Windows back.** Uninstalling from Settings › Apps first undoes every change Lens
  made (taskbar, desktop icons, start-with-Windows, shell mode, folder icons and the rest of Remove
  all Lens changes) and logs it to `%TEMP%\LensUI-uninstall.log`; "Delete the application data"
  also removes `%APPDATA%\LensUI`. Installing over a running Lens gives the taskbar back.
- **Building from source is faster and explains itself.** The final `lens-ui` step (530/532) no
  longer optimises and links Lens three times. `Build-Lens-UI.bat` checks every prerequisite and
  names the fix, prints progress during the long compile, keeps a full log in `build-logs\` and
  explains common failures (missing linker or SDK, out of memory, locked exe, disk, network).

### Added
- **Lens Apps updates: manual by default, automatic if you want it.** An app with a newer version
  shows "Update available" with a one-click Update. A new **Update apps automatically** switch in
  Settings › Apps (off by default) lets each check also update the apps Lens installed; apps you
  installed yourself always wait for you (B-122).
- **Website: icons on the tour tabs**, drawn like Lens's own app icons (a bold white glyph on a plain
  dark tile; Lens Browser keeps the Lens logo).
- **Link rules in Lens Browser.** Send links to a space by site ("github.com goes to Code"), by the
  app they came from ("links from Slack go to Work") or by words in the address. Arc's Air Traffic
  Control rules come over with an Arc import and leave with its undo.
- **`lens` on the command line, for your own Claude Code or Codex.** `lens-ui.exe --cli browse read`,
  `browse click 12`, `computer windows`… talk to the running Lens (MCP on), one client per terminal,
  through Lens's grants, approval card and page checks; sign-ins stay in Lens. Page outlines are
  compact (about the size of the page's plain text, with every control numbered). Setup for Claude
  Code and Codex and the measured token costs: docs/AGENT_CLI.md. Lens's MCP browser tools now reach
  the real Lens Browser.
- **Published Lens Browser benchmarks** (cold open, memory with 1 and 10 tabs, tab switch), measured
  on every pull request on CI's Windows runner, with the method and caveats: docs/BENCHMARKS.md.
- **What Lens Browser sends, spelled out**: filter lists, site icons and the update check, nothing
  else; Settings › Lens Browser › Privacy shows this session's requests.
- **Your accent, where it counts.** Pick an accent colour and Lens now shows it on the things that
  are on or selected: switches, the mark under a running app (the focused one in full), keyboard
  focus rings, sliders and meters, selected chips and tabs, the main button of a card or a setup
  step, and a soft wash on the selected row in Settings and Search. A new **Accent strength** choice
  in Settings › Appearance (Subtle, Balanced, Vivid; Balanced by default) shows a small sample of
  each before you choose. Lens keeps the accent's hue and adjusts its shade for the theme you're
  on, so it always reads (at least 3:1 as a control, 4.5:1 for text on it), checked for every
  theme and for any colour on the wheel. A white, black or grey accent shows no colour, so the
  default look is unchanged; High contrast keeps its plain chrome. Colours inside Lens only:
  nothing in Windows changes.
- **Your accent in Lens's own apps too.** Lens Browser, Lens Music, Cleaner, Lens Apps (and the
  apps it opens: Notes, Timer, Calculator…) and Snip now show your accent the same way Settings
  does: on switches, selected chips and tabs, the main button, focus rings, progress and meters,
  and the selected row, at your Accent strength, adjusted so it always reads (a navy accent on a
  dark theme, or a pale yellow on a light one, no longer disappears). Lens Music's artwork colours
  go through the same check, and "Theme follows music" now recolours these controls as well.
  Selected text uses your accent with readable text on it instead of a fixed blue. A white, black
  or grey accent shows no colour; High contrast is unchanged.
- **Lens Browser presses like the rest of Lens.** Every button, tab and row in Lens Browser uses the
  shared weighted press (light for rows and tabs, heavier for the main actions); Cleaner, Lens Apps
  and the Dock's music card no longer sink twice on a click.
- **The Dock presses like the rest of Lens.** Dock icons, the system area and the Dock's menu use
  the same weighted press as Settings; Settings and Quick settings grow out of the Dock button that
  opened them; the highlight in the Dock's search filters slides to the option you pick.
- **Lens Browser tab styles.** Make it yours › Tab position: Vertical (the sidebar) or Horizontal,
  with five styles drawn by Lens: Curved, Joined, Compact (one row, icon tabs), Dynamic (address
  bar, then tabs; the previous horizontal look) and Merged (the open tab is the address bar). Spaces,
  pinned tabs, folders (a dropdown chip), split view, the AI panel and the keyboard work in each.
- **A short Lens Browser setup on first open.** Bring your bookmarks and tabs (with a count first),
  pick how tabs look, choose ad blocking and a search engine (listed alphabetically, none
  recommended), and turn the AI panel on or off. Nothing changes until Done; Skip leaves
  everything as it was. Run it again from Settings › Lens Browser.
- **Lens Browser blocks ads and trackers inside pages.** Scripts, images and frames from ad and
  tracker hosts are filtered with EasyList and EasyPrivacy (downloaded weekly from easylist.to,
  credited in THIRD_PARTY_NOTICES) on top of Lens's own short list. A shield in the address bar
  shows how many requests were blocked on the page; click it to allow ads on that site. On by
  default; it only changes what Lens Browser's own tabs load. Not yet run on a real PC.
- **Split view in Lens Browser.** Drag a tab onto the page to open it beside the current one, or
  press Ctrl+Shift+S; Ctrl+Shift+X swaps sides; drag the divider (or use the arrow keys on it) to
  resize. Click into either page to work there. Not yet run on a real PC.
- **Real site icons in Lens Browser.** Lens fetches each site's icon once, from that site, and keeps
  it on this PC; the frame only ever sees a checked image. Letter icons when there is none, or
  with Settings › Lens Browser › Site icons off.
- **A fuller import from Arc and Zen.** Arc spaces keep their colour and emoji, nested folders, split
  views and the favourites row; Air Traffic Control rules are found and counted. Zen workspaces,
  essentials, folders and splits come over too. Still undoable in one step. (Ideas learned from
  Ardia; no code used.)
- **Immersive: Now Playing full screen (learned from Cider).** Big artwork, its colours drifting
  slowly behind it as soft gradients, and big synced lyrics with the line being sung bright. Open
  it from Now Playing (or F11 there), the Dock music card, or by typing "immersive" in Lens
  Command; Esc leaves. The cursor and controls hide after a few seconds without the mouse moving.
  It opens on the monitor you're using and never over a full-screen game or film, stays still
  when motion is reduced, and stops drawing while it's hidden. An optional sound glow is in
  Settings › Music › Tweaks.
- **Now Playing takes its colours from the artwork**, and only where they read: every accent is
  checked at 4.5:1 against the background it sits on, otherwise your theme accent is used. The
  window is matte now (no blurred copy of the cover, no glass panels).
- **Lyric timing per song.** −0.5 s / +0.5 s (or `[` / `]`) when a song's lyrics run early or
  late; Lens remembers it for that song.
- **Lyric translation (opt-in).** Settings › Music › Synced lyrics › Offer translations. Lens AI
  translates the lyric lines: your local model when one is running, otherwise the AI you chose,
  under its privacy mode ("Ask each time" asks first). It says who translated, keeps the result on
  this PC, and you can show the original, the translation or both.
- **Show what you're listening to on Discord (opt-in).** Through the Discord app on this PC only;
  Lens itself sends nothing over the internet. Needs your own Discord application ID; Private
  listening hides it.
- **Equalizer, the honest way.** Lens has no audio engine of its own, so Settings › Music ›
  Equalizer works with Equalizer APO (free, by Jonas Thedering): pick Flat, More bass, Clear
  voices, More treble or Late night and Lens switches its preset with one marked line; Off and
  Remove all Lens changes take it out again. Not installed? Get it from Lens Apps. Spatial sound
  opens Windows' Sound settings, because apps can't switch it.
- **Lens Remote (Tester mode preview).** Control the music from your phone on the same home
  network after scanning a one-time code. Off by default, home network only, stops by itself after
  10 minutes without use, with a "Remote on" pill in the Top Bar. It's plain HTTP on your network
  (no certificate is possible there), which is why it's a preview; Settings explains the limits.
- **Music setup and Tweaks.** A short three-step setup at the top of Settings › Music (skip it any
  time) and a Tweaks section that groups the advanced options.
- **Controls you can feel.** Buttons, tiles, chips, switches and rows in Settings, setup, Quick
  settings and Search now press like a well-made key: they sink the moment you press (mouse, touch
  or Space/Enter), stay visibly pressed for at least 90 ms even on the fastest click, and spring
  back with a small, damped settle. Three weights: rows and tabs only darken a step, buttons sink a
  little, primary and destructive actions sink deeper. A button that starts work stays pressed
  until it's done and shows a small spinner after 300 ms, without changing size. Switch knobs
  squash slightly as you press and travel with the spring; segmented choices slide their
  highlight to the new option; sliders grow a pixel while you hold them. With reduced motion,
  presses show only the colour step.
- **Things come from somewhere.** Quick settings and Search grow out of the Top Bar button that
  opened them and shrink back into it when they close; Settings pages and setup steps slide in the
  direction you're going. The windows themselves never move or resize during the motion.
- **Magic selection bar and Magic Search (off by default).** Turn it on in Settings › AI &
  Command › Selection bar. Select text anywhere and a small matte bar appears just below it:
  Cut, Copy and Paste (only when they'd work, sent to the app you're in, which keeps the focus),
  Magic Search, and up to nine of your own actions from the right-click catalogue, each with an
  optional hotkey (none by default, checked against Windows, Lens and app keys). It recognises
  links, e-mail addresses, sums, units, colours, paths and code and shows a one-line preview,
  worked out on this PC. **Magic Search** opens a pop-out by the selection with a short cited
  answer (your local model first; a cloud AI only as your AI settings allow, and it says which
  answered), web results from your Lens Browser search engine and Wikipedia, and matches from your
  Shelf, clipboard history, notes and recent files (found on this PC, never sent). Follow-ups,
  copy with or without sources, save to the Shelf or as a note, and replace the selection (asks
  first). Also from Command ("magic search …") and the Magic window. It works everywhere except
  terminals, consoles, remote-desktop and VM windows, password managers, password fields,
  elevated apps and games, and you can change the list. It replaces the selection bubble; if the
  bubble was on, the bar is on. Not yet confirmed on a real PC.
- **Lens Apps has a Library.** A second view next to Discover lists everything from the catalogue
  that's on this PC, with the installed version, what an update would bring ("4.5.1 → 4.5.3"), who
  made each app and its licence. **Update all** asks once, on the same approval card as everything
  else, and shows every app, its version change and its source; updates then run one at a time and
  any that hasn't started can be cancelled. Nothing updates by itself. If winget can't be asked,
  the Library says so instead of showing an empty list.
- **Credits and licences in plain words.** Every app page now has a "Credits and licence" section:
  who made it, where the source is, and what the licence means for you in one or two sentences
  (permissive, copyleft, network copyleft, weak copyleft, or free but not open source). When Lens
  hasn't read the licence in the project's own repository yet, it says that too. Cards and Library
  rows carry the same licence chip, and each page ends with "Names belong to each project. Lens
  isn't affiliated with them."
- **A real screenshot gallery on app pages.** Previous / next, dots and the arrow keys, with a line
  saying which project each image comes from. It moves on by itself only until you take over, never
  while the window is hidden, and not at all with reduced motion.
- **Remind me, on any to-do in Lens Notes.** A small bell at the end of an unticked to-do offers
  "In an hour", "This evening" and "Tomorrow morning" and sets a Lens Timer reminder named after the
  to-do. It rings whether or not Notes or Timer is open.
- **"Make stickies clickable" is a button in Lens Notes**, not only Ctrl+Shift+U, so a click-through
  sticky always has a visible way back.
- **Live text in Lens Snip.** In the studio, press L (or the new Select text tool) and the words
  Windows OCR found become selectable on the image: drag across them, double-click a line, or use
  the arrow keys with Shift. Copy just those words, highlight them, or hide them, each snapped to
  the text. Links, email addresses, phone numbers and sign-in codes in the snip get a one-press
  copy. Everything is read on this PC and nothing is sent. Not yet confirmed on a real PC (OCR word
  boxes come from Windows).
- **Undo when you remove a snip from history or an item from the Shelf.** A snip is really deleted
  five seconds after Remove; a Shelf item can be put back for six.
- **The Menu key and Shift+F10 open a Shelf item's menu** with "Lens ›" focused, and focus returns
  to the item when the menu closes.
- **Dock keys: the Dock works from the keyboard.** With a Dock icon focused (Tab from search, or
  after a click) the arrow keys along the Dock move between icons, Home and End jump to the ends,
  and typing finds an app by name: the others step back and a small chip shows what you typed
  (the same letter again steps through apps that start with it). The arrow that points into the
  screen opens the app's window list and moves into it: Up and Down between windows, Enter to
  switch, Delete to close one, Esc back to the icon. The titles list now shows every window (it
  stopped at seven). No setting and nothing changed in Windows. Not yet confirmed on a real PC.
- **The Dock says when something didn't work.** Opening an app, switching or closing a window, or
  opening Settings from the Dock used to fail without a word; a short line now appears beside the
  Dock ("Couldn't open Spotify.") and goes by itself.
- **Small touches on the Dock:** a newly pinned app drops into place and settles; badge counts roll
  when they change; the search panel's rows arrive in order. All still with reduced motion.
- **Desktop widgets (preview, off by default).** Widgets pinned on the desktop in a snapping grid,
  above the wallpaper and below every app window: an analog clock and a world clock, today's list
  from the Lens calendar (tick items off in place), your latest Lens Notes, Now playing with
  play/pause and skip, this PC's battery, and the Dashboard widgets you already approved (weather, a
  feed…). Right-click a widget for Small, Medium or Large, Edit and Remove; Edit Widgets… dims the
  desktop and opens a gallery with search, kinds and size previews to click or drag onto the
  desktop. Neighbours glide out of the way (transform only; still with reduced motion). The widgets
  never take the focus, stay out of Alt+Tab and the taskbar, let clicks through between them, hide
  for fullscreen apps and anti-cheat games, and stop their one shared clock while hidden or covered.
  Turn it on in Settings › About & Testing › Magic (preview) or the Dashboard's Widgets lane; Command
  "edit widgets" opens the gallery. Uses only data on this PC; layouts are kept per monitor in
  `%APPDATA%\LensUI\desktop-widgets.json`.
- **The Dock's music pop-out, redone (hover Spotify in the Dock).** Bigger artwork with the title,
  artist and a small live level meter; elapsed time, a seek bar you can click, drag or move with
  the arrow keys, and the length; Up next, previous, play/pause, next and a Search button that
  opens Spotify's search. A soft "sound glow" in the artwork's colours (or your accent, with no
  artwork) rises from the Dock edge and breathes with the music. It stays matte and opaque (no
  blur), is still when motion is reduced, and keeps text at 4.5:1 or moves below the controls.
  Both are on by default and can be turned off in Settings › Music › Dock music pop-out; they read
  the speakers' level (one number, no sound) only while the pop-out is open and music plays.
  "Media controls in the Top Bar" moved from the pop-out to the same page.

### Fixed
- "Theme follows music" no longer leaves white in place of your accent when the music stops; it
  puts your own accent back (B-140).
- Alt+drag, Magic and App hotkeys: the options under each switch can be clicked while the feature
  is off (they were dimmed and ignored the mouse, but still took keyboard focus) (B-58).
- Text on an accent-coloured button or pill is always readable, the Night light switch keeps its
  knob on light themes, and focus rings no longer vanish with a dark accent on a dark theme
  (B-111 to B-113).
- Settings buttons no longer sink twice on a press (B-114).
- **The Top Bar no longer stays up after Lens was briefly busy.** If Lens's window watcher was held up
  for a couple of seconds (most often right after start-up), an auto-hidden Top Bar could stay on
  screen until the pointer touched the top edge; it now hides as soon as the watcher runs again.
- **A click outside the Launcher closes it even when Windows didn't give it the focus.** It used to
  stay open behind your apps until you opened and closed it again.
- **Alarms keep their time when the clocks change.** A Lens Timer alarm set for 07:00 rang at 06:00
  or 08:00 after daylight saving started or ended, or after a move to another time zone. Alarms now
  follow the PC's local time. A timer or alarm that comes due while the PC is asleep says it is
  late when it rings. Not yet confirmed on a real PC.
- **An alarm that is only waiting no longer wakes Lens every second.** The timer thread used to
  tick and notify every Lens window once a second for as long as any alarm was switched on.
- **Apps Lens keeps itself can be removed from Lens Apps.** ThumbDesk and other portable releases
  had no Remove in the ⋯ menu. Failed removals, "Undo Lens setup", Open and Show in folder now say
  when they didn't work, and Retry on a failed update retries the update.
- **Two Lens Apps settings that did nothing are gone.** "Update apps Lens installed automatically"
  and "Check for updates" were saved but never read. The card now says how updates really work.
- **Lens Apps keeps the keyboard.** Opening an app's page moves focus to it, Esc goes back from
  anywhere on the page, and focus returns to the card you came from.
- **Failures in the Lens apps no longer pass silently.** Core apps (Monitor, Startup & Uninstall,
  Timer, Calculator, Color, Notes, Power, Network, Clipboard), Lens Cleaner, Feeds, Messages and
  their Settings cards now say when something you asked for didn't happen. A Stop that didn't reach
  a scan says the scan is still running; a reply that couldn't be sent stays on screen until you
  close it.
- **Text you cropped out of a snip no longer goes with it.** Copy text, Shelf, Paste to Claude, Ask
  and Translate now use only the words still inside the crop (and inside a freeform outline).
- **Cropping in the Snip studio no longer stretches the picture or misplaces new marks.** The crop
  is an outline while you edit and is applied when you copy, save or share.
- **Enter on a focused Snip studio button no longer also runs Copy**, and typing in the language
  list no longer triggers shortcuts.
- **Snip history shows the newest search** when answers arrive out of order, and says so when
  Keep, Remove or opening a snip fails.
- **Voice conversation no longer leaves a listener behind when interrupted**, and its hidden
  window no longer redraws every second.
- **Failures in Snip, voice, Magic Start and the Shelf no longer pass silently.** They are said
  where you are, or written to the log with what was being done.
- **Magic Start keeps the selected row in view and announces it** to screen readers.
- **"Snip this window" and "Open in Lens Browser" now appear in the Magic window** (Snip while
  Lens Snip is on; Lens Browser for browser windows). Snip opens in window mode with that window
  under the pointer, so one click takes it.
- **Windows on the wrong Dock icon.** A window Lens couldn't name (an app running as
  administrator) could sit on any pinned app with "app" in its name, such as WhatsApp, and one
  window could show on two pins (Notepad on both Notepad and Notepad++). A window now sits on one
  pin: the one that is exactly its program, and only otherwise the closest name.
- **The Dock's right-click menu could open partly off the screen** on a Dock at the left or right
  edge, and under the Top Bar. It is placed from its real size now.
- **Icon sizes in the Dock's right-click menu did nothing on some styles** (Slim, Taskbar, Studio,
  Islands, Unified, or any style given its own size) and marked the wrong size. They change the
  size you see, on every style.
- **Top Bar buttons could stay click-through after a refused report.** The bar tells Lens where
  its buttons are; a report Lens refused was remembered as sent and never tried again.
- **The Launcher closed before it could say an app didn't open.** It now closes once the app has
  been asked to open, and stays with the reason when that fails.
- **The Top Bar redrew itself every second** to show a clock that changes once a minute. It and the
  Dock's clock now wake on the minute, and not while hidden.
- **Plainer names on the Dock.** Menu rows are in sentence case and say what they do ("Run as
  administrator", "Open file location", "Add divider after", "Close all 3 windows"), the menu is a
  real menu for screen readers, and its icons follow the theme.
- **The hot-corner picker couldn't be clicked while Hot corners was off.** It's dimmed now, not
  dead, so you can set corners up first; only "Try it" needs the feature on.
- **Some Settings switches vanished or stopped responding after one click** (Animated backdrop,
  startup apps, Animation effects). They now stay put, keep keyboard focus, and say why when
  Windows refuses.
- **Failures in Settings no longer pass silently.** A refused save, a page action or a Windows
  setting that didn't change now says so in the toast or next to the control.
- **Contrast in every theme pack.** All 87 packs now keep body text at 4.5:1 and hints, icons and
  the accent at 3:1 on surfaces and cards. Lighter dark packs (Catppuccin, One Dark, Monokai and
  others) get brighter secondary text, and two light packs' accents are a shade darker. The full
  table is in docs/THEMES_AUDIT.md.
- **The Dock could fail to show on another monitor.** Moving a window onto a monitor with other
  scaling makes Windows resize it on the way, so the Dock (and the extra Top Bars) could end up the
  wrong size, with the Dock pushed off the screen. Every placement is now checked and done again
  when it didn't land, and an idle Dock goes back to its place about every two seconds, also while
  it is auto-hidden.
- **Pop-outs from a Dock on the left or right edge** now open on the Dock's own monitor with
  "Follow the pointer", never over the Dock, and use the top of the screen when there is no Top Bar.
- **Settings and Search could cover the Dock on small, highly scaled screens** (1280×720 at 150 %).
- **After Explorer restarts, apps asking for attention still show on the Dock.**
- **A refused window call no longer leaves the Dock or a pop-out stuck.** Closing a pop-out, the
  Dock's click-through and its "menu closed" report are tried again, and what failed is logged.
- **Lens's window buttons could be drawn over anti-cheat games.** The engine that draws them kept
  its own list of four names; the shared list has 42. It now uses the shared list, as do tiling,
  Alt+drag, the keyboard hook and pointer effects, and a test fails the build if any of them names
  a process itself again. Fullscreen windows are skipped even when they keep a title-bar style.
- **Apps on the window-button exclusion list still got buttons.** The list is now honoured, and
  has a home: Settings › Windows & Keys › Window styling › Apps and window buttons, where
  protected apps show a locked "Protected" badge.
- **Window button styles did nothing outside Lens's own windows.** Soft, Small dots and Pills are
  now drawn over other apps too.

### Changed
- **Lens Apps licences checked.** 49 of 53 catalogue licences are now read from each project's own
  repository (the ArtCraft apps are MIT OR Apache-2.0; Blender and Kdenlive GPL-3.0; OBS, VLC
  GPL-2.0-or-later; Zed GPL-3.0-or-later; Joplin AGPL-3.0-or-later; 7-Zip LGPL-2.1-or-later), so
  their "not checked" caveat is gone.
- **Lens's own app icons are simpler and bolder.** Monitor, Timer, Notes, Calculator, Color, Power,
  Network, Clipboard, Startup, Feeds and Messages (in the Dock, Search, Command and their title
  bars), and Lens's apps on the website, now share one set: a thick white glyph on a plain dark
  tile, with no colours, gradients or glow, so they stay readable at small sizes. Lens Browser keeps
  the Lens logo, redrawn flat so it is crisp in the Dock. Other apps' icons are unchanged.
- **Lens Apps, the core apps, Cleaner, Feeds and Messages feel like the rest of Lens.** Every button
  declares a press weight for the new press system, small controls have 32 px targets, Lens Cleaner
  uses the shared motion timings, and Lens Apps draws only with theme colours (the danger button's
  white text and two fixed ambers are gone).
- **Sentence case** for the Top Bar's button names ("Previous desktop", "Wi-Fi and network") and
  the remaining Title Case labels in Settings; Settings controls also got consistent hover,
  pressed and disabled states.
- **Top Bar buttons are named in sentence case** for screen readers ("Previous track", "Volume and
  audio mixer"). Lens Command's results and Magic's "what to act on" changes are announced.
- **Snip's shortcut is Ctrl+Alt+X** (was Ctrl+Shift+S, which is Save As in most apps). If you never
  changed it, it moves once; a shortcut you chose is kept. Snip's settings warn when a shortcut
  would break a common app shortcut, and the shortcuts sheet shows the one Snip really has.
- **The Updates card says so when updates can't run.** A build without an update key (releases
  aren't signed yet, or a development build) shows why and a button to the Releases page instead
  of a "Check now" that could never find anything.
- **Lens no longer changes Windows' accent colour on its own.** Picking a Lens accent used to
  write it into Windows' accent (title bars, Start, the taskbar) as well. That's now a separate
  "Also use this accent in Windows" option under Appearance, off by default; turning it off puts
  Windows' own accent back.

### Added
- **Magic Mouse (M3, off by default):** turning it on (Settings asks first) gives you the Lens
  Magic pointer, the Lens cloud in a ring, at every Windows pointer size, with a high-contrast
  variant. Hold the left button, then drag, to grab part of the screen and copy it, copy its
  text, save it, put it on the Shelf or ask Claude about it (Claude asks before anything leaves
  your PC). Hold and let go to open Magic. A quick click is still a click. Your own pointers come
  back when it's off, on exit, after a crash, with Remove all, and while a game or fullscreen app
  is in front. See docs/CURSORS.md.
- **Unified Dock style.** One floating pill: the Launcher first, your apps, then the tray, a
  notification bell with a count and a two-line clock (the time, and "Thu 26 Nov" below it). Pick
  it in Settings › Dock & Bar or in the setup wizard. Settings and Search open above it at the same
  width as on Floating.
- **Window carousel.** Pointing at an app with two or more windows shows them as a carousel: the
  current window large in the middle with its title and a close button, its neighbours peeking in,
  and dots below. Scroll, use ‹ ›, the arrow keys or the dots to move; click to switch to it.
- **Window-count marks on every Dock style.** A short dash under an app with one window, three
  small dots under one with several.
- **The Dock reflows smoothly** when apps are pinned, unpinned, reordered, opened or closed
  (instant with reduced motion).
- **Pin glyphs in the Launcher.** Apps pinned to the Dock show a small pin; right-click to pin or
  unpin.
- **Pointer halo switch** (Settings › Dock & Bar › Top Bar). The see-through ring that shows where
  clicks pass through the Top Bar can be turned off, and it is never drawn while Windows'
  transparency effects are off.
- **How long pop-outs wait before closing** (Settings › Dock & Bar › Advanced › Close after): Short,
  Normal (the old 1.5 s / 1.8 s) or Long, for Quick Settings and Settings on the Dock.
- **Safety card** (Settings › About & Testing › Safety net): what Lens changes on this PC, from
  the same list Remove all walks; what it never touches; the keys that always reach Windows; Safe
  Mode; holding Shift at sign-in to skip Lens; and buttons to Report a problem and Remove all.
- **Window buttons on the left** (Apps and window buttons › Buttons on the): used where a window's
  title bar is free on the left; apps with tabs or tools there keep their buttons on the right.
- **Command teaches where settings live.** After Command changes a setting, the card says where to
  find it ("Settings › Dock & Bar › Dock style") with a "Show me" link.
- **Magic Start and Shelf to Notes (M4, off by default):** with the Magic button on, a Windows-key
  tap opens Lens Magic Start (search, pinned apps, Magic actions, recent files and Shelf items, Lock
  and Windows Start). Ctrl+Esc always opens Windows Start, Win+key shortcuts are untouched, and if
  Lens doesn't answer within 300 ms Windows Start opens instead. With Shelf to Notes on, "Make a
  note" in the Shelf saves a note to Lens Notes, exports it as Markdown, text or PDF, or sends it to
  a Matrix room after you approve the exact text. See docs/MAGIC.md and docs/SHELF.md.
- **Dashboard widgets and X (M2, off by default):** with Magic Dashboard and Widgets on, the
  Dashboard's Widgets lane takes widgets from a small gallery (weather, a news feed, a GitHub
  release, crypto prices, world clocks, this PC). Each one shows the sites it will fetch from and
  asks before it's added; Sources lists every approved site with Remove and a switch that stops all
  widget fetching. Lens does the fetching (https only, never this PC or the local network). The X
  lane shows X's own timeline embed with your OK, plus an Open X button. Every card has "Ask about
  this", which puts only that card's words into Ask. Empty Inbox, Feeds and Today lanes open the
  place that fills them. See docs/DASHBOARD.md.
- **Magic Dashboard (M1, off by default):** with Magic Dashboard on, "dashboard" in Command or the
  Top Bar button opens a slim panel with Inbox, Feeds, Today, Shelf and Now playing lanes filled
  from Lens's own data, in Glance, Focus or Board. Nothing is fetched from the network. Learned
  ordering stays off unless you turn it on, and can be forgotten. See docs/DASHBOARD.md.
- **Magic previews (off by default):** the groundwork for the Magic Dashboard, Magic Mouse, the
  Magic button, Shelf to Notes and Lens Studio v2. Nothing changes unless you turn one on in
  Settings › About & Testing › Magic (preview), which only appears in Tester mode. See
  docs/plans/MAGIC_WAVES.md.
- **ThumbDesk in Lens:** the controller companion from the makers of Lens (use the whole PC from an
  Xbox or PlayStation controller) is in Lens Apps under "From the makers of Lens", with a "Use a
  controller" card in Settings › Gaming and Accessibility, `/thumbdesk` in Command, and a small
  "Voice"/"Paused" badge on its Dock icon. Lens keeps it as a verified portable program in its own
  apps folder and only reads its status.
- Lens Apps supports portable apps (`"portable": true`): kept in Lens's apps folder, removed by
  deleting that folder.
### Changed
- **Themes change colours only.** Applying a theme or featured look no longer changes the Dock's
  style, size, motion or position; the look's font and shape style come along only when "Also use
  the look's font and shape" is ticked. Theme descriptions no longer promise a Dock layout.
- **Settings and the Dock search keep their own size** on every Dock style (Slim and Minimal no
  longer squeeze them, Taskbar no longer stretches them across the screen). With the Taskbar
  style they open like the Windows 11 Start menu and Search: above the bar with Windows' gap,
  centred or at the start side, not fused to the bar.
- Picking Dock styles quickly restyles the Dock once, when the clicks stop.

- **Lens Browser sidebar, simpler:** open tabs come first in quiet Today / Earlier sections (or by
  site, or one list); pinned tabs and favourite bookmarks are icon tiles; folders sit at the bottom,
  one line each; chats fold away; sleep, audio and pin show on hover. Find a tab with Ctrl+Shift+A.
- **Make it yours › Sidebar:** full or icons only, left or right, width, grouping, and whether
  chats, now playing and spaces show.
- **Lens row in the sidebar:** Tidy (also Ctrl+Shift+K), Close duplicates and Group by site now
  show what they will change and wait for Apply; Summarise asks about your open tabs.
### Added
- **Lens setup on the first launch and after every new version:** pick a Dock (floating is the
  default), colours and optional extras, or read what's new after an update. Nothing changes
  until Finish, and Skip keeps everything as it is. Run it again from Settings › About & Testing
  or by typing "setup" in Command (docs/SETUP.md).
- **Launch-Lens-UI.bat** says "Lens", installs dependencies only when `bun.lock` changed, offers
  the dev build or your last built Lens, and opens the setup once after the folder was updated.
- **Lens › in right-click menus.** Dock app and Shelf item menus end with a "Lens ›" row with the
  Lens logo. Hover it, click it or press → to pan the menu into the Magic actions for that item;
  ← or Esc pans back. Picking one runs it in the Magic window. Alt+right-click still opens the
  Magic window directly.
- Shelf items have a right-click menu: Use as context, Copy, Pin, Remove, and Lens ›.
- The File Explorer "Lens ›" menu (off until you add it in Settings › Connections) now also
  appears inside folders and on drives. Existing installs see **Update…** to add the new places.
- **Restart to update:** when a Lens update is available or downloaded, the Top Bar shows a pill
  and you get one notification. "Get it ready" mode downloads (and verifies) in the background;
  nothing installs until you choose Restart to update, which puts the desktop back, installs and
  starts Lens again. What's new is shown in Settings › About & Testing › Updates. Also `/update`
  in Command and "Check for updates…" in the tray menu.
- **Report a problem:** Settings › About & Testing, the tray menu, `/report` in Command and the
  card a crashed window shows. Choose what to attach (versions, recent log, latest crash report,
  self-test, which features are on), see exactly what will be shared with user names, e-mail
  addresses and keys removed, then open a prefilled GitHub issue, copy it, or save it. Lens
  uploads nothing itself.

### Developer
- **Lens Mission Control** (dev builds only, docs/MISSION_CONTROL.md): the maintainer's admin
  window for running the project. Pulse (main CI, Pages, PRs, release, dev folder, bugs, research
  top 3, trends), a PR board with READY / WAIT / BLOCKED and known-flake detection, one bugs
  inbox, ranked suggestions from research, the combinator and Fable notes, real-PC checklists,
  roadmap, quality (tests, flaky-test leaderboard, perf budgets, goldens), releases, dev folder,
  the local Lens, schedules and agents with "Copy brief", and the project brain. Read-only by
  default; every write is shown exactly and confirmed, and goes to a local audit log. The GitHub
  token stays in Windows Credential Manager. It is compiled only with the `admin` feature that
  Launch-Lens-UI.bat's dev build turns on; release builds can't include it, and CI checks that.

## [0.3.0] - 2026-11-24

First release built by the release workflow. It includes everything listed under 0.2.0-beta,
which was never released on its own. Parts that need a real Windows PC to confirm are listed at
the end.

### Added
- **Lens Browser, rebuilt:** one box for tabs, bookmarks, history and search; a new tab page;
  item-by-item import from your old browser that you can undo; tabs that come back after a
  restart; the AI beside the page with every step shown; video transcripts you can search.
- **Site permissions in Lens Browser:** a bar under the address bar for camera, microphone,
  location, notifications, clipboard and multiple downloads (Block / Allow once / Allow on this
  site), remembered per site and removable from the site button or Settings. No answer means no.
- **Failsafe:** a window that crashes says so and reloads itself, and gives up politely after three
  failures in a row; a dead browser engine process is detected and its window reloaded; a Lens
  that crashes twice at start offers Safe Mode; damaged settings lose only the damaged values.
- **Agent safety wired everywhere:** Command plans, voice, MCP tools, the browser agent, Snip and
  the AI runner all pass through one check for risky links, hidden instructions and data leaks.
- **Themes:** 12 featured looks and the Wallpaper Switcher in the customizer.
- **Backdrop Lab, Living Skies, Lens Cleaner, core apps** (Monitor, Timer, Notes and more), and
  **Lens Feeds and Lens Messages**, now reachable from Command, the Launcher and the dock.
- **Settings Simple / Advanced** with grouped Quick settings.
- **Magic right-click menu** from dock apps (Alt+right-click or "Magic menu"), Shelf items and
  notifications.
- **In-page Lens buttons** next to videos, posts and media in the browser extension.

### Changed
- The product and its AI are now called **Lens** everywhere you see a name. The install folder,
  `%APPDATA%\LensUI` and the app ID are unchanged, so settings carry over.
- Window buttons default to Yellow · Green · Red.
- The Taskbar dock matches Windows 11: 48 px bar, 24 px icons, flat hover and focus plates, and
  pinned apps in the same order as the Windows taskbar.
- Smoother motion: windows, flyouts, meters and bars move on the compositor instead of resizing;
  Settings switches tabs with fewer stalls.
- One clipboard history and one place that writes your settings (safely, refusing settings Lens
  could not load back).
- Command takes keyboard focus as soon as it opens, so the first Enter runs.
- **Start with Windows is now off for new installs** (existing settings are kept).
- The Windhawk window-styling mod is only installed when you click "Install in Windhawk", and it
  now skips every game on Lens's anti-cheat list (42 names, kept in sync by a test).
- "Remove all Lens changes" with "delete data" keeps the Lens data folder when any undo step
  failed, so the backups needed to retry aren't lost.

### Fixed
- Docks that forgot to hide; clicking outside an open dock area now closes it.
- Themes that froze the desktop; buttons that stayed lit after a press.
- A development build that could start at sign-in and cover the desktop.
- "Remove all Lens changes" now also removes the presence pause hotkey (Ctrl+Alt+Pause), the Claude
  Desktop entry and the Spicetify theme, and never deletes folder contents it cannot restore.
- Accessibility: named switches and icon buttons, keyboard focus in the dock menu.

### Not yet confirmed on a real PC
- Site permission prompts in Lens Browser, the Magic menu over dock items, and keyboard focus in
  the dock menu were tested in CI's Windows runner and headless harness, not by hand.
- A first keypress in Command right after it opens may still be lost in rare cases (B-12c).
- One-click transcription setup stays off until its download checksums are pinned (B-07).
- Installers are not Authenticode-signed, so SmartScreen warns on first run.

## [0.2.0-beta] - Not released

Never published on its own; everything below ships in 0.3.0.

The version number in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` is
`0.2.0`; this entry is labelled beta because parts of it have not yet been run on a real Windows
machine (see the last section).

### Added
- Full Windows icon set: `icon.ico` with 16, 20, 24, 32, 40, 48, 64, 96, 128 and 256 px frames (the
  three smallest are drawn separately so they stay sharp), the PNG sizes Tauri bundles, and the
  Microsoft Store tile logos.
- Content Security Policy for every Lens window (previously `null`). Scripts load only from the app
  bundle; plugins, wallpapers and the messaging/AI panes are allowed by name. See
  `docs/RELEASING.md` → "Content Security Policy".
- Plugin grant integrity: approved plugin permissions in `plugins.json` are now signed with a
  per-user key protected by Windows DPAPI. A grant whose signature is missing or wrong is ignored,
  so a plugin cannot give itself permissions by editing the file.
- Plugins now load from their own file (`%APPDATA%\LensUI\plugin-frames\<id>.html`) through the asset
  protocol, so each plugin keeps its own sandbox policy under the stricter app CSP.
- Local crash reports in `%APPDATA%\LensUI\crashes` (newest 10): version, Windows build, panic
  message and backtrace, the last 200 log lines and which features were on. User names and profile
  paths are replaced with placeholders; window titles, clipboard text and notification text are
  left out. Nothing is uploaded. New Control Center card: list, "Copy report", "Open Folder".
- Opt-in updates from GitHub Releases, checked against a signing key before installing. Modes: Off,
  Tell me (default) and Install. New Control Center card with "Check now".
- Release workflow (`.github/workflows/release.yml`): a `v*` tag builds NSIS and MSI installers,
  signs updater artifacts, writes `latest.json` and `SHA256SUMS.txt`, and opens a draft release.
- `docs/RELEASING.md`: secrets, release steps, rollback, Authenticode, winget and Microsoft Store.

### Changed
- Version bumped from 0.1.0 to 0.2.0.
- Installer targets limited to NSIS and MSI.

### Security
- Grants from a `plugins.json` written before this version are trusted once, on the first run that
  creates the signing key, and signed then. After that, unsigned grants are dropped and the plugin
  asks again.
- If the signing key cannot be read (for example the profile was copied to another PC), all plugin
  grants are dropped rather than trusted.

### Experimental / not yet verified at runtime
These parts are compile-checked and unit-tested where possible, but have not been exercised in a running
Lens build on Windows yet:
- Crash reporting, the updater and the plugin-frame command were wired into `lib.rs` before
  0.3.0.
- The CSP was proven in a headless Chromium harness with mocked Tauri APIs (0 violations across all
  11 surfaces and the 4 example plugins), not inside WebView2.
- Grant signing and verification are unit-tested (HMAC test vectors, tamper cases); creating and
  reading the DPAPI-protected key on a real profile has no automated test.
- v0.3.0 is the first tag the release workflow runs against.
- Installers are not Authenticode-signed, so SmartScreen will warn on first run.

## [0.1.0]

- Initial import of Lens UI.

[Unreleased]: https://github.com/orionopenwow/LensUI/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/orionopenwow/LensUI/releases/tag/v0.5.0
[0.4.0]: https://github.com/orionopenwow/LensUI/releases/tag/v0.4.0
[0.3.0]: https://github.com/orionopenwow/LensUI/releases/tag/v0.3.0
[0.1.0]: https://github.com/orionopenwow/LensUI/commit/ad52a44
