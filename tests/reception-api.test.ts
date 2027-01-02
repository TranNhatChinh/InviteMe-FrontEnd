import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient } from "../src/core/api/api-client";
import {
  addReceptionWalkIn,
  checkInGuestPlaces,
  searchReceptionGuests,
} from "../src/features/guests/api/seat-lookup.api";

test("reception search encodes the search text and uses the wedding-scoped endpoint", async () => {
  const requests: { path: string; options: Record<string, unknown> }[] = [];
  const api = {
    request: async (path: string, options: Record<string, unknown>) => {
      requests.push({ path, options });
      return [];
    },
  } as unknown as ApiClient;

  await searchReceptionGuests(api, "wedding-1", "  Nguyễn Văn Đức ");

  assert.equal(
    requests[0]?.path,
    "/weddings/wedding-1/guest-planning/reception/search?q=Nguy%E1%BB%85n+V%C4%83n+%C4%90%E1%BB%A9c",
  );
});

test("check-in sends selected guest IDs with either a reception invitation ID or QR code", async () => {
  const requests: { path: string; options: Record<string, unknown> }[] = [];
  const api = {
    request: async (path: string, options: Record<string, unknown>) => {
      requests.push({ path, options });
      return {
        receptionInvitationId: "guest-1",
        recipientName: "Khách",
        honorific: null,
        places: [],
      };
    },
  } as unknown as ApiClient;

  await checkInGuestPlaces(api, "wedding-1", { receptionInvitationId: "invitation-1" }, [
    "guest-1",
  ]);

  assert.equal(requests[0]?.path, "/weddings/wedding-1/guest-planning/check-ins");
  assert.deepEqual(requests[0]?.options.body, {
    code: null,
    receptionInvitationId: "invitation-1",
    guestIds: ["guest-1"],
  });
  await checkInGuestPlaces(api, "wedding-1", { code: " qr " }, ["guest-2"]);
  assert.deepEqual(requests[1]?.options.body, {
    code: "qr",
    receptionInvitationId: null,
    guestIds: ["guest-2"],
  });
});

test("walk-ins send the server-required idempotency key with the new guest body", async () => {
  const requests: { path: string; options: Record<string, unknown> }[] = [];
  const api = {
    request: async (path: string, options: Record<string, unknown>) => {
      requests.push({ path, options });
      return {
        receptionInvitationId: "guest-2",
        recipientName: "Khách vãng lai",
        honorific: null,
        newGuest: true,
        overCapacity: false,
        places: [],
      };
    },
  } as unknown as ApiClient;
  const key = "5d844f74-b6ea-41b1-999c-6f0752573bf8";

  await addReceptionWalkIn(
    api,
    "wedding-1",
    {
      receptionInvitationId: null,
      recipientName: "Khách vãng lai",
      people: 1,
      side: "UNSPECIFIED",
    },
    key,
  );

  assert.equal(requests[0]?.path, "/weddings/wedding-1/guest-planning/walk-ins");
  assert.deepEqual(requests[0]?.options.headers, { "Idempotency-Key": key });
  assert.deepEqual(requests[0]?.options.body, {
    receptionInvitationId: null,
    recipientName: "Khách vãng lai",
    people: 1,
    side: "UNSPECIFIED",
  });
});
