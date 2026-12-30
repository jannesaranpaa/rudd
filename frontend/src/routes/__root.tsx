/**
 * The root route: the frame every screen renders inside.
 *
 * For now it's the outlet plus the Toaster, which shows every `notify()`
 * message. The app shell (search bar, bottom navigation) arrives in #16. In development it also mounts the Router and
 * Query devtools. They're loaded lazily, so they never end up in the
 * production bundle.
 */
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { Toaster } from "../components/ui/Toaster";
import type { RouterContext } from "../router";

const Devtools = import.meta.env.DEV ? lazy(() => import("../lib/devtools")) : () => null;

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

function RootLayout() {
  return (
    <>
      <Outlet />
      <Toaster />
      <Suspense>
        <Devtools />
      </Suspense>
    </>
  );
}
