/**
 * # Persisting the local cache
 *
 * Rudd keeps the user's data on the device between visits, so the app opens
 * instantly with what was there last time and then syncs in the background
 * (docs/architecture.md §5.2, "option b": the cache survives reloads, writes
 * still need a connection).
 *
 * ## How
 *
 * TanStack DB query collections are fed by TanStack Query, so persisting
 * **Query's cache** to IndexedDB is enough. On the next visit the cache is
 * restored before any query runs, each collection's query observer finds its
 * data already there, and rows show up immediately while a background
 * refetch brings them up to date.
 *
 * TanStack DB also ships its own SQLite-in-OPFS persistence
 * (`@tanstack/browser-db-sqlite-persistence`). It was evaluated for #10 and
 * not chosen: it adds a WebAssembly SQLite, OPFS and multi-tab leader
 * election, and it's a release candidate. That's what an offline write
 * queue needs (backlog), but more than a read cache does.
 *
 * ## What is stored, and for how long
 *
 * - Only queries marked `meta: { persist: true }` ({@link PERSIST_META}),
 *   which the collection factory sets, and only successful results. Ad-hoc
 *   queries (search results, Open Beauty Facts lookups) are not stored.
 * - Entries older than {@link PERSIST_MAX_AGE_MS} are discarded on restore.
 * - Bumping {@link CACHE_VERSION} discards everything stored. Do that when a
 *   cached data shape changes incompatibly.
 * - {@link wipePersistedCache} deletes it all. It runs on logout, because
 *   this is personal data on a possibly shared device.
 */
import type { Query } from "@tanstack/react-query";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import type { Persister } from "@tanstack/react-query-persist-client";
import { createStore, del, get, set, type UseStore } from "idb-keyval";

/** Bump to invalidate every persisted cache, e.g. after a breaking data shape change. */
export const CACHE_VERSION = "1";

/** Persisted data older than this is ignored on restore: one week. */
export const PERSIST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** The query `meta` that marks a query for persistence. */
export const PERSIST_META = { persist: true } as const;

/** IndexedDB database and object store holding the cache. */
const IDB_DATABASE = "rudd";
const IDB_STORE = "query-cache";
/** Key of the single entry the persister writes. */
const CACHE_KEY = "rudd-query-cache";

/** Opens (lazily) the IndexedDB store used for the cache. */
export function cacheStore(): UseStore {
  return createStore(IDB_DATABASE, IDB_STORE);
}

/**
 * Creates the persister. Saves are throttled, so a burst of changes is
 * written once instead of on every change.
 */
export function createPersister(store: UseStore = cacheStore()): Persister {
  return createAsyncStoragePersister({
    key: CACHE_KEY,
    throttleTime: 1_000,
    storage: {
      getItem: (key) => get<string>(key, store).then((value) => value ?? null),
      setItem: (key, value) => set(key, value, store),
      removeItem: (key) => del(key, store),
    },
  });
}

/** Decides which queries are written to disk. See the module docs. */
export function shouldPersistQuery(query: Query): boolean {
  return query.meta?.persist === true && query.state.status === "success";
}

/** Options for `PersistQueryClientProvider` / `persistQueryClient`. */
export function persistOptions(persister: Persister) {
  return {
    persister,
    maxAge: PERSIST_MAX_AGE_MS,
    buster: CACHE_VERSION,
    dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
  };
}

/** Deletes everything persisted, e.g. on logout. */
export async function wipePersistedCache(persister: Persister): Promise<void> {
  await persister.removeClient();
}
