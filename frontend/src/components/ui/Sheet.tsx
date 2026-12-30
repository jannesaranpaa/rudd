/**
 * # Sheet
 *
 * A panel that slides up from the bottom: the mobile-first home for
 * pickers, quick forms and details, like "Add a unit", "Filter the
 * cabinet" or "Pick a shade". It covers part of the screen, so the page
 * underneath keeps the user oriented. That's the "minimal layers" idea
 * from the plan.
 *
 * Behavior is a Radix Dialog's: it traps focus, closes on Escape and on
 * tapping outside, and returns focus. `title` is required, for screen
 * readers and so every sheet says what it's for. The body scrolls when tall,
 * and the sheet stops at 90% of the screen height. On wide screens it's
 * centered and capped in width.
 */
import { X } from "lucide-react";
import { Dialog as RadixDialog } from "radix-ui";
import type { ReactNode } from "react";

import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

import { IconButton } from "./IconButton";

export interface SheetProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Optional element that opens the sheet. */
  trigger?: ReactNode;
  /** Translated title. Announced when the sheet opens. */
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Sticky actions at the bottom, e.g. the sheet's primary Button. */
  actions?: ReactNode;
  className?: string;
}

export function Sheet({
  trigger,
  title,
  description,
  children,
  actions,
  className,
  ...rootProps
}: SheetProps) {
  return (
    <RadixDialog.Root {...rootProps}>
      {trigger !== undefined && <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>}
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-gray-12/40" />
        <RadixDialog.Content
          {...(description === undefined && { "aria-describedby": undefined })}
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] w-full max-w-2xl animate-sheet-up flex-col",
            "rounded-t-xl border border-b-0 border-border bg-bg shadow-overlay",
            "pb-[env(safe-area-inset-bottom)]",
            className,
          )}
        >
          {/* A visual grab handle. Decorative: Escape and the close button do the work. */}
          <div aria-hidden className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-gray-6" />
          <div className="flex items-start justify-between gap-4 px-6 pt-3">
            <div className="flex flex-col gap-1">
              <RadixDialog.Title className="font-display text-xl">{title}</RadixDialog.Title>
              {description !== undefined && (
                <RadixDialog.Description className="text-fg-muted">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close asChild>
              <IconButton label={m.ui_close()} icon={<X />} size="sm" className="-me-2" />
            </RadixDialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-4">{children}</div>
          {actions !== undefined && (
            <div className="flex flex-wrap justify-end gap-3 border-t border-border px-6 py-4">
              {actions}
            </div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
