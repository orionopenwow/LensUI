// Magic in the Snip editor: the Magic snip moves (Lens Browser, PR 180) that fit what is in the
// picture, worked out from the snip's own text (local OCR, nothing leaves the PC to decide).
// Copy moves run locally; Ask moves go to Lens Magic with the snip, through the usual check.
// Pure: no React and no Tauri, so bun tests cover it (snipStudioMagic.test.ts).
import { languageName, tableCsv } from "../browser/magicSnip";

export type SnipTextKind = "none" | "text" | "code" | "links" | "table";

export type MagicChip =
  | { id: string; label: string; type: "copy"; text: string; toast: string }
  | { id: string; label: string; type: "ask"; prompt: string }
  | { id: string; label: string; type: "open"; url: string };

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;

/** Links in the text, cleaned of trailing punctuation, de-duplicated, with a scheme. */
export function linksIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.match(URL_RE) ?? []) {
    const clean = m.replace(/[.,;:!?]+$/, "");
    const url = /^www\./i.test(clean) ? `https://${clean}` : clean;
    if (!out.includes(url)) out.push(url);
  }
  return out;
}

const CODE_LINE = /(^\s*(import|export|from|def|class|function|const|let|var|return|if|for|while|public|private|#include|using|fn|pub|package|SELECT|INSERT)\b)|[;{}]\s*$|=>|::|\(\)\s*[{:]?\s*$|^\s*(\/\/|#\s|\/\*)/;

/** Rows split on tabs, pipes or runs of 2+ spaces. */
function cells(line: string): string[] {
  const t = line.trim().replace(/^\||\|$/g, "");
  const parts = t.includes("|") ? t.split("|") : t.includes("\t") ? t.split("\t") : t.split(/ {2,}/);
  return parts.map((c) => c.trim()).filter((c, i, a) => c.length > 0 || (i > 0 && i < a.length - 1));
}

/** The table in the text, if 3+ lines share the same 2+ columns. */
export function tableIn(text: string): string[][] | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^[-|:\s]+$/.test(l));
  if (lines.length < 3) return null;
  const rows = lines.map(cells);
  const n = rows[0].length;
  if (n < 2) return null;
  const same = rows.filter((r) => r.length === n).length;
  return same >= 3 && same / rows.length >= 0.8 ? rows.filter((r) => r.length === n) : null;
}

/** What the snip's text mostly is. */
export function classifySnipText(text: string): SnipTextKind {
  const t = text.trim();
  if (!t) return "none";
  const lines = t.split(/\r?\n/).filter((l) => l.trim());
  const words = t.split(/\s+/).filter(Boolean).length;
  const links = linksIn(t);
  const codeLines = lines.filter((l) => CODE_LINE.test(l)).length;
  if (lines.length >= 2 && codeLines / lines.length >= 0.4) return "code";
  if (links.length && links.join(" ").length >= t.length * 0.5) return "links";
  if (tableIn(t)) return "table";
  return words >= 1 ? "text" : "none";
}

/**
 * The Magic chips for a snip, best first. `aiOn`: Lens Magic has a model; without one only the
 * local moves show, plus nothing that would fail. `userLang` is navigator.language.
 */
export function magicChips(text: string, userLang: string, aiOn: boolean): MagicChip[] {
  const t = text.trim();
  const kind = classifySnipText(t);
  const links = linksIn(t);
  const lang = languageName(userLang);
  const chips: MagicChip[] = [];
  const ask = (id: string, label: string, prompt: string) => {
    if (aiOn) chips.push({ id, label, type: "ask", prompt });
  };
  switch (kind) {
    case "code":
      chips.push({ id: "copy_code", label: "Copy code", type: "copy", text: t, toast: "Copied the code" });
      ask("explain_code", "Explain code", "Explain what this code does, step by step, in plain words.");
      ask("review_code", "Check for bugs", "Check this code for bugs, edge cases and security problems. List each with a fix.");
      break;
    case "links":
      chips.push({ id: "open_link", label: links.length > 1 ? "Open first link" : "Open link", type: "open", url: links[0] });
      chips.push({ id: "copy_links", label: links.length > 1 ? `Copy ${links.length} links` : "Copy link", type: "copy", text: links.join("\n"), toast: links.length > 1 ? `Copied ${links.length} links` : "Copied the link" });
      ask("summarize", "What are these?", "Summarise what these links are about, grouped by topic.");
      break;
    case "table": {
      const rows = tableIn(t) ?? [];
      chips.push({ id: "copy_csv", label: "Copy as CSV", type: "copy", text: tableCsv(rows), toast: `Copied ${rows.length} rows as CSV` });
      ask("analyze_table", "Summarise table", "Summarise this table: what it shows, the notable highs and lows, and any trend.");
      break;
    }
    case "text":
      chips.push({ id: "copy_text", label: "Copy text", type: "copy", text: t, toast: "Copied the text" });
      ask("summarize", "Summarise", "Summarise this: a TL;DR line, then 3–5 key points.");
      ask("translate", `Translate to ${lang}`, `Translate this into ${lang}. Keep the meaning and the formatting.`);
      ask("explain", "Explain", "Explain this simply, with one example.");
      if (links.length) chips.push({ id: "open_link", label: "Open link", type: "open", url: links[0] });
      break;
    case "none":
      ask("describe_image", "Describe it", "Describe what is in this screenshot and anything useful to know about it.");
      break;
  }
  return chips;
}
