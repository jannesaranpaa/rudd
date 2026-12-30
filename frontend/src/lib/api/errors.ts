/**
 * # API errors on the client
 *
 * The server's half of the contract is in `backend/src/core/error.rs`: every
 * error is `{ code, status, details? }`, with a stable `code` and **no
 * user-facing text**. This module is the client's half:
 *
 * - {@link ApiError} is what every failed API call throws or returns,
 *   including failures that never reached the server (offline) and
 *   responses that aren't the standard shape.
 * - {@link errorMessageKeys} turns an error into the translation keys to
 *   try, most specific first, so every error has *some* message even when a
 *   code has no dedicated text yet.
 * - {@link fieldErrors} groups `validation_failed` details by field path,
 *   ready to show on form fields.
 */

/** One invalid field in a `validation_failed` error. Mirrors the server's `FieldError`. */
export interface FieldError {
  /** camelCase JSON path, e.g. `variants[1].shadeName`. */
  path: string;
  /** What's wrong (`length`, `range`, …). Translated as `validation_<code>`. */
  code: string;
  /** Message parameters, e.g. `{ max: 200 }`. */
  params?: Record<string, unknown>;
}

/** Codes the client itself produces, for failures without a server error body. */
export const CLIENT_ERROR_CODES = {
  /** The request never got a response: offline, DNS, CORS, server down. */
  network: "network",
  /** The server answered with an error that isn't the standard JSON shape. */
  unexpectedResponse: "unexpected_response",
} as const;

/** A failed API call, from the server or from the network. */
export class ApiError extends Error {
  override readonly name = "ApiError";

  constructor(
    /** Stable error code, e.g. `products.not_found` or `network`. */
    readonly code: string,
    /** HTTP status, or `0` when there was no response at all. */
    readonly status: number,
    /** Structured details from the server, if any. */
    readonly details?: unknown,
    /**
     * The `x-request-id` of the failed request. Show it in error UIs, so a
     * user report can be matched to server logs.
     */
    readonly requestId?: string,
  ) {
    super(`${code} (${status})`);
  }

  /** True when the request didn't reach the server, e.g. because the device is offline. */
  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

/** Narrows an unknown thrown value to an {@link ApiError}. */
export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

/** True if `body` has the standard error shape. */
function isErrorBody(body: unknown): body is { code: string; status: number; details?: unknown } {
  return (
    typeof body === "object" &&
    body !== null &&
    typeof (body as { code?: unknown }).code === "string"
  );
}

/**
 * Builds an {@link ApiError} from a failed response and its parsed body.
 * Bodies that aren't the standard shape (e.g. a proxy's HTML error page)
 * get the code `unexpected_response`, and the HTTP status is kept.
 */
export function toApiError(response: Response, body: unknown): ApiError {
  const requestId = response.headers.get("x-request-id") ?? undefined;
  if (isErrorBody(body)) {
    return new ApiError(body.code, response.status, body.details, requestId);
  }
  return new ApiError(CLIENT_ERROR_CODES.unexpectedResponse, response.status, undefined, requestId);
}

/** The error for a request that got no response at all. */
export function networkError(cause: unknown): ApiError {
  const error = new ApiError(CLIENT_ERROR_CODES.network, 0);
  error.cause = cause;
  return error;
}

/**
 * The translation keys to try for an error, most specific first:
 *
 * 1. `error_<code>`: dedicated text, e.g. `error_products_version_conflict`
 *    for code `products.version_conflict` (dots become underscores, since
 *    message keys must be identifiers).
 * 2. `error_status_<status>`: generic text for the HTTP status, e.g. "You
 *    don't have access to this".
 * 3. `error_unknown`: the last resort, which always exists.
 *
 * The i18n layer (#11) uses the first key that has a message.
 */
export function errorMessageKeys(error: Pick<ApiError, "code" | "status">): string[] {
  const keys = [`error_${error.code.replaceAll(".", "_")}`];
  if (error.status > 0) keys.push(`error_status_${String(error.status)}`);
  keys.push("error_unknown");
  return keys;
}

/**
 * The invalid fields of a `validation_failed` error, grouped by path. Any
 * other error returns an empty object, so forms can call this
 * unconditionally.
 */
export function fieldErrors(error: ApiError): Record<string, FieldError[]> {
  if (error.code !== "validation_failed") return {};
  const fields = (error.details as { fields?: unknown } | undefined)?.fields;
  if (!Array.isArray(fields)) return {};

  const byPath: Record<string, FieldError[]> = {};
  for (const field of fields as FieldError[]) {
    (byPath[field.path] ??= []).push(field);
  }
  return byPath;
}
