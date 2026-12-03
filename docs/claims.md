# Claims register

Every strong claim Lens makes about itself in the README, the privacy policy and the website
("never", "nothing", "always", "no telemetry"), and what makes it true. A claim with no proof is
reworded or removed. `src/__tests__/claims.test.ts` fails when one of those files gains such a
sentence that isn't listed here, and checks the claims marked **test** directly.

Before each release, re-read this list against the changelog (docs/RELEASING.md).

The **Claim** column holds a fragment of the sentence, exactly as written; the lint matches on it.

| Claim | Where | Proof |
| --- | --- | --- |
| `Lens sends nothing anywhere unless you turn something on` | README | **test** `networkInventory.test.ts`: every host in shipped code is listed in tools/privacy/hosts.json with when it is contacted; the update check is named as the exception. |
| `always rest while battery saver is on` | README, site | **test** `src-tauri/src/tests/win_wallpaper.rs` (`pause_reason_with_saver` returns `battery-saver`). |
| `Audio is never saved or sent anywhere` | README, site | **test** `claims.test.ts`: no file writes in `src-tauri/src/voice/` outside its settings file; recognition posts to whisper-server on 127.0.0.1 (`voice/whisper.rs`). |
| `never written to disk or sent anywhere` | PRIVACY | Same as above. |
| `video frames are never saved or sent anywhere` | PRIVACY, site | **test** `claims.test.ts`: the camera window (`src/gestures/`) has no fetch, storage or file writes, and its only outputs are the gesture commands; hand tracking runs on the bundled model in `public/mediapipe/` (`tools/gestures/fetch-model.mjs`). |
| `a key that never crosses the network` | site | **test** `claims.test.ts`: the pairing key is in the URL fragment (`#p=`), which browsers don't send; `src/__tests__/mobileSeal.test.ts` and `cargo test mobile::seal` check the sealed frames. |
| `Submit, book, send and delete always ask first` | README, site | **test** `src-tauri/src/browser/gating.rs` (`booking_and_sending_ask_first`, `plain_submit_buttons_in_forms_ask_first`). |
| `CAPTCHAs are never touched` | README, site | **test** `gating.rs` (`payments_logins_and_captchas_are_always_blocked`, `never_types_secrets`, `payments_can_be_switched_to_ask_first_per_task_but_cards_are_never_typed`). |
| `The usage log never stores your text` | README, site | **test** `src-tauri/src/ai/tests.rs` (`usage_lines_hold_metadata_only`). |
| `By default Lens loads nothing into other apps` | README, site | **test** `claims.test.ts`: `injected_hook` defaults to false in `src-tauri/src/config.rs`; Windhawk is a separate install you choose. |
| `No telemetry and no account` | README | **test** `networkInventory.test.ts`: no analytics or account host is in the code. |
| `no account, no telemetry, no analytics` | PRIVACY | Same as above. |
| `receive nothing from your copy of Lens` | PRIVACY | Same as above: no host in the inventory belongs to the makers except GitHub for updates and downloads. |
| `nothing is sent to its makers` | PRIVACY | Same as above. |
| `Nothing changes until you press **Finish**` | README | **test** `setupFlow.test.ts` ("Skip and Finish": Finish writes only the picked keys). |
| `Lens never uploads them` | PRIVACY | Code: `src-tauri/src/report.rs` only builds a GitHub new-issue link that you open yourself (`is_issue_url` test); no upload host in the inventory. |
| `nothing leaves your PC` | PRIVACY | Code: local providers talk to 127.0.0.1 (`src-tauri/src/ai/providers/local.rs`, tested `is_local`). |
| `Nothing beyond the request` | PRIVACY | Code: blocklists and pinned downloads are plain GET requests (`browser/blocklist`, `media/setup.rs`). |
| `Nothing beyond the download` | PRIVACY | Code: the speed test downloads a file from the server you pick (`coreapps` speed test). |
| `Lens itself sends nothing` | PRIVACY | Code: Discord activity goes over the local Discord IPC pipe (`src-tauri/src/music/discord.rs`). |
| `no telemetry, ever` | README, site, in-app (Lens Magic) | **test** `networkInventory.test.ts`: no analytics or account host is in the code. Lens Magic has no memory of past requests (`src-tauri/src/ai/magic.rs` holds only the routines and skills you write, and has no network code: `magic_store_has_no_network_code`). |
| `never shown, logged or exported` | in-app (Lens Magic) | **test** `src-tauri/src/ai/secrets.rs` (`never_printed`, `validation_never_echoes`): a key has no serialiser, prints redacted and is never returned. |
| `never touch user files outside` | README (contributing) | A rule for contributors, not a product claim. |

## Fixed by this register (0.6)

- "One-click setup of the speech model stays off until its download checksums are pinned": the
  checksums are pinned, so the README now says the download is checked against them.
- "Passwords, payments and CAPTCHAs are never touched": paying can be switched to Ask first for one
  task, so it now says so.
- "nothing happens without your OK" (AI): low-risk steps run without a card; now "anything risky
  waits for your OK".
- "The dock never gets wider": no test backs it; reworded to what is shown.
- "Lens only contacts the internet for something you turned on or pressed": the update check is on
  by default (hourly on the main channel), so the policy and README name it.
- Four Command and voice actions reported success without doing anything; now wired and guarded by
  `aiApplyBridge.test.ts`.
