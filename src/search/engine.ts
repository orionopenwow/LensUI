/**
 * Lens unified search engine — pure ranking used by the Launcher, the Command Palette and the Dock search,
 * so all three order results the same way.
 */
import { scoreFields } from "./fuzzy";
import { calculate, type CalcResult } from "./calc";
import { usageBoost, type SearchUsage, getUsage } from "./usage";
import { MEANING_KINDS, meaningQuery } from "./quick";
import { instantAnswer } from "./answers";

export type SearchKind =
  | "nl"
  | "calc"
  | "shell"
  | "web"
  | "window"
  | "app"
  | "action"
  | "setting"
  | "script"
  | "folder"
  | "file";

export interface SearchItem {
  /** Stable key for learned ranking, e.g. "app:c:\\...\\code.lnk". */
  key: string;
  kind: SearchKind;
  title: string;
  subtitle?: string;
  /** Extra words that should match but aren't shown. */
  keywords?: string;
  /** File/app path, used for icons and "show in folder". */
  path?: string;
  ext?: string;
  iconUrl?: string | null;
  badge?: string;
  /** Unix seconds (files). */
  modified?: number;
  /** When set, the first Enter/click only arms the item and shows this text; a second one runs it. */
  confirm?: string;
  /** Pinned specials (calculator, shell, web, NL plan) are placed by rule, not by score. */
  special?: "top" | "bottom";
  run: () => void | Promise<unknown>;
}

export interface RankedItem extends SearchItem {
  score: number;
}

const KIND_BOOST: Record<SearchKind, number> = {
  nl: 0,
  calc: 0,
  shell: 0,
  web: 0,
  window: 55,
  app: 50,
  action: 30,
  setting: 22,
  script: 22,
  folder: 14,
  file: 0,
};

/** Where a setting found by meaning ranks: with word-prefix matches, below exact and prefix ones. */
const MEANT_SCORE = 780;

/**
 * Things you open or run straight away. When one of these matches the name you typed well, it is
 * listed above every file and folder: typing "Claude" shows the Claude app, not files named Claude.
 */
const LAUNCHABLE: ReadonlySet<SearchKind> = new Set<SearchKind>(["window", "app", "action", "setting", "script"]);

/** How well a launchable result must match to go above files: a substring of its name or better (fuzzy.ts bands). */
export const STRONG_MATCH = 600;

/** The fuzzy match alone (no kind, usage or recency boosts), 0 when it doesn't match. */
function matchScore(query: string, item: SearchItem): number {
  return scoreFields(query, [
    [item.title, 1],
    [item.keywords, 0.86],
    [item.subtitle, 0.5],
  ]);
}

function boostedScore(base: number, query: string, item: SearchItem, usage: SearchUsage, nowSec: number): number {
  let s = base + KIND_BOOST[item.kind] + usageBoost(item.key, query, usage, nowSec);
  if (item.kind === "file" && item.modified) {
    const days = (nowSec - item.modified) / 86400;
    if (days < 2) s += 40;
    else if (days < 14) s += 20;
  }
  return s;
}

export function itemScore(query: string, item: SearchItem, usage: SearchUsage, nowSec: number): number {
  const base = matchScore(query, item);
  return base > 0 ? boostedScore(base, query, item, usage, nowSec) : 0;
}

/** 0 = apps, windows, settings and Lens actions that match the name well; 1 = everything else. */
export function resultTier(kind: SearchKind, match: number): 0 | 1 {
  return LAUNCHABLE.has(kind) && match >= STRONG_MATCH ? 0 : 1;
}

/**
 * Ranks ordinary items; specials go first ("top") or last ("bottom") in their given order.
 * Well-matched apps, windows, settings and actions come before files and folders, whatever the
 * files' recency or learned boosts; inside each group the score decides.
 */
