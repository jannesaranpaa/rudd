/**
 * # Formatting dates, numbers and money
 *
 * Every date, number, price and relative time the user sees goes through
 * these helpers, never through hand-built strings (CLAUDE.md › Frontend
 * rules). They wrap the browser's `Intl` APIs with the current Paraglide
 * locale, so the same value reads naturally in both languages:
 * "Dec 30, 2026" and "30.12.2026", "€12.50" and "12,50 €", "yesterday" and
 * "eilen".
 *
 * ## Calendar days vs. instants
 *
 * Rudd stores two kinds of time (docs/architecture.md §6.4):
 *
 * - **Instants** (`createdAt`, `usedAt`): exact moments, sent by the server
 *   as ISO strings in UTC. Formatting shows them in the device's time zone.
 * - **Calendar days** (`usedOn`, `lookDate`, `takenOn`): "which day was it
 *   for the user", sent and stored as `YYYY-MM-DD` without a time zone.
 *   {@link todayIso} and {@link toIsoDate} compute them from the device's
 *   local time, which is what "today" means to the person holding the phone.
 *   They're parsed as local dates, never as UTC midnight, which would show
 *   "yesterday" for everyone west of Greenwich.
 */
import { getLocale } from "../../paraglide/runtime";

/** A calendar day as `YYYY-MM-DD`. */
export type IsoDate = string;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Today's calendar day in the device's time zone. */
export function todayIso(now: Date = new Date()): IsoDate {
  return toIsoDate(now);
}

/** The local calendar day of an instant, as `YYYY-MM-DD`. */
export function toIsoDate(date: Date): IsoDate {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Parses `YYYY-MM-DD` as local midnight of that day. */
export function parseIsoDate(value: IsoDate): Date {
  const match = ISO_DATE.exec(value);
  if (!match) throw new RangeError(`Not a YYYY-MM-DD date: ${value}`);
  const [, y, m, d] = match;
  return new Date(Number(y), Number(m) - 1, Number(d));
}

/** The device's IANA time zone, e.g. `Europe/Helsinki`. Stored in the user's settings. */
export function currentTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** How much detail a date shows. */
export type DateStyle = "short" | "medium" | "long";

/** Formats a calendar day: `30.12.2026` (fi, short) or `December 30, 2026` (en, long). */
export function formatDate(value: IsoDate | Date, style: DateStyle = "medium"): string {
  const date = typeof value === "string" ? parseIsoDate(value) : value;
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: style }).format(date);
}

/** Formats an instant (ISO timestamp or Date) with date and time, in local time. */
export function formatDateTime(value: string | Date, style: DateStyle = "medium"): string {
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: style, timeStyle: "short" }).format(
    new Date(value),
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A calendar day relative to today: "today", "yesterday", "3 days ago",
 * "tomorrow", "in 2 weeks". It counts whole calendar days, so 23:59 to
 * 00:01 is already "yesterday". Larger spans step up to weeks, months and
 * years.
 */
export function formatRelativeDay(day: IsoDate, today: IsoDate = todayIso()): string {
  // Midnight-to-midnight difference, rounded to absorb DST hour shifts.
  const days = Math.round((parseIsoDate(day).getTime() - parseIsoDate(today).getTime()) / DAY_MS);
  const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" });
  const abs = Math.abs(days);
  if (abs < 7) return rtf.format(days, "day");
  if (abs < 31) return rtf.format(Math.round(days / 7), "week");
  if (abs < 365) return rtf.format(Math.round(days / 30.44), "month");
  return rtf.format(Math.round(days / 365.25), "year");
}

/** Formats a plain number with the locale's grouping and decimal separators. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(getLocale(), options).format(value);
}

/** Formats a fraction (0.25) as a percentage ("25 %" / "25%"). */
export function formatPercent(fraction: number, maximumFractionDigits = 0): string {
  return formatNumber(fraction, { style: "percent", maximumFractionDigits });
}

/** How many minor units a currency has: 2 for EUR (cents), 0 for JPY. */
export function currencyMinorDigits(currency: string): number {
  return (
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  );
}

/**
 * Formats money stored as integer minor units (`priceMinor` from the API,
 * e.g. 1250 for €12.50), so amounts never go through floating point.
 */
export function formatMoney(amountMinor: number, currency: string): string {
  const digits = currencyMinorDigits(currency);
  return new Intl.NumberFormat(getLocale(), { style: "currency", currency }).format(
    amountMinor / 10 ** digits,
  );
}
