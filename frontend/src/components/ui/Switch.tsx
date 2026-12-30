/**
 * # Switch
 *
 * An on/off setting that takes effect immediately, like "Show expiry
 * reminders" or "Public profile". Use a Checkbox for choices that are
 * submitted later with a form.
 *
 * It uses Radix Switch (`role="switch"`, toggled with Space and Enter).
 * The label sits on the left and the switch on the right, matching phone
 * settings screens. The whole row is the click target.
 */
import { Switch as RadixSwitch } from "radix-ui";
import { type ComponentProps, type ReactNode, useId } from "react";

import { cn } from "~/lib/cn";

export interface SwitchProps extends Omit<ComponentProps<typeof RadixSwitch.Root>, "children"> {
  /** Translated label, always visible. */
  label: ReactNode;
  /** Optional second line explaining the setting. */
  description?: ReactNode;
}

export function Switch({ label, description, className, id, ...props }: SwitchProps) {
  const autoId = useId();
  const switchId = id ?? autoId;
  const descriptionId = `${switchId}-description`;
  const hasDescription = description !== undefined && description !== null;
  return (
    <div className={cn("flex items-center justify-between gap-4", className)}>
      <div className="flex flex-col gap-0.5">
        <label htmlFor={switchId} className="cursor-pointer text-base text-fg">
          {label}
        </label>
        {hasDescription && (
          <p id={descriptionId} className="text-sm text-fg-muted">
            {description}
          </p>
        )}
      </div>
      <RadixSwitch.Root
        id={switchId}
        aria-describedby={hasDescription ? descriptionId : undefined}
        className={cn(
          "relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
          "border-border-control bg-gray-4",
          "data-[state=checked]:border-accent data-[state=checked]:bg-accent",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
        {...props}
      >
        <RadixSwitch.Thumb
          className={cn(
            "block size-6 rounded-full border border-border-control bg-bg transition-transform",
            "translate-x-0.5 data-[state=checked]:translate-x-[1.625rem] data-[state=checked]:border-transparent",
          )}
        />
      </RadixSwitch.Root>
    </div>
  );
}
