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
      <TanStackRouterDevtools position="bottom-left" />
      <ReactQueryDevtools buttonPosition="bottom-right" />
    </>
  );
}
