/**
 * # Version conflicts
 *
 * Shared catalog data (brands, products) is edited wiki-style, with
 * optimistic concurrency (docs/architecture.md §3.5): every edit sends the
 * `version` it started from. If someone else saved in between, the server
 * answers `409 <domain>.version_conflict`, with the current state in
 * `details`.
 *
 * The user then decides, in a dialog: **overwrite** (re-send with
 * `force: true`, so their edit wins and the overwrite is recorded in the
 * history), or **use theirs** (drop their edit and show the current version).
 *
 * This module is the store behind that dialog. `withFeedback` opens a
 * conflict when it sees one, and the dialog component (built with the
 * product editor) renders {@link useVersionConflict} and calls `resolve`.
 * Like `notify`, it's React-free, so mutation code can use it.
 */
import { useSyncExternalStore } from "react";

import type { ApiError } from "../api/errors";

/** What the user chose. */
export type ConflictChoice = "overwrite" | "theirs";

/** An unresolved conflict waiting for the user. */
export interface VersionConflict {
  /** The 409 error. `details` holds the server's current state. */
  error: ApiError;
  /** Re-sends the user's edit with `force: true`. */
  overwrite: () => Promise<unknown>;
  /** Discards the user's edit and reloads the current version. */
  keepTheirs: () => Promise<unknown>;
}

/** True if `error` is a version conflict from any domain. */
export function isVersionConflict(error: ApiError): boolean {
  return error.status === 409 && error.code.endsWith(".version_conflict");
}

let current: VersionConflict | null = null;
const listeners = new Set<() => void>();

function set(next: VersionConflict | null): void {
  current = next;
  for (const listener of listeners) listener();
}

export const conflicts = {
  /**
   * Shows a conflict to the user. A newer conflict replaces an unresolved
   * older one: the newer edit is the one the user is looking at.
   */
  open: (conflict: VersionConflict): void => {
    set(conflict);
  },
  /** Applies the user's choice and closes the dialog. */
  resolve: async (choice: ConflictChoice): Promise<void> => {
    const conflict = current;
    if (!conflict) return;
    set(null);
    await (choice === "overwrite" ? conflict.overwrite() : conflict.keepTheirs());
  },
  /**
   * Closes the dialog without doing either. The user's edit stays rolled
   * back. Used when the data goes away anyway, e.g. on logout.
   */
  dismiss: (): void => {
    if (current) set(null);
  },
  /** The conflict on screen, if any. */
  get: (): VersionConflict | null => current,
  /** Calls `listener` after every change. Returns an unsubscribe function. */
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** React hook: the conflict to show, or `null`. */
export function useVersionConflict(): VersionConflict | null {
  return useSyncExternalStore(conflicts.subscribe, conflicts.get, conflicts.get);
}
