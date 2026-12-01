// Bundles camera gestures' hand tracking with Lens (docs/GESTURES.md), so Lens never downloads
// anything for it at run time: copies MediaPipe's WASM runtime out of node_modules and fetches the
// Hand Landmarker model once at build time, checked against a pinned SHA-256. Both land in
// public/mediapipe/ (git-ignored), which Vite copies into the app.
//   node tools/gestures/fetch-model.mjs          (runs before every `bun run build`)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "public", "mediapipe");
const MODEL = {
  name: "hand_landmarker.task",
  // MediaPipe Hand Landmarker, float16, version 1 (Apache-2.0).
  url: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  sha256: "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
};
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");

fs.mkdirSync(out, { recursive: true });
const wasmDir = path.join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  const src = path.join(wasmDir, f);
  if (!fs.existsSync(src)) {
    console.warn(`[gestures] ${f} is missing (run bun install); camera gestures will say the hand model isn't in this build.`);
    continue;
  }
  fs.copyFileSync(src, path.join(out, f));
}
const dest = path.join(out, MODEL.name);
if (fs.existsSync(dest) && sha(fs.readFileSync(dest)) === MODEL.sha256) {
  console.log("[gestures] hand model present");
} else {
  try {
    const r = await fetch(MODEL.url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const b = Buffer.from(await r.arrayBuffer());
    if (sha(b) !== MODEL.sha256) throw new Error("checksum mismatch");
    fs.writeFileSync(dest, b);
    console.log("[gestures] hand model fetched and verified");
  } catch (e) {
    // The rest of Lens builds fine; only camera gestures are unavailable in this build.
    console.warn(`[gestures] couldn't fetch the hand model (${e.message}); camera gestures will say so.`);
  }
}
