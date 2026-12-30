import { afterEach, describe, expect, test } from "vitest";

import { overwriteGetLocale } from "../../paraglide/runtime";
import { ApiError } from "../api/errors";
import { translateError, translateFieldError } from "./errors";

afterEach(() => {
  overwriteGetLocale(() => "en");
});

describe("translateError", () => {
  test("uses the dedicated message for a known code", () => {
    expect(translateError(new ApiError("images.too_large", 413)).message).toBe(
      "That image is over 15 MB. Choose a smaller one.",
    );
  });

  test("falls back to the status message for codes without text", () => {
    expect(translateError(new ApiError("products.not_found", 404)).message).toBe(
      "We couldn't find that. It may have been removed.",
    );
  });

  test("falls back to the generic message as a last resort", () => {
    expect(translateError(new ApiError("brand_new_code", 418)).message).toBe(
      "Something went wrong. Please try again.",
    );
  });

  test("explains network failures and adds the request id as a reference", () => {
    expect(translateError(new ApiError("network", 0))).toEqual({
      message: "Couldn't reach Rudd. Check your connection and try again.",
    });
    expect(translateError(new ApiError("internal", 500, undefined, "req-42")).description).toBe(
      "Reference: req-42",
    );
  });

  test("speaks Finnish", () => {
    overwriteGetLocale(() => "fi");
    expect(translateError(new ApiError("network", 0, undefined, "req-42"))).toEqual({
      message: "Ruddiin ei saatu yhteyttä. Tarkista verkkoyhteys ja yritä uudelleen.",
      description: "Viite: req-42",
    });
  });
});

describe("translateFieldError", () => {
  test("uses validation_<code>, else the generic field message", () => {
    expect(translateFieldError({ path: "email", code: "email" })).toBe(
      "Enter a valid email address.",
    );
    expect(translateFieldError({ path: "x", code: "made_up" })).toBe("Check this field.");
  });
});
