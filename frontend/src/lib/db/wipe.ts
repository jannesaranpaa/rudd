/**
 * Removes every trace of the signed-in user's data from this device: the
 * synced collections, the in-memory query cache, the persisted IndexedDB
 * copy, and any visible notification or open conflict.
 *
 * Logout (#19) calls this. Rudd may run on a shared or borrowed phone, and
 * someone's makeup collection, usage history and photos are personal.
 */
import type { QueryClient } from "@tanstack/react-query";
import type { Persister } from "@tanstack/react-query-persist-client";

import { notify } from "../notify/notify";
import { cleanupCollections } from "./collection";
import { conflicts } from "./conflicts";
import { wipePersistedCache } from "./persistence";

export async function wipeLocalData(queryClient: QueryClient, persister: Persister): Promise<void> {
  // Collections first: they hold their own copy of the rows and would
  // otherwise refill the query cache.
  await cleanupCollections();
  queryClient.clear();
  await wipePersistedCache(persister);
  notify.clear();
  conflicts.dismiss();
}
