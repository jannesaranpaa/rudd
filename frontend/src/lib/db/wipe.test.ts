import "fake-indexeddb/auto";

import { QueryClient } from "@tanstack/react-query";
import { persistQueryClientSave } from "@tanstack/react-query-persist-client";
import { createStore } from "idb-keyval";
import { expect, test } from "vitest";

import { ApiError } from "../api/errors";
import { getNotifications, notify } from "../notify/notify";
import { createSyncedCollection } from "./collection";
import { conflicts } from "./conflicts";
import { createPersister, persistOptions } from "./persistence";
import { wipeLocalData } from "./wipe";

test("wipeLocalData removes the user's data from memory, disk and screen", async () => {
  const queryClient = new QueryClient();
  const persister = createPersister(createStore("rudd-wipe-test", "query-cache"));
  const units = createSyncedCollection({
    id: "wipe-units",
    queryClient,
    fetchAll: () => Promise.resolve([{ id: "u1", name: "Primer" }]),
    getKey: (u: { id: string }) => u.id,
  });
  await units.preload();
  await persistQueryClientSave({ queryClient, ...persistOptions(persister) });
  notify.success("Saved");
  conflicts.open({
    error: new ApiError("products.version_conflict", 409),
    overwrite: () => Promise.resolve(),
    keepTheirs: () => Promise.resolve(),
  });

  await wipeLocalData(queryClient, persister);

  expect(units.size).toBe(0);
  expect(queryClient.getQueryCache().getAll()).toEqual([]);
  expect(await persister.restoreClient()).toBeUndefined();
  expect(getNotifications()).toEqual([]);
  expect(conflicts.get()).toBeNull();
});
