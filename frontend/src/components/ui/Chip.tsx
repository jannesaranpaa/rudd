/**
 * # Chip
 *
 * A small rounded tag for categories, product types, INCI ingredients,
 * and the filter chips under the search bar. It comes in three forms,
 * picked by its props:
 *
 * - **Static** (no handlers): a label only, e.g. a product's categories.
 * - **Selectable** (`selected` + `onSelectedChange`): a toggle button
 *   (`aria-pressed`), e.g. search filters. Selected chips are filled.
 * - **Removable** (`onRemove`): a label plus a remove button whose name is
 *   "Remove <label>", e.g. chosen ingredients in a filter.
 *
 * Chips are 40px tall when interactive (a comfortable target) and 32px when
 * static.
 */
import { X } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

export interface ChipProps {
  /** Translated or user-generated label. */
  children: string;
  /** Optional leading icon, decorative. */
  icon?: ReactNode;
  /** Makes the chip a toggle. */
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  /** Adds a remove button. */
  onRemove?: () => void;
  disabled?: boolean;
  className?: string;
}

const base =
  "inline-flex items-center gap-1.5 rounded-full border text-sm font-semibold whitespace-nowrap [&_svg]:size-4";

export function Chip({
  children,
  icon,
  selected,
  onSelectedChange,
  onRemove,
  disabled = false,
  className,
}: ChipProps) {
  const content = (
    <>
      {icon !== undefined && <span aria-hidden>{icon}</span>}
      {children}
    </>
  );

  if (onSelectedChange) {
    return (
      <button
        type="button"
        aria-pressed={selected === true}
        disabled={disabled}
        onClick={() => {
          onSelectedChange(selected !== true);
        }}
        className={cn(
          base,
          "h-10 cursor-pointer px-4 transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          selected === true
            ? "border-accent bg-accent text-on-accent"
            : "border-border-control bg-transparent text-fg hover:bg-surface",
          className,
        )}
      >
        {content}
      </button>
    );
  }

  if (onRemove) {
    return (
      <span
        className={cn(
          base,
          "h-10 border-accent-border bg-accent-subtle ps-4 pe-1 text-on-accent-subtle",
          className,
        )}
      >
        {content}
        <button
          type="button"
          aria-label={m.ui_remove({ label: children })}
          disabled={disabled}
          onClick={onRemove}
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full hover:bg-accent-4 disabled:cursor-not-allowed"
        >
          <X aria-hidden />
        </button>
      </span>
    );
  }

  return (
    <span className={cn(base, "h-8 border-border px-3 text-fg-muted", className)}>{content}</span>
  );
}
