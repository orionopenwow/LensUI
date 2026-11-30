import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Every UI-layer action Lens Core reports as done must have a handler, or Command and voice say
// "Dock style: slim." while nothing changes (this happened to four actions before 0.6).
test("every lens://ai/apply action has a handler in AiApplyBridge", () => {
  const src = (f: string) => readFileSync(join(import.meta.dir, "..", f), "utf8");
  const contract = src("ai/contract.ts");
  const block = contract.slice(contract.indexOf("export type AiApplyTool"), contract.indexOf("export interface AiApplyPayload"));
  const tools = [...block.matchAll(/\| "([a-z_]+)"/g)].map((m) => m[1]);
  expect(tools.length).toBeGreaterThanOrEqual(13);
  const bridge = src("components/AiApplyBridge.tsx");
  const missing = tools.filter((t) => !bridge.includes(`case "${t}"`));
  expect(missing).toEqual([]);
});
