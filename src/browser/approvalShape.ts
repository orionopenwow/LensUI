// Lens Browser's "Needs your OK": the page agent's description of an element, turned into the
// card model and into the shared approval request (src/approval/model.ts) that the shared card
// draws, so the browser asks with the same card as Command, voice and the Dock.
import type { ApprovalPreview, ApprovalRequest, TaskItem } from "../approval/model";
import type { Category, Decision, ElementDescription } from "./api";
import type { PendingOk } from "./agent";

/** The four card layouts (matching the claude-control variants). */
export type Variant = "click" | "delete" | "payment" | "send";

export interface CardModel {
  variant: Variant;
  question: string;
  reason: string;
  site: string;
  verb: string;
  deny: string;
  details: { label: string; value: string }[];
  warnings: string[];
  reversible: boolean;
  hold: boolean;
  capturedAgo: string;
  /** Payment: "$84.00" and "Amex ··1007". */
  amount?: string;
  cardHint?: string;
  /** Send: who and what. */
  recipient?: string;
  message?: string;
  /** Delete: "Review all 2,318". */
  review?: string;
  /** Click: the element replica. */
  element?: { label: string; look: ElementDescription["look"]; fields: { label: string; value: string }[]; title: string };
}

export function variantOf(c: Category): Variant {
  if (c === "delete") return "delete";
  if (c === "purchase") return "payment";
  if (c === "send") return "send";
  return "click";
}

const MONEY = /(?:[$€£]\s?\d[\d,]*(?:\.\d{2})?|\d[\d,]*(?:\.\d{2})?\s?(?:USD|EUR|GBP))/;

export function findAmount(texts: string[]): string | undefined {
  for (const t of texts) {
    const m = MONEY.exec(t);
    if (m) {
      const v = m[0].replace(/\s/g, "");
      return /\.\d{2}$/.test(v) || !/^[$€£]/.test(v) ? v : `${v}.00`;
    }
  }
  return undefined;
}

/** "Amex ··1007", "Visa ending 4242" → a short hint; never more than the last four digits. */
export function findCardHint(texts: string[]): string | undefined {
  for (const t of texts) {
    const m = /\b(visa|mastercard|amex|american express|discover|card)\b[^\d]{0,24}(\d{4})\b/i.exec(t);
    if (m) {
      const brand = m[1].toLowerCase() === "american express" ? "Amex" : m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
      return `${brand} ··${m[2]}`;
    }
  }
  return undefined;
}

export function agoText(ms: number, now: number): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
}

const titleCase = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Builds the card from what the page agent described, right before acting. */
export function cardModel(p: PendingOk, now = Date.now()): CardModel {
  const d = p.desc;
  const decision: Decision = p.decision;
  const variant = variantOf(decision.category);
  const site = d.host.replace(/^www\./, "");
  const label = (d.target.text || d.target.label || "Continue").replace(/\s+/g, " ").trim().slice(0, 48);
  const notes = [...d.notes, d.context].filter(Boolean);
  const warnings = notes.filter((n) => /non[- ]refundable|cannot be undone|can't be undone|no[- ]show|fee\b|charged/i.test(n)).slice(0, 2);
  const base = { site, reason: decision.reason, capturedAgo: agoText(p.capturedAt, now), warnings };
  switch (variant) {
    case "payment": {
      const amount = findAmount([d.target.text, ...notes]);
      return {
        ...base,
        variant,
        question: amount ? `Pay ${amount} on ${site}?` : `${label} on ${site}?`,
        verb: amount ? `Pay ${amount}` : label,
        deny: "Deny",
        amount,
        cardHint: findCardHint(notes),
        details: d.fields.filter((f) => !/card|cvc|cvv|expiry|security/i.test(f.label)).slice(0, 4),
        reversible: false,
        hold: true,
      };
    }
    case "send": {
      const to = d.fields.find((f) => /^(to|recipient|send to)\b/i.test(f.label));
      const msg = [...d.fields].reverse().find((f) => f.value && f !== to && f.value.length > 3);
      return {
        ...base,
        variant,
        question: to?.value ? `Send this to ${to.value}?` : `Send this on ${site}?`,
        verb: titleCase(label || "Send"),
        deny: "Don't send",
        recipient: to?.value || d.title,
        message: msg?.value,
        details: [],
        reversible: false,
        hold: false,
      };
    }
    case "delete": {
      const count = /(\d[\d,]*)/.exec(label)?.[1];
      return {
        ...base,
        variant,
        question: `${titleCase(label)}?`,
        verb: titleCase(label),
        deny: "Deny",
        review: count ? `Review all ${count}` : undefined,
        details: d.fields.slice(0, 4),
        reversible: notes.some((n) => /bin|trash|restor|undo/i.test(n)),
        hold: !notes.some((n) => /bin|trash|restor|undo/i.test(n)),
      };
    }
    default:
      return {
        ...base,
        variant: "click",
        question: `${label} on ${site}?`,
        verb: label.split(" ")[0] === "Complete" ? label : titleCase(label),
        deny: "Deny",
        details: d.fields.slice(0, 6),
        reversible: false,
        hold: decision.category !== "click",
        element: { label, look: d.look, fields: d.fields.slice(0, 3), title: d.title },
      };
  }
}

const escXml = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c] as string);

