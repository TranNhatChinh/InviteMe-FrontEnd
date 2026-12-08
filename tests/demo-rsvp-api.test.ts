import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createApiClient } from "../src/core/api/api-client";
import { ApiError } from "../src/core/api/api-error";
import { getDemoRsvp, resetDemoRsvp, startDemoRsvp } from "../src/features/rsvp/api/demo-rsvp.api";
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

test("progress schema parses skipped invitations, maybe count, and gift statistics", async () => {
  globalThis.fetch = async () =>
    Response.json({
      ...progress,
      status: "COMPLETED",
      total: 147,
      processed: 147,
      declinedTarget: 4,
      maybeTarget: 3,
      giftTarget: 88,
      giftSucceeded: 88,
      skipped: 3,
    });
  const result = await getDemoRsvp(api(), "wedding", "reception");
  assert.equal(result.skipped, 3);
  assert.equal(result.maybeTarget, 3);
  assert.equal(result.giftTarget, 88);
  assert.equal(result.giftSucceeded, 88);
});

test("resetting demo data sends an authenticated DELETE request for the selected reception", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/wedding%2Fone/receptions/reception%2Ftwo/demo-rsvp",
    );
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer owner-token");
    assert.equal(options?.method, "DELETE");
    return Response.json({
      ...progress,
      status: "NOT_STARTED",
      total: 0,
      declinedTarget: 0,
    });
  };
  const result = await resetDemoRsvp(api(), "wedding/one", "reception/two");
  assert.equal(result.status, "NOT_STARTED");
  assert.equal(result.total, 0);
});
