// End-to-end: the real Rust server (in a test build) and the real phone page in Chromium, over a
// real WebSocket with real sealing. Pairs by the QR address (whose key is then replaced), then taps, scrolls, types and asks
// for the window list, and checks what the PC received.
//   ROBUST_PLAYWRIGHT=/opt/node22/lib/node_modules/playwright/index.mjs node tools/parity/mobile/e2e.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const pwPath = process.env.ROBUST_PLAYWRIGHT;
const { chromium } = pwPath ? await import(pathToFileURL(pwPath).href) : createRequire(import.meta.url)("playwright");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lens-mobile-e2e-"));
const srv = spawn("cargo", ["test", "--lib", "mobile::tests::serve_for_e2e", "--", "--ignored", "--nocapture"], {
  cwd: path.join(root, "src-tauri"),
  env: { ...process.env, LENS_MOBILE_E2E: dir, LENS_MOBILE_TEST_ADDR: process.env.LENS_MOBILE_TEST_ADDR || "127.0.0.1" },
  stdio: "inherit",
});
const wait = async (f, ms = 240000) => {
  const t = Date.now();
  while (!fs.existsSync(path.join(dir, f))) {
    if (Date.now() - t > ms) throw new Error("timed out waiting for " + f);
    await new Promise((r) => setTimeout(r, 200));
  }
};
let failed = false;
const check = (ok, what) => {
  console.log((ok ? "PASS " : "FAIL ") + what);
  if (!ok) failed = true;
};
try {
  await wait("pair.txt");
  const url = fs.readFileSync(path.join(dir, "pair.txt"), "utf8").trim();
  console.log("pair url", url.replace(/\.[A-Za-z0-9_-]{43}$/, ".<key>"));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem("lens.mobile.prefs", JSON.stringify({ toured: true, haptics: false })));
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById("connstate").textContent === "Connected", null, { timeout: 15000 });
  check(true, "paired and connected over a sealed WebSocket");
  check(!page.url().includes("#"), "the key left the address bar");
  const box = await page.locator("#pad").boundingBox();
  // Move: one pointer dragged across the pad.
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(box.x + 60 + i * 12, box.y + 60 + i * 6);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
  // Tap: click.
  await page.mouse.click(box.x + 150, box.y + 150);
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__lensMobile.setTab("keys"));
  await page.fill("#type", "Hi Lens");
  await page.click('[data-key="enter"]');
  await page.click('[data-combo="ctrl+c"]');
  await page.evaluate(() => window.__lensMobile.setTab("media"));
  await page.click('[data-media="play_pause"]');
  await page.evaluate(() => window.__lensMobile.setTab("apps"));
  await page.waitForSelector(".win", { timeout: 5000 });
  check((await page.locator(".win b").first().textContent()) === "test", "the window list came back sealed");
  await page.waitForTimeout(300);
  // A reload reconnects with the saved key (no new QR code needed).
  await page.goto(url.split("#")[0]);
  await page.waitForFunction(() => document.getElementById("connstate").textContent === "Connected", null, { timeout: 15000 });
  check(true, "reconnected after reload with the remembered key");
  // A second phone with the same (used) code is refused.
  const p2 = await (await browser.newContext()).newPage();
  await p2.goto(url);
  await p2.waitForFunction(() => !document.getElementById("pairscreen").hidden, null, { timeout: 15000 });
  check(true, "a used QR code is refused on another phone");
  await browser.close();
  fs.writeFileSync(path.join(dir, "done"), "");
  await wait("seen.txt", 20000);
  const seen = fs.readFileSync(path.join(dir, "seen.txt"), "utf8");
  check(/Move \{ dx: \d+, dy: \d+ \}/.test(seen), "pointer moves arrived");
  check(seen.includes("Click { b: Left }"), "tap arrived as a left click");
  check(seen.includes('Text("Hi Lens")'), "typed text arrived");
  check(seen.includes("Key { key: Named(13)"), "Enter arrived");
  check(/Key \{ key: Char\('c'\), mods: Mods \{ ctrl: true/.test(seen), "Ctrl+C arrived");
  check(seen.includes('Media { action: "play_pause"'), "play/pause arrived");
  check(/DEVICES:.+/.test(seen), "the phone is remembered: " + seen.split("DEVICES:")[1]);
} catch (e) {
  console.error(e);
  failed = true;
} finally {
  fs.writeFileSync(path.join(dir, "done"), "");
  setTimeout(() => srv.kill(), 3000);
}
process.exitCode = failed ? 1 : 0;
