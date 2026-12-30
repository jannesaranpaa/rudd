/**
 * # API client
 *
 * The one way the app talks to the backend. It's a typed `openapi-fetch`
 * client generated from `api/openapi.json`: paths, parameters, bodies and
 * responses are all checked by TypeScript against the server's actual
 * spec, so a backend change that breaks the frontend fails `tsc`, not users.
 *
 * - **Cookies**: every request sends credentials. Sessions are httpOnly
 *   cookies on the API host (`docs/architecture.md` §3.6), so JavaScript
 *   never sees or stores a token.
 * - **Errors**: {@link unwrap} turns any failure into an {@link ApiError},
 *   including network failures, so callers handle one error type.
 *
 * Components don't call this directly. They read and write through
 * TanStack DB collections and query hooks, which use it underneath
 * (CLAUDE.md › Frontend rules).
 *
 * ```ts
 * const page = await unwrap(api.GET("/api/v1/products", { params: { query: { limit: 20 } } }));
 * ```
 *
 * Regenerate the types with `just openapi` (or `pnpm api-types`) after
 * the API changes.
 */
import createClient, { type Client } from "openapi-fetch";

import { networkError, toApiError } from "./errors";
import type { paths } from "./schema";

/** The API's base URL. See `VITE_API_URL` in `vite-env.d.ts`. */
export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8080").replace(
  /\/+$/,
  "",
);

/** The typed API client type. */
export type ApiClient = Client<paths>;

/**
 * Creates a client. The app uses the shared {@link api}. Tests create their
 * own with a fake `fetch`.
 */
export function createApiClient(
  options: { baseUrl?: string; fetch?: typeof globalThis.fetch } = {},
): ApiClient {
  return createClient<paths>({
    baseUrl: options.baseUrl ?? API_URL,
    credentials: "include",
    ...(options.fetch && { fetch: options.fetch }),
  });
}

/** The shared client. */
export const api = createApiClient();

/** The `{ data, error, response }` result every openapi-fetch call resolves to. */
interface FetchResult<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/**
 * Awaits an API call and returns its data, or throws an {@link ApiError}.
 *
 * openapi-fetch reports HTTP errors as values but lets network failures
 * throw a `TypeError`. `unwrap` converts both into `ApiError`, so TanStack
 * Query and collection handlers see exactly one error type.
 *
 * @throws {ApiError}
 */
export async function unwrap<T>(call: Promise<FetchResult<T>>): Promise<T> {
  let result: FetchResult<T>;
  try {
    result = await call;
  } catch (cause) {
    throw networkError(cause);
  }
  if (!result.response.ok) {
    throw toApiError(result.response, result.error);
  }
  // A 2xx response with an empty body (e.g. 204) has no data, by design.
  return result.data as T;
}
