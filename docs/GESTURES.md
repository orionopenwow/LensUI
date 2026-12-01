# Camera gestures (preview)

Control Lens with your hand in front of the webcam. Camera gestures are **off by default** and local only. Hand tracking runs on your PC with Google's MediaPipe Hand Landmarker, bundled with Lens. Video frames stay in memory: they're never saved, and they never leave the PC. The plan and research are in [plans/camera-gestures.md](plans/camera-gestures.md).

## Turning it on

Settings › Lens Mobile › Camera gestures:

- **Camera gestures** switch: off by default.
- **When**: when the camera may be on.
  - **While media plays** (default): only while music or a video is playing.
  - **Only in games**: only in the Lens Arcade and Practice.
  - **Always**: always while the PC is unlocked.

  The camera is never on while the PC is locked. Windows shows its camera light whenever Lens is watching.
- **Sensitivity** (1–5): how big a move counts.
- To switch single gestures off, list them in `gestures.off` in `config.json` (for example `["pinch"]`).
- **Practice** shows the hand skeleton Lens sees (never the video) and names each gesture as it's recognised. Nothing happens on your PC while you practise.

## Gestures

Gestures are small and distinct on purpose, so they're hard to do by accident.

| Gesture | What it does |
|---|---|
| **Open palm, held still for 0.6 s** | Wakes gestures. A chip in the Top Bar says Lens is watching. It sleeps again after 4 s with no gesture. |
| Swipe left / right | Next / previous desktop. Mirrored, so it feels like pushing the screen. |
| Swipe up | Overview |
| Swipe down | Show desktop |
| Pinch (close and open within 0.7 s) | Play / pause |
| Point, held 1 s | Starts voice (when voice is on) |
| Fist, held 1 s | Stop watching: the camera turns off for 10 minutes |

Every gesture runs a low-risk Lens action. Gestures can't click, type, approve anything or run commands. After each gesture there's a 700 ms pause, so one swipe never fires twice.

In the Lens Arcade, and in Practice, gestures are always awake. There, your hand's left/right position steers and a pinch is the A button. Lens Says asks for swipes and pinches.

## How it works

- A hidden `gestures` window runs MediaPipe Tasks Vision (`@mediapipe/tasks-vision` 1.2.3, Apache-2.0). It uses one hand and the GPU, falling back to the CPU.
- It checks about 5 times a second while waiting for the wake palm, and about 15 times a second while awake.
- The model and runtime ship inside Lens (`public/mediapipe/`). `tools/gestures/fetch-model.mjs` downloads them at build time and checks the model against a pinned SHA-256. Lens downloads nothing at run time.
- The camera is allowed only in that window. Every other Lens window is refused camera access.

| Piece | Where | Tested |
|---|---|---|
| Classifier: wake, swipes, pinch, held poses, hysteresis, cooldown | `src/gestures/classify.ts` | `src/__tests__/gestures.test.ts` (synthetic hands) |
| Camera window, Practice skeleton | `src/gestures/GesturesSurface.tsx` | parity screenshots |
| When to watch, gesture → action, camera permission | `src-tauri/src/gestures.rs` | `cargo test gestures::` |
| Commands (`gestures_should_watch`, `gestures_fire`, …) | `src-tauri/src/commands/mobile.rs` | |
