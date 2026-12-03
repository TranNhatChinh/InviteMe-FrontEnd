import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createApiClient } from "../src/core/api/api-client";
import { ApiError } from "../src/core/api/api-error";
import { getDemoRsvp, startDemoRsvp } from "../src/features/rsvp/api/demo-rsvp.api";
import { Session } from "./helpers/api-session";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});
function api() {
  const session = new Session({
    refreshEnabled: false,
    refresh: async () => ({ accessToken: "owner-token", expiresIn: 3600 }),
    onClear: () => undefined,
  });
  session.accept({ accessToken: "owner-token", expiresIn: 3600 });
  return createApiClient("https://deployed-api.example.test/api", session);
}
const progress = {
  weddingId: "wedding",
  receptionId: "reception",
  status: "QUEUED",
  total: 180,
  declinedTarget: 9,
  processed: 0,
  failed: 0,
  errorCode: null,
};
const input = {
  delaySeconds: 0.02,
  recordGifts: true,
  defaultGiftAmount: 500000,
  giftAmounts: { FAMILY: 2000000 },
};

test("the website starts a server job on its configured API with owner authentication and selected reception", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/wedding%2Fone/receptions/reception%2Ftwo/demo-rsvp",
    );
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer owner-token");
    assert.equal(options?.method, "POST");
    assert.deepEqual(JSON.parse(String(options?.body)), input);
    return Response.json(progress, { status: 202 });
  };
  assert.equal(
    (await startDemoRsvp(api(), "wedding/one", "reception/two", input)).status,
    "QUEUED",
  );
});

test("progress can be loaded again independently of the request that started the job", async () => {
  globalThis.fetch = async (_url, options) => {
    assert.equal(options?.body, undefined);
    return Response.json({ ...progress, status: "COMPLETED", processed: 180 });
  };
  const result = await getDemoRsvp(api(), "wedding", "reception");
  assert.equal(result.processed, 180);
  assert.equal(result.status, "COMPLETED");
});

test("precondition failures retain the backend code for a translated message", async () => {
  globalThis.fetch = async () => Response.json({ code: "DEMO_RSVP_NOT_OPEN" }, { status: 409 });
  await assert.rejects(
    startDemoRsvp(api(), "wedding", "reception", input),
    (error: unknown) => error instanceof ApiError && error.backendCode === "DEMO_RSVP_NOT_OPEN",
  );
});

test("invalid amounts never send a request", async () => {
  globalThis.fetch = async () => {
    assert.fail("Invalid input must not reach the backend");
  };
  assert.throws(() =>
    startDemoRsvp(api(), "wedding", "reception", { ...input, giftAmounts: { FAMILY: -1 } }),
  );
});
