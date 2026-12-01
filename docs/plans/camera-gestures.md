# Camera gestures (plan)

_Draft for 0.6.0, 2026-11-29. Part of [roadmap-0.6.md](roadmap-0.6.md). Ships as a preview, off by default._

> **Status (2026-11-30): built for 0.6** as part of Lens Mobile. What shipped is documented in [GESTURES.md](../GESTURES.md). The first build has wake, swipes, pinch (play/pause), point (voice) and fist (stop watching). Pinch-and-move volume and thumbs up/down on approval cards are not built yet.

## The idea

Control Lens with your hand in front of the webcam: raise a hand to get Lens's attention, then
swipe, pinch or show a sign. Everything is recognised on the PC, frames never leave memory, and the
camera is only on while you have it on.

Good for: music and video from across the room, presenting, cooking or drawing with busy hands,
switching desktops without reaching for the keyboard, and starting voice without a key.

## Gestures (first set)

Small and distinct on purpose: every gesture must be hard to do by accident.

| Gesture | Default action | Notes |
| ------- | -------------- | ----- |
| **Raise open palm, hold 0.6 s** | Wake: Lens shows a small camera chip on the Dock/Top Bar ("Watching for a gesture") | Nothing else works until woken. Sleeps again after 4 s with no gesture. |
| Swipe left / right (woken) | Previous / next desktop (workspace) | Direction mirrored to feel natural. |
| Swipe up (woken) | Overview (Mission Control) | Swipe down closes it. |
| Pinch (thumb + index), quick | Play / pause | Works over Lens Music and any app with media sessions. |
| Pinch and move up / down | Volume | Like grabbing a slider. |
| Point and hold 1 s | Start voice listening (hands-free latch) | Ties into voice: no key needed. |
| Thumbs up / thumbs down | Yes / No on an **approval card that is already showing** | Never approves a confirm-risk action by itself when no card is up. |
| Closed fist, hold 1 s | Pause gestures for 10 minutes | The "stop watching me" sign. |

Every gesture maps to an existing **intent** (`ai/intent.rs`: `window_action`, `open_overview`,
media, volume, workspace) and goes through the same risk gate as voice and Command. Gestures may
only run **low-risk** intents directly. Anything confirm-risk needs the card plus a thumbs up and is
never chained.

Settings let people remap each gesture to any low-risk Lens action and turn single gestures off.

## Privacy and trust (the heart of this feature)

- **Off by default.** Turned on only by the user in Settings › Gestures or the setup Extras slide,
  with a plain explanation first.
- **Local only.** Hand landmarks are computed on the PC. Frames are processed in memory and
  dropped; no frame, landmark log or image is written to disk or sent anywhere. No cloud option
  exists, and the code has no network path for it (a test asserts the gestures surface makes no
  `fetch`).
- **Camera on only when it needs to be:**
  - modes: **Only while I hold the gestures key**, **Only when Lens Music or a video is playing**,
    **Only when the Overview/Command is open**, or **Always while unlocked**. Default: while media
    is playing.
  - the camera turns off on lock, sleep, Remote Desktop, when another app starts using the camera
    (a video call always wins), and on battery saver.
- **Always visible.** Windows' camera light and privacy indicator show as normal, and Lens adds a
  camera dot in the Top Bar while the camera is open, with one click to pause.
- **Low resolution and frame rate:** 320 × 240 at up to 15 fps (5 fps while asleep, waiting for the
  raise-hand). Enough for hands, poor for anything else, and light on CPU.
- **Kill switch:** the fist gesture, the Top Bar dot, the tray, Command "stop gestures", and Remove
  all Lens changes all turn it off. Privacy page (Settings › Privacy) already reads Windows' camera
  log and will show Lens there honestly.

## How it works

### Recognition

- **Hand landmarks with MediaPipe Tasks (Hand Landmarker), WASM + WebGL** inside a hidden WebView2
  window (`?surface=gestures`). Apache-2.0, about 8 MB of model bundled with Lens (no download), no
  Python. WebView2 already gives `getUserMedia` with a real camera indicator.
- The model gives 21 hand points per frame. A small **pure gesture classifier** (`gestures/`
  in TS) turns point tracks into events: pose (open palm, fist, point, thumbs) by finger angles,
  swipes by wrist velocity over ~300 ms, pinch by thumb–index distance relative to hand size.
  Hysteresis and a cooldown (600 ms between actions) stop repeats.
- Considered and rejected for phase 1: a native Rust pipeline (Windows MediaCapture + ONNX
  Runtime). Faster and lighter, but a lot more native code and DLLs to ship. Revisit if the WebView
  version costs too much CPU (target below 5 % on a mid-range laptop at 15 fps).

### Wiring

- The gestures surface owns the camera and the classifier, and sends only **events**
  (`{ gesture, confidence, at }`) to Rust over `lens://gesture`. No frames cross IPC.
- Rust (`gestures/` module): reads the user's mapping, checks risk, runs the intent through the
  same path voice uses (`voice/winops` and the intent runner), and records it for Undo.
- The camera permission: Lens auto-allows camera **only** for its own gestures surface origin
  (WebView2 `PermissionRequested`), and denies it for every other Lens page, including Lens
  Browser tabs, which keep their own per-site prompt.
- Feedback: the wake chip, and a short label for each recognised gesture ("Next desktop"),
  appear on the Dock (or HUD when the Dock is hidden), like voice's chip with Undo.

### Settings › Gestures

Turn on (with the explanation), camera choice, when the camera may be on (modes above), a live
**practice view** (shows your hand's skeleton only while this page is open, never the video),
per-gesture action and on/off, sensitivity, and left/right hand.

## Phases

| Phase | Ships | Done when |
| ----- | ----- | --------- |
| 1 (0.6 preview) | Wake, swipes, pinch play/pause, fist pause; "only while media plays" and "while holding a key" modes; Top Bar dot; practice view. | Under 5 % CPU at 15 fps on Campton's PC; zero false actions in a 30-minute normal-use session with the camera on. |
| 2 (0.6.x) | Pinch volume, point to talk, thumbs on approval cards, remapping. | Voice + gesture hand-off works without a key. |
| 3 (later) | Custom gestures recorded by the user; native pipeline if CPU needs it. | |

## Tests

- Pure classifier tests from recorded landmark tracks (JSON fixtures of real swipes, pinches and
  "near misses" like scratching your face or drinking), so false-positive rates are measured.
- Rust: mapping and risk gate (a confirm-risk action from a gesture is refused without a card).
- Privacy tests: no `fetch`/`WebSocket` in the gestures bundle; the camera closes on lock,
  on another app taking the camera, and on turning the feature off (mocked media stream).
- Parity: settings page, wake chip on every Dock edge.

## Risks

- **False triggers** are the main risk: the wake gesture and cooldown exist for this, and phase 1
  ships with only a few gestures.
- **Webcam quality and light:** low light and wide-angle laptop cameras will hurt. The practice
  view shows a "too dark" hint.
- **Trust:** a feature that watches you must look trustworthy. The always-visible dot, local-only
  design and modes that keep the camera off most of the time are not optional.
