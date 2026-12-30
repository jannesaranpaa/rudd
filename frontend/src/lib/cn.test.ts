import { expect, test } from "vitest";

import { cn } from "./cn";

test("keeps a size and a color from Rudd's tokens together", () => {
  expect(cn("text-sm", "text-fg-muted")).toBe("text-sm text-fg-muted");
});

test("later classes override earlier ones in the same group", () => {
  expect(cn("rounded-md px-4", "rounded-full px-2")).toBe("rounded-full px-2");
  expect(cn("bg-accent", "bg-surface")).toBe("bg-surface");
  expect(cn("text-base", "text-lg")).toBe("text-lg");
});

test("drops falsy values", () => {
  expect(cn("a", false, undefined, null, "b")).toBe("a b");
});
