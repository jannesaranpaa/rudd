/**
 * # Message parity check
 *
 * Enforces the rule "every text exists in both English and Finnish"
 * (CLAUDE.md, docs/architecture.md §5.6). CI runs it as
 * `pnpm i18n:check`. It fails when:
 *
 * - a key exists in one language but not the other;
 * - a message is empty;
 * - a key isn't `snake_case` (Paraglide turns keys into function names);
 * - the two languages use different `{placeholders}` for the same key,
 *   which would drop or break a value in one language.
 *
 * Runs directly with Node 24 (type stripping), with no build step.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** One message file: key → text, plus the `$schema` marker. */
export type Messages = Record<string, string>;

const KEY = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
const PLACEHOLDER = /\{(\w+)\}/g;

function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1] ?? "").sort();
}

/** Returns every problem found, or an empty list. */
export function checkMessages(byLocale: Record<string, Messages>): string[] {
  const problems: string[] = [];
  const locales = Object.keys(byLocale);
  const keysOf = (locale: string) =>
    Object.keys(byLocale[locale] ?? {}).filter((key) => key !== "$schema");
  const allKeys = [...new Set(locales.flatMap(keysOf))].sort();

  for (const key of allKeys) {
    if (!KEY.test(key)) problems.push(`"${key}": keys must be snake_case`);

    const present = locales.filter((locale) => byLocale[locale]?.[key] !== undefined);
    for (const locale of locales) {
      const text = byLocale[locale]?.[key];
      if (text === undefined) problems.push(`"${key}": missing in ${locale}`);
      else if (text.trim() === "") problems.push(`"${key}": empty in ${locale}`);
    }

    const [first, ...rest] = present;
    if (first === undefined) continue;
    const expected = placeholders(byLocale[first]?.[key] ?? "").join(",");
    for (const locale of rest) {
      const actual = placeholders(byLocale[locale]?.[key] ?? "").join(",");
      if (actual !== expected) {
        problems.push(
          `"${key}": placeholders differ: ${first} {${expected}} vs ${locale} {${actual}}`,
        );
      }
    }
  }
  return problems;
}

/** CLI: checks `messages/{en,fi}.json` and exits non-zero on problems. */
function main(): void {
  const dir = new URL("../messages/", import.meta.url);
  const read = (locale: string) =>
    JSON.parse(readFileSync(new URL(`${locale}.json`, dir), "utf8")) as Messages;
  const problems = checkMessages({ en: read("en"), fi: read("fi") });
  if (problems.length > 0) {
    console.error(`Message files are out of sync (${String(problems.length)} problems):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log("Messages: en and fi are in sync.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
