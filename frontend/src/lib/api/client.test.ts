/**
 * Tests for the API client: typed success, every failure mode becoming an
 * ApiError, and cookies being sent. `fetch` is faked, so no server is
 * needed.
 */
import { describe, expect, test, vi } from "vitest";

import { createApiClient, unwrap } from "./client";
import { ApiError } from "./errors";

const BASE = "https://api.test";

/** A client whose fetch answers with `response`, and the spy to inspect calls. */
function clientReturning(response: Response | Error) {
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  return { client: createApiClient({ baseUrl: BASE, fetch }), fetch };
}

function json(body: unknown, status: number, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("unwrap", () => {
  test("returns typed data on success", async () => {
    const { client } = clientReturning(json({ status: "ok" }, 200));
    const data = await unwrap(client.GET("/healthz"));
    expect(data.status).toBe("ok");
  });

  test("sends cookies and calls the configured base URL", async () => {
    const { client, fetch } = clientReturning(json({ status: "ok" }, 200));
    await unwrap(client.GET("/healthz"));
    // openapi-fetch always calls fetch with a Request object.
    const request = fetch.mock.calls[0]?.[0] as Request | undefined;
    expect(request?.url).toBe(`${BASE}/healthz`);
    expect(request?.credentials).toBe("include");
  });

  test("throws the server's error code, status, details and request id", async () => {
    const { client } = clientReturning(
      json({ code: "products.version_conflict", status: 409, details: { version: 4 } }, 409, {
        "x-request-id": "req-123",
      }),
    );
    const error = await unwrap(client.GET("/healthz")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      code: "products.version_conflict",
      status: 409,
      details: { version: 4 },
      requestId: "req-123",
      isNetworkError: false,
    });
  });

  test("gives non-standard error bodies a generic code but keeps the status", async () => {
    const { client } = clientReturning(json({ status: "unavailable" }, 503));
    await expect(unwrap(client.GET("/readyz"))).rejects.toMatchObject({
      code: "unexpected_response",
      status: 503,
    });
  });

  test("turns network failures into a network ApiError", async () => {
    const { client } = clientReturning(new TypeError("Failed to fetch"));
    const error = await unwrap(client.GET("/healthz")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "network", status: 0, isNetworkError: true });
    expect((error as ApiError).cause).toBeInstanceOf(TypeError);
  });
});
