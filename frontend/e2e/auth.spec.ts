/**
 * Accounts, end to end (#19): create an account, confirm the address with
 * the link from the real email (read from Mailpit), sign out, sign back
 * in. Runs against the real API and database, with the session cookie
 * crossing from the app's origin to the API's.
 */
import { expect, type Page, test } from "@playwright/test";

import { MAILPIT_URL } from "./env";

const PASSWORD = "correct horse battery";

/** A fresh address per test, so tests can run in parallel and repeatedly. */
function uniqueEmail(): string {
  return `e2e-${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

/** The verification link from the newest email to `email`, once it arrives. */
async function verificationLink(email: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const search = await fetch(
          `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
        );
        const { messages } = (await search.json()) as { messages: { ID: string }[] };
        const newest = messages[0];
        if (!newest) return undefined;
        const message = await fetch(`${MAILPIT_URL}/api/v1/message/${newest.ID}`);
        const { Text } = (await message.json()) as { Text: string };
        link = /https?:\/\/\S+\/verify-email\?token=\S+/.exec(Text)?.[0];
        return link;
      },
      { message: `a verification email to ${email}`, timeout: 15_000 },
    )
    .toBeDefined();
  return link as string;
}

/** A toast. The toaster also repeats it in a live region for screen readers. */
function toast(page: Page, text: string) {
  return page.getByText(text).first();
}

async function fillCredentials(page: Page, email: string, password: string) {
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Password", { exact: false }).and(page.locator("input")).fill(password);
}

test("create an account, confirm it from the email, sign out and back in", async ({ page }) => {
  const email = uniqueEmail();

  await page.goto("/me");
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Create an account" })).toBeVisible();
  await fillCredentials(page, email, PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  // Signing in before confirming is refused, with a way to get a new link.
  await page.goto("/login");
  await fillCredentials(page, email, PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(toast(page, "Confirm your email first.")).toBeVisible();

  // The link from the email confirms the address and signs in.
  await page.goto(await verificationLink(email));
  await expect(toast(page, "Email confirmed. Welcome to Rudd!")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/me");
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();

  // Signed in after a reload too: the cookie is the session.
  await page.reload();
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(toast(page, "Signed out.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();

  await page.getByRole("link", { name: "Sign in" }).click();
  await fillCredentials(page, email, PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(toast(page, "Welcome back!")).toBeVisible();
  await page.goto("/me");
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
});

test("a wrong password is refused without saying whether the account exists", async ({ page }) => {
  await page.goto("/login");
  await fillCredentials(page, uniqueEmail(), PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(toast(page, "Wrong email or password.")).toBeVisible();
});

test("a used verification link explains what to do", async ({ page }) => {
  await page.goto("/verify-email?token=not-a-real-token");
  await expect(page.getByText("This link has expired or was already used.").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
});
