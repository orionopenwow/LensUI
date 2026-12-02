# Lens design

> **What this is.** The one place that says how Lens looks, moves and behaves, and why. Every surface (the Docks, the Top Bar, Settings, Quick settings, Search, the Launcher, Overview, Command, Magic, the Lens apps and the native Win32 overlays) follows it, so Lens feels like one calm desktop instead of a pile of features.
>
> **How to read it.** Start with §1, the ten principles: they decide every case this document doesn't spell out. §2 to §7 are the rules for each part, and §8 is the check before you ship. Mission, brand and the promises Lens keeps are in [`docs/brain/IDENTITY.md`](docs/brain/IDENTITY.md); where the two disagree, IDENTITY wins and this file gets fixed. Agents also obey [`AGENTS.md`](AGENTS.md).
>
> **How to change it.** Change this file in the same PR as the decision or the code that sets a new rule. Keep section numbers stable: code and tests cite them (`§3.7`, `§4.1`, `§5.0`–`§5.5`).

## Contents

1. [Principles](#1-principles)
2. [Look: colour, type, icons](#2-look-colour-type-icons)
3. [Surfaces and geometry](#3-surfaces-and-geometry)
4. [Controls](#4-controls)
5. [Motion & Feel](#5-motion--feel)
6. [Many displays](#6-many-displays)
7. [Words](#7-words)
8. [Before you ship](#8-before-you-ship)
9. [Quality assurance: every merge, every update](#9-quality-assurance-every-merge-every-update)
10. [Visual parity: proving it looks right](#10-visual-parity-proving-it-looks-right)

---

## 1. Principles

Ten rules. When a case isn't covered below, the principle decides it. Each one has a line that says what it never allows, because that is where bugs and drift come from.

**P1. One desktop, one language.** The same row, chip, slider, close button, press and glide everywhere, from the Dock to the smallest Lens app. *Never* a new control style for one feature.

**P2. Calm by default.** Matte monochrome chrome; colour is earned (§2.1); badges and motion only when something needs you. *Never* counters, pulses or colour for their own sake.

**P3. Things open where you invoked them.** Whatever you open appears on the display you opened it from: the Dock you clicked, the bar you clicked, the window whose button you pressed, the display your pointer is on when you press a key. *Never* on the main display because that is where it was last time, or where it happened to be built (§6.1).

**P4. Every display obeys your rules.** A setting applies to the Dock, bars and pop-outs on every display, the same way. Each display's Dock hides, reveals, magnifies and opens pop-outs by your rules on its own edge. *Never* a setting that quietly works on the main display only (§6.3).

**P5. Everything comes from somewhere, as one shape.** A pop-out grows from the button that opened it and goes back there; a flyout off a bar or Dock is one shape with it, with no seam. *Never* a panel that appears from nowhere or floats beside the thing it belongs to (§3.1, §5.3).

**P6. Light to look at, weighty to touch.** Lens looks quiet, and every press has weight: it sinks, holds and springs back (§5.1). *Never* a dead click, a flat colour flash or a hover that scales.

**P7. Show, then ask; undo everything.** Preview what a change will do, offer one main button, and put Undo next to the result. Changes to Windows are reversible from Remove all. *Never* apply on hover, three equal buttons, or a one-way change.

**P8. Simple first, depth on demand.** The first screen shows what most people need; the rest is one step away (Simple and Advanced, "More"). *Never* every option at once.

**P9. Robust by construction.** One owner for each piece of state, checked against the real window, with timeouts and fallbacks. An event every window hears is filtered by who owns it (§6.4). *Never* two flags that can disagree, or a "should never happen" branch.

**P10. Native on Windows, measured not guessed.** Honour Windows' light/dark, accent, scaling, focus and keys; the Taskbar style sits at Windows proportions. Quality is proved by rigs (parity, goldens, perf, failsafe, real-Windows E2E), not by "looks fine here". *Never* steal focus, fight the OS, or ship a look nobody measured.

---

## 2. Look: colour, type, icons

### 2.1 Colour

- **Obsidian monochrome chrome.** Lens's own surfaces are near-black (`#09090b`) or near-white (`#fafafa`) with hairline borders (`rgb(255 255 255 / 0.08–0.14)` on dark). Matte, not glossy: depth comes from a faint top highlight and a hairline, never from glare, heavy gradients or neon.
- **Colour is earned.** It appears only in:
  1. Full-colour application icons in the Dock. **Never** strip colour or apply monochrome filters to app icons.
  2. The person's accent (the Color Wheel, or the Windows accent), only on things that are **on or selected**: switch tracks, the mark under a running app, focus rings, slider and meter fills, selected chips and tabs, the one primary button of a card or step, a soft wash on the selected row, and selected text (`::selection`, the accent with its readable ink). How much is the **Accent strength** setting (Subtle · Balanced · Vivid, default Balanced). Surfaces, text and resting controls stay monochrome, and a white, black or grey accent shows no colour at all. Always through the accent tokens (§4.1), never the raw `--lens-accent`.
  3. Minimal semantic accents on active quick-control tiles and fill bars (Volume blue `#60A5FA`, Night Mode amber `#FBBF24`, Audio cyan `#38BDF8`, Power emerald `#34D399`), and semantic meaning (attention, danger).
  4. Window buttons (**Yellow `#FEBC2E` · Green `#28C840` · Red `#FF5F57`** by default, §3.5).
  5. The Lens cloud, the one rainbow moment (the orb, Lens Magic's presence; `src/styles/lens-cloud.css`). It billows; it never spins or flips.
- **Themes change colour and material, not layout.** Switching theme never moves or resizes anything.
- **Zero visual clutter.** Never wrap a standalone utility icon in a pill or a double border. Bold white icons breathe directly on the glass.

### 2.2 Typography

- **Family:** `"Arial Rounded MT Bold"`, `"Arial Rounded"`, `"Segoe UI Variable"`, `system-ui`, `sans-serif`.
- **Numbers never jitter:** clocks, percentages, pixel readouts and meters use `font-variant-numeric: tabular-nums`.
- **Hierarchy:**
  - Surface title: `13px`, weight `600`, `#fafafa`.
  - Section label: `11px`, uppercase or semibold, `#a1a1aa`, `letter-spacing: 0.04em`.
  - Body and control label: `12px–12.5px`, weight `500–600`, `#fafafa`.
  - Metadata and subtext: `10.5px–11px`, `#71717a`.
- Strong type and spacing replace boxes, lines and labels.

### 2.3 Icons

- Lucide-style line icons with bold strokes (`2–2.6`); no bubble around a standalone utility icon.
- Icon chips (26 px, 8 px radius, matte fill and hairline) only where an icon names a control (Quick settings tiles); filled with the accent when that control is on.
- Lens's own app icons are one set with one look (§3.7). Third-party app icons are never touched.

---

## 3. Surfaces and geometry

### 3.1 One shape, flush flow-outs

- A pop-out anchored to the Top Bar (Quick settings, Search) attaches **flush at `0px`** beneath it (`border-top: none`, `border-right: none`, `border-radius: 0 0 0 var(--lens-radius)`). A pop-out off a Dock joins that Dock's pill the same way, on whichever display the Dock is (§6.2). No floating gap, no double edge, rounded only on the outer corners.
- Every pop-out has the same small × (top-right) and closes on `Escape` and on a click outside.
- Pop-outs exclude each other: opening Search closes Quick settings, and the other way round.
- Window roundness `0–20px` (`8px` default, matching Windows 11); window opacity `40–100 %`. Hit targets at least `32px`.

### 3.2 Top Bar

- **Left:** the virtual desktops switcher (`<` · `Desktops` · `>` · `+`).
- **Centre:** the active window's title (`App — Title`).
- **Right:**
  - The **search capsule**: no `"Search..."` placeholder, a subtle recessed glass rim and a bold white magnifier (`strokeWidth: 2.55`), widening on focus (`132px → 216px`) and streaming results into the flush Search pop-out.
  - **Free-floating system icons** (`Wi-Fi`, `Volume`, `Gear`): no pill around them, white strokes `2.55–2.6` at `16px`. Hover brightens the icon and adds a soft halo; each opens its own flush area: Wi-Fi → Wi-Fi & Network; Volume → Sound & Mixer (master, per-app mixer, devices); Gear → Quick settings.
  - **Clock:** tabular date and time (`Sat, Nov 21 · 03:30 PM`).
- **Auto-hide on overlap** is on by default; the bar stays while Search or Quick settings is open.

### 3.3 Quick settings

- One right-aligned flow-out with a flick switcher at the top (`Quick` · `Theme` · `All`): quick toggles, Volume and Brightness fill bars, the Night Mode card and the per-app mixer; every theme and desktop control without leaving the flow-out; and the Windows Settings grid with live CPU, RAM and uptime.
- Flick by clicking a segment, the scroll wheel over the switcher, a horizontal drag, or `ArrowLeft` / `ArrowRight`.

### 3.4 The Dock

- Grounded to its edge (`0px` margin by default) with soft rounded pill geometry, on every display that has one (§6.3).
- **Auto-fit:** icon and gap sizes scale so any number of pinned and running apps fit without overflowing.
- **No dip:** icons magnify on hover with a neighbour wave, stay up on press (**never dip downward**) and animate up from themselves when launching. Dock icons press **medium** on click only; magnification is the Dock's own system (§5.5).
- **One slot per app:** a running app shows on its pinned slot (no duplicates), with an instance mark and a full right-click menu.
- **Its pop-outs are its own:** Settings and Quick settings opened from a Dock join that Dock's pill and belong to it (§6.4).
- **Never on top of a desktop icon:** an icon the Dock or a Top Bar covers moves to the nearest free spot on its own display, and goes back where the person had it when the bar moves, the setting ("Keep desktop icons clear", on by default) is turned off, or Lens quits. Only covered icons move, never onto another icon or another display; an icon the person moves afterwards is theirs. `src-tauri/src/icon_room/`, docs/features/icon-room.md.

### 3.5 Window Controls (Traffic Lights)
- Default order: **Yellow (Minimize) · Green (Maximize) · Red (Close)**, left-to-right. Options: Green · Yellow · Red, and Red · Yellow · Green (Mac). Buttons sit directly on the title bar, never on a strip of their own (#80).
- Proportions: `11.5px–12px` diameter (`5.75px` radius) with `20px` center-to-center spacing (`8px` gap), scaled per-monitor by DPI, matching Control Center's own traffic lights.
- Rendered natively on Lens windows and across **all visible third-party Windows apps** via the Multi-Window Z-Ordered Win32 Caption Pool (`win_caption_engine.rs`) with occlusion-safe titlebar pixel matching and true per-window Z-order (no bleed-through).
- **Blend rule:** on other apps' windows every overlay pixel that is not a dot is the title bar's own colour on that row, through focus changes, maximise, snap, hover and anything passing over the title bar. It is proved by the three rigs in §10, not by eye.

### 3.6 Settings and first-run setup
- **Unified Theme Control Array:** Color Wheel sits on the left (`212px`), paired directly inside the same card with the 3 brushed-metal rotary knobs on top and the Icon Style & Icon Shape chips tucked right beneath a `1px` hairline divider — zero dead vertical whitespace.
- **Obvious Left-Pane Navigation:** Plain-English, scannable labels (`Theme & Look`, `Bottom Dock`, `Top Bar`, `Window Buttons`, `Folder Icons`, `Virtual Desktops`, `Widgets & Stats`, `Taskbar & Startup`, plus `Setup Wizard` & `Quit Lens`).
- **Startup Setup Wizard (`SetupWizard.tsx`):** Greets first-run users (`onboardingCompleted === false`) and is re-launchable anytime from the sidebar. 5 live-preview steps: *Welcome → Pick a look (6 recommended packs) → Pick a Dock (Floating, Slim, Taskbar, Split, Unified) → Work with Windows (hide taskbar, start with Windows) → Done (summary, self-test, where settings live)*. Every step can be skipped (skipping also undoes that step's changes), Back always works, Alt+←/→ change step and Esc leaves.
- **Theme & Look tab:** top to bottom — *Current theme* hero (live preview, accent swatches + wheel, Dark/Light/Auto, glass opacity, roundness, blur, tint) → *Choose a theme* (6 recommended, "Browse all" with filters and search) → *Customise* collapsible sections that show a one-line summary when closed. Dock and shell options live in Dock & Top Bar.

### 3.7 Lens's Own App Icons
- **One set, one source:** every Lens app that shows up *as an app* (Dock pins, Lens Apps, Search, Command, the core-app title bar, the website's demo desks) draws its icon from `src/icons/lensApps.ts`; the Rust Dock-pin icons (`src-tauri/src/coreapps/mod.rs`) and the site (`tools/site/lib/icons.mjs`) use the same tile and glyphs, and a test keeps them identical.
- **The look:** a bold white glyph (`#FAFAFA`, stroke `2.5` on a 24 px grid, round caps and joins, one idea per icon) on a plain matte tile (`#18181B`, 15/64 corner radius) with one faint `10 %` white hairline. **No effects:** no gradient, glow, shadow, inner highlight, filter, colour or per-app tint. Icons must stay distinct at 16–24 px.
- **Every theme, same tile:** the dark tile is kept on light themes too. On a dark dock the hairline separates it; on a light dock the tile itself is the edge (~15:1), and the glyph is ~17:1 on the tile either way. A light tile would vanish into a light dock (~1.1:1).
- **Lens Browser is the one exception:** it keeps the Lens logo (a silver lens with the colour inside), drawn flat on the same tile so it stays crisp at icon sizes: solid ring, soft colour, no turbulence, blur, drop shadow, stars or pinstripe rims.
- **The full rainbow logo is for brand moments only** (site hero and logo, About, installer, tray, the Lens orb): never as an app icon.
- **Third-party app icons are untouched:** full colour, never filtered (§2.1).

---

## 4. Controls

| Control | Component | Rules |
|---|---|---|
| **Fill Bar** | `PillFillBar` | Rounded-rectangle track with vibrant fill, crisp `4×20px` thumb handle, `pointer`/`grabbing` cursor, click + drag + non-passive mouse-wheel support. **Never** use a "dot on a thin line" slider. |
| **Rotary Knob** | `RotaryDial` | `88px` brushed-metal tactile dial with non-passive mouse-wheel, vertical drag, and double-click reset. |
| **Color Wheel** | `ColorWheel` | Outer Hue Ring + inner `68×68` SV Square with a live `18px` zoomed color circle loupe (**never** a crosshair) and 8 curated swatches. |
| **Toggle Switch** | Pill | `38×21px` capsule; active track `--lens-accent-ui` with a `--lens-on-accent-ui` knob (`#fafafa` / `#09090b` when the accent has no colour; `#FBBF24` with a dark knob for Night Mode), smooth `cubic-bezier(0.22, 1, 0.36, 1)` slide. |
| **Tooltips** | custom pills | `aria-label` for meaning; a custom Obsidian pill only where a label helps. **Never** a native `title="..."` tooltip. |

### 4.1 Accent tokens

Computed per window by `src/themes/accentTokens.ts` from the accent, the surfaces the pack paints and the Accent strength; the defaults in `tokens.css` are the monochrome look. Every pair is readable by construction and checked for every pack and the whole colour wheel (`fableSettings.test.tsx`).

| Token | Use | Guarantee |
|---|---|---|
| `--lens-accent-ui` / `--lens-on-accent-ui` | switch tracks, running marks, meter and slider fills, focus rings (`--lens-focus-ring`); the knob or glyph on them | ≥ 3:1 on the surface and on cards; ≥ 4.5:1 for the ink on it |
| `--lens-accent-fill` / `--lens-on-accent-fill` | selected chips, segments and tabs, primary buttons (Balanced and Vivid; ink at Subtle) | ≥ 4.5:1 text on fill |
| `--lens-accent-wash`, `--lens-accent-edge`, `--lens-accent-hover` | percentages for `color-mix(in srgb, var(--lens-accent-ui) <pct>, <plain value>)`: a selected row, a selected card's hairline, a hover (Vivid) | wash capped so body and secondary text stay ≥ 4.5:1 |

Rules: never pair an accent fill with `--lens-on-fg`; never key a selector on the accent or its strength (values only, so a theme switch costs nothing more); a plain filled button (`.cc-btn`) stays ink, and only the one main action is `-primary`.

A subtree that paints its own accent or scheme computes its own tokens and writes all of them on its root, so none leak in from the window: `useScopedAccent(look, plain)` (`src/themes/useScopedAccent.ts`, `scopedAccentVariables`) at the theme's strength and High contrast. Lens Browser does this for "Make it yours" (`src/browser/accentLook.ts`), Lens Music for the artwork tint on Now Playing and Immersive (`tintLook` in `src/music/tint.ts`); "Theme follows music" re-derives the window's tokens on every step of its fade (`followAccent`). The artwork colour feeds the tokens; it never bypasses them.

---

## 5. Motion & Feel

The motion tokens live in `src/styles/motion.css` and `src/ui/motion/tokens.ts`. Use them, never raw values (the `polishGuardrails` and `motionOpenClose` tests and `bun run lint:motion` enforce this).

### 5.0 Open and close: smooth is a must

**Every animation in Lens is smooth. This is a design must, not a polish item:** a surface that snaps open or snaps shut is a bug, the same as a wrong colour. On 2026-12-01 the Desktop drawer, and with it most pop-outs, menus and toasts, opened in 140–200 ms on a curve that covered ~70 % of the distance in the first quarter of the time, and closed on a curve that hit the end at full speed. Both read as a snap. The rules below replace that.

| Token | Value | Use for |
|---|---|---|
| `--lens-ease-open` | a sampled spring (stiffness 520, damping 37: ~1 % overshoot, 90 % there in about 130 ms) as `linear()` | **every** opening: pop-outs, flyouts, drawers, panels, dialogs, menus, toasts, tooltips, rows arriving, content swaps, the Dock and Top Bar sliding back in |
| `--lens-dur-open` | 360 ms (the spring's full settle) | panels and pop-outs: Quick settings, Search, Settings, the Desktop drawer, Magic, Command, the Guide, dialogs |
| `--lens-dur-pop` | 260 ms | small things: menus, toasts, tooltips, hover cards, list rows, page and step swaps, auto-hide reveal |
| `--lens-ease-close` | `cubic-bezier(0.4, 0, 0.2, 1)` | every closing: starts softly, lands softly, never ends at full speed |
| `--lens-dur-close` | 200 ms | panels and pop-outs closing, the Dock and Top Bar hiding |
| `--lens-ease-exit` / `--lens-dur-exit` | the same soft curve / 150 ms | small things leaving (a toast, a row, a menu) |

Rules:

1. **Open on the spring, close softly.** Opening uses `--lens-ease-open`; closing uses `--lens-ease-close` (or `--lens-ease-exit` for small things). In code, `glideIn` / `growFrom` / `staggerIn` / `swapIn` already do this and `glideOut` / `returnTo` close softly; in CSS, the shared `.lens-glide-*`, `.lens-enter` / `.lens-exit` and `data-swap` classes do. Use them before writing a keyframe.
2. **Responsive, not sluggish.** The spring is 90 % of the way there in about 130 ms, so a surface is readable almost at once and the rest is a soft landing. Nothing opens slower than 400 ms or closes slower than 250 ms, except the signature moments in §5.3 (setup Done, Immersive, the first-run tour).
3. **Closing is quicker than opening,** and always reaches a finished, see-through frame before a window hides (`useSurfaceTransition` reports when the exit is done).
4. **Small moves.** Things open from 6–12 px away and from `--lens-enter-scale` (0.96), never from scale 0 and never from far off screen. The spring's overshoot is then a fraction of a pixel: it reads as weight, never as a bounce.
5. **One curve per kind of moment.** State changes (a hover, a colour, a selected tab) stay on `--lens-ease-out` with `--lens-dur-fast`; moving something across the screen uses `--lens-ease-in-out`; `--lens-ease-spring` stays for the release of a press (§5.2). Don't invent a curve for one surface.
6. **Interruptible.** Reopening while closing reverses from where it is (§5.3); rapid toggling never queues.
7. **Off the main thread, GPU only.** Animate `transform` and `opacity` (colours for state). Use CSS transitions and keyframes or the Web Animations API through `glide()`, which run on the compositor; never a JavaScript animation loop, a timer standing in for an animation, or a layout property (`width`, `height`, `top`, `left`, `margin`, `padding`). Never resize a native window while its page animates (`docs/SMOOTHNESS.md`).
8. **Reduced motion** (Windows "Animation effects" off, or the Lens setting) collapses every open and close token to 1 ms. Feedback stays through colour and depth (§5.4).

Enforced by `src/__tests__/motionOpenClose.test.ts`: the tokens keep their order and limits, `--lens-ease-open` stays the sampled spring, closing curves land softly, reduced motion collapses them, and every CSS keyframe animation named `*-in`, `*-pop`, `*-rise`, `*-drop`, `*-grow` or `*-expand` outside first-run setup and the Cleaner uses `--lens-ease-open` with `--lens-dur-open` or `--lens-dur-pop`.

### 5.0.1 Other motion tokens

- **State and moves:** `--lens-ease-out` = `cubic-bezier(0.22, 1, 0.36, 1)` (fast, crisp start, silky stop, no overshoot) for changing state; `--lens-ease-in-out` for moving across the screen; `--lens-ease-spring` only for the release of a press (§5.2) and signature moments.
- **Durations:** hover and micro-scale `--lens-dur-fast` (140 ms); `--lens-dur-base`–`--lens-dur-slow` (180–240 ms) for state changes that move something; leaving is always quicker than arriving.
- **Feedback:** every clickable element has an immediate hover state and the right cursor (`pointer` / `grab` / `grabbing`). No dead clicks, no layout shifts, no native `title="..."` tooltips (use `aria-label`, or custom Obsidian pills only where needed).

### 5.1 The feel: light to look at, weighty to touch

Lens looks minimal and quiet, but **controls have weight**. A press should feel like pressing a well-made physical key: it gives, holds, and springs back. It should never feel like a flat web link that only changes colour. Three rules:

1. **Every press is seen.** Pressing starts the press-in within one frame (no waiting for `click`), and the pressed state stays visible for at least **90 ms** even on the fastest click, so it never "flashes" invisibly.
2. **Weight comes from depth, not decoration.** The control sinks: scale down, move 1 px towards the surface, its top highlight dims and its fill darkens a step (or lightens a step on light themes). There's no glow, no ripple, no colour flash.
3. **The release springs back.** Press-in is fast and firm (`--lens-press-in`, 70 ms, `--lens-ease-out`). The release uses the spring (`--lens-press-release`, 220 ms, `--lens-ease-spring`), so the control settles with a tiny, damped overshoot. The overshoot gives the weight; it is never a bounce.

### 5.2 Press weights

Every interactive element declares one weight (`data-weight` or the UI-kit prop). If it doesn't, the kit default applies (**medium** for buttons, **light** for rows).

| Weight | Use for | Press-in | Depth | Release |
|---|---|---|---|---|
| **light** | list rows, menu items, tabs, sidebar entries, chips in dense lists | fill steps one shade; no scale | none | `--lens-dur-fast` colour ease |
| **medium** (default) | buttons, icon buttons, segmented options, Quick settings tiles, dock icons (on click, not hover) | scale `--lens-press-scale` (0.97), translateY 1 px, fill one shade, top highlight to 40 % | 1 px | spring 220 ms |
| **heavy** | primary actions (Done, Install, Approve), destructive actions, big tiles and cards that open something | scale 0.955, translateY 1.5 px, fill two shades, highlight off, inner shade 1 px | 1.5 px | spring 260 ms |

- **Hover** never scales a control. It only steps the fill or brightens the icon (`--lens-dur-fast`). The dock's magnification is its own system.
- **Keyboard** presses (Space/Enter) play the same press as the pointer.
- **Disabled** controls have no press and no hover, at 40 % opacity, with the `not-allowed` cursor.
- **Pending work:** a press that starts work (install, search, apply) keeps the control **sunk** until the work answers. After 300 ms it shows a small inline spinner in place of the icon. No layout change; the width is fixed beforehand.
- **Toggles:** the knob travels with the spring (220 ms) and squashes 6 % wide while pressed; the track colour crossfades over `--lens-dur-fast`.
- **Segmented controls and tabs:** the selected indicator *slides* to the new option (FLIP, transform only) with `--lens-ease-out`; it never jumps.
- **Sliders and fill bars:** the thumb grows 1 px wide while grabbed; the fill follows the pointer 1:1 (no easing while dragging) and settles with `--lens-ease-out` on release or on wheel steps.

### 5.3 Flows: everything comes from somewhere

- **Continuity.** A thing that opens grows from what opened it, using transform from the trigger's rect (FLIP, `src/ui/motion/flip.ts`):
  - a pop-out from its dock icon or bar button;
  - a card into its panel;
  - a search result into its page;
  - a tab into the page.

  Closing returns it to the same place, quicker.
- **One shape.** Flow-outs that leave a bar or dock are one shape with it during the motion too: no seam appears mid-animation (§3.1, P5).
- **Lists arrive in order.** Items stagger by `--lens-stagger` (30 ms), first 6 items only, then the rest appear together. Leaving lists don't stagger.
- **Content swaps** (a page change in Settings, a step in a setup flow) crossfade with a 6 px slide in the direction of travel (forward → from the right, back → from the left), on `--lens-ease-open` over `--lens-dur-pop` (§5.0).
- **Interruptible.** Any animation can be reversed mid-way from where it is (glide/Presence), never restarted from the end. Rapid toggling never queues animations.
- **Nothing moves the layout.** Only transform, opacity and colour animate. Width, height and position changes are measured and expressed as transforms (FLIP), or happen instantly while hidden.
- **Calm by default.** Things used 100+ times a day (dock hover, list hover, tab switch) get the shortest durations or none. Signature moments (setup Done, Immersive mode, Magic opening) may use `--lens-dur-slower` and the spring.

### 5.4 Reduced motion and performance

- Reduced motion (Windows "Animation effects" off, or the Lens setting) collapses durations to 1 ms and press scales to 1. Presses then show depth only through the fill step, so feedback stays.
- Budgets: p95 frame ≤ 16.7 ms at 60 Hz during any of the above; no animation may trigger layout or paint of large layers (no `filter: blur` on large layers, no `backdrop-filter` in new code).

### 5.5 How it is enforced

- [x] **UI kit primitives** (`src/ui/press` and the kit components) implement §5.2–5.3, so apps get the feel by using the kit, not by hand-writing `:active` rules.
  - [x] Tokens: `--lens-press-in` (70 ms), `--lens-press-release` (220 ms) / `--lens-press-release-heavy` (260 ms), `--lens-press-hold-min` (90 ms), `--lens-pending-delay` (300 ms), per-weight scale / travel / fill step / highlight, the light-pack fill direction, and their reduced-motion values (`src/styles/motion.css`, `src/ui/motion/tokens.ts`).
  - [x] `src/ui/press`: `installPress()` (one delegate per window, attributes only, no re-renders), `usePress()` / `pressProps()`, `data-weight` CSS with the minimum hold, keyboard presses, clean cancel, `pending` (sunk, spinner after 300 ms, no layout change) and no press when disabled.
  - [x] Kit: `Button` / `IconButton` (medium; primary and danger heavy; `pending`), `Toggle` (knob spring + 6 % squash), `Segmented` (sliding indicator, `useSlidingIndicator`), `Chip`, `Card` with `onClick` (heavy), `FlyoutClose`; fill sliders grow 1 px while grabbed (`data-grab`). Shared classes (`cc-btn`, `cc-chip`, `cc-nav-btn`, Quick settings tiles…) get their weight from `src/ui/press/weights.ts`; `global.css` no longer hand-writes `:active`.
  - [x] Flows (`src/ui/motion/flow.ts`, `origin.ts`): `growFrom` / `returnTo`, `staggerIn` (first 6), `swapIn` (6 px, forward/back), and pop-outs that grow from their trigger across windows (`data-opens` on the trigger, `useGrowFromTrigger` on the pop-out's content root; the native window is never resized). Applied to Settings page swaps, setup steps, and the Quick settings, Settings and Search pop-outs.
- **Guardrails:**
  - [x] a test fails when an interactive element in a migrated surface has no press weight or uses raw durations (`src/__tests__/feel.test.ts`, list in `tools/polish/feel-migrated.txt`);
  - [x] the parity rig renders a "feel" scene (each weight at rest, hover, pressed, pending, disabled; light and dark; toggles mid-press; the segmented indicator) — `tools/parity/feel`, goldens `feel-*` in `tools/parity/golden`;
  - [x] the perf rig measures press and flow frames (`feel-rapid-press`, `feel-settings-press`, `feel-popout-grow` in `tools/perf/run.mjs`).
- **Review:** every Fable pass checks its area against §5.1–5.4.

#### Adopting the feel (areas not migrated yet: older apps outside the feel guardrail list)

1. Use the kit (`Button`, `IconButton`, `Toggle`, `Segmented`, `Chip`, `Card`) or put `data-weight="light|medium|heavy"` on each control (`usePress()` when it starts work, for `pending`). Delete the area's `:active` scale rules.
2. A window that still draws its own presses can run in "own" press mode (`OWN_PRESS_SURFACES` in `main.tsx`, `data-press-mode="own"`) so the two never stack; none does now. **Lens Browser is done** (accent-tokens pass): its `:active` rules are gone and every control declares a weight (rows, tabs, chips and menu items light; buttons medium; primary actions and Start page tiles heavy); Lens Music, Cleaner, Lens Apps, the core apps and Snip are on the guardrail list too. **The Dock is done** (Settings and themes Fable pass): no `:active` rules, the shared press draws its presses, its gear and system buttons carry `data-opens`, and its search filter is a sliding pill. Dock icons are **medium on click only**; magnification stays the Dock's own system (the press uses the separate `scale` / `translate` properties, so it composes with the magnify `transform`).
3. Pop-outs: add `data-opens="<surface label>"` to the button that opens one (the Dock's Settings and Quick settings buttons have it; its search opens inside the Dock, so there is no pop-out to grow) and `useGrowFromTrigger(label, rootRef)` on the pop-out's root. In-window cards and panels use `growFrom(el, triggerRect)` / `returnTo(...)`.
4. Lists: `staggerIn(items)` on arrival; content swaps: `data-swap="forward|back"` on a `.lens-swap` root, or `swapIn(el, dir)`.
5. Add the area's files to `tools/polish/feel-migrated.txt` so the guardrail holds them.

---

## 6. Many displays

Lens runs on desks with two, three or more displays, often at different scaling (100 % beside 175 %) and placed left of or above the main one (negative coordinates). The rules below make that feel like one desk. They are P3 and P4 in detail.

### 6.1 Things open where you invoked them

- **The invoking display is the one with the pointer** at the moment you ask: the Dock or bar you clicked, the Lens window whose button you pressed, or, for a key, wherever your pointer is. The tray menu sits on the main display's taskbar, so what it opens appears there.
- **This holds for every surface that opens:** Settings, Quick settings, Search, the Widget drawer, the Launcher, Overview, Command, Lens setup, Backdrop Lab, Lens Cleaner, Lens Apps, Lens Arcade, the Magic window, Magic search, the dashboard and the size flyout. A new surface follows it from day one.
- **Already open on another display?** Invoking it again here brings it here.
- **In code:** `src-tauri/src/app/invoker.rs`. `open_on_invoker` picks (and remembers) the display for a surface that places itself, such as Settings, Quick settings and Search; `carry_to_invoker` brings any other surface over before it shows, keeping its logical size and its relative place on the screen (a centred window stays centred). `glide_show_surface` calls it for every surface it shows. Never place a surface with `lens_monitor`, `primary_monitor()` or the window's `current_monitor()` when it is being opened: those are where the bars live, or where the window was last time, not where the person is.

### 6.2 It joins the Dock it came from, and stays there

- A pop-out opened from a Dock joins **that** Dock's pill (`invoker::dock_on`: another display's Dock reports its own pill, `extra_docks::reports`), at the same size and in the same shape as on the main display.
- Once open, a surface stays on its display. Later re-placements (Settings fitting a page, the watcher keeping it joined) use the display it was opened on (`invoker::surface_monitor`), never the main one.
- If that display is unplugged, the surface falls back to the display Lens's bars live on.

### 6.3 Every display's Dock obeys your rules

- With **Every display** (the default), each display has its own Dock (`app/extra_docks.rs`, windows `dock-<x>_<y>`). Each one uses your style, finish, edge, icon size, magnification and auto-hide, and works by itself on its own edge: it hides and reveals there, shows its own hover cards and previews, and keeps itself shown while its own menu or pop-out is in use.
- A setting applies to every Dock. If a setting is truly for the main display only, its name says so.
- With one chosen display (Main display, or a picked one) there is one Dock, on that display. Things still open where you invoked them.

### 6.4 A pop-out belongs to the Dock that opened it

- Settings opened from a display's Dock belongs to that Dock (`lens://settings-host` names it; `src/dock/settingsOwner.ts`). Only that Dock lights its gear, fuses its top edge to Settings, stays shown while Settings is open, and closes Settings when it hides. The other Docks carry on as if Settings were shut.
- Events that every window hears (`lens://settings-open`, `lens://settings-docked`) are filtered by owner on the page. Per-window events go with `emit_to`. A periodic re-send (the watcher's ~2 s "still hidden") is never treated as a change.

### 6.5 Nothing travels by itself

- Docks, Top Bars, the wallpaper and cursor-effect layers and the desktop pieces belong to their display and never move (`invoker::stays_put`).
- A refresh, a display change, sleep or a setting change never pulls a surface to the main display. Docks and bars are re-placed on their own display when its size or scaling changes.

### 6.6 Mixed scaling

- Sizes are logical px. A surface carried to a display with other scaling keeps its logical size, so it looks the same there.
- Windows rescales a window that crosses into a display with other scaling: place it twice so it ends exactly where it belongs (B-62).
- Geometry is computed in physical px from the target display's own position, size, work area and scale, never from the main display's.

### 6.7 How it is tested

- Pure geometry is unit-tested with a three-display layout (one up-left at negative coordinates, the main one, a 150 % one to the right): `app/invoker.rs`, `app/extra_docks.rs`, `app/flyout_geom.rs`, `app/integration.rs` (side flyouts).
- Ownership rules are tested on the page side (`src/__tests__/dockSettingsOwner.test.ts`).
- A change to anything above gets a check on a real multi-display PC before it is called done, and the PR says whether it had one.

---

## 7. Words

- Plain, short, honest. Say what happens and what it changes ("Moves 2.3 GB to the Recycle Bin"), not marketing.
- No exclamation marks, no "Oops", no "simply". Name things by what people call them ("Settings", "the Dock on your other display"), never by internal ids (`dock-1920_0`, `settings-host`).
- The product is **Lens**; the AI brand is **Lens Magic** (helpful everywhere, any model, local, no telemetry). Naming rules are in [IDENTITY §2](docs/brain/IDENTITY.md#2-naming).

---

## 8. Before you ship

A surface or change is ready when every line holds:

- [ ] **Looks:** monochrome chrome, accent only through the tokens and only on what is on or selected, full-colour app icons, tabular numbers (§2, §4.1).
- [ ] **Shape:** pop-outs flush and one shape with their bar or Dock, the same ×, closes on `Escape` and click-outside (§3.1).
- [ ] **Feel:** every control declares a press weight; opens grow from their trigger; only transform and opacity animate; reduced motion respected (§5).
- [ ] **Smooth:** every open runs on `--lens-ease-open` (`--lens-dur-open` / `--lens-dur-pop`) and every close on `--lens-ease-close` / `--lens-ease-exit`; nothing snaps open or shut, nothing feels sluggish, and the `motionOpenClose` test passes. Open and close it ten times fast on a real PC: no stutter, no queued animations, no flash on the last frame (§5.0).
- [ ] **Displays:** opened from another display's Dock, a bar, a key and a Lens window, it appears on that display, joined to that display's Dock; settings apply on every display; nothing jumps to the main display afterwards (§6).
- [ ] **Light and dark,** and at least one light theme and one dark theme from the packs.
- [ ] **Undo:** anything it changes can be undone, and Windows changes are in the change registry (P7, AGENTS.md).
- [ ] **Words:** plain, honest, no internal names (§7).
- [ ] **Proof:** tests for the logic, a golden or parity scene for the look where one exists, and the PR says what was checked on a real PC and what was not (P10).
- [ ] **Visual parity:** anything Lens paints over Windows or another app (window dots, covers, borders, dimming, snip frames) passes its live pixel check on real Windows in CI, causes no churn while the pointer rests on it, opens nothing on its own after a click or a fullscreen change, hides for fullscreen and minimised windows, and a bug report with a screenshot first becomes a failing scene in that rig, then a fix (§10).
- [ ] **Starts clean:** the Windows start-up smoke passes, start-up stays inside its budget, and nothing new shows before the switch (§9, §9.4).

---

## 9. Quality assurance: every merge, every update

Lens replaces the taskbar, so a build that does not start is not a small bug: it takes the person's
desktop away. Installed copies take every push to main within the hour, and source folders rebuild
from it, so every merge must be safe to land on someone's PC that hour. On 2026-12-01 a source
folder rebuilding itself loaded the PC so heavily that the load guard gave up on the Dock and Top
Bar, and starting Lens was slow on every start. This section is the rule set that keeps that from
reaching anyone again.

### 9.1 Before a merge (required)

- [ ] **CI is green on the PR**, including **End-to-end on Windows**. Its first step is the
  start-up smoke (`tests/e2e/startup.mjs`): Lens starts three times and once with every CPU core
  busy; each time the Dock and Top Bar must report ready within the budget, with no load guard
  retry, no "stopped answering", no give-up and no panic in the log. A red smoke blocks the merge.
  Do not merge over it, re-run it into green or loosen its budget in the same PR.
- [ ] **Start-up time did not grow.** The smoke prints each start's time in the job summary.
  Compare it with main's last run; anything slower by more than a second is explained in the PR or
  fixed first.
- [ ] **Nothing new on the main thread at start-up.** A new window, command or watcher built at
  start-up either waits until the Dock and Top Bar are ready (`build_lazy_windows`) or runs off the
  main thread. A sync `#[tauri::command]` never waits on a process, the network, a sleep or a
  channel (`app::mainwatch` names offenders in `lens.log`).
- [ ] **No window can trap the person.** Anything full-screen or top-most closes on Esc read
  from the keyboard itself (not only from its page, which may not have the focus), closes by
  itself when Lens's main thread is stuck or after a time limit, and never covers the desktop
  before its content is drawn. `tests/e2e/switch.mjs` fails if a Lens window catches clicks in the
  middle of the screen after start-up or after a snip is escaped.
- [ ] **A new window label has its capability** in `capabilities/default.json` (PR 201), and a
  settings change keeps old `config.json` files loading (defaults for every new field).
- [ ] **The QA pass for the area** (§8 for looks, the feature's own checklist) is done and the PR
  says what was checked on a real PC and what was not.

### 9.2 Before an update reaches anyone (enforced by CI)

- **Main channel** (`main-channel.yml`): the exact release exe that ships is started by the
  start-up smoke, and publishing then waits for the same commit's **full Windows feature run**
  (End-to-end on Windows: start-up smoke, start-up and update switch, every scenario on the real app, Windows put back after
  quit, Remove all leaves nothing, failsafe chaos, auto-hide with the real cursor, command intents)
  on a clean Windows runner, a fresh virtual machine each run. Unless both pass, nothing is
  uploaded and the `main-build` tag stays on the last good commit.
- **Source folders** (`source_update.rs`): Restart to update follows main only as far as the
  `main-build` tag, so a source folder never builds a commit CI has not seen start. A folder that is
  already past it (a hand pull) stays where it is until CI catches up.
- **Releases** (`release.yml`): the same smoke runs on the release build before the release is
  written.

### 9.3 Start-up budget

| Measure | Budget |
|---|---|
| Dock and Top Bar ready, exe start to ready, normal start | 20 s on CI (the load guard's own ready timeout) |
| Same, every core busy | 60 s, and never a give-up |
| Main thread stalls at start-up | none over 2 s in `lens.log` |
| Pages ready at the reveal | all of them (Dock, Top Bar, desktop tab) |

The budgets start generous and only ever get tighter: when main is comfortably under one for a
week, lower it in its own PR.

### 9.4 Starting Lens: one bar, then one switch

Starting Lens should feel as quiet as Windows Explorer starting. Nobody sees Lens's work:

- **Windows stays as it was** while Lens starts: the taskbar, the desktop, the open apps. The only
  thing Lens puts on screen is one small centred loading bar in Lens's look
  (`public/boot.html`, `app/boot.rs`), static so it paints at once. It never takes focus.
- **Every page loads hidden.** The Dock, Top Bar and desktop tab load behind the bar; the other
  windows (Settings, Apps, Launcher, Overview and the rest) are built hidden only once those three
  are ready, so they never slow them down. Docks on other displays wait too.
- **One switch.** When all three are ready, the bar fills and fades, and in the same moment the
  Dock, Top Bar and desktop tab appear together and the Windows taskbar goes (if it is set to
  hide). No pop-in, no window appearing on its own, no flash of an empty page.
- **Nothing opens by itself afterwards.** Settings no longer opens on every start; first-run
  setup opens only after the switch.
- **If a page is late** (a busy PC), the bar keeps moving, a stuck main thread doesn't count, and
  after the budget Lens switches with what is ready while the load guard brings the rest; the
  taskbar stays until the Dock is there. An update switch shows no bar: the old Lens stays on
  screen until the new one is ready.
- **Restart to update is the same switch.** The new Lens loads hidden while the old one stays on
  screen untouched (its window styling too); when the new one is ready it appears in the same
  place and the old one steps aside. Other apps' windows keep their place: Lens changes the
  taskbar only when it isn't already as asked, because every change makes Windows re-lay-out
  maximised windows.
- **Proof:** the start-up smoke fails a start that reveals with any page missing or late, and
  `tests/e2e/switch.mjs` (Windows E2E) samples the screen every 100 ms through a cold start and an
  update switch: anything shown before the switch other than the bar, any other app's window that
  moves or hangs, any moment without a Dock, or any window opening on the way is a failure.

### 9.5 When the desktop still breaks

The load guard never leaves someone without a desktop: it brings the Windows taskbar back, says so
once, and keeps retrying in the background, so the Dock returns by itself once the PC is less
busy. It waits out a busy main thread instead of counting it against a page, and gives pages
longer while Lens is compiling an update. Read `%APPDATA%\LensUI\logs\lens.log` first: the main
thread watch names what held it, and the load guard says what it decided.

---

## 10. Visual parity: proving it looks right

Anything Lens draws on top of Windows or another app has to be indistinguishable from what is under it except where it means to differ. "Looks fine here" is not proof (P10): a title bar that blended on one PC showed lines, a dark box and a slowly darkening patch on another. So each such look is proved at three levels, and a fix is not done until all three pass.

1. **Logic, every PR, any machine.** The decisions are pure functions with unit tests (`src-tauri/src/caption_paint.rs`: rendering, sampling, calibration, following). Each reported glitch is first turned into a test that reproduces its numbers from the screenshot (the reported title bar colour and the wrong rows), then fixed. A test of a sequence of reads, not just one, because a glitch that builds up over time only shows across many.
2. **Simulated pixels, every PR, headless.** `tools/parity/caption/run.mjs` runs the real Rust code over every theme pack, Windows' own title bars and app scenes at 100–250 % scaling, composites the overlay and fails on any pixel outside the dots that differs by more than 2 per channel. It also checks that the old behaviour fails, so the rig can catch what it claims to catch.
3. **Live pixels, every PR, real Windows.** The `caption-pixels` scenario in `tests/e2e/run.mjs` runs the real Lens on the Windows runner over Notepad's light title bar and a dark title bar the probe opens itself. For each step (settle, lose focus, regain it, maximise, restore, snap, the real pointer hovering each dot, and a click-through layered window sweeping light bands over the title bar while the window is activated, maximised and restored), `tools/e2e/caption-pixels.ps1` reads the screen and compares every non-dot overlay pixel with the title bar beside it, row by row. A row fails when more than 4 % of its pixels differ by more than 6 per channel. A step that is off is read again 1.5 s later and fails only if it is still off (something of Lens's own sliding past can cover the title bar beside the dots for a moment; a glitch in the dots stays), and both reads are in the log. 8× screenshots of every step are in the `e2e-windows` artifact under `caption/`.
4. **Nothing churns at rest, every PR, real Windows.** In the same run the real pointer rests 2.5 s on the minimise dot, then on the close dot, while the probe counts z-order changes anywhere on the desktop, show/hide/move events on Lens's overlay windows, pointer changes and frames that flash. The limits are tiny (at most 3 z-order changes, 4 overlay events, 1 pointer change, 1 flash per rest): a feedback loop between an overlay and Windows (re-stacking every tick, false mouse-leaves, setting the cursor again and again) shows up as hundreds, which is what a stuttering pointer and flashing dots are.
5. **Snap layouts only on purpose, every PR, real Windows.** The run counts the Win+Z presses Lens sends from the green dot (a low-level keyboard hook, so it works on a runner without snap layouts) while the pointer passes over the dots, clicks the green dot to maximise, and rests on it as the window goes fullscreen: each must be 0. A deliberate rest must give exactly 1, so the check proves it can see what it counts.
6. **Hidden when there is nothing to put dots on, every PR, real Windows.** The run makes the window fullscreen the way a browser plays a video or F11 does (maximised, caption dropped, covering the monitor) and minimises it, and fails if any Lens overlay is still showing there. Then it puts the window back and the dots must return and blend again.

Rules that came out of this:

- **No one-way doors.** State that can only be set, never corrected by a later read, turns one bad frame into a permanent glitch. Every live read re-derives the colours from the screen; a colour is believed when several independent samples agree, never because it was believed before.
- **Never paint a guess.** When nothing trustworthy can be read, keep the last good colours or keep the overlay hidden so Windows' own buttons show. A built-in fallback colour is never painted.
- **No chained arithmetic.** Work from the last calibrated state plus the total change, not from the previous frame, so rounding and clamping cannot pile up.
- **Things the hit test cannot see are on the screen.** `WindowFromPoint` looks through layered click-through windows (animations, other apps' overlays, Lens's own effects), but the screen capture does not. The live rig sweeps one over the title bar on purpose.
- **An overlay never fights Windows for its place.** Only move, resize or re-stack an overlay when something really changed, and judge its place by the first window above the target that anyone can see (owned, hidden and cloaked windows don't count). Re-stacking a window under a still pointer sends it mouse-leave, mouse-move and set-cursor messages, so doing it on a timer makes the pointer stutter.
- **A timer re-checks the world before it acts.** Anything that fires after a delay (a hover, a hold) asks the screen again when it fires: is the pointer still there, is the window unchanged, unclicked, in front and not fullscreen. A click on the green dot maximised the window under a still pointer and the old hover timer opened snap layouts over it.
- **No dots where there is no title bar.** Fullscreen (including a maximised window that dropped its caption), exclusive or borderless games, minimised, cloaked and anti-cheat windows get no overlay. Covered windows cover their overlay because it sits directly above them in the z-order.
- **What CI cannot reach is said out loud.** The runner has no Mica, accent title bars or mixed-DPI monitors. A PR that touches these looks lists what still needs a look on a real PC (the checklist in `docs/WINDOW_STYLING.md`).
