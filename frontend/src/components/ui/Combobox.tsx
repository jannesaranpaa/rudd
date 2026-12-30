/**
 * # Combobox
 *
 * Type to find, then pick one: a brand while adding a product, a product to
 * put in a look, an ingredient to filter by. For a short fixed list, use
 * Select.
 *
 * Radix has no combobox, so this implements the WAI-ARIA "editable
 * combobox with list autocomplete" pattern directly
 * (https://www.w3.org/WAI/ARIA/apg/patterns/combobox/), with Radix Popover
 * only for positioning the list:
 *
 * - The input keeps focus the whole time. `aria-activedescendant` tells
 *   screen readers which option the arrow keys are on.
 * - ↓/↑ open the list and move through it, Enter picks the highlighted
 *   option, and Escape closes the list (a second Escape clears the text).
 * - Tapping an option picks it without the input losing focus, so the
 *   keyboard stays up on phones.
 * - No matches shows a message instead of an empty box (`emptyMessage`,
 *   default "No matches").
 *
 * Filtering is local by default: case-insensitive "contains", in the
 * current language's case rules. For server search (e.g. the catalog),
 * control `inputValue` + `onInputChange`, pass the results as `options` and
 * set `filter={false}` and `loading` while fetching.
 *
 * ```tsx
 * <Field label={m.product_brand()}>
 *   <Combobox options={brands} value={brandId} onValueChange={setBrandId} />
 * </Field>
 * ```
 */
import { Check } from "lucide-react";
import { Popover } from "radix-ui";
import { type KeyboardEvent, type ReactNode, useId, useMemo, useRef, useState } from "react";

import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";
import { getLocale } from "~/paraglide/runtime";

import { controlStyles, useFieldControl } from "./Field";
import { Spinner } from "./Spinner";

export interface ComboboxOption {
  value: string;
  /** Translated or user-generated text shown and matched against. */
  label: string;
  /** Optional second line, e.g. the brand under a product name. */
  description?: string;
}

export interface ComboboxProps {
  options: readonly ComboboxOption[];
  /** The picked option's value, or `null` for none. */
  value?: string | null;
  onValueChange?: (value: string | null) => void;
  /** The typed text, when controlled (server-side search). */
  inputValue?: string;
  onInputChange?: (text: string) => void;
  /** Filter `options` locally by the typed text. Set false when the server filters. */
  filter?: boolean;
  /** Show a spinner in the list while results load. */
  loading?: boolean;
  /** Shown when nothing matches. Defaults to "No matches". */
  emptyMessage?: ReactNode;
  placeholder?: string;
  disabled?: boolean;
  /** Accessible name when not inside a Field. */
  "aria-label"?: string;
  className?: string;
}

