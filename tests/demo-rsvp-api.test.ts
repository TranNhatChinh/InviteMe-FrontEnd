import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createApiClient } from "../src/core/api/api-client";
import { ApiError } from "../src/core/api/api-error";
import * as rsvpDemoReExports from "../src/features/rsvp/api/demo-rsvp.api";
import {
  DEMO_GIFT_MARKERS,
  demoActiveReceptionsKey,
  demoCheckInInputSchema,
  demoCheckInKey,
  demoGiftGroups,
  demoGiftsInputSchema,
  demoGiftsKey,
  demoRsvpInputSchema,
  demoRsvpKey,
  demoStatusSchema,
  getDemoCheckIn,
  getDemoGifts,
  getDemoRsvp,
  isDemoGiftMessage,
  listDemoActiveReceptions,
  resetDemoCheckIn,
  resetDemoGifts,
  resetDemoRsvp,
  startDemoCheckIn,
  startDemoGifts,
  startDemoRsvp,
} from "../src/shared/api/demo-workflows.api";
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

const rsvpProgress = {
  weddingId: "wedding",
  receptionId: "reception",
  status: "QUEUED",
  total: 180,
  declinedTarget: 9,
  processed: 0,
  failed: 0,
  errorCode: null,
};

test("demoRsvpInputSchema accepts RSVP-only delaySeconds and rejects out-of-range delays", () => {
  assert.deepEqual(demoRsvpInputSchema.parse({ delaySeconds: 0.02 }), { delaySeconds: 0.02 });
  assert.deepEqual(demoRsvpInputSchema.parse({ delaySeconds: 0 }), { delaySeconds: 0 });
  assert.deepEqual(demoRsvpInputSchema.parse({ delaySeconds: 60 }), { delaySeconds: 60 });
  assert.equal(demoRsvpInputSchema.safeParse({ delaySeconds: -0.01 }).success, false);
  assert.equal(demoRsvpInputSchema.safeParse({ delaySeconds: 60.01 }).success, false);
  assert.deepEqual(demoRsvpKey("w1", "r1"), ["demo-rsvp", "w1", "r1"]);
  assert.equal(demoStatusSchema.parse("COMPLETED_WITH_ERRORS"), "COMPLETED_WITH_ERRORS");
});

test("demo-rsvp.api.ts re-exports shared RSVP workflow schemas, query key, and client helpers", () => {
  assert.equal(rsvpDemoReExports.demoRsvpInputSchema, demoRsvpInputSchema);
  assert.equal(rsvpDemoReExports.demoRsvpKey, demoRsvpKey);
  assert.equal(rsvpDemoReExports.getDemoRsvp, getDemoRsvp);
  assert.equal(rsvpDemoReExports.startDemoRsvp, startDemoRsvp);
  assert.equal(rsvpDemoReExports.resetDemoRsvp, resetDemoRsvp);
});

test("startDemoRsvp posts RSVP-only payload to /weddings/{w}/receptions/{r}/demo-rsvp with owner auth", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/wedding%2Fone/receptions/reception%2Ftwo/demo-rsvp",
    );
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer owner-token");
    assert.equal(options?.method, "POST");
    assert.deepEqual(JSON.parse(String(options?.body)), { delaySeconds: 0.02 });
    return Response.json(rsvpProgress, { status: 202 });
  };
  const result = await startDemoRsvp(api(), "wedding/one", "reception/two", { delaySeconds: 0.02 });
  assert.equal(result.status, "QUEUED");
});

test("getDemoRsvp loads RSVP progress including maybeTarget, rsvpSucceeded, skipped, and elapsedMilliseconds", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/wedding/receptions/reception/demo-rsvp",
    );
    assert.equal(options?.body, undefined);
    return Response.json({
      ...rsvpProgress,
      status: "COMPLETED",
      total: 147,
      processed: 147,
      declinedTarget: 4,
      maybeTarget: 3,
      rsvpSucceeded: 147,
      skipped: 3,
      elapsedMilliseconds: 1850,
    });
  };
  const result = await getDemoRsvp(api(), "wedding", "reception");
  assert.equal(result.status, "COMPLETED");
  assert.equal(result.processed, 147);
  assert.equal(result.maybeTarget, 3);
  assert.equal(result.rsvpSucceeded, 147);
  assert.equal(result.skipped, 3);
  assert.equal(result.elapsedMilliseconds, 1850);
});

test("startDemoRsvp retains backend error codes and blocks invalid delaySeconds before sending a request", async () => {
  globalThis.fetch = async () => Response.json({ code: "DEMO_RSVP_NOT_OPEN" }, { status: 409 });
  await assert.rejects(
    startDemoRsvp(api(), "wedding", "reception", { delaySeconds: 0.02 }),
    (error: unknown) => error instanceof ApiError && error.backendCode === "DEMO_RSVP_NOT_OPEN",
  );

  globalThis.fetch = async () => {
    assert.fail("Invalid RSVP delay must not reach the backend");
  };
  assert.throws(() => startDemoRsvp(api(), "wedding", "reception", { delaySeconds: -1 }));
});

