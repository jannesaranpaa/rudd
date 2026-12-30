/**
 * # AppShell
 *
 * The frame around every screen: a sticky top bar with the search field,
 * the page content in a centered column, and the bottom navigation.
 * Mobile-first: on wide screens it's the same layout, centered, because
 * Rudd's interactions are designed for one hand.
 *
 * It also handles two accessibility details for the whole app:
 *
 * - A **skip link** ("Skip to content") is the first thing keyboard users
 *   reach, so they can jump past the search bar.
 * - **Focus after navigation**: when the route changes, focus moves to the
 *   new page's heading (see `Page`). Without this, a screen reader stays on
 *   the link just pressed and never hears that the page changed. The first
 *   load is left alone, so the browser's own start position applies.
 */
import { Outlet, useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";

import { m } from "~/paraglide/messages";

import { BottomNav } from "./BottomNav";
import { SearchBar } from "./SearchBar";

function useFocusPageTitleOnNavigation() {
  const router = useRouter();
  useEffect(
    () =>
      router.subscribe("onResolved", (event) => {
        if (!event.fromLocation || !event.pathChanged) return;
        document
          .querySelector<HTMLElement>("main [data-page-title]")
          ?.focus({ preventScroll: true });
      }),
    [router],
  );
}

export function AppShell({ children }: { children?: ReactNode }) {
  useFocusPageTitleOnNavigation();
  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-accent px-4 py-2 text-on-accent focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
      >
        {m.nav_skip()}
      </a>
      <header className="sticky top-0 z-20 border-b border-border bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <SearchBar />
        </div>
      </header>
      <main
        id="main"
        className="mx-auto max-w-2xl px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom)+2rem)]"
      >
        {children ?? <Outlet />}
      </main>
      <BottomNav />
    </div>
  );
}
