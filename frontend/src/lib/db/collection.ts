/**
 * # Synced collections
 *
 * The one way features declare server-backed data on the client
 * (docs/architecture.md §5.2). A synced collection is a TanStack DB
 * collection that:
 *
 * - **loads** with a single `fetchAll` call through TanStack Query, and is
 *   persisted to IndexedDB (see `persistence.ts`), so it's available
 *   instantly on the next visit;
 * - **applies writes optimistically**: `collection.insert/update/delete`
 *   changes what the UI shows *immediately*, then the matching server call
 *   runs in the background;
 * - **reconciles with the server's answer**: on success, the row the server
 *   returned replaces the optimistic one (with server-set fields like
 *   `createdAt` or `version`). On failure TanStack DB **rolls the change
 *   back automatically**, and the transaction rejects with the `ApiError`.
 *
 * Pair every mutation with `withFeedback` (see `feedback.ts`), so the user
 * is told what happened:
 *
 * ```ts
 * export const units = createSyncedCollection({
 *   id: "units",
 *   fetchAll: () => unwrap(api.GET("/api/v1/units")).then((page) => page.items),
 *   getKey: (unit) => unit.id,
 *   create: (unit) => unwrap(api.POST("/api/v1/units", { body: unit })),
 *   update: (id, changes) => unwrap(api.PATCH("/api/v1/units/{id}", { params: { path: { id } }, body: changes })),
 *   remove: (id) => unwrap(api.DELETE("/api/v1/units/{id}", { params: { path: { id } } })),
 * });
 *
 * void withFeedback(units.insert(draft), { success: m.unit_added() });
 * ```
 *
 * Every collection made here is registered, so {@link cleanupCollections}
 * can empty them all on logout.
 */
import { createCollection } from "@tanstack/react-db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import type { QueryClient, QueryKey } from "@tanstack/react-query";

import { PERSIST_META } from "./persistence";

/** How a feature describes one server-backed collection. */
export interface SyncedCollectionConfig<T extends object, K extends string | number> {
  /** Unique, stable name. It's also the Query key and the persisted cache key, so don't rename casually. */
  id: string;
  /** The query client to load through, normally the app's shared one. */
  queryClient: QueryClient;
  /** Loads the complete current contents from the server. */
  fetchAll: () => Promise<T[]>;
  /** Primary key of a row. */
  getKey: (item: T) => K;
  /** Creates a row on the server and returns it as stored. Omit for read-only collections. */
  create?: (item: T) => Promise<T>;
  /**
   * Updates a row on the server and returns it as stored. Gets the changed
   * fields only, plus the full optimistic row for APIs that need it.
   */
  update?: (key: K, changes: Partial<T>, modified: T) => Promise<T>;
  /** Deletes a row on the server. */
  remove?: (key: K) => Promise<void>;
}

/** Every synced collection created so far, for {@link cleanupCollections}. */
const registry = new Set<{ cleanup: (options?: { dependents?: boolean }) => Promise<void> }>();

/** Creates a synced collection. See the module docs. */
export function createSyncedCollection<T extends object, K extends string | number>(
  config: SyncedCollectionConfig<T, K>,
) {
  const { create, update, remove } = config;

  const collection = createCollection(
    // Explicit type arguments: inference can't see through the generic T.
    queryCollectionOptions<T, unknown, QueryKey, K>({
      id: config.id,
      queryKey: ["collection", config.id],
      queryFn: config.fetchAll,
      queryClient: config.queryClient,
      getKey: config.getKey,
      meta: PERSIST_META,

      // Each handler calls the server for every mutation in the transaction,
      // then writes the server's versions into the collection before the
      // transaction settles, as query collections require. If a call throws,
      // nothing is written and TanStack DB rolls the optimistic change back.
      ...(create && {
        onInsert: async ({ transaction, collection: c }) => {
          const saved = await Promise.all(transaction.mutations.map((m) => create(m.modified)));
          await c.utils.writeUpsert(saved);
        },
      }),
      ...(update && {
        onUpdate: async ({ transaction, collection: c }) => {
          const saved = await Promise.all(
            transaction.mutations.map((m) => update(m.key, m.changes, m.modified)),
          );
          await c.utils.writeUpsert(saved);
        },
      }),
      ...(remove && {
        onDelete: async ({ transaction, collection: c }) => {
          const keys = transaction.mutations.map((m) => m.key);
          await Promise.all(keys.map((key) => remove(key)));
          await c.utils.writeDelete(keys);
        },
      }),
    }),
  );

  registry.add(collection);
  return collection;
}

/**
 * Stops syncing and empties every synced collection, including the live
 * queries that read them. Used when the user logs out, so the next user of
 * the device sees nothing of theirs. Collections start fresh the next time
 * something reads them.
 */
export async function cleanupCollections(): Promise<void> {
  await Promise.all([...registry].map((c) => c.cleanup({ dependents: true })));
}
