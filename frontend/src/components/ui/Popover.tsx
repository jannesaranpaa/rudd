/**
 * # Popover
 *
 * Small, non-blocking content anchored to the element that opened it: a
 * product's quick details, a "why is this running low?" explanation, a
 * compact menu of options. For anything that needs focus and a decision,
 * use a Dialog or Sheet instead.
 *
 * It's Radix Popover underneath: it positions itself and flips to stay on
 * screen, closes on Escape and on outside clicks, and returns focus to the
 * trigger. The trigger is passed in and keeps its own semantics (usually a
 * Button or IconButton).
 *
 * ```tsx
 * <Popover trigger={<IconButton label={m.unit_more()} icon={<Ellipsis />} />}>
 *   …
 * </Popover>
 * ```
 */
import { Popover as RadixPopover } from "radix-ui";
import type { ReactNode } from "react";

import { cn } from "~/lib/cn";

export interface PopoverProps {
  /** The element that opens the popover. */
  trigger: ReactNode;
  children: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Preferred side. It flips automatically when there's no room. */
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  /** Accessible name for the popover's content, when it has no heading. */
  "aria-label"?: string;
  className?: string;
}

export function Popover({
  trigger,
  children,
  side = "bottom",
  align = "center",
  "aria-label": ariaLabel,
  className,
  ...rootProps
}: PopoverProps) {
  return (
    <RadixPopover.Root {...rootProps}>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          aria-label={ariaLabel}
          className={cn(
            "z-50 max-w-[min(22rem,calc(100vw-1.5rem))] animate-pop-in",
            "rounded-lg border border-border bg-bg p-4 shadow-overlay",
            className,
          )}
        >
          {children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