export function Combobox({
  options,
  value = null,
  onValueChange,
  inputValue,
  onInputChange,
  filter = true,
  loading = false,
  emptyMessage,
  placeholder,
  disabled,
  "aria-label": ariaLabel,
  className,
}: ComboboxProps) {
  const field = useFieldControl();
  const listboxId = useId();
  const optionId = (index: number) => `${listboxId}-option-${String(index)}`;
  const wrapperRef = useRef<HTMLDivElement>(null);

  const selected = options.find((option) => option.value === value) ?? null;
  const [ownText, setOwnText] = useState(selected?.label ?? "");
  const text = inputValue ?? ownText;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const visible = useMemo(() => {
    if (!filter || text.trim() === "" || text === selected?.label) return options;
    const locale = getLocale();
    const needle = text.trim().toLocaleLowerCase(locale);
    return options.filter((option) => option.label.toLocaleLowerCase(locale).includes(needle));
  }, [filter, options, selected?.label, text]);

  const setText = (next: string) => {
    if (inputValue === undefined) setOwnText(next);
    onInputChange?.(next);
  };

  const pick = (option: ComboboxOption) => {
    setText(option.label);
    onValueChange?.(option.value);
    setOpen(false);
    setActive(-1);
  };

  const openList = (highlight: number) => {
    setOpen(true);
    setActive(visible.length === 0 ? -1 : Math.min(Math.max(highlight, 0), visible.length - 1));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) openList(0);
        else setActive((i) => (visible.length === 0 ? -1 : (i + 1) % visible.length));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (!open) openList(visible.length - 1);
        else
          setActive((i) => (visible.length === 0 ? -1 : (i - 1 + visible.length) % visible.length));
        break;
      case "Enter": {
        const option = open ? visible[active] : undefined;
        if (option) {
          event.preventDefault();
          pick(option);
        }
        break;
      }
      case "Escape":
        if (open) {
          event.preventDefault();
          setOpen(false);
        } else if (text !== "") {
          event.preventDefault();
          setText("");
          onValueChange?.(null);
        }
        break;
    }
  };

  const expanded = open && !disabled;
  const activeOption = expanded && active >= 0 ? optionId(active) : undefined;

  return (
    <Popover.Root open={expanded} onOpenChange={setOpen}>
      <Popover.Anchor asChild>
        <div ref={wrapperRef} className={cn("relative", className)}>
          <input
            {...field}
            type="text"
            role="combobox"
            aria-label={ariaLabel}
            aria-expanded={expanded}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOption}
            autoComplete="off"
            value={text}
            placeholder={placeholder}
            disabled={disabled}
            onChange={(event) => {
              setText(event.target.value);
              if (selected && event.target.value !== selected.label) onValueChange?.(null);
              openList(0);
            }}
            onKeyDown={onKeyDown}
            onClick={() => {
              if (!open) openList(0);
            }}
            className={cn(controlStyles, "h-12 pe-12")}
          />
          {loading && (
            <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-fg-muted">
              <Spinner decorative />
            </span>
          )}
        </div>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          // Radix makes popover content a dialog. Here it's only the box
          // around the listbox (the combobox's real popup), so it gets no
          // role of its own. A nameless dialog would confuse screen readers.
          role="presentation"
          // Focus stays in the input: the list is navigated with aria-activedescendant.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
          }}
          onInteractOutside={(event) => {
            // Clicking the input itself shouldn't count as "outside".
            if (wrapperRef.current?.contains(event.target as Node)) event.preventDefault();
          }}
          className={cn(
            "z-50 max-h-72 w-(--radix-popover-trigger-width) overflow-y-auto",
            "rounded-lg border border-border bg-bg p-1 shadow-overlay",
          )}
        >
          <div
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            aria-busy={loading || undefined}
          >
            {visible.map((option, index) => (
              // Keys are handled on the input (aria-activedescendant). Options
              // are never focused, so they need no key handlers of their own.
              // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events
              <div
                key={option.value}
                id={optionId(index)}
                role="option"
                aria-selected={option.value === value}
                tabIndex={-1}
                onMouseDown={(event) => {
                  // Keep focus (and the phone keyboard) on the input.
                  event.preventDefault();
                }}
                onClick={() => {
                  pick(option);
                }}
                onMouseMove={() => {
                  setActive(index);
                }}
                className={cn(
                  "flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-md px-4 py-2",
                  index === active && "bg-surface",
                )}
              >
                <span className="flex flex-col">
                  <span
                    className={cn("text-base text-fg", option.value === value && "font-semibold")}
                  >
                    {option.label}
                  </span>
                  {option.description !== undefined && (
                    <span className="text-sm text-fg-muted">{option.description}</span>
                  )}
                </span>
                {option.value === value && (
                  <Check aria-hidden className="size-5 shrink-0 text-accent-fg" />
                )}
              </div>
            ))}
          </div>
          {visible.length === 0 && !loading && (
            <p className="px-4 py-3 text-fg-muted">{emptyMessage ?? m.ui_no_results()}</p>
          )}
          {visible.length === 0 && loading && (
            <div className="flex justify-center p-3 text-fg-muted">
              <Spinner />
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
