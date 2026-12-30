import { expect, test } from "vitest";

import { checkMessages } from "../../scripts/check-messages.ts";
import en from "../../messages/en.json";
import fi from "../../messages/fi.json";

test("the real message files are in sync", () => {
  expect(checkMessages({ en, fi })).toEqual([]);
});

test("reports missing, empty and badly named keys, and placeholder mismatches", () => {
  expect(
    checkMessages({
      en: { greeting: "Hello {name}", only_en: "x", empty: "", BadKey: "x" },
      fi: { greeting: "Hei {nimi}", empty: "tyhjä", BadKey: "x" },
    }),
  ).toEqual([
    '"BadKey": keys must be snake_case',
    '"empty": empty in en',
    '"greeting": placeholders differ: en {name} vs fi {nimi}',
    '"only_en": missing in fi',
  ]);
});
