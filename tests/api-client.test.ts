import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { createApiClient } from "../src/core/api/api-client";
import { ApiError, normalizeHttpError } from "../src/core/api/api-error";
import { Session } from "./helpers/api-session";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});
const tokens = { accessToken: "host-token", expiresIn: 3600 };
function session(refreshEnabled = false) {
  const result = new Session({
    refreshEnabled,
    refresh: async () => ({ ...tokens, accessToken: "new-token" }),
    onClear: () => undefined,
  });
  result.accept(tokens);
  return result;
}
test("anonymous invitation requests never attach a host JWT or cookies", async () => {
  globalThis.fetch = async (_url, options) => {
    assert.equal(new Headers(options?.headers).get("Authorization"), null);
    assert.equal(options?.credentials, "omit");
    return Response.json({ ok: true });
  };
  const api = createApiClient("https://api.example.test/api", session());
  assert.deepEqual(
    await api.request("/invitations/secret", {
      auth: "none",
      schema: z.object({ ok: z.boolean() }),
    }),
    { ok: true },
  );
});
test("401 refresh retries once with the new JWT", async () => {
  let calls = 0;
  globalThis.fetch = async (_url, options) => {
    calls += 1;
    assert.equal(
      new Headers(options?.headers).get("Authorization"),
      calls === 1 ? "Bearer host-token" : "Bearer new-token",
    );
    return calls === 1 ? new Response(null, { status: 401 }) : Response.json({ ok: true });
  };
  await createApiClient("https://api.example.test", session(true)).request("/test", {
    schema: z.object({ ok: z.boolean() }),
  });
  assert.equal(calls, 2);
});

test("failed account reauthentication preserves the session and is never replayed", async () => {
  let calls = 0;
  let recoveries = 0;
  let clears = 0;
  const active = new Session({
    refreshEnabled: true,
    refresh: async () => {
      recoveries++;
      return tokens;
    },
    onClear: () => clears++,
  });
  active.accept(tokens);
  globalThis.fetch = async (_url, options) => {
    calls++;
    assert.equal(options?.method, "DELETE");
    return Response.json({ code: "REAUTHENTICATION_FAILED" }, { status: 422 });
  };
  await assert.rejects(
    createApiClient("https://api.example.test/api", active).request("/auth/account", {
      method: "DELETE",
      body: { password: "wrong-confirmation" },
      schema: z.void(),
    }),
    (error: unknown) =>
      error instanceof ApiError && error.backendCode === "REAUTHENTICATION_FAILED",
  );
  assert.equal(calls, 1);
  assert.equal(recoveries, 0);
  assert.equal(clears, 0);
  assert.equal(await active.getToken(), tokens.accessToken);
});
test("409 remains a conflict and cannot expose backend exception details", async () => {
  globalThis.fetch = async () =>
    Response.json(
      { detail: "SQL password=secret", title: "Database stack trace" },
      { status: 409 },
    );
  await assert.rejects(
    createApiClient("https://api.example.test").request("/test", {
      auth: "none",
      schema: z.unknown(),
    }),
    (error: unknown) =>
      error instanceof ApiError && error.code === "conflict" && !error.message.includes("secret"),
  );
});

test("405 explains that the requested API operation is not available", () => {
  const error = normalizeHttpError(405, null);
  assert.equal(error.status, 405);
  assert.match(error.message, /API does not support this operation yet/);
});
test("field errors expose safe validation text only", () => {
  const error = normalizeHttpError(400, {
    errors: { Email: ["sensitive internal validation text"] },
  });
  assert.deepEqual(error.fieldErrors, { Email: ["Please check this value."] });
});
test("cancellation is preserved instead of normalized to a network error", async () => {
  const controller = new AbortController();
  controller.abort();
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return Response.json({});
  };
  await assert.rejects(
    createApiClient("https://api.example.test").request("/test", {
      auth: "none",
      schema: z.unknown(),
      signal: controller.signal,
    }),
    { name: "AbortError" },
  );
  assert.equal(called, false);
});
test("a successful response from a previous session is discarded", async () => {
  const auth = session();
  globalThis.fetch = async () => {
    auth.clear();
    return Response.json({ privateData: true });
  };
  await assert.rejects(
    createApiClient("https://api.example.test", auth).request("/test", { schema: z.unknown() }),
    { name: "AbortError" },
  );
});
test("malformed successful payloads become a safe contract error", async () => {
  globalThis.fetch = async () => Response.json({ unexpected: true });
  await assert.rejects(
    createApiClient("https://api.example.test").request("/test", {
      auth: "none",
      schema: z.object({ id: z.string() }),
    }),
    (error: unknown) => error instanceof ApiError && error.code === "invalid-response",
  );
});

test("capacity errors retain safe numeric allocation metadata without rendering backend detail", () => {
  const error = normalizeHttpError(422, {
    code: "RECEPTION_CAPACITY_EXCEEDED",
    feature: "receptionCapacity",
    limit: 2,
    used: 2,
    requested: 3,
    detail: "private stack trace must not render",
  });
  assert.deepEqual(error.entitlement, {
    feature: "receptionCapacity",
    limit: 2,
    used: 2,
    requested: 3,
  });
  assert.doesNotMatch(error.message, /private|stack trace/);
  assert.equal(
    normalizeHttpError(422, {
      code: "RECEPTION_CAPACITY_EXCEEDED",
      feature: "receptionCapacity",
      limit: -1,
      used: 2,
      requested: 3,
    }).entitlement,
    undefined,
  );
});