/** A colour the page reported, if it is a plain CSS colour (anything else is dropped). */
function safeColor(c: string | undefined, fallback: string): string {
  const v = (c || "").trim();
  if (!v || v === "rgba(0, 0, 0, 0)" || v === "transparent") return fallback;
  return /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i.test(v) ? v : fallback;
}

/** A picture of the element the agent will click, drawn from the page's own label and colours
 *  (an SVG data URL for the shared card's element preview). Text is escaped; colours that are
 *  not plain CSS colours are replaced. */
export function replicaImage(el: { label: string; look: ElementDescription["look"] }): string {
  const label = escXml(el.label.slice(0, 48) || "Continue");
  const bg = safeColor(el.look.bg, "#2f6fed");
  const fg = safeColor(el.look.fg, "#ffffff");
  const radius = Math.max(0, Math.min(24, parseFloat(el.look.radius || "") || 8));
  const w = Math.max(120, Math.min(420, 32 + el.label.slice(0, 48).length * 9));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="44" viewBox="0 0 ${w} 44"><rect x="1" y="1" width="${w - 2}" height="42" rx="${radius}" fill="${bg}"/><text x="${w / 2}" y="27" text-anchor="middle" font-family="Segoe UI, system-ui, sans-serif" font-size="15" font-weight="600" fill="${fg}">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** The same request in the shared approval shape: the browser's card, the Command thread, the
 *  Dock pill and the approval window all draw it with the shared card. */
export function toApprovalRequest(p: PendingOk, id: string, tasks: TaskItem[] = [], now = Date.now()): ApprovalRequest {
  const m = cardModel(p, now);
  const notes = m.warnings.map((w) => ({ label: "Note", value: w }));
  const common = {
    question: m.question,
    reason: m.reason,
    verb: m.verb,
    reversible: m.reversible,
    risk: "confirm" as const,
    holdToConfirm: m.hold,
    capabilities: [p.decision.category],
    denyLabel: m.deny,
    tone: m.variant === "payment" || !m.reversible ? ("danger" as const) : ("neutral" as const),
    taskList: tasks,
    source: { client: "Lens Browser", kind: "browser", label: m.site },
  };
  let preview: ApprovalPreview;
  switch (m.variant) {
    case "payment":
      preview = { ...common, kind: "payment", details: m.details, payment: { amount: m.amount ?? "Amount not shown", method: m.cardHint ?? "card on file", warning: m.warnings[0] } };
      break;
    case "send":
      preview = { ...common, kind: "send", details: [], send: { to: m.recipient ?? m.site, app: m.site, message: m.message ?? "" }, noUndoLine: true };
      break;
    case "delete": {
      const count = Number((/(\d[\d,]*)/.exec(m.verb)?.[1] || "").replace(/,/g, ""));
      preview = { ...common, kind: "delete", details: [...m.details, ...notes], bulk: count > 1 ? { count, reviewLabel: m.review } : undefined };
      break;
    }
    default:
      preview = {
        ...common,
        kind: "element",
        details: [...m.details, ...notes],
        element: m.element ? { image: replicaImage(m.element), label: m.element.label, capturedAgo: m.capturedAgo, siteLabel: m.site } : undefined,
      };
  }
  return { id, origin: "browser", source: "Lens Browser", site: m.site, createdMs: p.capturedAt, preview };
}
