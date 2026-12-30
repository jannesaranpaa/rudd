import { expect, test } from "vitest";

import { appPaths } from "../../scripts/app-paths.ts";
import routeTree from "../routeTree.gen.ts?raw";

test("lists the real app's pages, without the root", () => {
  const paths = appPaths(routeTree);
  expect(paths).toContain("me");
  expect(paths).not.toContain("");
  expect(paths.every((path) => !path.startsWith("/"))).toBe(true);
});

test("reads nested and multi-line unions, deduplicated and sorted", () => {
  const source = `fullPaths:
    | '/'
    | '/settings/'
    | '/settings/profile'
    | '/diary'
  fileRoutesByTo: FileRoutesByTo`;
  expect(appPaths(source)).toEqual(["diary", "settings", "settings/profile"]);
});

test("refuses routes with parameters, which the bucket can't serve", () => {
  expect(() => appPaths("fullPaths: '/' | '/products/$productId'")).toThrow(/\$productId/);
});

test("fails loudly when the route tree's shape changes", () => {
  expect(() => appPaths("export const nothing = 1")).toThrow(/fullPaths/);
});
