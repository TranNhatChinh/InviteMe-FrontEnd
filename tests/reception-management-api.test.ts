import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient } from "@/core/api/api-client";
import {
  disambiguateReceptions,
  getReception,
  getWeddingOperationalOverview,
  listReceptions,
  receptionKeys,
  receptionPublicTitle,
  receptionSchema,
  resolveReceptionLabel,
  updateReception,
  createReception,
} from "../src/features/weddings/api/reception.api";
import { resolveWeddingWorkspace } from "../src/features/weddings/api/wedding.api";

const weddingId = "11111111-1111-4111-8111-111111111111";
const receptionId = "22222222-2222-4222-8222-222222222222";
const row = {
  id: receptionId,
  weddingId,
  name: "Tiệc ở quê",
  invitationTitle: "Lễ Vu Quy",
  usesNameAsInvitationTitle: false,
  welcomeAt: "2027-06-18T10:30:00Z",
  mapUrl: "https://maps.example.test/da-nang",
  status: "ACTIVE",
  startsAt: "2027-06-18T11:00:00Z",
  endsAt: null,
  timezone: "Asia/Ho_Chi_Minh",
  venueName: "Sảnh Sông Hàn",
  venueAddress: "Đà Nẵng",
  rsvpDeadline: null,
  maxCapacity: 250,
  readyForGuests: true,
  readyForPublish: true,
  version: 1,
};

test("create sends A+ free-named reception information in one POST without enum type", async () => {
  const calls: unknown[] = [];
  const api = {
    request: async (path: string, options: { method: string; body: unknown }) => {
      calls.push({ path, method: options.method, body: options.body });
      return row;
    },
  } as unknown as ApiClient;
  const information = {
    name: "  Tiệc ở quê  ",
    invitationTitle: "Lễ Vu Quy",
    welcomeAt: "2027-06-18T10:30:00Z",
    mapUrl: "https://maps.example.test/da-nang",
    startsAt: "2027-06-18T11:00:00Z",
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "Sảnh Sông Hàn",
    venueAddress: "Đà Nẵng",
    rsvpDeadline: null,
    maxCapacity: 250,
  };
  await createReception(api, weddingId, information);
  assert.deepEqual(calls, [
    {
      path: `/weddings/${weddingId}/receptions`,
      method: "POST",
      body: { ...information, name: "Tiệc ở quê" },
    },
  ]);
});

test("reception API validates Wedding and Reception ownership and resolves legacy/custom labels", async () => {
  const api = {
    request: async (_path: string, options: { schema: { parse: (data: unknown) => unknown } }) =>
      options.schema.parse({ ...row, weddingId: receptionId }),
  } as unknown as ApiClient;
  await assert.rejects(getReception(api, weddingId, receptionId));
  const listApi = {
    request: async (_path: string, options: { schema: { parse: (data: unknown) => unknown } }) =>
      options.schema.parse([{ ...row, weddingId: receptionId }]),
  } as unknown as ApiClient;
  await assert.rejects(listReceptions(listApi, weddingId));
  assert.equal(receptionSchema.safeParse({ ...row, name: "" }).success, false);
  assert.notDeepEqual(
    receptionKeys.detail(weddingId, receptionId),
    receptionKeys.detail(receptionId, weddingId),
  );
  assert.equal(resolveReceptionLabel("GROOM"), "Tiệc nhà trai");
  assert.equal(resolveReceptionLabel("Tiệc Báo Hỷ"), "Tiệc Báo Hỷ");
  assert.equal(receptionPublicTitle({ name: "Tiệc bạn bè", invitationTitle: null }), "Tiệc bạn bè");
  assert.equal(
    receptionPublicTitle({ name: "Tiệc ở quê", invitationTitle: "Lễ Vu Quy" }),
    "Lễ Vu Quy",
  );
});

test("information save targets the captured reception and expected version with A+ name fields", async () => {
  let captured: unknown;
  const api = {
    request: async (path: string, options: { method: string; body: unknown }) => {
      captured = { path, method: options.method, body: options.body };
      return row;
    },
  } as unknown as ApiClient;
  const input = {
    name: "Tiệc bạn bè",
    invitationTitle: "Tiệc Báo Hỷ",
    welcomeAt: null,
    mapUrl: null,
    startsAt: null,
    endsAt: null,
    timezone: "UTC",
    venueName: "GEM Center",
    venueAddress: null,
    rsvpDeadline: null,
    maxCapacity: 300,
    expectedVersion: 2,
  };
  await updateReception(api, weddingId, receptionId, input);
  assert.deepEqual(captured, {
    path: `/weddings/${weddingId}/receptions/${receptionId}`,
    method: "PUT",
    body: input,
  });
});

