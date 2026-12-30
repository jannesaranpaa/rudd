/**
 * Development-only devtools panels for TanStack Router and Query. Imported
 * lazily from the root route, and only when `import.meta.env.DEV` is true,
 * so they're excluded from production builds.
 */
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";

export default function Devtools() {
  return (
    <>
      {/* Top corners: the bottom of the screen belongs to the app's navigation. */}
      <TanStackRouterDevtools position="top-left" />
      <ReactQueryDevtools buttonPosition="top-right" />
    </>
  );
}
