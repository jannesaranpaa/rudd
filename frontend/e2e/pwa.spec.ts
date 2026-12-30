/**
 * The installable app, against the production build: a valid manifest, a
 * registered service worker, and the app shell opening with no network.
 */
import { expect, test } from "@playwright/test";

test("links a manifest that makes Rudd installable", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();

  const manifest = (await (await request.get(href ?? "")).json()) as {
    name: string;
    display: string;
    start_url: string;
    icons: { sizes: string; purpose?: string }[];
  };
  expect(manifest).toMatchObject({ name: "Rudd", display: "standalone", start_url: "/" });
  // Chromium's installability criteria: 192 and 512 icons, plus a maskable one.
  const sizes = manifest.icons.map((icon) => icon.sizes);
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
});

test("opens offline once the service worker has cached the shell", async ({ page, context }) => {
  await page.goto("/");
  // Wait until the service worker is active and controls the page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("main")).toBeAttached();
  await expect(page).toHaveTitle(/· Rudd$/);
  await expect(page.locator("html")).toHaveAttribute("data-theme", /light|dark/);
});
