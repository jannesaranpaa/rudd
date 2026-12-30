/**
 * # Dialog
 *
 * A focused task or question on top of the page: "Delete this unit?", "Keep
 * your edit or theirs?". Use it sparingly. Rudd prefers inline editing to
 * stacked modals (plan.md: never lost behind layers).
 *
 * It's Radix Dialog underneath, so focus moves into the dialog, Tab stays
 * inside, Escape closes it, focus returns to the trigger, and the page
 * behind is hidden from screen readers. A `title` is **required**, because
 * it's what the dialog is announced as.
 *
 * ```tsx
 * <Dialog
 *   open={open}
 *   onOpenChange={setOpen}
 *   title={m.unit_delete_title()}
 *   description={m.unit_delete_body()}
 *   actions={<>
 *     <Button variant="secondary" onClick={() => setOpen(false)}>{m.ui_cancel()}</Button>
 *     <Button variant="danger" onClick={remove}>{m.ui_delete()}</Button>
 *   </>}
 * />
 * ```
 *
 * For mobile-first pickers and forms that slide up from the bottom, use
 * {@link Sheet} instead.
 */
import { X } from "lucide-react";
import { Dialog as RadixDialog } from "radix-ui";
import type { ReactNode } from "react";

import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

import { IconButton } from "./IconButton";

export interface DialogProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Optional element that opens the dialog, e.g. a Button. */
  trigger?: ReactNode;
  /** Translated title. Announced when the dialog opens. */
  title: ReactNode;
  /** Optional explanation under the title, also announced. */
  description?: ReactNode;
  /** The dialog body. */
  children?: ReactNode;
  /** Buttons at the bottom. Put the primary action last. */
  actions?: ReactNode;
  className?: string;
}

export function Dialog({
  trigger,
  title,
  description,
  children,
  actions,
  className,
  ...rootProps
}: DialogProps) {
  return (
    <RadixDialog.Root {...rootProps}>
      {trigger !== undefined && <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>}
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-gray-12/40" />
        <RadixDialog.Content
          {...(description === undefined && { "aria-describedby": undefined })}
          className={cn(
            "fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-md",
            "-translate-x-1/2 -translate-y-1/2 animate-pop-in flex-col gap-4 overflow-y-auto",
            "rounded-xl border border-border bg-bg p-6 shadow-overlay",
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-2">
              <RadixDialog.Title className="font-display text-xl">{title}</RadixDialog.Title>
              {description !== undefined && (
                <RadixDialog.Description className="text-fg-muted">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close asChild>
              <IconButton label={m.ui_close()} icon={<X />} size="sm" className="-me-2 -mt-2" />
            </RadixDialog.Close>
          </div>
          {children}
          {actions !== undefined && (
            <div className="mt-2 flex flex-wrap justify-end gap-3">{actions}</div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
