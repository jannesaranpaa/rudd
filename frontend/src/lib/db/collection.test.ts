/**
 * Tests for synced collections with the real TanStack DB and Query: writes
 * are optimistic, the server's version wins on success, failures roll back,
 * and every outcome is reported through notify or the conflict dialog.
 */
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, test, vi } from "vitest";

import { ApiError } from "../api/errors";
import { getNotifications, notify } from "../notify/notify";
import { cleanupCollections, createSyncedCollection } from "./collection";
import { conflicts } from "./conflicts";
import { reportError, setErrorTranslator, withFeedback } from "./feedback";

interface Unit {
  id: string;
  name: string;
  version: number;
}

/** A promise you resolve or reject by hand, to observe optimistic state. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let count = 0;
function units(api: {
  create?: (u: Unit) => Promise<Unit>;
  update?: (id: string, changes: Partial<Unit>) => Promise<Unit>;
  remove?: (id: string) => Promise<void>;
}) {
  return createSyncedCollection<Unit, string>({
    id: `units-${String(++count)}`,
    queryClient: new QueryClient(),
    fetchAll: () => Promise.resolve([{ id: "u1", name: "Primer", version: 1 }]),
    getKey: (u) => u.id,
    ...api,
  });
}

/** Shows the code and passes the request id through, so tests can see both. */
const testTranslator = (e: ApiError) => ({
  message: `translated:${e.code}`,
  ...(e.requestId !== undefined && { description: e.requestId }),
});

const names = (c: { toArray: readonly Unit[] }) => c.toArray.map((u) => u.name).sort();

afterEach(() => {
  notify.clear();
  conflicts.dismiss();
  setErrorTranslator(testTranslator);
});

describe("optimistic writes", () => {
  test("an insert shows immediately, then becomes the server's version", async () => {
    const server = deferred<Unit>();
    const collection = units({ create: () => server.promise });
    await collection.preload();

    const tx = collection.insert({ id: "u2", name: "Blush", version: 0 });
    expect(names(collection)).toEqual(["Blush", "Primer"]);

    server.resolve({ id: "u2", name: "Blush", version: 1 });
    expect(await withFeedback(tx, { success: "Added Blush" })).toBe(true);
    expect(collection.get("u2")?.version).toBe(1);
    expect(getNotifications().map((n) => [n.kind, n.message])).toEqual([
      ["success", "Added Blush"],
    ]);
  });

  test("a failed insert is rolled back and reported with its request id", async () => {
    setErrorTranslator(testTranslator);
    const collection = units({
      create: () => Promise.reject(new ApiError("units.limit_reached", 422, undefined, "req-9")),
    });
    await collection.preload();

    const tx = collection.insert({ id: "u2", name: "Blush", version: 0 });
    expect(await withFeedback(tx, { success: "Added Blush" })).toBe(false);

    expect(names(collection)).toEqual(["Primer"]);
    expect(getNotifications()).toMatchObject([
      { kind: "error", message: "translated:units.limit_reached", description: "req-9" },
    ]);
  });

  test("an update sends only the changes and keeps the server's version", async () => {
    const update = vi.fn((id: string, changes: Partial<Unit>) =>
      Promise.resolve({ id, name: changes.name ?? "", version: 2 }),
    );
    const collection = units({ update });
    await collection.preload();

    const tx = collection.update("u1", (draft) => {
      draft.name = "Matte primer";
    });
    expect(collection.get("u1")?.name).toBe("Matte primer");
    await withFeedback(tx);

    expect(update).toHaveBeenCalledWith(
      "u1",
      { name: "Matte primer" },
      expect.objectContaining({ id: "u1", name: "Matte primer", version: 1 }),
    );
    expect(collection.get("u1")).toMatchObject({ id: "u1", name: "Matte primer", version: 2 });
    expect(collection.get("u1")?.$hasPendingWrites).toBe(false);
    expect(getNotifications()).toEqual([]); // no success message given
  });

  test("a failed delete brings the row back", async () => {
    const collection = units({ remove: () => Promise.reject(new ApiError("network", 0)) });
    await collection.preload();

    const tx = collection.delete("u1");
    expect(collection.get("u1")).toBeUndefined();
    await withFeedback(tx, { success: "Deleted" });
    expect(collection.get("u1")?.name).toBe("Primer");
    expect(getNotifications()[0]?.kind).toBe("error");
  });
});

describe("version conflicts", () => {
  test("open the conflict dialog instead of a toast, and resolve to the chosen action", async () => {
    const conflict = new ApiError("products.version_conflict", 409, { version: 5 });
    const collection = units({ update: () => Promise.reject(conflict) });
    await collection.preload();
    const overwrite = vi.fn(() => Promise.resolve());
    const keepTheirs = vi.fn(() => Promise.resolve());

    const tx = collection.update("u1", (d) => {
      d.name = "Mine";
    });
    await withFeedback(tx, { onConflict: { overwrite, keepTheirs } });

    expect(getNotifications()).toEqual([]);
    expect(conflicts.get()?.error).toBe(conflict);
    expect(collection.get("u1")?.name).toBe("Primer"); // rolled back meanwhile

    await conflicts.resolve("overwrite");
    expect(overwrite).toHaveBeenCalledOnce();
    expect(keepTheirs).not.toHaveBeenCalled();
    expect(conflicts.get()).toBeNull();
  });

  test("are ordinary errors when the caller offers no conflict handling", () => {
    reportError(new ApiError("products.version_conflict", 409));
    expect(conflicts.get()).toBeNull();
    expect(getNotifications()[0]?.kind).toBe("error");
  });
});

describe("unexpected failures", () => {
  test("are reported with the generic message", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setErrorTranslator(testTranslator);
    reportError(new Error("bug"));
    expect(getNotifications()[0]?.message).toBe("translated:unknown");
    expect(log).toHaveBeenCalled();
  });
});

describe("cleanupCollections", () => {
  test("empties every synced collection", async () => {
    const collection = units({});
    await collection.preload();
    expect(collection.size).toBe(1);

    await cleanupCollections();
    expect(collection.size).toBe(0);
  });
});
