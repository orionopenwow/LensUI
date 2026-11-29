import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Windows build scripts are run by cmd/PowerShell on Campton's PC, where a stray TAB or a lone CR
// (an escape like "\t" or "\r" written into a path by a tool) silently breaks a line: a lone CR
// inside a comment turns the rest of it into code ("The module 'elease' could not be loaded").
const root = join(import.meta.dir, "..", "..");
const SKIP = new Set(["node_modules", "target", ".git", "dist"]);

function scripts(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (dir === root && !["tools", "scripts", "src-tauri"].includes(name)) continue;
      scripts(p, out);
    } else if (/\.(ps1|bat|cmd)$/i.test(name)) out.push(p);
  }
  return out;
}

describe("Windows scripts", () => {
  const files = scripts(root);
  test("found some", () => expect(files.length).toBeGreaterThan(0));
  for (const f of files) {
    test(`${f.slice(root.length + 1)} has no raw TAB or lone CR`, () => {
      const text = readFileSync(f, "latin1");
      const bad = text.split("\n").flatMap((line, i) => (/\t|\r(?!$)/.test(line) ? [i + 1] : []));
      expect(bad).toEqual([]);
    });
  }
});
