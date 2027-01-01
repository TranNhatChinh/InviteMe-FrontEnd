import assert from "node:assert/strict";
import test from "node:test";
import { normalizeHttpError } from "../src/core/api/api-error";
import { createApiClient } from "../src/core/api/api-client";
import {
  createPlanningGuest,
  exportPlanningGuestsCsv,
  listWeddingGuests,
} from "../src/features/guests/api/planning.api";
import { Session } from "./helpers/api-session";

test("normalizeHttpError parses 409 LOCAL_DUPLICATE_CONFIRMATION_REQUIRED candidates safely", () => {
  const err = normalizeHttpError(409, {
    code: "LOCAL_DUPLICATE_CONFIRMATION_REQUIRED",
    receptionId: "rec-1",
    receptionName: "Tiệc ở quê",
    candidates: [
      {
        partyId: "party-1",
        guestId: "inv-1",
        recipientName: "Nguyễn Văn Minh",
        phone: "0901234567",
        email: "minh@example.test",
        group: "FRIENDS",
        matchedFields: ["recipientName", "phone"],
        conflictingFields: ["email"],
      },
    ],
  });

  assert.equal(err.status, 409);
  assert.equal(err.backendCode, "LOCAL_DUPLICATE_CONFIRMATION_REQUIRED");
  assert.equal(err.duplicateConflict?.receptionName, "Tiệc ở quê");
  assert.equal(err.duplicateConflict?.candidates.length, 1);
  assert.deepEqual(err.duplicateConflict?.candidates[0]?.conflictingFields, ["email"]);
});

test("createPlanningGuest sends single-reception companions and confirmDuplicate, and exportPlanningGuestsCsv scopes to reception", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body?: unknown }> = [];
  try {
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/guests/export")) {
        calls.push({ url, method: init?.method ?? "GET" });
        return new Response("Danh xưng,Người đại diện\nAnh,Minh\n", {
          status: 200,
          headers: { "Content-Type": "text/csv; charset=utf-8" },
        });
      }
      if (url.includes("/wedding-guests")) {
        calls.push({ url, method: init?.method ?? "GET" });
        return Response.json({
          summary: {
            totalParties: 1,
            totalInvitations: 1,
            totalGuests: 3,
            totalConfirmed: 0,
            attendingCount: 0,
            maybeCount: 0,
            declinedCount: 0,
            pendingCount: 1,
          },
          items: [],
          page: 1,
          pageSize: 20,
          totalItems: 0,
        });
      }
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return Response.json({
        id: "inv-1",
        partyId: "party-1",
        receptionId: "c0861487-8158-443b-b6e8-9f70a7809951",
        version: 1,
        recipientName: "Nguyễn Văn Minh",
        honorific: "Anh",
        guestCount: 3,
        side: "BRIDE",
        group: "FRIENDS",
        phone: "0901234567",
        email: null,
        note: null,
        possibleDuplicate: false,
      });
    };

    const session = new Session({
      refreshEnabled: false,
      refresh: async () => ({ accessToken: "unused", expiresIn: 3600 }),
      onClear: () => undefined,
    });
    session.accept({ accessToken: "host-jwt", expiresIn: 3600 });
    const api = createApiClient("https://api.example.test/api", session);

    await createPlanningGuest(
      api,
      "wedding-1",
      {
        recipientName: "Nguyễn Văn Minh",
        honorific: "Anh",
        side: "BRIDE",
        groupId: "FRIENDS",
        phone: "0901234567",
        email: null,
        note: null,
      },
      "00000000-0000-0000-0000-000000000001",
      "rec-a",
      { companions: ["Trần Thị Lan"], confirmDuplicate: true },
    );

    await listWeddingGuests(api, "wedding-1", 1, "", undefined, {
      scopedReceptionId: "rec-a",
      groupId: "FRIENDS",
    });

    const blob = await exportPlanningGuestsCsv(api, "wedding-1", "rec-a", {
      search: "Minh",
      groupId: "FRIENDS",
    });
    assert.ok((await blob.text()).includes("Anh,Minh"));

    assert.equal(calls.length, 3);
    assert.ok(!("expectedPeople" in (calls[0]?.body as object)));
    assert.equal(
      calls[0]?.url,
      "https://api.example.test/api/weddings/wedding-1/receptions/rec-a/guest-planning/guests",
    );
    assert.deepEqual(
      (calls[0]?.body as { companions?: string[]; confirmDuplicate?: boolean }).companions,
      ["Trần Thị Lan"],
    );
    assert.equal((calls[0]?.body as { confirmDuplicate?: boolean }).confirmDuplicate, true);
    assert.match(
      calls[1]?.url ?? "",
      /\/weddings\/wedding-1\/receptions\/rec-a\/guest-planning\/wedding-guests\?/,
    );
    assert.equal(
      calls[2]?.url,
      "https://api.example.test/api/weddings/wedding-1/receptions/rec-a/guest-planning/guests/export?search=Minh&group=FRIENDS",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
