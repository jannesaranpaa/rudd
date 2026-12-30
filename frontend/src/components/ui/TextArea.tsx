/**
 * # TextArea
 *
 * Multi-line text: descriptions, notes, comments, pasted INCI lists. It
 * grows with its content (`field-sizing: content`) between `minRows` and a
 * maximum height, then scrolls. Use it inside a {@link Field}.
 */
import type { ComponentProps } from "react";

import { cn } from "~/lib/cn";

import { controlStyles, useFieldControl } from "./Field";

export interface TextAreaProps extends ComponentProps<"textarea"> {
  /** Visible lines when empty. */
  minRows?: number;
}

export function TextArea({ className, minRows = 3, ...props }: TextAreaProps) {
  const field = useFieldControl();
  return (
    <textarea
      rows={minRows}
      className={cn(controlStyles, "field-sizing-content max-h-80 py-3 leading-relaxed", className)}
      {...field}
      {...props}
    />
  );
}
