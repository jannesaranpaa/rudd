/**
 * Smoke tests: the stack starts, and the cross-cutting foundations work in
 * a real browser: app shell, theme before first paint, language
 * detection, and the browser reaching the API with cookies across origins.
 * Feature journeys get their own spec files.
 */
import { expect, test } from "@playwright/test";

import { E2E_API_URL } from "./env";

test("the app loads without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await expect(page.getByRole("main")).toBeAttached();
  await expect(page).toHaveTitle(/· Rudd$/);
  expect(errors).toEqual([]);
});

test.describe("theme", () => {
  test("follows a dark OS setting from the very first paint", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    // Stop at the HTML: only the inline script has run, React hasn't.
    await page.route("**/*.js", (route) => route.abort());
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#181716");
  });

  test("uses light colors for a light OS setting", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(249, 237, 230)");
  });
});

test.describe("language", () => {
  test.use({ locale: "fi-FI" });

  test("comes from the browser when nothing is saved", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "fi");
  });
});

test("the app can call the API with credentials across origins", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async (api) => {
    const response = await fetch(`${api}/readyz`, { credentials: "include" });
    return { status: response.status, body: (await response.json()) as unknown };
  }, E2E_API_URL);
  // This only works if CORS allows the app's origin with credentials, and
  // the API reaches its database.
  expect(result).toEqual({ status: 200, body: { status: "ok" } });
});
