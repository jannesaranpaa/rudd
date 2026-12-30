/**
 * # Checkbox
 *
 * A checkbox with its label (and optional description) built in, so the
 * whole row is tappable. It uses Radix Checkbox, which gives the right
 * role, keyboard support (Space) and `checked` state for screen readers,
 * and supports `indeterminate` for "some selected".
 *
 * The box is 24px, and the clickable area includes the label text. The
 * border uses `border-control` (≥ 3:1), so the box is visible before it's
 * checked.
 *
 * ```tsx
 * <Checkbox label={m.filter_expiring()} checked={on} onCheckedChange={setOn} />
 * ```
 */
import { Check, Minus } from "lucide-react";
import { Checkbox as RadixCheckbox } from "radix-ui";
import { type ComponentProps, type ReactNode, useId } from "react";

import { cn } from "~/lib/cn";

export interface CheckboxProps extends Omit<ComponentProps<typeof RadixCheckbox.Root>, "children"> {
  /** Translated label, always visible. */
  label: ReactNode;
  /** Optional second line explaining the option. */
  description?: ReactNode;
}

export function Checkbox({ label, description, className, id, ...props }: CheckboxProps) {
  const autoId = useId();
  const checkboxId = id ?? autoId;
  const descriptionId = `${checkboxId}-description`;
  const hasDescription = description !== undefined && description !== null;
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <RadixCheckbox.Root
        id={checkboxId}
        aria-describedby={hasDescription ? descriptionId : undefined}
        className={cn(
          "peer mt-0.5 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm",
          "border border-border-control bg-bg text-on-accent transition-colors",
          "data-[state=checked]:border-accent data-[state=checked]:bg-accent",
          "data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
        {...props}
      >
        <RadixCheckbox.Indicator>
          {props.checked === "indeterminate" ? (
            <Minus aria-hidden className="size-4" strokeWidth={3} />
          ) : (
            <Check aria-hidden className="size-4" strokeWidth={3} />
          )}
        </RadixCheckbox.Indicator>
      </RadixCheckbox.Root>
      <div className="flex flex-col gap-0.5">
        <label
          htmlFor={checkboxId}
          className="cursor-pointer text-base text-fg peer-disabled:cursor-not-allowed peer-disabled:opacity-50"
        >
          {label}
        </label>
        {hasDescription && (
          <p id={descriptionId} className="text-sm text-fg-muted">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}
