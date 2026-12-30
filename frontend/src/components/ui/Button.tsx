/**
 * # Button
 *
 * The one button component. Every screen has a single clear primary
 * action (plan.md style guide), so `primary` is for that action only.
 * Everything else is `secondary` or `ghost`.
 *
 * | Variant     | Use for |
 * |-------------|---------|
 * | `primary`   | The screen's main action: "Add to cabinet", "Save" |
 * | `secondary` | Other actions next to it: "Cancel", "Add photo" |
 * | `ghost`     | Low-emphasis actions in lists and toolbars |
 * | `danger`    | Destructive actions, usually in a confirm dialog: "Delete" |
 *
 * - **Shape**: pill-shaped with a 1px border: soft, playful, never sharp.
 * - **Size**: `md` is 48px tall, a comfortable touch target. `sm` (40px) is
 *   for dense rows. Both exceed WCAG's 24px minimum target size.
 * - **Loading**: shows a spinner and sets `aria-busy`, and the button is
 *   disabled meanwhile, so a double tap can't submit twice. The label stays,
 *   so the button doesn't change width.
 * - **Links**: `asChild` renders the child element (e.g. a router `<Link>`)
 *   with button styling, so navigation stays a real link.
 *
 * ```tsx
 * <Button onClick={save} loading={saving}>{m.unit_save()}</Button>
 * <Button asChild variant="secondary"><Link to="/cabinet">{m.nav_cabinet()}</Link></Button>
 * ```
 */
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/cn";

import { Spinner } from "./Spinner";

export const buttonStyles = cva(
  [
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border",
    "font-semibold whitespace-nowrap transition-colors select-none",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "[&_svg]:size-5 [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary:
          "border-accent bg-accent text-on-accent hover:border-accent-hover hover:bg-accent-hover",
        secondary: "border-border-control bg-transparent text-fg hover:bg-surface",
        ghost: "border-transparent bg-transparent text-fg hover:bg-surface",
        danger: "border-danger-solid bg-danger-solid text-on-danger hover:opacity-90",
      },
      size: {
        md: "h-12 px-6 text-base",
        sm: "h-10 px-4 text-sm",
      },
      block: { true: "w-full" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends ComponentProps<"button">, VariantProps<typeof buttonStyles> {
  /** Render the child (e.g. a `<Link>`) with button styling instead of a `<button>`. */
  asChild?: boolean;
  /** Shows a spinner and disables the button until the action finishes. */
  loading?: boolean;
  /** An icon before the label. Icons are decorative: the label names the action. */
  icon?: ReactNode;
}

export function Button({
  className,
  variant,
  size,
  block,
  asChild = false,
  loading = false,
  disabled,
  icon,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  const classes = cn(buttonStyles({ variant, size, block }), className);
  if (asChild) {
    return (
      <Slot.Root className={classes} {...props}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button
      type={type}
      className={classes}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner decorative /> : icon}
      {children}
    </button>
  );
}
