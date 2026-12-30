/**
 * The TanStack Router instance.
 *
 * Routes are files in `src/routes/`. The Vite plugin generates
 * `routeTree.gen.ts` from them (never edit it by hand). The router context
 * carries the query client, so route loaders can prefetch data before a
 * screen renders.
 */
import type { QueryClient } from "@tanstack/react-query";
import type { Persister } from "@tanstack/react-query-persist-client";
import { createRouter, type RouterHistory } from "@tanstack/react-router";

import { routeTree } from "./routeTree.gen";

/** What every route's `beforeLoad`/`loader` receives as `context`. */
export interface RouterContext {
  queryClient: QueryClient;
  /** The cache persister, needed to wipe local data on logout. */
  persister: Persister;
}

/**
 * Creates the router. `history` defaults to the browser's. Tests pass a
 * memory history to start at any URL.
 */
export function createAppRouter(context: RouterContext, history?: RouterHistory) {
  return createRouter({
    routeTree,
    context,
    ...(history && { history }),
    // Start loading a route's code and data when the user hovers or touches
    // a link, so navigation feels instant.
    defaultPreload: "intent",
    // The query client decides freshness, so the router shouldn't cache
    // loader results on top of it.
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
  });
}

// Makes `Link`, `useNavigate` etc. type-check against our actual routes.
declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
