/**
 * # Translating errors
 *
 * Connects the API error model (`lib/api/errors.ts`) to the messages:
 *
 * - {@link translateError}: the first of `errorMessageKeys(error)` that has
 *   a message, e.g. `error_images_too_large`, else `error_status_413`, else
 *   `error_unknown`. Every error has a message, even codes added on the
 *   server before the client has text for them. For server errors it adds
 *   the request id as a reference line.
 * - {@link translateFieldError}: `validation_<code>` for a form field, else
 *   `validation_invalid`.
 *
 * `initI18n` installs `translateError` as the error translator used by
 * `withFeedback` and `reportError`.
 */
import { m } from "../../paraglide/messages";
import { type ApiError, errorMessageKeys, type FieldError } from "../api/errors";

type MessageFn = () => string;

/** Looks up a parameterless message by key, if it exists. */
function message(key: string): MessageFn | undefined {
  const fn = (m as Record<string, unknown>)[key];
  return typeof fn === "function" ? (fn as MessageFn) : undefined;
}

/** A translated error, ready for a toast or an inline message. */
export interface TranslatedError {
  /** What went wrong and what to do. */
  message: string;
  /** A reference line with the request id, for server errors. */
  description?: string;
}

/** Translates an API error. See the module docs. */
export function translateError(error: ApiError): TranslatedError {
  const key = errorMessageKeys(error).find((k) => message(k) !== undefined) ?? "error_unknown";
  const text = (message(key) ?? m.error_unknown)();
  return error.requestId === undefined
    ? { message: text }
    : { message: text, description: m.error_reference({ requestId: error.requestId }) };
}

/** Translates one invalid form field from a `validation_failed` error. */
export function translateFieldError(field: FieldError): string {
  return (message(`validation_${field.code}`) ?? m.validation_invalid)();
}