test("resetDemoRsvp sends an authenticated DELETE request to /weddings/{w}/receptions/{r}/demo-rsvp", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/wedding%2Fone/receptions/reception%2Ftwo/demo-rsvp",
    );
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer owner-token");
    assert.equal(options?.method, "DELETE");
    return Response.json({
      ...rsvpProgress,
      status: "NOT_STARTED",
      total: 0,
      declinedTarget: 0,
    });
  };
  const result = await resetDemoRsvp(api(), "wedding/one", "reception/two");
  assert.equal(result.status, "NOT_STARTED");
  assert.equal(result.total, 0);
});

test("demoGiftsInputSchema validates giftRate in (0, 1] and VND integer bounds 10_000..100_000_000", () => {
  assert.equal(demoGiftGroups.length, 8);
  assert.deepEqual(demoGiftsKey("w1", "r1"), ["demo-gifts", "w1", "r1"]);

  const valid = {
    delaySeconds: 0.02,
    giftRate: 0.65,
    defaultGiftAmount: 500_000,
    giftAmounts: { FAMILY: 2_000_000, VIP: 5_000_000 },
  };
  assert.deepEqual(demoGiftsInputSchema.parse(valid), valid);
  assert.equal(demoGiftsInputSchema.safeParse({ ...valid, giftRate: 1 }).success, true);
  assert.equal(demoGiftsInputSchema.safeParse({ ...valid, giftRate: 0 }).success, false);
  assert.equal(demoGiftsInputSchema.safeParse({ ...valid, giftRate: -0.1 }).success, false);
  assert.equal(demoGiftsInputSchema.safeParse({ ...valid, giftRate: 1.01 }).success, false);
  assert.equal(
    demoGiftsInputSchema.safeParse({ ...valid, defaultGiftAmount: 9_999 }).success,
    false,
  );
  assert.equal(
    demoGiftsInputSchema.safeParse({ ...valid, defaultGiftAmount: 100_000_001 }).success,
    false,
  );
  assert.equal(
    demoGiftsInputSchema.safeParse({ ...valid, defaultGiftAmount: 500_000.5 }).success,
    false,
  );
  assert.equal(
    demoGiftsInputSchema.safeParse({ ...valid, giftAmounts: { FRIENDS: 5_000 } }).success,
    false,
  );
  assert.equal(
    demoGiftsInputSchema.safeParse({ ...valid, giftAmounts: { FRIENDS: 100_000_001 } }).success,
    false,
  );
});

test("startDemoGifts, getDemoGifts, and resetDemoGifts call /weddings/{w}/receptions/{r}/demo-gifts", async () => {
  const giftsInput = {
    delaySeconds: 0.02,
    giftRate: 0.65,
    defaultGiftAmount: 500_000,
    giftAmounts: { FAMILY: 2_000_000 },
  };
  const giftProgress = {
    weddingId: "wedding",
    receptionId: "reception",
    status: "RUNNING",
    total: 100,
    giftTarget: 65,
    processed: 40,
    giftSucceeded: 26,
    failed: 0,
    skipped: 2,
    errorCode: null,
    elapsedMilliseconds: 950,
  };

  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/w%2F1/receptions/r%2F2/demo-gifts",
    );
    assert.equal(options?.method, "POST");
    assert.deepEqual(JSON.parse(String(options?.body)), giftsInput);
    return Response.json(giftProgress, { status: 202 });
  };
  const started = await startDemoGifts(api(), "w/1", "r/2", giftsInput);
  assert.equal(started.giftTarget, 65);
  assert.equal(started.giftSucceeded, 26);

  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/w%2F1/receptions/r%2F2/demo-gifts",
    );
    assert.equal(options?.method, undefined);
    return Response.json({
      ...giftProgress,
      status: "COMPLETED",
      processed: 100,
      giftSucceeded: 65,
    });
  };
  const fetched = await getDemoGifts(api(), "w/1", "r/2");
  assert.equal(fetched.status, "COMPLETED");
  assert.equal(fetched.giftSucceeded, 65);

  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/w%2F1/receptions/r%2F2/demo-gifts",
    );
    assert.equal(options?.method, "DELETE");
    return Response.json({
      ...giftProgress,
      status: "NOT_STARTED",
      total: 0,
      giftTarget: 0,
      processed: 0,
      giftSucceeded: 0,
      skipped: 0,
    });
  };
  const cleared = await resetDemoGifts(api(), "w/1", "r/2");
  assert.equal(cleared.status, "NOT_STARTED");

  globalThis.fetch = async () => {
    assert.fail("Invalid gift input must not reach the backend");
  };
  assert.throws(() => startDemoGifts(api(), "w/1", "r/2", { ...giftsInput, giftRate: 0 }));
});

