/**
 * The app-wide TanStack Query client.
 *
 * Everything the app reads from the server goes through TanStack Query,
 * either directly or through TanStack DB collections built on top of it
 * (docs/architecture.md §5.2). These defaults suit a local-first app:
 *
 * - `staleTime` of 30 s: data just fetched is shown as is, without
 *   refetching on every mount. Collections keep the UI current through
 *   their own sync.
 * - `retry` once: transient blips are retried, but a real failure surfaces
 *   quickly as a toast instead of spinning.
 */
import { QueryClient } from "@tanstack/react-query";

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: 1,
      },
    },
  });
}
