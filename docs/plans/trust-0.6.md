# Privacy, legal and truth of function for 0.6 (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md)._

0.6 adds a camera, more microphone use, more AI paths, document and PDF editing, Google/Claude
connections and new downloads. Lens's promise is "local first, reversible, honest". This plan
makes that promise written down, checked by CI, and true in every sentence.

## Where it stands

- **There is no privacy policy.** The closest things are the guide's AI privacy page
  (`docs/guide-for-users/ai-privacy.md`), Settings › Privacy (Windows' camera/mic/location log)
  and scattered "nothing leaves this PC" lines in feature docs.
- `LICENSE` is MIT; `docs/THIRD_PARTY_NOTICES.md` is maintained by hand.
- The Rust code names about **200 distinct `https://` hosts** (catalogue entries, downloads,
  providers, tests). There is no single list of what Lens contacts, when, and why.
- Feature docs carry strong claims ("never", "only", "nothing is uploaded") that are mostly backed
  by tests, but nothing ties each claim to its proof.

## 1. One privacy policy (Must)

`PRIVACY.md` at the repo root, also in Settings › Privacy and on the site, in plain language:

- **What stays on your PC** (everything by default): settings, notes, documents, Shelf, history,
  logs, crash reports, voice audio (never stored), camera frames (never stored), PDF and Office
  files.
- **Every network connection Lens can make**, as a table: what, when (only when you press X / only
  when on), to whom, what is sent. For example: update checks (GitHub releases), favicons (the
  site you visit), Magic Search web results (DuckDuckGo/Wikipedia, only when pressed), model and
  tool downloads (pinned hosts, only on Download), Lens Apps installs (winget/GitHub), Spotify
  (only if connected), AI providers you choose (Claude or others, only with privacy set to allow),
  Google Drive (only if connected), crash reports (only when you send one).
- **AI:** local by default; what is sent to a cloud provider when allowed (the prompt and the
  context you see in the Lens pane), and that the provider's own policy then applies.
- **Camera and microphone:** off by default, when they can be on, what the indicators are, and
  that frames/audio are processed in memory and dropped.
- **Connected accounts** (Google, Spotify, Claude Desktop/Code): what each can do and how to
  disconnect.
- **No telemetry, no analytics, no ads.** No account required.
- **Children, data requests, contact, changes to this policy** (dated, with a changelog).

## 2. Network inventory, enforced (Must)

- A generated `docs/network.md` lists every host in the code with the feature that uses it
  (from a source scan plus a small annotation table).
- A CI check fails a PR that adds a new host without an entry in the inventory **and** a row in
  PRIVACY.md's table. Test-only and catalogue-only hosts are marked as such.
- The browser built-in tabs (PDF, Office, Apps) and the gestures surface get a test asserting they
  make no network requests at all.

## 3. Legal and licences (Must)

- **Generated third-party notices:** `THIRD_PARTY_NOTICES.md` built from `Cargo.lock` and the JS
  lockfile (licence, version, copyright) plus a hand list for bundled models and assets (Whisper
  model weights, MediaPipe hand model, fonts, icons). Shipped inside the app (Settings › About ›
  Licences) as well as in the repo.
- **Licence policy in CI:** a check fails on GPL/AGPL/unknown licences in the app bundle; such
  projects can only be offered as separate installs (Lens Apps).
- **Model licences:** the downloads cards show each model's licence before download (Transcription
  already does; voice and gestures follow).
- **Trademarks:** Google Docs, Microsoft Office, Claude, Spotify and others are named only to say
  what Lens works with ("Export to Word (.docx)", "Send to Google Docs"), never in logos or ways
  that suggest endorsement; a short trademark notice in About and on the site.
- **Beta disclaimer and terms of use** (short, plain): provided as is under the MIT licence, beta
  software, back up important files, Lens never asks for passwords. Shown once in setup's last
  slide and linked from About.
- **Third-party terms** where Lens connects on your behalf (Google API Services User Data Policy
  for Drive, Spotify developer terms, Anthropic usage policies): follow them and link them from the
  connection cards.

## 4. Truth of function (Must)

Every claim Lens makes about itself must be true and checked.

- **Claims register:** `docs/claims.md` lists each strong claim in the UI, docs, README and site
  ("Your Windows wallpaper is never changed", "audio is never written to disk", "nothing leaves
  this PC", "Remove all puts everything back", "AI is off by default") with the test or code path
  that proves it. A claim without proof is reworded or removed.
- **Claim lint:** a CI script scans UI strings and docs for absolute words (never, always,
  nothing, only, all, 100%) and fails if a new one isn't in the register.
- **Feature status honesty:** anything not yet run on a real PC says so where it is offered
  (as the docs already do), and the site marks preview features as Preview. FEATURES.md stays at
  zero "not wired" rows.
- **Release checklist line:** before each release, re-read the register against the changelog;
  the changelog says when behaviour changed.
- 0.6-specific claims to prove: camera never records or uploads (gestures), mic audio never stored
  (voice), retired wallpapers migrate with Undo (backdrops), Office/PDF files never leave the PC
  unless exported or sent, AI suggestions never apply without Accept, Claude can only do what the
  chosen preset allows, the startup card changes nothing before Open (safe Lens desktop).

## 5. In-app

- Settings › Privacy shows: the policy summary, what is on right now (camera, mic, AI provider,
  connected accounts, network features) with switches, and **Download my data** (a zip of every
  Lens file under `%APPDATA%\LensUI` and `Documents\Lens`, scrubbed of secrets) and **Delete my
  Lens data** (with Remove all, after a backup).

## Order

PRIVACY.md, the network inventory and generated notices first (they make every new 0.6 feature
easy to review); the claims register grows with each feature PR; the in-app page lands with
Troubleshoot (gaps-0.6.md G6).
