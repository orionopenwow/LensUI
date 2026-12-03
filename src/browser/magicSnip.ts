// Magic snip in Lens Browser, Lens's half: what each flyout choice does, and how it goes through
// the shared safety check first. The page half (gesture, sensing, the flyout) is
// src-tauri/src/browser/page_agent.js + magic_snip.js. Pure: no React and no Tauri here, so the
// whole "does this make sense" table is covered by bun tests (browserMagicSnip.test.ts).
import type { MenuEvent } from "./api";
import type { SafetyCheckRequest } from "../agentsafe/contract";
import type { ShelfItemInput } from "../shelf/contract";

/** What the page measured about the area, sent with the choice. Untrusted (the page made it). */
export interface MagicInfo {
  kind: "text" | "word" | "code" | "table" | "image" | "video" | "link" | "links" | "visual";
  label: string;
  rect: { x: number; y: number; w: number; h: number };
  dpr: number;
  vw: number;
  vh: number;
  lang: string;
  words: number;
  code: { lang: string; text: string } | null;
  table: string[][] | null;
  links: { href: string; text: string }[];
  image: { src: string; alt: string } | null;
  video: { src: string; time: number; youtube: boolean } | null;
}

export type MagicEvent = MenuEvent & { magic: MagicInfo };

export function isMagicEvent(ev: MenuEvent): ev is MagicEvent {
  return ev.action.startsWith("magic:") && !!(ev as Partial<MagicEvent>).magic && typeof (ev as MagicEvent).magic.rect === "object";
}

/** Every action the flyout can offer (magic_snip.js ACTIONS). The test keeps the two in step. */
export const MAGIC_ACTIONS = [
  "copy_text", "copy_md", "copy_code", "copy_csv", "copy_table_md", "copy_link", "copy_links",
  "summarize", "explain", "translate", "define", "ask", "explain_code", "review_code", "analyze_table", "describe_image",
  "studio", "copy_image", "frame", "record", "pin", "ocr", "shelf", "save_image",
  "open_link", "glance", "open_image", "find_similar", "search", "transcript", "pip", "read_aloud",
] as const;
export type MagicAction = (typeof MAGIC_ACTIONS)[number];

/** What Lens does for a choice. */
export type MagicPlan =
  | { type: "copy"; text: string; toast: string }
  | { type: "ai"; prompt: string; selection?: string; page: boolean }
  | { type: "capture"; mode: "studio" | "record" | "capture"; then?: "copy" | "shelf" | "pin" | "ocr" | "save"; toast?: string }
  | { type: "shelf"; item: ShelfItemInput; toast: string }
  | { type: "open"; url: string; linkText?: string }
  | { type: "glance"; url: string }
  | { type: "panel"; panel: "transcript" }
  | { type: "speak"; text: string }
  | { type: "page"; toast: string }
  | { type: "none"; toast: string };

export interface PlanContext {
  /** The person's language (navigator.language). */
  userLang: string;
  /** The browser's search URL with {q}. */
  searchUrl: string;
}

const LANG_NAMES: Record<string, string> = {
  en: "English", de: "German", fr: "French", es: "Spanish", it: "Italian", pt: "Portuguese", nl: "Dutch", sv: "Swedish", da: "Danish",
  nb: "Norwegian", no: "Norwegian", fi: "Finnish", pl: "Polish", cs: "Czech", tr: "Turkish", ru: "Russian", uk: "Ukrainian", el: "Greek",
  ja: "Japanese", zh: "Chinese", ko: "Korean", ar: "Arabic", he: "Hebrew", hi: "Hindi", th: "Thai", vi: "Vietnamese", id: "Indonesian",
};
export function languageName(tag: string): string {
  const base = String(tag || "en").toLowerCase().split(/[-_]/)[0];
  return LANG_NAMES[base] ?? (tag || "English");
}

const CODE_NAMES: Record<string, string> = { js: "JavaScript", ts: "TypeScript", py: "Python", python: "Python", rs: "Rust", rust: "Rust", go: "Go", cs: "C#", cpp: "C++", sh: "shell", bash: "shell", ps1: "PowerShell", powershell: "PowerShell", sql: "SQL", javascript: "JavaScript", typescript: "TypeScript", java: "Java", ruby: "Ruby", php: "PHP" };

function csvCell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
export function tableCsv(rows: string[][]): string {
  return rows.map((r) => r.map((c) => csvCell(String(c ?? ""))).join(",")).join("\r\n");
}
export function tableMarkdown(rows: string[][]): string {
  const list = rows.filter((r) => r.length);
  if (!list.length) return "";
  const cols = Math.max(...list.map((r) => r.length));
  const cell = (v: string | undefined) => String(v ?? "").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();
  const line = (r: string[]) => `| ${Array.from({ length: cols }, (_, i) => cell(r[i])).join(" | ")} |`;
  return [line(list[0]), `| ${Array.from({ length: cols }, () => "---").join(" | ")} |`, ...list.slice(1).map(line)].join("\n");
}

