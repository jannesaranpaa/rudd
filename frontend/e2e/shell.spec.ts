/**
 * Journeys through the app shell on the production build: moving between
 * sections, the Add sheet, searching, and settings that survive a reload.
 */
import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("moves between all sections from the bottom bar", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [name, path] of [
    ["Diary", "/diary"],
    ["Friends", "/friends"],
    ["Me", "/me"],
    ["Cabinet", "/"],
  ] as const) {
    await nav.getByRole("link", { name }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name })).toBeFocused();
    await expect(page).toHaveTitle(`${name} · Rudd`);
    await expect(nav.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
  }
});

test("the Add button opens the ways to add, leading to search", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Add to Rudd" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("link", { name: "Search the catalog" }).click();
  await expect(page).toHaveURL("/search");
  await expect(sheet).toBeHidden();
});

test("searching from any page keeps the query in the URL", async ({ page }) => {
  await page.goto("/friends");
  const search = page.getByRole("searchbox", { name: "Search Rudd" });
  await search.fill("velvet rose");
  await search.press("Enter");
  await expect(page).toHaveURL("/search?q=velvet+rose");
  await expect(page.getByText("Results for “velvet rose”")).toBeVisible();
});

test("a chosen theme applies at once and survives a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/me");
  await page.getByRole("combobox", { name: "Theme" }).click();
  await page.getByRole("option", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("combobox", { name: "Theme" })).toHaveText("Dark");
});

test("switching to Finnish translates the app and survives a reload", async ({ page }) => {
  await page.goto("/me");
  await page.getByRole("combobox", { name: "Language" }).click();
  await page.getByRole("option", { name: "Suomi" }).click();

  // Changing language reloads the page in the new language.
  await expect(page.getByRole("heading", { level: 1, name: "Minä" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fi");
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Päävalikko" })).toBeVisible();
});
