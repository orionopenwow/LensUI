/**
 * More instant answers for the search box (docs/plans/search-0.6.md A6): dates ("days until 25 Dec",
 * "in 30 days"), time zones ("time in Tokyo", "3pm Tokyo in London") and percentages ("20 is what
 * percent of 80", "change from 50 to 75"). Pure; `now` and `locale` are passed in so tests are stable.
 */
import type { CalcResult } from "./calc";

const DAY = 86_400_000;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Cities and places people type, to IANA time zones. */
export const ZONES: Record<string, string> = {
  london: "Europe/London", uk: "Europe/London", dublin: "Europe/Dublin", lisbon: "Europe/Lisbon",
  paris: "Europe/Paris", berlin: "Europe/Berlin", madrid: "Europe/Madrid", rome: "Europe/Rome",
  amsterdam: "Europe/Amsterdam", brussels: "Europe/Brussels", zurich: "Europe/Zurich", vienna: "Europe/Vienna",
  stockholm: "Europe/Stockholm", oslo: "Europe/Oslo", copenhagen: "Europe/Copenhagen", helsinki: "Europe/Helsinki",
  warsaw: "Europe/Warsaw", prague: "Europe/Prague", athens: "Europe/Athens", istanbul: "Europe/Istanbul",
  kyiv: "Europe/Kyiv", moscow: "Europe/Moscow", cairo: "Africa/Cairo", lagos: "Africa/Lagos",
  nairobi: "Africa/Nairobi", johannesburg: "Africa/Johannesburg", dubai: "Asia/Dubai", "tel aviv": "Asia/Jerusalem",
  karachi: "Asia/Karachi", delhi: "Asia/Kolkata", "new delhi": "Asia/Kolkata", mumbai: "Asia/Kolkata", india: "Asia/Kolkata",
  dhaka: "Asia/Dhaka", bangkok: "Asia/Bangkok", jakarta: "Asia/Jakarta", singapore: "Asia/Singapore",
  "hong kong": "Asia/Hong_Kong", beijing: "Asia/Shanghai", shanghai: "Asia/Shanghai", china: "Asia/Shanghai",
  taipei: "Asia/Taipei", manila: "Asia/Manila", seoul: "Asia/Seoul", tokyo: "Asia/Tokyo", japan: "Asia/Tokyo",
  perth: "Australia/Perth", adelaide: "Australia/Adelaide", brisbane: "Australia/Brisbane", sydney: "Australia/Sydney",
  melbourne: "Australia/Melbourne", auckland: "Pacific/Auckland", "new zealand": "Pacific/Auckland",
  honolulu: "Pacific/Honolulu", hawaii: "Pacific/Honolulu", anchorage: "America/Anchorage",
  "los angeles": "America/Los_Angeles", la: "America/Los_Angeles", "san francisco": "America/Los_Angeles", seattle: "America/Los_Angeles",
  vancouver: "America/Vancouver", denver: "America/Denver", phoenix: "America/Phoenix", chicago: "America/Chicago",
  dallas: "America/Chicago", houston: "America/Chicago", "mexico city": "America/Mexico_City", toronto: "America/Toronto",
  "new york": "America/New_York", nyc: "America/New_York", boston: "America/New_York", miami: "America/New_York",
  washington: "America/New_York", atlanta: "America/New_York", bogota: "America/Bogota", lima: "America/Lima",
  santiago: "America/Santiago", "buenos aires": "America/Argentina/Buenos_Aires", "sao paulo": "America/Sao_Paulo",
  "são paulo": "America/Sao_Paulo", "rio de janeiro": "America/Sao_Paulo", utc: "UTC", gmt: "UTC",
};

const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** Minutes the zone is ahead of UTC at `at`. */
export function zoneOffsetMinutes(zone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour") % 24, n("minute"), n("second"));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

function zoneOf(name: string): string | null {
  return ZONES[name.trim().toLowerCase()] ?? null;
}

function fmtTime(at: Date, zone: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: zone, hour: "numeric", minute: "2-digit", weekday: "short" }).format(at);
}

function fmtDate(at: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(at);
}

/** "3pm", "15:30", "9.15 am" → minutes after midnight. */
export function parseClock(s: string): number | null {
  const m = s.trim().toLowerCase().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    if (m[3] === "pm" && h !== 12) h += 12;
    if (m[3] === "am" && h === 12) h = 0;
  } else if (h > 23 || !m[2]) {
    return null; // a bare "3" is too ambiguous to be a time
  }
  return h * 60 + min;
}

/** A calendar date as UTC midnight. Year omitted: the next one (or the last one when `past`). */
export function parseDay(s: string, today: Date, past = false): Date | null {
  const t = s.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/,/g, "");
  const y0 = today.getUTCFullYear();
  const todayUtc = Date.UTC(y0, today.getUTCMonth(), today.getUTCDate());
  const fixed: Record<string, [number, number]> = { christmas: [11, 25], "new year": [0, 1], "new years": [0, 1], halloween: [9, 31], "valentines day": [1, 14] };
  let month: number | null = null;
  let day: number | null = null;
  let year: number | null = null;
  let m: RegExpMatchArray | null;
  if (fixed[t]) [month, day] = fixed[t];
  else if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [year, month, day] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  else if ((m = t.match(/^(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?$/))) [day, month, year] = [Number(m[1]), MONTHS.indexOf(m[2].slice(0, 3)), m[3] ? Number(m[3]) : null];
  else if ((m = t.match(/^([a-z]+)\s+(\d{1,2})(?:\s+(\d{4}))?$/))) [month, day, year] = [MONTHS.indexOf(m[1].slice(0, 3)), Number(m[2]), m[3] ? Number(m[3]) : null];
  if (month == null || day == null || month < 0 || day < 1 || day > 31) return null;
  const make = (y: number) => {
    const d = new Date(Date.UTC(y, month!, day!));
    return d.getUTCMonth() === month ? d : null;
  };
  if (year != null) return make(year);
  const thisYear = make(y0);
  if (!thisYear) return null;
  if (past) return thisYear.getTime() <= todayUtc ? thisYear : make(y0 - 1);
  return thisYear.getTime() >= todayUtc ? thisYear : make(y0 + 1);
}

