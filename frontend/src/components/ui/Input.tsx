/**
 * # Input
 *
 * A single-line text input, 48px tall for comfortable typing on a phone.
 * Put it inside a {@link Field} for its label, hint and error. It picks up
 * the wiring automatically.
 *
 * Choose `type` and `inputMode` for the content, so phones show the right
 * keyboard (`type="email"`, `inputMode="decimal"` for prices, and so on).
 */
import type { ComponentProps } from "react";

import { cn } from "~/lib/cn";

import { controlStyles, useFieldControl } from "./Field";

export type InputProps = ComponentProps<"input">;

export function Input({ className, type = "text", ...props }: InputProps) {
  const field = useFieldControl();
  return (
    <input type={type} className={cn(controlStyles, "h-12", className)} {...field} {...props} />
  );
}
