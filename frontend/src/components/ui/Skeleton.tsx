/**
 * # Skeleton
 *
 * Gray placeholder shapes shown where content is about to appear, so the
 * layout doesn't jump when it arrives. Rudd shows cached data instantly
 * (local-first), so skeletons are for the rare first load and for server
 * results like catalog search.
 *
 * Skeletons are `aria-hidden`. The region being loaded should say it's busy
 * instead (`aria-busy="true"`), so screen readers hear one "busy" state
 * rather than a list of empty boxes. The shimmer stops under reduced
 * motion.
 *
 * ```tsx
 * <ul aria-busy={loading}>{loading ? <SkeletonRow /> : rows}</ul>
 * ```
 */
import { cn } from "~/lib/cn";

export interface SkeletonProps {
  /** Size and shape via utilities, e.g. `h-6 w-40` or `size-12 rounded-full`. */
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-gray-4", className)} />;
}

/** A placeholder shaped like a {@link ListRow}: thumbnail, title and subtitle. */
export function SkeletonRow({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden
      className={cn("flex min-h-16 items-center gap-4 border-b border-border py-3", className)}
    >
      <Skeleton className="size-12 shrink-0" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
      </div>
    </div>
  );
}
