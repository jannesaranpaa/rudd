/**
 * `withRouter`: renders a story inside a minimal in-memory TanStack Router,
 * for components that use links, navigation or search params (the app
 * shell). The story is the root route's component, at the path given by
 * `parameters.router.path` (default `/`).
 */
import type { Decorator } from "@storybook/react-vite";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";

export const withRouter: Decorator = (Story, context) => {
  const path = (context.parameters.router as { path?: string } | undefined)?.path ?? "/";
  const rootRoute = createRootRoute({ component: () => <Story /> });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return <RouterProvider router={router} />;
};
