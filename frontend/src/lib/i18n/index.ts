/**
 * Internationalization: Paraglide messages (import `m` from
 * `~/paraglide/messages`), the current locale, and Intl-based formatting.
 * See each module's docs.
 */
import { setErrorTranslator } from "../db/feedback";
import { translateError } from "./errors";
import { applyDocumentLocale } from "./locale";

export * from "./errors";
export * from "./format";
export * from "./locale";

/** Runs once at startup: sets `<html lang>` and installs error translation. */
export function initI18n(): void {
  applyDocumentLocale();
  setErrorTranslator(translateError);
}
