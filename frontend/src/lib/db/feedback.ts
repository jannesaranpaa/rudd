/**
 * # Mutation feedback
 *
 * Rudd's rule: every write ends in feedback, immediately and specifically
 * (docs/architecture.md §5.3). {@link withFeedback} attaches that to a
 * TanStack DB transaction:
 *
 * - **success**: the given message as a success toast, once the server has
 *   confirmed (the optimistic change was already visible);
 * - **version conflict** (409 `*.version_conflict`): opens the conflict
 *   dialog, if the caller passed `onConflict`;
 * - **any other failure**: an error toast with the error's translated
 *   message and, for server errors, the request id, so a report can be
 *   traced. The optimistic change has already been rolled back by TanStack DB.
 *
 * Messages are already translated. Errors are translated by the function
 * registered with {@link setErrorTranslator}: `initI18n()` installs
 * `translateError` from `lib/i18n` at startup. The default, used only by
 * tests that don't install one, shows the first translation key.
 */
import { ApiError, errorMessageKeys } from "../api/errors";
import { notify } from "../notify/notify";
import { conflicts, isVersionConflict, type VersionConflict } from "./conflicts";

/** Turns an error into a translated message, plus an optional second line. */
export type ErrorTranslator = (error: ApiError) => { message: string; description?: string };

let translateError: ErrorTranslator = (error) => ({
  message: errorMessageKeys(error)[0] ?? error.code,
});

/** Installs the error translator. Called once at startup by the i18n layer. */
export function setErrorTranslator(translator: ErrorTranslator): void {
  translateError = translator;
}

/** Anything with TanStack DB's transaction settlement promise. */
interface Settleable {
  when(state: "settled"): Promise<unknown>;
}

/** What to tell the user. */
export interface FeedbackOptions {
  /** Translated success message. Omit for silent success, e.g. high-frequency toggles. */
  success?: string;
  /**
   * Handles a version conflict by offering the overwrite dialog. Without
   * it, a conflict is reported like any other error.
   */
  onConflict?: Omit<VersionConflict, "error">;
}

/**
 * Reports a transaction's outcome to the user. Returns `true` on success,
 * so callers can chain follow-ups (e.g. navigate away). It never rejects:
 * failures are reported, not thrown.
 */
export async function withFeedback(
  tx: Settleable,
  options: FeedbackOptions = {},
): Promise<boolean> {
  try {
    await tx.when("settled");
    if (options.success !== undefined) notify.success(options.success);
    return true;
  } catch (cause) {
    reportError(cause, options.onConflict);
    return false;
  }
}

/**
 * Shows a failure to the user. Exported for failures outside transactions
 * (e.g. a failed search or upload).
 */
export function reportError(cause: unknown, onConflict?: FeedbackOptions["onConflict"]): void {
  // Anything that isn't an ApiError is a bug or a failure below HTTP. Users
  // get the generic message for it, and developers get the console.
  const error = cause instanceof ApiError ? cause : unexpected(cause);

  if (onConflict && isVersionConflict(error)) {
    conflicts.open({ error, ...onConflict });
    return;
  }
  const { message, description } = translateError(error);
  notify.error(message, { ...(description !== undefined && { description }) });
}

function unexpected(cause: unknown): ApiError {
  console.error("Unexpected mutation failure", cause);
  // Status 0 and code "unknown" give the generic fallback message.
  const error = new ApiError("unknown", 0);
  error.cause = cause;
  return error;
}
