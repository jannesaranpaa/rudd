/**
 * Formatting in both supported languages. Intl output uses non-breaking
 * and narrow spaces, so {@link plain} turns them into ordinary spaces before
 * comparing.
 */
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { overwriteGetLocale } from "../../paraglide/runtime";
import {
  currencyMinorDigits,
  formatDate,
  formatMoney,
  formatNumber,
  formatPercent,
  formatRelativeDay,
  parseIsoDate,
  todayIso,
  toIsoDate,
} from "./format";

const plain = (s: string) => s.replace(new RegExp("[\\u00a0\\u202f]", "g"), " ");
const inLocale = (locale: "en" | "fi") => {
  overwriteGetLocale(() => locale);
};

beforeEach(() => {
  inLocale("en");
});
afterEach(() => {
  inLocale("en");
});

describe("calendar days", () => {
  test("are computed and parsed in local time, never as UTC midnight", () => {
    // 00:30 local time on Jan 1st is still Jan 1st locally, whatever UTC says.
    const justAfterMidnight = new Date(2027, 0, 1, 0, 30);
    expect(toIsoDate(justAfterMidnight)).toBe("2027-01-01");
    expect(todayIso(justAfterMidnight)).toBe("2027-01-01");

    const parsed = parseIsoDate("2026-12-30");
    expect([parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), parsed.getHours()]).toEqual([
      2026, 11, 30, 0,
    ]);
    expect(() => parseIsoDate("30.12.2026")).toThrow(RangeError);
  });

  test("format per language", () => {
    expect(formatDate("2026-12-30", "long")).toBe("December 30, 2026");
    inLocale("fi");
    expect(formatDate("2026-12-30", "short")).toBe("30.12.2026");
  });
});

describe("formatRelativeDay", () => {
  const today = "2026-12-30";

  test.each([
    ["2026-12-30", "today", "tänään"],
    ["2026-12-29", "yesterday", "eilen"],
    ["2026-12-31", "tomorrow", "huomenna"],
    ["2026-12-27", "3 days ago", "3 päivää sitten"],
    ["2026-12-16", "2 weeks ago", "2 viikkoa sitten"],
    ["2026-09-30", "3 months ago", "3 kuukautta sitten"],
    ["2024-12-30", "2 years ago", "2 vuotta sitten"],
  ])("%s → %s / %s", (day, en, fi) => {
    expect(formatRelativeDay(day, today)).toBe(en);
    inLocale("fi");
    expect(formatRelativeDay(day, today)).toBe(fi);
  });

  test("counts calendar days, not 24-hour periods", () => {
    // Late last night and early this morning are one calendar day apart.
    expect(formatRelativeDay(toIsoDate(new Date(2026, 11, 29, 23, 59)), "2026-12-30")).toBe(
      "yesterday",
    );
  });
});

describe("numbers and money", () => {
  test("money is integer minor units, formatted per language", () => {
    expect(plain(formatMoney(1250, "EUR"))).toBe("€12.50");
    inLocale("fi");
    expect(plain(formatMoney(1250, "EUR"))).toBe("12,50 €");
  });

  test("respects each currency's minor units", () => {
    expect(currencyMinorDigits("EUR")).toBe(2);
    expect(currencyMinorDigits("JPY")).toBe(0);
    expect(plain(formatMoney(1250, "JPY"))).toBe("¥1,250");
  });

  test("numbers and percentages use the locale's separators", () => {
    expect(formatNumber(1234.5)).toBe("1,234.5");
    expect(formatPercent(0.15)).toBe("15%");
    inLocale("fi");
    expect(plain(formatNumber(1234.5))).toBe("1 234,5");
    expect(plain(formatPercent(0.15))).toBe("15 %");
  });
});