/** "[title](url)" quote of the text, for Copy as Markdown. */
export function quoteMarkdown(text: string, title: string, url: string): string {
  const t = text.trim();
  const src = `[${title.replace(/[[\]]/g, "") || url}](${url})`;
  return t ? `> ${t.replace(/\n/g, "\n> ")}\n\n— ${src}` : src;
}

function hhmmss(s: number): string {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`;
}

/** A YouTube link that starts at the paused time, for Shelf and Copy link on a video. */
export function videoLink(url: string, seconds: number | null | undefined): string {
  if (!seconds || seconds < 1) return url;
  try {
    const u = new URL(url);
    if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(u.hostname)) {
      u.searchParams.set("t", `${Math.floor(seconds)}s`);
      return u.toString();
    }
  } catch {
    /* not a URL */
  }
  return url;
}

/**
 * What a choice does. `ev` comes from the page (untrusted text, but chosen by the person).
 * The text sent to the AI is the area's text only, never the whole page, unless nothing
 * readable was in the area.
 */
export function planFor(id: string, ev: MagicEvent, ctx: PlanContext): MagicPlan {
  const m = ev.magic;
  const text = (ev.selection || "").trim();
  const code = m.code?.text?.trim() || "";
  const codeLang = CODE_NAMES[(m.code?.lang || "").toLowerCase()] ?? (m.code?.lang || "");
  const link = m.links[0]?.href || ev.linkUrl || "";
  const lang = languageName(ctx.userLang);
  const title = ev.title || ev.url;
  const ai = (prompt: string, selection?: string): MagicPlan => (selection ? { type: "ai", prompt, selection, page: false } : { type: "ai", prompt, page: true });
  switch (id as MagicAction) {
    case "copy_text":
      return text ? { type: "copy", text, toast: "Copied the text" } : { type: "capture", mode: "capture", then: "ocr", toast: "Copied the text in the picture" };
    case "copy_md":
      if (m.kind === "links" && m.links.length) return { type: "copy", text: m.links.map((l) => `- [${(l.text || l.href).replace(/[[\]]/g, "")}](${l.href})`).join("\n"), toast: "Copied as Markdown" };
      return { type: "copy", text: quoteMarkdown(text, title, ev.url), toast: "Copied as Markdown" };
    case "copy_code":
      return { type: "copy", text: code || text, toast: "Copied the code" };
    case "copy_csv":
      return m.table?.length ? { type: "copy", text: tableCsv(m.table), toast: `Copied ${m.table.length} rows as CSV` } : { type: "none", toast: "No table in this area" };
    case "copy_table_md":
      return m.table?.length ? { type: "copy", text: tableMarkdown(m.table), toast: "Copied as a Markdown table" } : { type: "none", toast: "No table in this area" };
    case "copy_link":
      return link ? { type: "copy", text: m.kind === "video" ? videoLink(ev.url, ev.videoTime) : link, toast: "Copied the link" } : { type: "copy", text: ev.url, toast: "Copied the page link" };
    case "copy_links":
      return m.links.length ? { type: "copy", text: m.links.map((l) => l.href).join("\n"), toast: `Copied ${m.links.length} links` } : { type: "none", toast: "No links in this area" };
    case "summarize":
      return ai(m.kind === "links" ? "Summarise what these links are about, grouped by topic." : "Summarise this: a TL;DR line, then 3–5 key points.", text || undefined);
    case "explain":
      return ai("Explain this simply, with one example.", text || undefined);
    case "translate":
      return ai(`Translate this into ${lang}. Keep the meaning and the formatting.`, text || undefined);
    case "define":
      return ai("Define this word or term in one or two short sentences, then give one example sentence.", text || undefined);
    case "ask":
      return ai(m.kind === "video" ? "Help me with this video. What is it about?" : "Help me with this.", (m.kind === "code" ? code : text) || (m.image?.alt ? `Image: ${m.image.alt}` : undefined));
    case "explain_code":
      return ai(`Explain what this ${codeLang ? `${codeLang} ` : ""}code does, step by step, in plain words.`, code || text || undefined);
    case "review_code":
      return ai(`Check this ${codeLang ? `${codeLang} ` : ""}code for bugs, edge cases and security problems. List each with a fix.`, code || text || undefined);
    case "analyze_table":
      return m.table?.length ? ai("Summarise this table: what it shows, the notable highs and lows, and any trend.", tableMarkdown(m.table)) : ai("Summarise this table.", text || undefined);
    case "describe_image": {
      const bits = [m.image?.alt && `Alt text: ${m.image.alt}`, m.image?.src && `Image address: ${m.image.src}`, text && `Text near it: ${text.slice(0, 2000)}`].filter(Boolean).join("\n");
      return bits ? ai("Tell me about this image from what's known about it (alt text, address, nearby text). Say plainly if that isn't enough to know.", bits) : { type: "capture", mode: "studio", toast: "Opened in Snip: use Ask there" };
    }
    case "studio":
    case "frame":
      return { type: "capture", mode: "studio" };
    case "copy_image":
      return { type: "capture", mode: "capture", then: "copy", toast: "Copied as an image" };
    case "record":
      return { type: "capture", mode: "record", toast: "Recording. Use the stop bar to finish." };
    case "pin":
      return { type: "capture", mode: "capture", then: "pin", toast: "Pinned on top of your windows" };
    case "ocr":
      return { type: "capture", mode: "capture", then: "ocr", toast: "Copied the text in the picture" };
    case "save_image":
      return { type: "capture", mode: "capture", then: "save", toast: "Saved to your snips folder" };
    case "shelf": {
      if (m.kind === "image" || m.kind === "visual" || (m.kind === "video" && !text)) return { type: "capture", mode: "capture", then: "shelf", toast: "Added the picture to your Shelf" };
      const body = m.kind === "code" ? "```" + (m.code?.lang || "") + "\n" + code + "\n```" : m.kind === "table" && m.table?.length ? tableMarkdown(m.table) : m.kind === "links" ? m.links.map((l) => `- [${l.text || l.href}](${l.href})`).join("\n") : text;
      const url = m.kind === "link" && link ? link : m.kind === "video" ? videoLink(ev.url, ev.videoTime) : ev.url;
      const first = (text || title).replace(/\s+/g, " ").slice(0, 80);
      return { type: "shelf", item: { kind: "selection", title: first, text: body || url, url, source_app: "Lens Browser", tags: ["magic", m.kind] }, toast: "Added to your Shelf" };
    }
    case "open_link":
      return link ? { type: "open", url: link, linkText: m.links[0]?.text } : { type: "none", toast: "No link in this area" };
    case "glance":
      return link ? { type: "glance", url: link } : { type: "none", toast: "No link in this area" };
    case "open_image":
      return m.image?.src && /^https?:/.test(m.image.src) ? { type: "open", url: m.image.src, linkText: m.image.alt } : { type: "none", toast: "This picture has no address to open" };
    case "find_similar":
      return m.image?.src && /^https?:/.test(m.image.src)
        ? { type: "open", url: `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(m.image.src)}` }
        : { type: "none", toast: "This picture has no address to search with" };
    case "search": {
      const q = text.replace(/\s+/g, " ").slice(0, 200);
      return q ? { type: "open", url: (ctx.searchUrl || "https://duckduckgo.com/?q={q}").replace("{q}", encodeURIComponent(q)) } : { type: "none", toast: "No text to search for" };
    }
    case "transcript":
      return { type: "panel", panel: "transcript" };
    case "pip":
      return { type: "page", toast: "Picture in picture" };
    case "read_aloud":
      return text ? { type: "speak", text: text.slice(0, 8000) } : { type: "none", toast: "No text to read" };
  }
  return { type: "none", toast: "Lens doesn't know that action" };
}

/**
 * The shared safety check's request for a plan (agentsafe_check). Every Magic snip choice goes
 * through it before anything runs. The person chose it (origin "user"), and the area's text is
 * passed so hidden instructions in it are caught before anything reaches the AI.
 */
export function gateFor(id: string, ev: MagicEvent, plan: MagicPlan): Partial<SafetyCheckRequest> & { action: string } {
  const base = { client: "internal", origin: "user", userInitiated: true, runId: null } as const;
  const source = (ev.selection || "").slice(0, 20000);
  const nodes = source ? [{ id: 0, text: source, source: "page", label: `Magic snip on ${hostOf(ev.url) || "a page"}` }] : [];
  switch (plan.type) {
    case "copy":
      return { ...base, action: "copy", url: ev.url };
    case "ai":
      return { ...base, action: "summarise", url: ev.url, sourceNodes: nodes as unknown as SafetyCheckRequest["sourceNodes"] };
    case "capture":
      // Reading the screen area the person picked; a copy/Shelf/pin of it is a local write.
      return { ...base, action: plan.then === "copy" || plan.then === "ocr" ? "copy" : "read", url: ev.url };
    case "shelf":
      return { ...base, action: "copy", url: ev.url };
    case "open":
    case "glance":
      // The domain guard checks the link against its text (a link that says one site and goes to another).
      return { ...base, action: "navigate", url: plan.url, linkText: plan.type === "open" ? plan.linkText ?? null : null };
    default:
      return { ...base, action: "read", url: ev.url };
  }
}

function hostOf(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** One line for the shared approval card when the check asks first. */
export function askSummary(id: string, ev: MagicEvent, plan: MagicPlan): string {
  if (plan.type === "open" || plan.type === "glance") return `Open ${hostOf(plan.url) || plan.url}`;
  if (plan.type === "ai") return `Send this ${ev.magic.kind === "code" ? "code" : "text"} from ${hostOf(ev.url) || "the page"} to your AI helper`;
  return `${id.replace(/_/g, " ")} from ${hostOf(ev.url) || "the page"}`;
}

export const _test = { hhmmss };
