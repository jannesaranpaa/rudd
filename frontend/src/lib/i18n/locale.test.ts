import { afterEach, expect, test } from "vitest";

import { overwriteGetLocale } from "../../paraglide/runtime";
import { applyDocumentLocale, locales } from "./locale";

afterEach(() => {
  overwriteGetLocale(() => "en");
});

test("supports English and Finnish", () => {
  expect([...locales]).toEqual(["en", "fi"]);
});

test("applyDocumentLocale sets <html lang> for assistive technology", () => {
  overwriteGetLocale(() => "fi");
  applyDocumentLocale();
  expect(document.documentElement.lang).toBe("fi");
});
