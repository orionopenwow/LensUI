import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..", "..");
const inventory = JSON.parse(readFileSync(join(ROOT, "tools/privacy/hosts.json"), "utf8")).hosts as Record<string, { kind: string }>;

describe("network inventory (docs/plans/trust-0.6.md §2)", () => {
  test("every host in shipped code is listed with a reason", async () => {
    const { scanHosts } = await import("../../tools/privacy/scan-hosts.mjs");
    const found = scanHosts() as Map<string, string[]>;
    const missing = [...found].filter(([h]) => !inventory[h]).map(([h, files]) => `${h} (${files.join(", ")}): add it to tools/privacy/hosts.json`);
    expect(missing).toEqual([]);
  });
  test("every listed host has a known kind", () => {
    const bad = Object.entries(inventory).filter(([, v]) => !["connects", "opens", "link", "sample", "schema"].includes(v.kind)).map(([h]) => h);
    expect(bad).toEqual([]);
  });
  test("docs/network.md is up to date", async () => {
    const { render } = await import("../../tools/privacy/gen-network.mjs");
    expect(readFileSync(join(ROOT, "docs/network.md"), "utf8")).toBe(render());
  });
  test("PRIVACY.md names every host Lens connects to", () => {
    const privacy = readFileSync(join(ROOT, "PRIVACY.md"), "utf8");
    const absent = Object.entries(inventory).filter(([h, v]) => v.kind === "connects" && !privacy.includes(h)).map(([h]) => h);
    expect(absent).toEqual([]);
  });
});
