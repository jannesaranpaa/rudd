/**
 * # Select
 *
 * Choose one option from a short, fixed list: a currency, a category, a
 * visibility level. For long or searchable lists, use a Combobox (part 2).
 *
 * It's built on Radix Select, so it gets a real listbox with keyboard
 * navigation, type-ahead and screen reader announcements. The trigger looks
 * like an Input and picks up label, hint and error from a surrounding
 * {@link Field}. The list opens in a layer above the page and stays within
 * the viewport on small screens.
 *
 * ```tsx
 * <Field label={m.settings_currency()}>
 *   <Select value={currency} onValueChange={setCurrency} options={currencies} />
 * </Field>
 * ```
 */
import { Check, ChevronDown } from "lucide-react";
import { Select as RadixSelect } from "radix-ui";

import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

import { controlStyles, useFieldControl } from "./Field";

export interface SelectOption {
  value: string;
  /** Translated text shown for the option. */
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  options: readonly SelectOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Shown when nothing is chosen. Defaults to "Choose…". */
  placeholder?: string;
  disabled?: boolean;
  name?: string;
  /** Accessible name when the Select isn't inside a Field. */
  "aria-label"?: string;
  className?: string;
}

export function Select({
  options,
  placeholder,
  className,
  "aria-label": ariaLabel,
  ...props
}: SelectProps) {
  const field = useFieldControl();
  return (
    <RadixSelect.Root {...props} {...(field.required && { required: true })}>
      <RadixSelect.Trigger
        id={field.id}
        aria-label={ariaLabel}
        aria-describedby={field["aria-describedby"]}
        aria-invalid={field["aria-invalid"]}
        className={cn(
          controlStyles,
          "flex h-12 cursor-pointer items-center justify-between gap-2 text-start",
          "data-placeholder:text-fg-muted",
          className,
        )}
      >
        <RadixSelect.Value placeholder={placeholder ?? m.ui_select_placeholder()} />
        <RadixSelect.Icon>
          <ChevronDown aria-hidden className="size-5 text-fg-muted" />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          sideOffset={6}
          className={cn(
            "z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width)",
            "overflow-hidden rounded-lg border border-border bg-bg shadow-overlay",
          )}
        >
          <RadixSelect.Viewport className="p-1">
            {options.map((option) => (
              <RadixSelect.Item
                key={option.value}
                value={option.value}
                {...(option.disabled !== undefined && { disabled: option.disabled })}
                className={cn(
                  "flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-md px-4 text-base text-fg outline-none",
                  "data-highlighted:bg-surface data-[state=checked]:font-semibold",
                  "data-disabled:cursor-not-allowed data-disabled:opacity-50",
                )}
              >
                <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                <RadixSelect.ItemIndicator>
                  <Check aria-hidden className="size-5 text-accent-fg" />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
