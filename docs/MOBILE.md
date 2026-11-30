# Lens Mobile

Use your phone as a trackpad, keyboard and remote for your PC, and as a game controller for the Lens Arcade. Lens Mobile is **off by default**. When you turn it on, Lens serves a small web page on your home network. You pair a phone once by scanning a QR code, and there's no app to install and no account. Nothing goes through the internet. Camera gestures, which work with the Arcade too, are in [GESTURES.md](GESTURES.md).

## Setting up

Settings › Lens Mobile:

1. Turn on **Lens Mobile**. Lens starts a small server on your PC's home-network address, port 43121, and a phone icon appears in the Top Bar.
2. Press **Pair a phone**. A QR code appears; scan it with the phone's camera. The page opens in the phone's browser and connects. The code works once and expires after five minutes.
3. Optional: on the phone, use **Add to Home Screen** so Lens opens full screen like an app.

**Access** picks what paired phones may do: **Full control** (pointer, typing, keys, media, apps) or **Remote only** (media, slides, volume, Lens actions; no pointer or typing). Each paired phone is listed with when it was last seen, and **Forget** cuts it off at once.

## On the phone

| Tab | What it does |
|---|---|
| **Trackpad** | One finger moves the pointer; tap clicks; two-finger tap right-clicks; two-finger drag scrolls; tap and hold, then drag, to drag things. Three-finger swipe left/right changes desktop; up opens the Overview. A scroll strip sits on the right edge. |
| **Keys** | Types into whatever is focused on the PC, including corrections. Keys: Esc, Tab, arrows, Home/End, Page Up, Backspace, Delete, Enter. Shortcuts: Copy, Paste, Undo, Select all, Switch app, New tab, Close tab, Refresh. |
| **Media** | Music: play/pause, next, previous, seek, volume, mute and what's playing. Slides: next/previous slide, start and end the show, black screen. |
| **Apps** | Open your pinned apps, and switch to or close open windows. Lens buttons: Overview, Show desktop, Snip, Lens Command, Lock. Hold the mic button to talk to Lens voice (when voice is on). |
| **Play** | A game controller (stick and A/B) for the Lens Arcade. |

A short tour runs the first time; the settings sheet (the gear) can run it again and has pointer speed, natural scrolling, vibrate on tap, Add to Home Screen and Forget this PC.

## Lens Arcade

Three small games on the PC screen, played with a phone's **Play** tab, your hand in front of the camera (when camera gestures are on), or the keyboard (arrows / WASD, Space = A). Open it from Settings › Lens Mobile › Lens Arcade or from the phone's Play tab.

- **Star Catcher**: catch the stars, dodge the rocks. Up to four ships, one per player.
- **Paddle Duel**: first to seven. A fair computer plays the other side when you're alone.
- **Lens Says**: repeat the growing sequence of moves. With a phone it asks for stick moves and A; with your hand it asks for swipes and pinches.

The rules are in `src/arcade/games.ts` (seeded and unit-tested in `src/__tests__/arcade.test.ts`); `src/arcade/ArcadeSurface.tsx` draws them.

## Security

The phone and PC talk over a sealed link, so someone else on the same Wi-Fi can't read or forge commands.

- **Pairing secret.** The QR code holds `http://<ip>:43121/#p=<id>.<key>`. The key is in the URL fragment, which browsers never send over the network. The page removes it from the address bar straight away.
- **New key on first use.** The first connection gives the phone a fresh key of its own, so the QR code (or a photo of it) is useless afterwards. A phone with a stale or unknown key is refused.
- **Sealed messages.** After a random challenge from the PC, every message both ways is ChaCha20-Poly1305 encrypted and authenticated, with the challenge as associated data and a counter that must keep increasing (no replays). PC side: `ring`; phone side: `src-tauri/src/mobile/page/seal.js` (cross-checked by test vectors in Rust and TypeScript).
- **Who may connect.** Only private IPv4 addresses on the PC's own /24 network; the Host and Origin headers must match Lens's own address. At most 8 paired phones and 4 connected at once. Messages are rate-limited, and a phone that goes quiet for 45 seconds is disconnected. Held mouse buttons are released when a phone drops.
- **Stored keys.** Paired phones are kept in `%APPDATA%\LensUI\mobile_devices.bin`, encrypted with Windows DPAPI for your account.
- **Off means off.** With Lens Mobile off, nothing listens. Turning it off disconnects every phone.

The page itself is plain HTTP because a home PC has no certificate a phone would trust; the sealed link is what protects the commands. That also means the phone's browser treats it as an insecure page, so features that need HTTPS (like the phone's own camera) aren't used.

## How it's built

| Piece | Where | Tested |
|---|---|---|
| HTTP + WebSocket server, gate, sessions, pairing | `src-tauri/src/mobile/mod.rs`, `ws.rs` | `cargo test mobile::` |
| Sealed frames | `src-tauri/src/mobile/seal.rs`, `page/seal.js` | Rust + `src/__tests__/mobileSeal.test.ts` |
| Commands and validation | `src-tauri/src/mobile/proto.rs` | `cargo test mobile::proto` |
| Input (pointer, keys, text, media) | `src-tauri/src/mobile/input.rs` (SendInput) | on Windows |
| Paired phones | `src-tauri/src/mobile/devices.rs` (DPAPI) | `cargo test mobile::devices` |
| Phone page | `src-tauri/src/mobile/page/` (embedded in the app) | `tools/parity/mobile/e2e.mjs` (real server + Chromium) |
| Settings, Top Bar pill | `src/settings/pages/MobilePage.tsx`, `src/mobile/MobilePill.tsx` | parity screenshots |

`tools/parity/mobile/shoot.mjs` and `pc.mjs` take the phone and PC screenshots; `e2e.mjs` pairs a headless phone with a real server and checks that pointer, clicks, text, keys and media arrive.
