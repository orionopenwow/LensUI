import { describe, expect, test } from "bun:test";
import { instantAnswer, parseClock, parseDay, zoneOffsetMinutes } from "../search/answers";
import { specialItems } from "../search/engine";

// Sunday 29 November 2026, 12:00 UTC.
const NOW = new Date(Date.UTC(2026, 10, 29, 12, 0));
const a = (q: string) => instantAnswer(q, NOW, "en-GB");

describe("dates", () => {
  test("days until and since", () => {
    expect(a("days until 25 dec")?.value).toBe("26 days");
    expect(a("how many days until christmas?")?.value).toBe("26 days");
    expect(a("days until 1 jan")?.value).toBe("33 days");
    expect(a("days since 1 jan 2026")?.value).toBe("332 days");
    expect(a("days until 2026-11-29")?.value).toBe("0 days");
    expect(a("days until 30 feb")).toBeNull();
  });
  test("in N days / weeks ago", () => {
    expect(a("in 30 days")?.value).toContain("29 December 2026");
    expect(a("2 weeks ago")?.value).toContain("15 November 2026");
    expect(a("today + 3 days")?.value).toContain("2 December 2026");
    expect(a("what's the date today")?.value).toContain("29 November 2026");
  });
  test("parseDay picks the next or last occurrence", () => {
    const t = new Date(Date.UTC(2026, 10, 29));
    expect(parseDay("march 3", t)?.toISOString().slice(0, 10)).toBe("2027-03-03");
    expect(parseDay("march 3", t, true)?.toISOString().slice(0, 10)).toBe("2026-03-03");
    expect(parseDay("3rd march 2025", t)?.toISOString().slice(0, 10)).toBe("2025-03-03");
  });
});

describe("time zones", () => {
  test("clock parsing", () => {
    expect(parseClock("3pm")).toBe(900);
    expect(parseClock("12am")).toBe(0);
    expect(parseClock("15:30")).toBe(930);
    expect(parseClock("3")).toBeNull();
    expect(parseClock("13pm")).toBeNull();
  });
  test("offsets", () => {
    expect(zoneOffsetMinutes("Asia/Tokyo", NOW)).toBe(540);
    expect(zoneOffsetMinutes("Europe/London", NOW)).toBe(0);
    expect(zoneOffsetMinutes("America/New_York", NOW)).toBe(-300);
  });
  test("time in a city and between cities", () => {
    expect(a("time in tokyo")?.value).toMatch(/21:00/);
    expect(a("3pm tokyo in london")?.value).toMatch(/06:00/);
    expect(a("9am new york to london")?.value).toMatch(/14:00/);
    expect(a("time in atlantis")).toBeNull();
  });
});

describe("percentages", () => {
  test("what percent and change", () => {
    expect(a("20 is what percent of 80")?.value).toBe("25%");
    expect(a("what % of 80 is 20")?.value).toBe("25%");
    expect(a("change from 50 to 75")?.value).toBe("+50%");
    expect(a("% change 80 to 60")?.value).toBe("-25%");
  });
});

test("answers show in the search box and copy as text", () => {
  let copied = "";
  const r = specialItems("days until christmas", { copy: (t) => (copied = t), openUrl: () => {}, runShell: () => {} });
  expect(r.items[0].badge).toBe("Date");
  r.items[0].run();
  expect(copied).toMatch(/days$/);
});
