// First-time hints (src/ui/Hint.tsx): every button on the card takes its click (nothing over it,
// no drag region under it), × closes it and it stays closed after a restart, "Hide all tips" hides
// them all for good, and "Ask the Guide" opens the Guide even while the Guide is off.
// A reload stands in for a restart: the mock keeps the progress file in sessionStorage with the
// backend's id check (tools/parity/mock/core.ts).
//
//   node tools/robust/build.mjs && node tools/robust/hint-close.mjs
import { serve, launch, openSurface } from "./lib.mjs";

const HINTS = [
  { surface: "settings", id: "settings-intro", size: [760, 560], guide: true },
  { surface: "command", id: "command-intro", size: [1000, 640], open: { layout: "full" } },
];

const server = await serve();
const browser = await launch();
const failures = [];
const fail = (s, m) => failures.push(`${s}: ${m}`);

async function opened(p, h) {
  if (h.open) {
    await p.evaluate((o) => window.__lensEmit("lens://command/open", o), h.open);
    await p.waitForTimeout(600);
  }
  // Command shows its hint in the open panel (the Shelf button), before anything is asked.
  if (h.surface === "command" && !(await p.locator(".cmd-body").count())) {
    await p.getByRole("button", { name: "Shelf (Ctrl+B)" }).click();
    await p.waitForTimeout(400);
  }
  return p;
}
async function fresh(h) {
  const p = await openSurface(browser, server.base, { surface: h.surface, width: h.size[0], height: h.size[1], settle: 1200 });
  return opened(p, h);
}
const card = (p, h) => p.locator(`[data-hint="${h.id}"]`);
async function reload(p, h) {
  await p.reload();
  await p.waitForTimeout(1200);
  await opened(p, h);
}

for (const h of HINTS) {
  // 1. Every button is clickable where it is drawn.
  let p = await fresh(h);
  if (!(await card(p, h).count())) {
    fail(h.surface, "hint not shown on a fresh start");
    await p.context().close();
    continue;
  }
  const blocked = await card(p, h).evaluate((el) =>
    [...el.querySelectorAll("button")]
      .map((b) => {
        const r = b.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const region = getComputedStyle(b).getPropertyValue("-webkit-app-region") || getComputedStyle(b).getPropertyValue("app-region");
        const drag = b.closest("[data-tauri-drag-region]:not([data-tauri-drag-region=false])");
        const problems = [];
        if (r.width < 20 || r.height < 20) problems.push(`${Math.round(r.width)}×${Math.round(r.height)} px`);
        if (!(at === b || b.contains(at))) problems.push(`covered by ${at?.className || at?.tagName}`);
        if (drag || region === "drag") problems.push("inside a drag region");
        return problems.length ? `${b.getAttribute("aria-label") || b.textContent.trim()}: ${problems.join(", ")}` : null;
      })
      .filter(Boolean)
  );
  blocked.forEach((b) => fail(h.surface, b));

  // 2. × closes it, and it stays closed after a restart.
  await card(p, h).locator(".lens-hint-close").click();
  await p.waitForTimeout(300);
  if (await card(p, h).count()) fail(h.surface, "× didn't close the hint");
  await reload(p, h);
  if (await card(p, h).count()) fail(h.surface, "the hint came back after a restart");
  await p.context().close();

  // 3. Hide all tips hides it, for good.
  p = await fresh(h);
  await card(p, h).getByRole("button", { name: "Hide all tips" }).click();
  await p.waitForTimeout(300);
  if (await p.locator(".lens-hint").count()) fail(h.surface, "Hide all tips left a hint showing");
  await reload(p, h);
  if (await p.locator(".lens-hint").count()) fail(h.surface, "a hint came back after Hide all tips and a restart");
  await p.context().close();

  // 4. Ask the Guide opens the Guide, with the Guide off as it is on a new PC.
  if (h.guide) {
    p = await fresh(h);
    await card(p, h).getByRole("button", { name: "Ask the Guide" }).click();
    await p.waitForTimeout(800);
    if (!(await p.locator(".guide-drawer").count())) fail(h.surface, "Ask the Guide didn't open the Guide");
    if (await card(p, h).count()) fail(h.surface, "the hint stayed after Ask the Guide");
    await p.context().close();
  }
  for (const e of p.problems.errors) fail(h.surface, e);
}

await browser.close();
server.close();
if (failures.length) {
  console.error(`[hint-close] ${failures.length} problem(s):\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log(`[hint-close] ${HINTS.length} hints: clickable, × and Hide all tips stick, Ask the Guide opens the Guide`);
