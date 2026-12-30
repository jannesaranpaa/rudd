import { describe, expect, test } from "vitest";

import { ApiError, errorMessageKeys, fieldErrors } from "./errors";

describe("errorMessageKeys", () => {
  test("goes from the specific code to the status to the generic fallback", () => {
    expect(errorMessageKeys(new ApiError("products.version_conflict", 409))).toEqual([
      "error_products_version_conflict",
      "error_status_409",
      "error_unknown",
    ]);
  });

  test("skips the status key when there was no response", () => {
    expect(errorMessageKeys(new ApiError("network", 0))).toEqual([
      "error_network",
      "error_unknown",
    ]);
  });
});

describe("fieldErrors", () => {
  test("groups validation errors by path", () => {
    const error = new ApiError("validation_failed", 422, {
      fields: [
        { path: "name", code: "length", params: { max: 200 } },
        { path: "variants[1].shadeName", code: "length" },
        { path: "name", code: "required" },
      ],
    });
    expect(fieldErrors(error)).toEqual({
      name: [
        { path: "name", code: "length", params: { max: 200 } },
        { path: "name", code: "required" },
      ],
      "variants[1].shadeName": [{ path: "variants[1].shadeName", code: "length" }],
    });
  });

  test("is empty for other errors and malformed details", () => {
    expect(fieldErrors(new ApiError("not_found", 404))).toEqual({});
    expect(fieldErrors(new ApiError("validation_failed", 422, { fields: "nope" }))).toEqual({});
    expect(fieldErrors(new ApiError("validation_failed", 422))).toEqual({});
  });
});
