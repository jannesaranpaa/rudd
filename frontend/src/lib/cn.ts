/**
 * `cn(...)`: joins class names and resolves Tailwind conflicts, so a
 * component's defaults can be overridden from outside
 * (`<Button className="w-full">`) without both classes fighting.
 *
 * tailwind-merge has to know Rudd's custom token names. Otherwise it can't
 * tell that `text-sm` (a size) and `text-fg` (a color) don't conflict, and
 * it would drop one of them.
 */
import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  override: {
    theme: {
      text: ["sm", "base", "lg", "xl", "2xl", "3xl"],
      radius: ["sm", "md", "lg", "xl", "full"],
      font: ["sans", "display"],
      shadow: ["overlay"],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
