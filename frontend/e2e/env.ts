/**
 * Addresses of the stack the end-to-end tests run against. They're kept
 * apart from `just dev` (API :8080, app :5173) so both can run at once:
 * e2e uses API :8081, app :4173, and its own database (`rudd_e2e`), so
 * tests never touch development data.
 */
export const E2E_API_PORT = 8081;
export const E2E_APP_PORT = 4173;
export const E2E_API_URL = `http://localhost:${String(E2E_API_PORT)}`;
export const E2E_APP_URL = `http://localhost:${String(E2E_APP_PORT)}`;

/** Mailpit's API, where e2e tests read the emails the API sends. */
export const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://localhost:8025";
