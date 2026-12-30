/**
 * Entry point: sets up i18n, creates the query client, the cache persister
 * and the router, and mounts the app.
 *
 * `PersistQueryClientProvider` restores the cache from IndexedDB before
 * queries run, so collections show last visit's data immediately and then
 * refresh in the background (see `lib/db/persistence.ts`).
 */
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { createPersister, persistOptions } from "./lib/db";
import { initI18n } from "./lib/i18n";
import { createQueryClient } from "./lib/query-client";
import { createAppRouter } from "./router";

initI18n();

const queryClient = createQueryClient();
const persister = createPersister();
const router = createAppRouter({ queryClient, persister });

const root = document.getElementById("root");
if (!root) throw new Error("index.html must contain #root");

createRoot(root).render(
  <StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions(persister)}>
      <RouterProvider router={router} />
    </PersistQueryClientProvider>
  </StrictMode>,
);
