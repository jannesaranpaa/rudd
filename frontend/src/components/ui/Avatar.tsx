/**
 * # Avatar
 *
 * A user's photo, falling back to their initials while it loads or when
 * there's no photo. Used on profiles, friend lists, comments and reviews.
 *
 * It's Radix Avatar underneath, so the image only replaces the initials
 * once it has actually loaded: no broken-image icon and no flash.
 * `name` is required. It's the image's alt text and the source of the
 * initials. Avatars next to the person's name, which is the usual case,
 * should pass `decorative`, so screen readers don't read the name twice.
 */
import { Avatar as RadixAvatar } from "radix-ui";

import { cn } from "~/lib/cn";

const SIZES = { sm: "size-8 text-sm", md: "size-12 text-base", lg: "size-20 text-xl" } as const;

export interface AvatarProps {
  /** The person's display name: the alt text and the initials. */
  name: string;
  /** Photo URL. Initials show until it loads, or if it fails. */
  src?: string;
  size?: keyof typeof SIZES;
  /** Hide from screen readers, when the name is shown right next to it. */
  decorative?: boolean;
  className?: string;
}

/** "Mari Ahonen" → "MA". "maria" → "M". Takes the first and last word. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : "";
  return (first + last).toLocaleUpperCase();
}

export function Avatar({ name, src, size = "md", decorative = false, className }: AvatarProps) {
  return (
    <RadixAvatar.Root
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": name })}
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full",
        "border border-border bg-accent-subtle font-semibold text-on-accent-subtle select-none",
        SIZES[size],
        className,
      )}
    >
      {src !== undefined && (
        <RadixAvatar.Image src={src} alt="" className="size-full object-cover" />
      )}
      <RadixAvatar.Fallback>{initials(name)}</RadixAvatar.Fallback>
    </RadixAvatar.Root>
  );
}