export function rankItems(
  query: string,
  items: SearchItem[],
  opts: { limit?: number; usage?: SearchUsage; nowSec?: number; byMeaning?: boolean } = {}
): RankedItem[] {
  const q = query.trim();
  if (!q) return [];
  // "make text bigger" also searches settings and commands for what it means (search-0.6.md A3).
  const meant = opts.byMeaning === false ? null : meaningQuery(q);
  const usage = opts.usage ?? getUsage();
  const nowSec = opts.nowSec ?? Date.now() / 1000;
  const top: RankedItem[] = [];
  const bottom: RankedItem[] = [];
  const scored: { item: RankedItem; tier: 0 | 1 }[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    if (seen.has(it.key)) continue;
    if (it.special === "top") {
      top.push({ ...it, score: Infinity });
      seen.add(it.key);
      continue;
    }
    if (it.special === "bottom") {
      bottom.push({ ...it, score: -1 });
      seen.add(it.key);
      continue;
    }
    let match = matchScore(q, it);
    let s = match > 0 ? boostedScore(match, q, it, usage, nowSec) : 0;
    if (meant && MEANING_KINDS.has(it.kind) && it.title.toLowerCase() === meant.toLowerCase()) {
      match = Math.max(match, MEANT_SCORE);
      s = Math.max(s, MEANT_SCORE + KIND_BOOST[it.kind] + usageBoost(it.key, q, usage, nowSec));
    }
    if (s > 0) {
      scored.push({ item: { ...it, score: s }, tier: resultTier(it.kind, match) });
      seen.add(it.key);
    }
  }
  scored.sort((a, b) => a.tier - b.tier || b.item.score - a.item.score || a.item.title.length - b.item.title.length);
  const limit = opts.limit ?? 40;
  const middle = scored.slice(0, Math.max(0, limit - top.length - bottom.length)).map((r) => r.item);
  return [...top, ...middle, ...bottom];
}

export type SearchTab = "all" | "apps" | "files" | "folders" | "recent";

/** Tab filter shared by the Palette and the Dock search. Specials stay visible on every tab. */
export function filterByTab<T extends SearchItem>(items: T[], tab: SearchTab): T[] {
  if (tab === "all") return items;
  return items.filter((i) => {
    if (i.special) return true;
    if (tab === "apps") return i.kind === "app" || i.kind === "action" || i.kind === "setting" || i.kind === "script";
    if (tab === "files") return i.kind === "file";
    if (tab === "folders") return i.kind === "folder";
    return i.kind === "window" || i.kind === "file";
  });
}

export interface SpecialHandlers {
  copy: (text: string) => void;
  openUrl: (url: string) => void;
  runShell: (command: string) => void;
}

/** "1,234.5 mi" -> "1234.5" (what you'd paste into another app). */
export function copyableNumber(value: string): string {
  const m = value.match(/^-?[\d,]*\.?\d+(e[+-]?\d+)?/i);
  return m ? m[0].replace(/,/g, "") : value;
}

const CALC_BADGE: Record<CalcResult["kind"], string> = { math: "Calculate", units: "Convert", date: "Date", time: "Time" };

export const WEB_SEARCH_URL = "https://www.google.com/search?q=";

/** "> cmd", "? query", calculator / unit conversion, and the web-search fallback. */
export function specialItems(query: string, h: SpecialHandlers): { items: SearchItem[]; exclusive: boolean; calc: CalcResult | null } {
  const raw = query.trim();
  if (!raw) return { items: [], exclusive: false, calc: null };

  if (raw.startsWith(">")) {
    const cmd = raw.slice(1).trim();
    return {
      exclusive: true,
      calc: null,
      items: cmd
        ? [
            {
              key: "shell",
              kind: "shell",
              special: "top",
              title: `Run command: ${cmd}`,
              subtitle: "Opens a Command Prompt window that stays open so you can see the output",
              badge: "Enter twice",
              confirm: `Press Enter again to run "${cmd}"`,
              run: () => h.runShell(cmd),
            },
          ]
        : [
            {
              key: "shell-hint",
              kind: "shell",
              special: "top",
              title: "Type a command to run",
              subtitle: "Example: > ipconfig /all",
              run: () => {},
            },
          ],
    };
  }

  if (raw.startsWith("?")) {
    const q = raw.slice(1).trim();
    return {
      exclusive: true,
      calc: null,
      items: [
        {
          key: "web",
          kind: "web",
          special: "top",
          title: q ? `Search the web for "${q}"` : "Type what to search the web for",
          subtitle: "Opens in your default browser",
          badge: "Web",
          run: () => {
            if (q) h.openUrl(WEB_SEARCH_URL + encodeURIComponent(q));
          },
        },
      ],
    };
  }

  const items: SearchItem[] = [];
  const calc = calculate(raw) ?? instantAnswer(raw);
  if (calc) {
    items.push({
      key: "calc",
      kind: "calc",
      special: "top",
      title: calc.value,
      subtitle: `${calc.expression} · Enter copies the answer`,
      badge: CALC_BADGE[calc.kind],
      run: () => h.copy(calc.kind === "date" || calc.kind === "time" ? calc.value : copyableNumber(calc.value)),
    });
  }
  if (raw.length >= 2) {
    items.push({
      key: "web-fallback",
      kind: "web",
      special: "bottom",
      title: `Search the web for "${raw}"`,
      subtitle: "Opens in your default browser",
      badge: "Web",
      run: () => h.openUrl(WEB_SEARCH_URL + encodeURIComponent(raw)),
    });
  }
  return { items, exclusive: false, calc };
}
