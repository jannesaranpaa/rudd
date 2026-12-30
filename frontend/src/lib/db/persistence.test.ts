/**
 * Spike-turned-test for #10: proves that persisting TanStack Query's cache
 * gives TanStack DB query collections their rows on the next visit
 * *before* the server answers. The whole local-first design rests on
 * this behavior, so it's tested against the real libraries and a real
 * (in-memory) IndexedDB.
 */
import "fake-indexeddb/auto";

import { createCollection } from "@tanstack/react-db";
import { QueryClient } from "@tanstack/react-query";
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from "@tanstack/react-query-persist-client";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { createStore } from "idb-keyval";
import { describe, expect, test } from "vitest";

import {
  CACHE_VERSION,
  createPersister,
  PERSIST_META,
  persistOptions,
  wipePersistedCache,
} from "./persistence";

interface Lipstick {
  id: string;
  name: string;
}

const ROWS: Lipstick[] = [
  { id: "a", name: "Velvet Rose" },
  { id: "b", name: "Brick Dust" },
];

/** A fresh IndexedDB store per test, so tests don't share state. */
let storeCount = 0;
function freshPersister() {
  return createPersister(createStore(`rudd-test-${String(++storeCount)}`, "query-cache"));
}

function lipsticks(queryClient: QueryClient, queryFn: () => Promise<Lipstick[]>) {
  return createCollection(
    queryCollectionOptions({
      id: `lipsticks-${String(storeCount)}`,
      queryKey: ["collection", "lipsticks"],
      queryFn,
      queryClient,
      getKey: (item: Lipstick) => item.id,
      meta: PERSIST_META,
    }),
  );
}

const never = () => new Promise<Lipstick[]>(() => undefined);

describe("persisting the query cache", () => {
  test("a restored cache fills a collection before the server answers", async () => {
    const persister = freshPersister();

    // Visit 1: load from the "server", then persist.
    const first = new QueryClient();
    const visit1 = lipsticks(first, () => Promise.resolve(ROWS));
    await visit1.preload();
    expect(visit1.toArray).toHaveLength(2);
    await persistQueryClientSave({ queryClient: first, ...persistOptions(persister) });

    // Visit 2: a brand-new client restores from IndexedDB. The server never
    // answers, yet the rows are there.
    const second = new QueryClient();
    await persistQueryClientRestore({ queryClient: second, ...persistOptions(persister) });
    const visit2 = lipsticks(second, never);
    await visit2.preload();
    expect(visit2.toArray.map((l) => l.name).sort()).toEqual(["Brick Dust", "Velvet Rose"]);
  });

  test("queries not marked for persistence are not stored", async () => {
    const persister = freshPersister();
    const client = new QueryClient();
    await client.query({ queryKey: ["search", "rose"], queryFn: () => ["x"] });
    await persistQueryClientSave({ queryClient: client, ...persistOptions(persister) });

    const restored = await persister.restoreClient();
    expect(restored?.clientState.queries).toEqual([]);
  });

  test("a different cache version discards what was stored", async () => {
    const persister = freshPersister();
    const first = new QueryClient();
    await lipsticks(first, () => Promise.resolve(ROWS)).preload();
    await persistQueryClientSave({
      queryClient: first,
      ...persistOptions(persister),
      buster: `${CACHE_VERSION}-old`,
    });

    const second = new QueryClient();
    await persistQueryClientRestore({ queryClient: second, ...persistOptions(persister) });
    expect(second.getQueryData(["collection", "lipsticks"])).toBeUndefined();
  });

  test("wiping removes everything that was stored", async () => {
    const persister = freshPersister();
    const client = new QueryClient();
    await lipsticks(client, () => Promise.resolve(ROWS)).preload();
    await persistQueryClientSave({ queryClient: client, ...persistOptions(persister) });
    expect(await persister.restoreClient()).toBeDefined();

    await wipePersistedCache(persister);
    expect(await persister.restoreClient()).toBeUndefined();
  });
});
