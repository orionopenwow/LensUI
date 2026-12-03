// Tidies window titles and long file names for one-line rows: drops browser and app suffixes,
// notification counters and raw links, then shortens at a word boundary instead of mid-word.
// Pure; the rows still keep CSS ellipsis as a last resort.

const BROWSERS = "Google Chrome|Chrome|Microsoft\\u200b? Edge|Microsoft Edge|Mozilla Firefox|Firefox|Brave|Opera|Vivaldi|Arc|Lens Browser";
const BROWSER_SUFFIX = new RegExp(`\\s+[-–—|]\\s+(?:${BROWSERS})$`, "i");
// Edge and Chrome add "and 3 more pages" and a profile name ahead of the browser name.
const PAGES_SUFFIX = /\s+and \d+ more pages?$/i;
const PROFILE_SUFFIX = /\s+[-–—]\s+(?:Profile \d+|Personal|Work|Guest|InPrivate|Incognito)$/i;
// X/Twitter appends " / X"; YouTube appends " - YouTube".
const SITE_SUFFIX = /\s+(?:\/\s+X|[-–—]\s+YouTube)$/i;
const COUNTER_PREFIX = /^\(\d+\+?\)\s+/;
const LINK = /\bhttps?:\/\/\S+/gi;
// Zero-width characters and other invisible format/control characters.
const INVISIBLE = new RegExp("[\\u0000-\\u001f\\u007f\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u206f\\ufeff]", "g");

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Shortens to at most `max` characters, at a word boundary when one is near, with "…". */
export function truncateWords(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  let cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  if (space >= Math.floor(max * 0.6)) cut = cut.slice(0, space);
  cut = cut.replace(/[\s,;:.\-–—|/(["'“‘]+$/u, "");
  let out = `${cut}…`;
  // Close a quote the cut left open, so the row doesn't read as broken.
  if ((cut.match(/"/g) ?? []).length % 2 === 1) out += '"';
  else if ((cut.match(/“/g) ?? []).length > (cut.match(/”/g) ?? []).length) out += "”";
  return out;
}

/** A window title as a row shows it: no browser/app suffix, counters or bare links; word-safe cut. */
export function cleanWindowTitle(raw: string, app = "", max = 64): string {
  let t = (raw ?? "").replace(INVISIBLE, "").replace(LINK, " ").replace(/\s+/g, " ").trim();
  const appSuffix = app ? new RegExp(`\\s+[-–—|]\\s+${escapeRe(app)}$`, "i") : null;
  for (let i = 0; i < 4; i++) {
    const before = t;
    t = t.replace(BROWSER_SUFFIX, "").replace(PROFILE_SUFFIX, "").replace(PAGES_SUFFIX, "").replace(SITE_SUFFIX, "");
    if (appSuffix) t = t.replace(appSuffix, "");
    t = t.trim();
    if (t === before) break;
  }
  t = t.replace(COUNTER_PREFIX, "").replace(/\s+([:,.!?])/g, "$1").replace(/(^|\s)(["“])\s+/g, "$1$2").replace(/\s+/g, " ").trim();
  if (!t) return app;
  return truncateWords(t, max);
}

/** A long file name shortened in the middle so its extension stays visible. */
export function shortenFileName(name: string, max = 52): string {
  const chars = Array.from(name);
  if (chars.length <= max) return name;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot) : "";
  if (!ext || ext.length > 8) return truncateWords(name, max);
  const keep = max - Array.from(ext).length - 1;
  const stem = Array.from(name.slice(0, dot)).slice(0, keep).join("").trimEnd();
  return `${stem}…${ext}`;
}
