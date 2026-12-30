/**
 * The root route: the frame every screen renders inside.
 *
 * Every screen renders inside the AppShell (search bar on top, bottom
 * navigation), with the Toaster showing every `notify()` message. In development it also mounts the Router and
 * Query devtools. They're loaded lazily, so they never end up in the
 * production bundle.
 */
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { AppShell } from "../components/shell/AppShell";
import { Toaster } from "../components/ui/Toaster";
import type { RouterContext } from "../router";

const Devtools = import.meta.env.DEV ? lazy(() => import("../lib/devtools")) : () => null;

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

function RootLayout() {
  return (
    <>
      <AppShell>
        <Outlet />
      </AppShell>
      <Toaster />
      <Suspense>
        <Devtools />
      </Suspense>
    </>
  );
}
