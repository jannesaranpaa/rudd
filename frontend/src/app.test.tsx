/**
 * The real app (router, shell, pages) in jsdom: navigation, page titles,
 * focus after navigation, search, and settings on the Me page.
 */
import "fake-indexeddb/auto";

import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore } from "idb-keyval";
import { beforeEach, describe, expect, test } from "vitest";

import { createPersister } from "./lib/db";
import { createQueryClient } from "./lib/query-client";
import { createAppRouter } from "./router";

function renderApp(path = "/") {
  const queryClient = createQueryClient();
  const persister = createPersister(createStore("rudd-app-test", "query-cache"));
  const router = createAppRouter(
    { queryClient, persister },
    createMemoryHistory({ initialEntries: [path] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = (() => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});

describe("the app shell", () => {
  test("opens on the cabinet with its empty state and one clear action", async () => {
    renderApp();
    expect(await screen.findByRole("heading", { level: 1, name: "Cabinet" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your cabinet is empty" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add your first product" })).toHaveAttribute(
      "href",
      "/search",
    );
    await waitFor(() => {
      expect(document.title).toBe("Cabinet · Rudd");
    });
  });

  test("navigates with the bottom bar, marking the current page and moving focus", async () => {
    renderApp();
    await screen.findByRole("heading", { level: 1, name: "Cabinet" });
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Cabinet" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await userEvent.click(within(nav).getByRole("link", { name: "Diary" }));
    const heading = await screen.findByRole("heading", { level: 1, name: "Diary" });
    expect(within(nav).getByRole("link", { name: "Diary" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Cabinet" })).not.toHaveAttribute("aria-current");
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
    expect(document.title).toBe("Diary · Rudd");
  });

  test("searching goes to the search page with the query in the URL", async () => {
    const router = renderApp();
    await userEvent.type(
      await screen.findByRole("searchbox", { name: "Search Rudd" }),
      "rose blush{Enter}",
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Search" })).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ q: "rose blush" });
    expect(screen.getByText("Results for “rose blush”")).toBeInTheDocument();
  });

  test("the Me page offers theme and language, without an install offer by default", async () => {
    renderApp("/me");
    expect(await screen.findByRole("combobox", { name: "Theme" })).toHaveTextContent(
      "Same as device",
    );
    expect(screen.getByRole("combobox", { name: "Language" })).toHaveTextContent("English");
    expect(screen.queryByRole("heading", { name: "Install Rudd" })).toBeNull();
  });
});