test("resolveWeddingWorkspace posts preferredWeddingId and parses auto-created workspace state", async () => {
  let captured: unknown;
  const summary = {
    id: weddingId,
    title: "Đám cưới của chúng mình",
    weddingDate: null,
    participantCount: 0,
    maxCapacity: 50,
    version: 1,
    slug: "khong-gian-cuoi-0123456789ab",
    isOwner: true,
    activePlanName: "Free",
    coverImageUrl: null,
  };
  const api = {
    request: async (
      path: string,
      options: { method: string; body: unknown; schema: { parse: (v: unknown) => unknown } },
    ) => {
      captured = { path, method: options.method, body: options.body };
      return options.schema.parse({
        primaryWedding: summary,
        workspaces: [summary],
        created: true,
        requiresSelection: false,
      });
    },
  } as unknown as ApiClient;
  const result = await resolveWeddingWorkspace(api, { preferredWeddingId: weddingId });
  assert.equal(result.primaryWedding?.id, weddingId);
  assert.equal(result.created, true);
  assert.equal(result.workspaces[0]?.slug, "khong-gian-cuoi-0123456789ab");
  assert.deepEqual(captured, {
    path: "/weddings/workspace",
    method: "POST",
    body: { preferredWeddingId: weddingId },
  });
});

test("disambiguateReceptions differentiates duplicate reception names by date/venue and short code when identical", () => {
  const options = disambiguateReceptions(
    [
      {
        id: "aaaa1111-1111-4111-8111-111111111111",
        name: "Tiệc bạn bè",
        startsAt: "2027-06-18T11:00:00Z",
        timezone: "Asia/Ho_Chi_Minh",
        venueName: "White Palace",
      },
      {
        id: "bbbb2222-2222-4222-8222-222222222222",
        name: "Tiệc bạn bè",
        startsAt: "2027-06-20T11:00:00Z",
        timezone: "Asia/Ho_Chi_Minh",
        venueName: "GEM Center",
      },
      {
        id: "cccc3333-3333-4333-8333-333333333333",
        name: "Tiệc bạn bè",
        startsAt: "2027-06-20T11:00:00Z",
        timezone: "Asia/Ho_Chi_Minh",
        venueName: "GEM Center",
      },
    ],
    (startsAt) => (startsAt ? startsAt.slice(0, 10) : "Chưa đặt ngày"),
  );
  assert.equal(options[0]?.label, "Tiệc bạn bè");
  assert.equal(options[0]?.description, "2027-06-18 · White Palace");
  assert.equal(options[1]?.label, "Tiệc bạn bè (#BBBB)");
  assert.equal(options[2]?.label, "Tiệc bạn bè (#CCCC)");
  assert.notEqual(options[1]?.selectLabel, options[2]?.selectLabel);
});

test("getWeddingOperationalOverview validates unit-accurate per-reception metrics without unique-person claims", async () => {
  const api = {
    request: async (path: string, options: { schema: { parse: (v: unknown) => unknown } }) => {
      assert.equal(path, `/weddings/${weddingId}/receptions/overview-metrics`);
      return options.schema.parse({
        receptions: [
          {
            receptionId,
            name: "Tiệc ở quê",
            invitationTitle: "Lễ Vu Quy",
            status: "ACTIVE",
            startsAt: "2027-06-18T04:00:00Z",
            welcomeAt: null,
            endsAt: null,
            timezone: "Asia/Ho_Chi_Minh",
            venueName: "Đà Nẵng",
            venueAddress: null,
            maxCapacity: 250,
            readyForGuests: true,
            readyForPublish: true,
            canViewGuests: true,
            canViewRsvp: true,
            canViewCheckIn: true,
            invitedParties: 20,
            invitedPlaces: 200,
            namedGuests: 45,
            attendingRegistrations: 30,
            maybeRegistrations: 5,
            declinedRegistrations: 3,
            unrespondedParties: 10,
            unrespondedPlaces: 100,
            checkedInCount: 0,
          },
        ],
        totalInvitedPartiesAcrossReceptions: 50,
        totalInvitedPlacesAcrossReceptions: 500,
        totalNamedRegistrationsAcrossReceptions: 110,
        totalAttendingRegistrations: 30,
        totalMaybeRegistrations: 5,
        totalDeclinedRegistrations: 3,
        totalUnrespondedParties: 40,
        totalUnrespondedPlaces: 400,
        totalCheckedInRegistrations: 0,
        legacyUnscoped: null,
      });
    },
  } as unknown as ApiClient;
  const result = await getWeddingOperationalOverview(api, weddingId);
  assert.equal(result.totalInvitedPlacesAcrossReceptions, 500);
  assert.equal(result.receptions[0]?.invitedPlaces, 200);
});
