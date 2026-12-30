/**
 * # Locale
 *
 * The app's language comes from Paraglide's runtime, in this order: the
 * user's saved choice, then the browser's preferred languages, then
 * English (see `vite.config.ts`). Finnish and English are supported.
 *
 * Changing the language calls {@link changeLocale}, which saves the choice
 * and reloads the page. A reload is Paraglide's default and suits Rudd:
 * every string re-renders in the new language at once, and the
 * local-first cache (IndexedDB) makes the reload instant and loses nothing.
 */
import { getLocale, type Locale, locales, setLocale } from "../../paraglide/runtime";

export { getLocale, locales };
export type { Locale };

/** Saves `locale` as the user's choice and reloads the app in it. */
export function changeLocale(locale: Locale): void {
  void setLocale(locale);
}

/**
 * Sets `<html lang>` to the current locale. Screen readers use it to pick
 * a voice and pronunciation, and browsers use it for hyphenation and
 * spell-checking.
 */
export function applyDocumentLocale(doc: Document = document): void {
  doc.documentElement.lang = getLocale();
}
