/**
 * # BottomNav
 *
 * The app's main navigation: Cabinet · Diary · **Add** · Friends · Me
 * (docs/architecture.md §5.4). It sits at the bottom, in thumb reach.
 *
 * - Every destination is one tap from anywhere. There are no nested menus
 *   (plan.md: never lost behind layers).
 * - **Add** is the big round primary button in the middle. Adding products
 *   is what Rudd is for. It opens the {@link AddSheet}.
 * - The current section is marked visually (color and weight) **and** with
 *   `aria-current="page"`, so screen readers announce "current page".
 * - Icons are decorative and labels are always visible: icons alone are
 *   ambiguous.
 * - It respects the phone's home indicator (`safe-area-inset-bottom`).
 */
import { Link } from "@tanstack/react-router";
import { Archive, CalendarDays, CircleUser, Plus, Users } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

import { AddSheet } from "./AddSheet";

/** Height of the bar without the safe area. Content pads by this much. */
export const BOTTOM_NAV_HEIGHT = "5rem";

interface Item {
  to: "/" | "/diary" | "/friends" | "/me";
  label: () => string;
  icon: typeof Archive;
  exact?: boolean;
}

const LEFT: Item[] = [
  { to: "/", label: m.nav_cabinet, icon: Archive, exact: true },
  { to: "/diary", label: m.nav_diary, icon: CalendarDays },
];
const RIGHT: Item[] = [
  { to: "/friends", label: m.nav_friends, icon: Users },
  { to: "/me", label: m.nav_me, icon: CircleUser },
];

function NavLink({ item }: { item: Item }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      activeOptions={{ exact: item.exact ?? false }}
      activeProps={{ "aria-current": "page", className: "text-accent-fg font-semibold" }}
      inactiveProps={{ className: "text-fg-muted" }}
      className="flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-sm transition-colors hover:text-fg"
    >
      <Icon aria-hidden className="size-6" />
      {item.label()}
    </Link>
  );
}

export function BottomNav() {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <nav
        aria-label={m.nav_main()}
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg/95 backdrop-blur",
          "pb-[env(safe-area-inset-bottom)]",
        )}
      >
        <div className="mx-auto flex h-20 max-w-2xl items-center gap-1 px-2">
          {LEFT.map((item) => (
            <NavLink key={item.label()} item={item} />
          ))}
          <div className="flex flex-1 justify-center">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={adding}
              onClick={() => {
                setAdding(true);
              }}
              className="flex size-14 cursor-pointer items-center justify-center rounded-full border border-accent bg-accent text-on-accent shadow-overlay transition-colors hover:bg-accent-hover"
            >
              <Plus aria-hidden className="size-7" />
              <span className="sr-only">{m.nav_add()}</span>
            </button>
          </div>
          {RIGHT.map((item) => (
            <NavLink key={item.label()} item={item} />
          ))}
        </div>
      </nav>
      <AddSheet open={adding} onOpenChange={setAdding} />
    </>
  );
}
