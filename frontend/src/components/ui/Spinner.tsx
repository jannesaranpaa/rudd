/**
 * Spinner: shows that something is in progress.
 *
 * It spins visibly and announces "Loading…" to screen readers through
 * `role="status"`. When it sits inside something that already says it's
 * busy (a loading Button sets `aria-busy`), pass `decorative` so it isn't
 * announced twice. Under reduced motion it still renders, just without
 * spinning (see the theme's base styles).
 */
import { LoaderCircle } from "lucide-react";

import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

export interface SpinnerProps {
  /** Hide from assistive technology when the context already says "busy". */
  decorative?: boolean;
  className?: string;
}

export function Spinner({ decorative = false, className }: SpinnerProps) {
  const icon = <LoaderCircle aria-hidden className={cn("size-5 animate-spin", className)} />;
  if (decorative) return icon;
  return (
    <span role="status" className="inline-flex">
      {icon}
      <span className="sr-only">{m.ui_loading()}</span>
    </span>
  );
}
