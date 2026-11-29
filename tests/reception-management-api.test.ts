import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient } from "@/core/api/api-client";
import {
  getReception,
  listReceptions,
  receptionKeys,
  receptionSchema,
  updateReception,
  createReception,
} from "../src/features/weddings/api/reception.api";

const weddingId = "11111111-1111-4111-8111-111111111111";
const receptionId = "22222222-2222-4222-8222-222222222222";
const row = {
  id: receptionId,
  weddingId,
  type: "GROOM",
  status: "ACTIVE",
  startsAt: null,
  endsAt: null,
  timezone: "Asia/Ho_Chi_Minh",
  venueName: null,
  venueAddress: null,
  rsvpDeadline: null,
  maxCapacity: null,
  version: 1,
};

test("create sends reception information in one POST without a follow-up update", async () => {
  const calls: unknown[] = [];
  const api = {
    request: async (path: string, options: { method: string; body: unknown }) => {
      calls.push({ path, method: options.method, body: options.body });
      return row;
    },
  } as unknown as ApiClient;
  const information = {
    startsAt: "2027-06-18T11:00:00Z",
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "Groom hall",
    venueAddress: "Groom address",
    rsvpDeadline: null,
    maxCapacity: 150,
  };
  await createReception(api, weddingId, "GROOM", information);
  assert.deepEqual(calls, [
    {
      path: `/weddings/${weddingId}/receptions`,
      method: "POST",
      body: { type: "GROOM", ...information },
    },
  ]);
});

test("reception API validates Wedding and Reception ownership in successful responses", async () => {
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
  assert.equal(receptionSchema.safeParse({ ...row, type: 1 }).success, false);
  assert.notDeepEqual(
    receptionKeys.detail(weddingId, receptionId),
    receptionKeys.detail(receptionId, weddingId),
  );
});

test("information save targets the captured reception and expected version without shared Setup fields", async () => {
  let captured: unknown;
  const api = {
    request: async (path: string, options: { method: string; body: unknown }) => {
      captured = { path, method: options.method, body: options.body };
      return row;
    },
  } as unknown as ApiClient;
  const input = {
    startsAt: null,
    endsAt: null,
    timezone: "UTC",
    venueName: "Groom venue",
    venueAddress: null,
    rsvpDeadline: null,
    maxCapacity: 100,
    expectedVersion: 2,
  };
  await updateReception(api, weddingId, receptionId, input);
  assert.deepEqual(captured, {
    path: `/weddings/${weddingId}/receptions/${receptionId}`,
    method: "PUT",
    body: input,
  });
});
