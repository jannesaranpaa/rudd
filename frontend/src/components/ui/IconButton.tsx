/**
 * # IconButton
 *
 * A round button showing only an icon: close, more, edit, the scan
 * shortcut. Because there's no visible text, **`label` is required**. It
 * becomes the accessible name and the hover tooltip, so screen reader and
 * mouse users both learn what it does. Pass a translated message.
 *
 * It's square, 48px (`md`) or 40px (`sm`): a full touch target even though
 * the icon is small.
 *
 * ```tsx
 * <IconButton label={m.dialog_close()} icon={<X />} onClick={close} />
 * ```
 */
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/cn";

const iconButtonStyles = cva(
  [
    "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "[&_svg]:size-5",
  ],
  {
    variants: {
      variant: {
        primary: "border-accent bg-accent text-on-accent hover:bg-accent-hover",
        secondary: "border-border-control bg-transparent text-fg hover:bg-surface",
        ghost: "border-transparent bg-transparent text-fg hover:bg-surface",
      },
      size: { md: "size-12", sm: "size-10" },
    },
    defaultVariants: { variant: "ghost", size: "md" },
  },
);

export interface IconButtonProps
  extends
    Omit<ComponentProps<"button">, "children" | "aria-label" | "title">,
    VariantProps<typeof iconButtonStyles> {
  /** What the button does: the accessible name and tooltip. Required. */
  label: string;
  /** The icon. It's hidden from assistive technology, since `label` names the action. */
  icon: ReactNode;
}

export function IconButton({
  label,
  icon,
  variant,
  size,
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(iconButtonStyles({ variant, size }), className)}
      {...props}
    >
      <span aria-hidden className="contents">
        {icon}
      </span>
    </button>
  );
}
