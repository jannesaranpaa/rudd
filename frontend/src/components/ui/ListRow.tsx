/**
 * # ListRow
 *
 * One item in a list: a product in the cabinet, a day in the diary, a
 * friend. Lists are text on the background, separated by thin dividers,
 * **not cards** (plan.md: no cards within cards).
 *
 * Layout: optional media (a thumbnail or Avatar), a title with an optional
 * subtitle, optional meta on the right ("3 days ago"), and optional
 * trailing actions.
 *
 * ## The whole row is the target, without nested buttons
 *
 * Pass the destination as `target`, an empty link or button element. The
 * row puts the title inside it and stretches its click area over the whole
 * row, so:
 *
 * - tapping anywhere on the row opens the item;
 * - screen readers get **one** link named by the title, not a pile of
 *   separate elements;
 * - `trailing` actions ("Used today") sit above that stretched area as their
 *   own buttons. They're never nested inside the link, which would be
 *   invalid HTML and confusing to use.
 *
 * ```tsx
 * <ListRow
 *   media={<img src={thumb} alt="" />}
 *   title="Velvet Rose"
 *   subtitle="Lip tint · Rose & Co"
 *   meta={formatRelativeDay(lastUsed)}
 *   target={<Link to="/products/$id" params={{ id }} />}
 *   trailing={<IconButton label={m.usage_used_today()} icon={<Check />} onClick={use} />}
 * />
 * ```
 */
import { Slot } from "radix-ui";
import type { ReactElement, ReactNode } from "react";

import { cn } from "~/lib/cn";

export interface ListRowProps {
  /** Main text. Becomes the target's accessible name. */
  title: ReactNode;
  subtitle?: ReactNode;
  /** Short secondary info on the right, e.g. a relative date. */
  meta?: ReactNode;
  /** Leading thumbnail or Avatar. Decorative: the title names the row. */
  media?: ReactNode;
  /** Empty link or button element that the row becomes, e.g. `<Link to="…" />`. */
  target?: ReactElement;
  /** Actions with their own targets, layered above the row's link. */
  trailing?: ReactNode;
  /**
   * Let the title and subtitle wrap instead of truncating to one line. Use
   * it for short lists of choices (menus, sheets), where every word matters.
   * Long scrolling lists keep one line per row.
   */
  wrap?: boolean;
  className?: string;
}

export function ListRow({
  title,
  subtitle,
  meta,
  media,
  target,
  trailing,
  wrap = false,
  className,
}: ListRowProps) {
  const fit = wrap ? "break-words" : "truncate";
  const hasSubtitle = subtitle !== undefined && subtitle !== null;
  const hasMeta = meta !== undefined && meta !== null;
  return (
    <div
      className={cn(
        "relative flex min-h-16 items-center gap-4 border-b border-border py-3",
        target !== undefined && "transition-colors hover:bg-surface",
        className,
      )}
    >
      {media !== undefined && (
        <div
          aria-hidden
          className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md"
        >
          {media}
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {target !== undefined ? (
          <Slot.Root
            className={cn(
              fit,
              "text-lg font-semibold text-fg outline-none",
              // Stretch the click area over the whole row.
              "after:absolute after:inset-0 after:rounded-md after:content-['']",
              "focus-visible:after:outline-2 focus-visible:after:outline-focus",
            )}
          >
            <Slot.Slottable>{target}</Slot.Slottable>
            {title}
          </Slot.Root>
        ) : (
          <span className={cn(fit, "text-lg font-semibold text-fg")}>{title}</span>
        )}
        {hasSubtitle && <span className={cn(fit, "text-sm text-fg-muted")}>{subtitle}</span>}
      </div>
      {hasMeta && <span className="shrink-0 text-sm text-fg-muted">{meta}</span>}
      {trailing !== undefined && (
        <div className="relative z-10 flex shrink-0 items-center gap-1">{trailing}</div>
      )}
    </div>
  );
}
