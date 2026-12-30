/**
 * # Rating
 *
 * Stars from 0.5 to 5 in half steps (plan: "1–5 stars, half stars
 * allowed"), used for reviews and for your private "how do I like it".
 *
 * **Display** (no `onValueChange`): read-only stars, announced as one image,
 * "4.5 out of 5 stars", with the number formatted for the language (4,5 in
 * Finnish). `null` reads "Not rated".
 *
 * **Input** (`onValueChange`): an accessible slider (`role="slider"`):
 *
 * - ←/↓ and →/↑ step by half a star, Home is ½ and End is 5.
 * - The digit keys 1–5 jump straight to that many stars.
 * - Tapping the left half of a star gives x.5, the right half gives x.
 *   Input stars are 48px, so each half is a 24px target, which meets
 *   WCAG's minimum target size.
 * - `aria-valuetext` reads the value as words, not just a number.
 *
 * The API speaks in stars (4.5). The backend stores half-stars as 1–10, so
 * convert at the API boundary.
 */
import { Star } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, useState } from "react";

import { cn } from "~/lib/cn";
import { formatNumber } from "~/lib/i18n/format";
import { m } from "~/paraglide/messages";

const STARS = [1, 2, 3, 4, 5] as const;
const MIN = 0.5;
const MAX = 5;

export interface RatingProps {
  /** Stars, 0.5–5 in half steps, or null for "not rated". */
  value: number | null;
  /** Makes the rating editable. */
  onValueChange?: (value: number) => void;
  /** Accessible name when editable, e.g. "Your rating". Required for input. */
  label?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
}

/** "4.5 out of 5 stars", or "Not rated". */
export function ratingText(value: number | null): string {
  if (value === null) return m.rating_none();
  return m.rating_value({ value: formatNumber(value, { maximumFractionDigits: 1 }) });
}

/** Clamps to 0.5–5 and rounds to the nearest half star. */
function clampToHalf(value: number): number {
  return Math.min(MAX, Math.max(MIN, Math.round(value * 2) / 2));
}

/** One star, filled fully, by half, or not at all. */
function StarGlyph({ fill, className }: { fill: 0 | 0.5 | 1; className: string }) {
  return (
    <span className={cn("relative inline-block", className)}>
      {/* gray-9 keeps empty stars at ≥ 3:1 against the background: they
          carry meaning (how many stars are missing), so WCAG 1.4.11 applies. */}
      <Star aria-hidden className="absolute inset-0 size-full text-gray-9" strokeWidth={1.5} />
      {fill > 0 && (
        <span
          className="absolute inset-y-0 start-0 overflow-hidden"
          style={{ width: fill === 1 ? "100%" : "50%" }}
        >
          <Star
            aria-hidden
            className={cn("size-full fill-accent-9 text-accent-9", className)}
            strokeWidth={1.5}
          />
        </span>
      )}
    </span>
  );
}

function fillFor(star: number, value: number | null): 0 | 0.5 | 1 {
  if (value === null || value <= star - 1) return 0;
  return value >= star ? 1 : 0.5;
}

export function Rating({
  value,
  onValueChange,
  label,
  size,
  disabled = false,
  className,
}: RatingProps) {
  const editable = onValueChange !== undefined;
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value;
  const starSize = (size ?? (editable ? "md" : "sm")) === "md" ? "size-12" : "size-5";

  if (!editable) {
    return (
      <span role="img" aria-label={ratingText(value)} className={cn("inline-flex", className)}>
        {STARS.map((star) => (
          <StarGlyph key={star} fill={fillFor(star, value)} className={starSize} />
        ))}
      </span>
    );
  }

  const set = (next: number) => {
    const clamped = clampToHalf(next);
    if (!disabled && clamped !== value) onValueChange(clamped);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = value ?? 0;
    const keys: Record<string, number> = {
      ArrowRight: current + 0.5,
      ArrowUp: current + 0.5,
      ArrowLeft: current - 0.5,
      ArrowDown: current - 0.5,
      Home: MIN,
      End: MAX,
    };
    const digit = /^[1-5]$/.test(event.key) ? Number(event.key) : undefined;
    const next = keys[event.key] ?? digit;
    if (next !== undefined) {
      event.preventDefault();
      set(next);
    }
  };

  /** The value under the pointer: the left half of a star is x.5. */
  const valueAt = (event: MouseEvent<HTMLElement>, star: number) => {
    const box = event.currentTarget.getBoundingClientRect();
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const fraction = (event.clientX - box.left) / box.width;
    const firstHalf = rtl ? fraction > 0.5 : fraction < 0.5;
    return firstHalf ? star - 0.5 : star;
  };

  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      aria-valuenow={value ?? undefined}
      aria-valuetext={ratingText(value)}
      aria-disabled={disabled || undefined}
      onKeyDown={onKeyDown}
      onPointerLeave={() => {
        setHover(null);
      }}
      className={cn(
        "inline-flex w-fit rounded-md",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className,
      )}
    >
      {STARS.map((star) => (
        <span
          key={star}
          aria-hidden
          onPointerMove={(event) => {
            if (!disabled) setHover(valueAt(event, star));
          }}
          onClick={(event) => {
            set(valueAt(event, star));
          }}
        >
          <StarGlyph fill={fillFor(star, shown)} className={starSize} />
        </span>
      ))}
    </div>
  );
}
