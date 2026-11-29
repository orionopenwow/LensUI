// Finds every https:// host the shipped code names (docs/network.md, docs/plans/trust-0.6.md §2).
// Test code (src/__tests__, Rust `#[cfg(test)]` modules) and reserved names (.example, .test,
// localhost, private IPs) are left out: they are never contacted.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export const ROOT = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
const DIRS = ["src", "src-tauri/src", "extension"];
const FILES = ["src-tauri/tauri.conf.json"];
const EXT = /\.(rs|ts|tsx|js|mjs|json|html)$/;
const SKIP_DIR = /(^|\/)(__tests__|node_modules|target|dist|gen)(\/|$)/;

const RESERVED = /(^|\.)(example|test|local|lan|localhost|invalid|arpa)$|(^|\.)example\.(com|org|net)$|^(\d+\.){3}\d+$|^127\.|^xn--$/i;

function* walk(dir) {
  let names = [];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const n of names) {
    const p = join(dir, n);
    const rel = relative(ROOT, p).split(sep).join("/");
    if (SKIP_DIR.test(rel)) continue;
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p);
    else if (EXT.test(n) && !/\.test\.(ts|tsx|mjs)$/.test(n) && !/(^|_)tests?\.rs$/.test(n)) yield p;
  }
}

/** Shipped source text: comment lines dropped, Rust test modules cut off. */
function shipped(file, text) {
  text = text.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
  if (!file.endsWith(".rs")) return text;
  const i = text.search(/^\s*#\[cfg\(test\)\]\s*(pub(\(crate\))?\s+)?mod /m);
  return i >= 0 ? text.slice(0, i) : text;
}

/** host → sorted list of files that name it. */
export function scanHosts() {
  const hosts = new Map();
  const files = [...DIRS.flatMap((d) => [...walk(join(ROOT, d))]), ...FILES.map((f) => join(ROOT, f))];
  {
    for (const f of files) {
      const text = shipped(f, readFileSync(f, "utf8"));
      for (const m of text.matchAll(/https:\/\/([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/g)) {
        const host = m[1].toLowerCase().replace(/\.$/, "");
        if (RESERVED.test(host)) continue;
        const rel = relative(ROOT, f).split(sep).join("/");
        if (!hosts.has(host)) hosts.set(host, new Set());
        hosts.get(host).add(rel);
      }
    }
  }
  return new Map([...hosts].sort(([a], [b]) => a.localeCompare(b)).map(([h, s]) => [h, [...s].sort()]));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [h, files] of scanHosts()) console.log(`${h}\t${files.join(", ")}`);
}
