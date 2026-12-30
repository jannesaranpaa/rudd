import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  DEFAULT_DURATION_MS,
  getNotifications,
  MAX_VISIBLE,
  notify,
  subscribe,
  useNotifications,
} from "./notify";

afterEach(() => {
  notify.clear();
});

describe("notify", () => {
  test("adds notifications with kind-specific default durations", () => {
    notify.success("Saved");
    const id = notify.error("Couldn't save", { description: "You're offline" });

    expect(getNotifications()).toMatchObject([
      { kind: "success", message: "Saved", durationMs: DEFAULT_DURATION_MS.success },
      { id, kind: "error", description: "You're offline", durationMs: DEFAULT_DURATION_MS.error },
    ]);
    expect(DEFAULT_DURATION_MS.error).toBeGreaterThan(DEFAULT_DURATION_MS.success);
  });

  test("dismisses by id and ignores unknown ids", () => {
    const keep = notify.info("A");
    const drop = notify.info("B");
    notify.dismiss(drop);
    notify.dismiss("unknown");
    expect(getNotifications().map((n) => n.id)).toEqual([keep]);
  });

  test(`keeps at most ${String(MAX_VISIBLE)}, dropping the oldest`, () => {
    for (const message of ["1", "2", "3", "4"]) notify.info(message);
    expect(getNotifications().map((n) => n.message)).toEqual(["2", "3", "4"]);
  });

  test("notifies subscribers on change only", () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    notify.success("Saved");
    notify.dismiss("unknown");
    notify.clear();
    notify.clear();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    notify.success("Again");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  test("keeps the same snapshot reference until something changes", () => {
    const before = getNotifications();
    notify.dismiss("unknown");
    expect(getNotifications()).toBe(before);
  });
});

describe("useNotifications", () => {
  test("re-renders with the current notifications", () => {
    const { result } = renderHook(() => useNotifications());
    expect(result.current).toEqual([]);
    act(() => {
      notify.success("Added to your cabinet");
    });
    expect(result.current.map((n) => n.message)).toEqual(["Added to your cabinet"]);
  });
});
