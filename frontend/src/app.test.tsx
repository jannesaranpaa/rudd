/**
 * Smoke test: the real router and query client render the home route.
 */
import "fake-indexeddb/auto";

import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { createStore } from "idb-keyval";
import { expect, test } from "vitest";

import { createPersister } from "./lib/db";
import { createQueryClient } from "./lib/query-client";
import { createAppRouter } from "./router";

test("renders the home route inside the root layout", async () => {
  const queryClient = createQueryClient();
  const persister = createPersister(createStore("rudd-app-test", "query-cache"));
  const router = createAppRouter(
    { queryClient, persister },
    createMemoryHistory({ initialEntries: ["/"] }),
  );

  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  expect(await screen.findByRole("main")).toBeInTheDocument();
});
