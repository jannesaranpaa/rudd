/**
 * # Field
 *
 * Wraps one form control with its label, an optional hint and an error
 * message, and wires them together for assistive technology:
 *
 * - The label is connected to the control (`htmlFor`/`id`), so tapping it
 *   focuses the control and screen readers announce it.
 * - The hint and error are connected through `aria-describedby`, so they
 *   are read after the label.
 * - With an `error`, the control gets `aria-invalid` and a danger border,
 *   and the message shows with an icon. **Never color alone.**
 * - `required` marks the label with an asterisk. The control itself carries
 *   `required`, which is what screen readers announce.
 *
 * Controls (`Input`, `TextArea`, `Select`) pick all of this up from the
 * surrounding Field through {@link useFieldControl}, with nothing to wire
 * by hand:
 *
 * ```tsx
 * <Field label={m.product_name()} hint={m.product_name_hint()} error={nameError} required>
 *   <Input value={name} onChange={…} />
 * </Field>
 * ```
 */
import { CircleAlert } from "lucide-react";
import { Label } from "radix-ui";
import { createContext, type ReactNode, use, useId } from "react";

import { cn } from "~/lib/cn";

interface FieldContextValue {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
  required: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

export interface FieldProps {
  /** Translated label text. Always visible: placeholders are not labels. */
  label: ReactNode;
  /** Optional help text under the label. */
  hint?: ReactNode;
  /** Error message. When set, the field is invalid. */
  error?: ReactNode;
  required?: boolean;
  /** The control: Input, TextArea or Select. */
  children: ReactNode;
  className?: string;
}

export function Field({ label, hint, error, required = false, children, className }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const hasHint = hint !== undefined && hint !== null && hint !== false;
  const invalid = error !== undefined && error !== null && error !== false;
  const describedBy = [hasHint ? hintId : null, invalid ? errorId : null].filter(Boolean).join(" ");

  return (
    <FieldContext value={{ id, describedBy: describedBy || undefined, invalid, required }}>
      <div className={cn("flex flex-col gap-2", className)}>
        <Label.Root htmlFor={id} className="text-base font-semibold text-fg">
          {label}
          {required && (
            <span aria-hidden className="ms-1 text-danger">
              *
            </span>
          )}
        </Label.Root>
        {hasHint && (
          <p id={hintId} className="text-sm text-fg-muted">
            {hint}
          </p>
        )}
        {children}
        {invalid && (
          <p id={errorId} className="flex items-start gap-2 text-sm text-danger">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}
      </div>
    </FieldContext>
  );
}

/**
 * The accessibility attributes for a control inside a {@link Field}. A
 * control outside any Field gets nothing, so it then needs its own
 * `aria-label`.
 */
export function useFieldControl(): {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  required?: boolean;
} {
  const field = use(FieldContext);
  if (!field) return {};
  return {
    id: field.id,
    ...(field.describedBy && { "aria-describedby": field.describedBy }),
    ...(field.invalid && { "aria-invalid": true as const }),
    ...(field.required && { required: true }),
  };
}

/** Shared look of text-like controls: Input, TextArea, the Select trigger. */
export const controlStyles = cn(
  "w-full rounded-md border border-border-control bg-bg px-4 text-base text-fg",
  "placeholder:text-fg-muted",
  "transition-colors hover:border-fg-muted",
  "aria-invalid:border-danger aria-invalid:hover:border-danger",
  "disabled:cursor-not-allowed disabled:opacity-50",
);
