/**
 * End-to-end tests: real browsers against the full stack, a production
 * build of the web app talking to the real API, database and object storage
 * (docs/architecture.md §7).
 *
 * Playwright starts both servers itself (`webServer`):
 *
 * 1. **API**: migrates the e2e database, then serves on :8081, with CORS
 *    allowing the e2e app origin. It needs the dev services (`just up`)
 *    and an existing `rudd_e2e` database (`just e2e` creates it).
 * 2. **Web app**: a production build pointed at that API, served by
 *    `vite preview` on :4173. Testing the build, not the dev server, means
 *    e2e sees exactly what users get.
 *
 * Run with `just e2e`. CI runs it in its own job.
 */
import { defineConfig, devices } from "@playwright/test";

import { E2E_API_PORT, E2E_API_URL, E2E_APP_PORT, E2E_APP_URL } from "./e2e/env";

const CI = Boolean(process.env.CI);
const databaseUrl = process.env.E2E_DATABASE_URL ?? "postgres://rudd:rudd@localhost:5432/rudd_e2e";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: E2E_APP_URL,
    trace: "retain-on-failure",
  },
  // Phone first: the app is designed for mobile, so that's the main target.
  // A desktop project catches layout that breaks when there's more room.
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: [
    {
      // Run from backend/ so rustup picks the pinned toolchain from
      // backend/rust-toolchain.toml. rustup looks at the current directory,
      // not at --manifest-path.
      command: "cd ../backend && cargo run --quiet -- migrate && cargo run --quiet -- serve",
      url: `${E2E_API_URL}/healthz`,
      env: {
        // Compile from the committed .sqlx metadata, not by asking the
        // database: the e2e database is only migrated once the binary runs.
        SQLX_OFFLINE: "true",
        DATABASE_URL: databaseUrl,
        RUDD_BIND_ADDR: `127.0.0.1:${String(E2E_API_PORT)}`,
        RUDD_FRONTEND_ORIGIN: E2E_APP_URL,
        // Emails go to Mailpit (`just up`, or a CI service), where tests
        // read them through its API.
        SMTP_HOST: "localhost",
        SMTP_PORT: "1025",
        SMTP_TLS: "none",
        // Every browser in the run shares one IP, so the auth rate limit
        // would trip on parallel tests. It has its own backend tests.
        RUDD_AUTH_RATE_BURST: "1000",
      },
      // A cold Rust build can take a few minutes.
      timeout: 300_000,
      reuseExistingServer: !CI,
      stdout: "pipe",
    },
    {
      command: `pnpm build && pnpm exec vite preview --port ${String(E2E_APP_PORT)} --strictPort`,
      url: E2E_APP_URL,
      env: { VITE_API_URL: E2E_API_URL },
      timeout: 120_000,
      reuseExistingServer: !CI,
    },
  ],
});
