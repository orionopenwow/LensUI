// Errors you can see (docs/plans/gaps-0.6.md G2): counts silent catch handlers per file.
//   node tools/polish/silent-catches.mjs          prints the total and the worst files
//   node tools/polish/silent-catches.mjs --write  rewrites the ratchet baseline (only ever lower it)
// A silent catch is `.catch(() => {})`, `.catch(() => undefined|null|void 0)` or an empty
// `catch {}` / `catch (e) {}` block. Use `oops("…")` for anything the person did, and `quiet`
// (with a comment saying why) for background work that retries by itself.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
export const SILENT = /\.catch\(\s*\(\s*\w*\s*\)\s*=>\s*(\{\s*\}|undefined|null|void 0)\s*\)|\bcatch\s*(\(\s*\w*\s*\))?\s*\{\s*\}/g;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "__tests__" || name === "node_modules") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

export function count() {
  const res = {};
  for (const f of walk(join(ROOT, "src"))) {
    const n = (readFileSync(f, "utf8").match(SILENT) || []).length;
    if (n) res[relative(ROOT, f).replace(/\\/g, "/")] = n;
  }
  return res;
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const c = count();
  const total = Object.values(c).reduce((a, b) => a + b, 0);
  if (process.argv.includes("--write")) {
    const sorted = Object.fromEntries(Object.entries(c).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(join(ROOT, "tools", "polish", "silent-catch-baseline.json"), JSON.stringify(sorted, null, 2) + "\n");
  }
  console.log(`${total} silent catches in ${Object.keys(c).length} files`);
  for (const [f, n] of Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(String(n).padStart(4), f);
}