test("demoCheckInInputSchema, startDemoCheckIn, getDemoCheckIn, and resetDemoCheckIn validate arrivalRate and call /demo-check-in", async () => {
  assert.deepEqual(demoCheckInKey("w1", "r1"), ["demo-check-in", "w1", "r1"]);
  assert.equal(
    demoCheckInInputSchema.safeParse({ delaySeconds: 0.02, arrivalRate: 0.85 }).success,
    true,
  );
  assert.equal(demoCheckInInputSchema.safeParse({ delaySeconds: 0, arrivalRate: 1 }).success, true);
  assert.equal(
    demoCheckInInputSchema.safeParse({ delaySeconds: 0.02, arrivalRate: 0 }).success,
    false,
  );
  assert.equal(
    demoCheckInInputSchema.safeParse({ delaySeconds: 0.02, arrivalRate: 1.1 }).success,
    false,
  );

  const checkInProgress = {
    weddingId: "w1",
    receptionId: "r1",
    status: "COMPLETED",
    total: 90,
    checkedInPlaces: 152,
    processed: 90,
    failed: 0,
    skipped: 4,
    errorCode: null,
    elapsedMilliseconds: 1200,
  };

  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/w%2F1/receptions/r%2F1/demo-check-in",
    );
    assert.equal(options?.method, "POST");
    assert.deepEqual(JSON.parse(String(options?.body)), {
      delaySeconds: 0.02,
      arrivalRate: 0.85,
    });
    return Response.json(checkInProgress, { status: 202 });
  };
  const started = await startDemoCheckIn(api(), "w/1", "r/1", {
    delaySeconds: 0.02,
    arrivalRate: 0.85,
  });
  assert.equal(started.checkedInPlaces, 152);
  assert.equal(started.skipped, 4);

  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/w%2F1/receptions/r%2F1/demo-check-in",
    );
    assert.equal(options?.method, undefined);
    return Response.json(checkInProgress);
  };
  const loaded = await getDemoCheckIn(api(), "w/1", "r/1");
  assert.equal(loaded.checkedInPlaces, 152);

  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://deployed-api.example.test/api/weddings/w%2F1/receptions/r%2F1/demo-check-in",
    );
    assert.equal(options?.method, "DELETE");
    return Response.json({
      ...checkInProgress,
      status: "NOT_STARTED",
      total: 0,
      checkedInPlaces: 0,
      processed: 0,
      skipped: 0,
    });
  };
  const reset = await resetDemoCheckIn(api(), "w/1", "r/1");
  assert.equal(reset.status, "NOT_STARTED");

  globalThis.fetch = async () => {
    assert.fail("Invalid check-in input must not reach the backend");
  };
  assert.throws(() =>
    startDemoCheckIn(api(), "w/1", "r/1", { delaySeconds: 0.02, arrivalRate: 0 }),
  );
});

test("listDemoActiveReceptions fetches /weddings/{w}/receptions and returns only ACTIVE receptions", async () => {
  assert.deepEqual(demoActiveReceptionsKey("w1"), ["demo-active-receptions", "w1"]);

  const rows = [
    {
      id: "r-groom",
      name: "Tiệc nhà trai",
      venueName: "Grand Hall",
      startsAt: "2026-10-10T11:00:00Z",
      timezone: "Asia/Ho_Chi_Minh",
      status: "ACTIVE",
    },
    {
      id: "r-deleting",
      name: "Tiệc nhà gái",
      venueName: null,
      startsAt: null,
      timezone: "Asia/Ho_Chi_Minh",
      status: "DELETING",
    },
    {
      id: "r-archived",
      name: "Tiệc chung",
      venueName: "Garden",
      startsAt: null,
      timezone: null,
      status: "ARCHIVED",
    },
  ];

  globalThis.fetch = async (url) => {
    assert.equal(url, "https://deployed-api.example.test/api/weddings/w%2F1/receptions");
    return Response.json(rows);
  };
  const activeFromArray = await listDemoActiveReceptions(api(), "w/1");
  assert.deepEqual(
    activeFromArray.map((item) => item.id),
    ["r-groom"],
  );

  globalThis.fetch = async (url) => {
    assert.equal(url, "https://deployed-api.example.test/api/weddings/w%2F1/receptions");
    return Response.json({ items: rows });
  };
  const activeFromEnvelope = await listDemoActiveReceptions(api(), "w/1");
  assert.deepEqual(
    activeFromEnvelope.map((item) => item.id),
    ["r-groom"],
  );
});

test("isDemoGiftMessage recognizes [DEMO_GIFT_V1] and [DEMO_RSVP_V1] markers only", () => {
  assert.deepEqual(DEMO_GIFT_MARKERS, ["[DEMO_GIFT_V1]", "[DEMO_RSVP_V1]"]);
  assert.equal(isDemoGiftMessage("[DEMO_GIFT_V1]"), true);
  assert.equal(isDemoGiftMessage("[DEMO_RSVP_V1]"), true);
  assert.equal(isDemoGiftMessage("  [DEMO_GIFT_V1]  "), true);
  assert.equal(isDemoGiftMessage("Chúc hai bạn trăm năm hạnh phúc!"), false);
  assert.equal(isDemoGiftMessage("[DEMO_CHECKIN_V1]"), false);
  assert.equal(isDemoGiftMessage(""), false);
  assert.equal(isDemoGiftMessage(null), false);
  assert.equal(isDemoGiftMessage(undefined), false);
});
