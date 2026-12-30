/**
 * # EmptyState
 *
 * What a screen shows when it has nothing yet: an empty cabinet, no looks,
 * no search results. It explains what would be here and offers the
 * **one action** that fills it, because every screen has a clear next step
 * (plan.md style guide). For example: "Your cabinet is empty. Add your
 * first product".
 *
 * The title is a heading (level 2 by default), so screen reader users find
 * it when navigating by headings.
 */
import type { ReactNode } from "react";

import { cn } from "~/lib/cn";

export interface EmptyStateProps {
  /** A friendly icon (Lucide), shown in a tinted circle. Decorative. */
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** The action that fills this space, usually a primary Button. */
  action?: ReactNode;
  /** Heading level of the title, to fit the page outline. */
  headingLevel?: 2 | 3;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  headingLevel = 2,
  className,
}: EmptyStateProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className={cn("flex flex-col items-center gap-4 px-6 py-12 text-center", className)}>
      {icon !== undefined && (
        <div
          aria-hidden
          className="flex size-20 items-center justify-center rounded-full bg-accent-subtle text-on-accent-subtle [&_svg]:size-9"
        >
          {icon}
        </div>
      )}
      <Heading className="text-2xl">{title}</Heading>
      {description !== undefined && <p className="max-w-sm text-fg-muted">{description}</p>}
      {action !== undefined && <div className="mt-2">{action}</div>}
    </div>
  );
}