const plural = (n: number, w: string) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;

function dateAnswer(q: string, now: Date, locale?: string): CalcResult | null {
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const today = new Date(todayUtc);
  let m = q.match(/^(?:how many )?days? (until|till|to|before|since|from)\s+(.+?)\??$/);
  if (m) {
    const past = m[1] === "since" || m[1] === "from";
    const d = parseDay(m[2], today, past);
    if (!d) return null;
    const n = Math.round(Math.abs(d.getTime() - todayUtc) / DAY);
    return { expression: `days ${past ? "since" : "until"} ${fmtDate(d, locale)}`, value: plural(n, "day"), kind: "date" };
  }
  m = q.match(/^(?:in (\d+) (days?|weeks?)|(\d+) (days?|weeks?) (from now|from today|ago)|today ([+-]) ?(\d+) (days?|weeks?))$/);
  if (m) {
    const n = Number(m[1] ?? m[3] ?? m[7]);
    const unit = (m[2] ?? m[4] ?? m[8]).startsWith("week") ? 7 : 1;
    const sign = m[5] === "ago" || m[6] === "-" ? -1 : 1;
    const d = new Date(todayUtc + sign * n * unit * DAY);
    return { expression: q, value: fmtDate(d, locale), kind: "date" };
  }
  if (/^(what('?s| is) )?(the )?(date )?today('?s date)?\??$|^what day is it\??$/.test(q)) {
    return { expression: "today", value: fmtDate(today, locale), kind: "date" };
  }
  return null;
}

function timeAnswer(q: string, now: Date, locale?: string): CalcResult | null {
  let m = q.match(/^(?:what(?:'s| is) the )?time (?:is it )?in\s+(.+?)\??$/);
  if (m) {
    const zone = zoneOf(m[1]);
    if (!zone) return null;
    return { expression: `time in ${titleCase(m[1].trim())}`, value: fmtTime(now, zone, locale), kind: "time" };
  }
  m = q.match(/^(.+?)\s+([a-z][a-z .ã]*?)\s+(?:in|to)\s+([a-z][a-z .ã]*?)$/);
  if (m) {
    const mins = parseClock(m[1]);
    const from = zoneOf(m[2]);
    const to = zoneOf(m[3]);
    if (mins == null || !from || !to) return null;
    // That wall-clock time today in `from`, as an instant (twice, so a DST edge settles).
    const y = now.getUTCFullYear(), mo = now.getUTCMonth(), d = now.getUTCDate();
    let at = Date.UTC(y, mo, d, 0, mins) - zoneOffsetMinutes(from, now) * 60_000;
    at = Date.UTC(y, mo, d, 0, mins) - zoneOffsetMinutes(from, new Date(at)) * 60_000;
    const when = new Date(at);
    return { expression: `${m[1].trim()} ${titleCase(m[2].trim())} in ${titleCase(m[3].trim())}`, value: fmtTime(when, to, locale), kind: "time" };
  }
  return null;
}

const num = (s: string) => Number(s.replace(/,/g, ""));
const pct = (v: number) => `${Number(v.toFixed(2)).toLocaleString("en-US")}%`;

function percentAnswer(q: string): CalcResult | null {
  let part = NaN;
  let whole = NaN;
  let m = q.match(/^([\d.,]+) is what (?:percent|%) of ([\d.,]+)\??$/);
  if (m) [part, whole] = [num(m[1]), num(m[2])];
  else if ((m = q.match(/^what (?:percent|%) of ([\d.,]+) is ([\d.,]+)\??$/))) [whole, part] = [num(m[1]), num(m[2])];
  if (m) {
    if (!whole || !Number.isFinite(part)) return null;
    return { expression: `${part} of ${whole}`, value: pct((part / whole) * 100), kind: "math" };
  }
  m = q.match(/^(?:% ?|percent(?:age)? )?change (?:from )?([\d.,]+) to ([\d.,]+)$/);
  if (m) {
    const a = num(m[1]);
    const b = num(m[2]);
    if (!a || !Number.isFinite(b)) return null;
    const v = ((b - a) / Math.abs(a)) * 100;
    return { expression: `change from ${a} to ${b}`, value: `${v > 0 ? "+" : ""}${pct(v)}`, kind: "math" };
  }
  return null;
}

/** A date, time-zone or percentage answer for the search box, or null. */
export function instantAnswer(query: string, now: Date = new Date(), locale?: string): CalcResult | null {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (q.length < 5) return null;
  try {
    return dateAnswer(q, now, locale) ?? timeAnswer(q, now, locale) ?? percentAnswer(q);
  } catch {
    return null; // an unknown zone or locale in Intl: no answer rather than a broken box
  }
}
