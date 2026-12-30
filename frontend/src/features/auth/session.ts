/**
 * # Session
 *
 * Who is signed in, and the calls that change it (docs/architecture.md
 * §3.6). The session itself is an HttpOnly cookie on the API host, which
 * JavaScript can't read. The app learns who is signed in by asking
 * `GET /api/v1/auth/me`: a user, or `null` when it answers 401.
 *
 * That answer is one TanStack Query entry ({@link sessionQuery}), persisted
 * like other data, so the app knows on startup, even offline, whether
 * someone is signed in. The calls below keep it current: signing in or
 * verifying an email puts the user there, signing out puts `null` there
 * and wipes everything else this device stored (`wipeLocalData`).
 *
 * The calls throw {@link ApiError}s. Screens turn them into feedback.
 */
import type { Persister } from "@tanstack/react-query-persist-client";
import { type QueryClient, queryOptions, useQuery } from "@tanstack/react-query";

import { api, unwrap } from "~/lib/api/client";
import { isApiError } from "~/lib/api/errors";
import type { components } from "~/lib/api/schema";
import { PERSIST_META, wipeLocalData } from "~/lib/db";
import { getLocale } from "~/lib/i18n";

/** The signed-in user. */
export type Me = components["schemas"]["MeDto"];

/** The current user, or `null` when signed out. */
export const sessionQuery = queryOptions({
  queryKey: ["auth", "me"],
  queryFn: async (): Promise<Me | null> => {
    try {
      return await unwrap(api.GET("/api/v1/auth/me"));
    } catch (error) {
      if (isApiError(error) && error.status === 401) return null;
      throw error;
    }
  },
  // Sessions last 30 days. Checking every few minutes is plenty, and a
  // request that finds the session gone answers 401 anyway.
  staleTime: 5 * 60_000,
  meta: PERSIST_META,
});

/** The current user (`data`), `null` when signed out, `undefined` while unknown. */
export function useSession() {
  return useQuery(sessionQuery);
}

/** Email addresses are typed with stray spaces on phones. */
const clean = (email: string) => email.trim();

/** Signs in and records the user. */
export async function login(
  queryClient: QueryClient,
  values: { email: string; password: string },
): Promise<Me> {
  const me = await unwrap(
    api.POST("/api/v1/auth/login", {
      body: { email: clean(values.email), password: values.password },
    }),
  );
  queryClient.setQueryData(sessionQuery.queryKey, me);
  return me;
}

/** Registers. The next step arrives by email. */
export async function register(values: { email: string; password: string }): Promise<void> {
  await unwrap(
    api.POST("/api/v1/auth/register", {
      body: { email: clean(values.email), password: values.password, locale: getLocale() },
    }),
  );
}

/** Emails a new verification link. */
export async function resendVerification(email: string): Promise<void> {
  await unwrap(
    api.POST("/api/v1/auth/resend-verification", {
      body: { email: clean(email), locale: getLocale() },
    }),
  );
}

/** Verifies the address with the emailed token, which also signs in. */
export async function verifyEmail(queryClient: QueryClient, token: string): Promise<Me> {
  const me = await unwrap(api.POST("/api/v1/auth/verify-email", { body: { token } }));
  queryClient.setQueryData(sessionQuery.queryKey, me);
  return me;
}

/**
 * Signs out, then removes everything this device stored for the user.
 * Rudd may run on a shared phone, and a makeup collection and diary are
 * personal.
 *
 * If the server can't be reached, nothing is wiped and the error is
 * thrown: the cookie is HttpOnly, so only the server can remove it, and
 * until it does the browser is still signed in.
 */
export async function logout(queryClient: QueryClient, persister: Persister): Promise<void> {
  await unwrap(api.POST("/api/v1/auth/logout"));
  await wipeLocalData(queryClient, persister);
  queryClient.setQueryData(sessionQuery.queryKey, null);
}
