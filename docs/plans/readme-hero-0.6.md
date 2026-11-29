# README hero for 0.6: "Lens Desktop" (draft)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md). Lands with the 0.6 release,
not before._

The README is generated: the hero lives in `tools/site/gen-readme.mjs` (lines ~30–50) and the
feature tour in `tools/site/content/features.mjs`. Change the template there, re-run
`node tools/site/gen-readme.mjs`, and use the same words on the site so both match.

## What changes

- **Title:** "Lens" becomes **Lens Desktop** (the project and repo can keep LensUI).
- **One clear promise line**, then three short pillars, then real media and honest status.
- **Real recordings** from a Windows PC replace the simulated clips in the hero (gaps-0.6.md G13).
  Until they exist, keep the current note that clips are rendered from the real interface.
- **Badges:** build, latest release, licence, Windows 10/11, downloads.
- **Primary actions:** Download for Windows (latest release), Website, User guide, What's new in
  0.6. "Plan" points at `docs/plans/roadmap-0.6.md`.

## Truth rules for the hero (from trust-0.6.md)

Every line below is conditional on the feature having shipped in 0.6 and passing its claim test.
Before the release, strike any line whose feature slipped, and keep the status box honest about
signing and real-hardware testing. Bracketed notes are for the editor and are removed.

## Draft

```html
<div align="center">
  <picture><source srcset="./docs/brand/lens-logo-anim.webp" media="(prefers-reduced-motion: no-preference)"><img src="./docs/brand/lens-logo.svg" alt="Lens logo: a silver lens holding a rainbow nebula" width="112" /></picture>
  <h1>Lens Desktop</h1>
  <p><strong>Your Windows desktop, made calm, beautiful and yours.</strong><br>
  A dock, a top bar, a browser that holds your apps and documents, and an AI that asks before it acts. Open source, local first, and every change undoes.</p>
  <p>
    <a href="https://github.com/orionopenwow/LensUI/releases/latest"><img src="https://img.shields.io/github/v/release/orionopenwow/LensUI?style=flat-square&label=release&color=09090b" alt="latest release" /></a>
    <a href="https://github.com/orionopenwow/LensUI/actions/workflows/build.yml"><img src="https://github.com/orionopenwow/LensUI/actions/workflows/build.yml/badge.svg" alt="build status" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-09090b?style=flat-square" alt="MIT license" /></a>
    <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-09090b?style=flat-square" alt="Windows 10 and 11" />
  </p>
  <p><a href="https://github.com/orionopenwow/LensUI/releases/latest"><strong>Download for Windows</strong></a> · <a href="https://orionopenwow.github.io/LensUI/">Website</a> · <a href="./docs/guide-for-users/README.md">User guide</a> · <a href="./CHANGELOG.md">What's new in 0.6</a></p>
</div>

<p align="center"><img src="./docs/media/hero-0.6.webp" alt="Lens Desktop on Windows 11: the Dock, the Top Bar, a Backdrop Lab wallpaper and Lens Browser with the Lens pane open" width="860"></p>

<table align="center"><tr>
<td width="33%" valign="top"><strong>A desktop that feels like yours</strong><br>Dock and Top Bar on every monitor, theme packs that restyle everything together, moving backdrops from Backdrop Lab, and a hold on any window's green button to size it just right.</td>
<td width="33%" valign="top"><strong>One place for everything</strong><br>Lens Browser holds your tabs, Lens Apps, PDFs, docs, slides and sheets. Search finds apps, files, settings and open tabs as you type.</td>
<td width="33%" valign="top"><strong>AI you control</strong><br>Runs on your PC by default, or with Claude or another provider you choose. Talk to it, type to it, connect Claude Desktop in one click. It always asks before it changes anything.</td>
</tr></table>

> **Beta.** Lens Desktop 0.6 is tested in CI on Windows and on a small number of real PCs. The installer is not code-signed yet, so Windows may show "Windows protected your PC": choose **More info → Run anyway** (signing comes in 0.7). New features are off until you turn them on, Lens runs on top of Windows Explorer (it never replaces it or touches sign-in), and **Remove all Lens changes** puts your PC back. See [PRIVACY.md](./PRIVACY.md) for exactly what stays on your PC (everything, unless you choose otherwise).
```

## Why these words

- "Calm, beautiful and yours" matches what Lens actually does well today (look, themes, dock) and
  the 0.6 direction (Customise, Backdrop Lab), without claiming "everything desktop", which
  overpromises against what is tested.
- The three pillars map to 0.6's plan groups: the desktop (M2, M6, M12, M13), the hub (S10, S16,
  M9), and AI under your control (M7, M8, M10, M14).
- The status box keeps the honesty of the current README and adds the two promises Campton cares
  about most after the sign-in incident: Lens never replaces Explorer or touches sign-in, and
  Remove all works.

## To do at release

1. Record `docs/media/hero-0.6.webp` (and an MP4) on a real PC at 1920×1080 (Campton's setup is
   ideal) with a clean demo profile.
2. Update `gen-readme.mjs` with the draft above, minus lines for anything that slipped.
3. Update the site hero (`tools/site/content`) with the same title and pillars.
4. Check every claim in the hero against `docs/claims.md` (trust-0.6.md).
