import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

export const receptionTypes = ["GROOM", "BRIDE", "JOINT"] as const;
export const receptionLabels = {
  GROOM: "Nhà trai",
  BRIDE: "Nhà gái",
  JOINT: "Tiệc chung",
  UNCLASSIFIED: "Chưa phân loại",
} as const;
export const receptionSchema = z.object({
  id: z.uuid(),
  weddingId: z.uuid(),
  type: z.enum(["GROOM", "BRIDE", "JOINT", "UNCLASSIFIED"]),
  status: z.enum(["ACTIVE", "DELETING"]),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  timezone: z.string(),
  venueName: z.string().nullable(),
  venueAddress: z.string().nullable(),
  rsvpDeadline: z.string().nullable(),
  maxCapacity: z.number().int().positive().nullable(),
  version: z.number().int().positive(),
});
export type Reception = z.infer<typeof receptionSchema>;
export type ReceptionInformation = Pick<
  Reception,
  "startsAt" | "endsAt" | "timezone" | "venueName" | "venueAddress" | "rsvpDeadline" | "maxCapacity"
> & { expectedVersion: number };
export const receptionKeys = {
  list: (weddingId: string) => ["receptions", weddingId] as const,
  detail: (weddingId: string, receptionId: string) =>
    ["receptions", weddingId, receptionId] as const,
};
const base = (weddingId: string) => `/weddings/${encodeURIComponent(weddingId)}/receptions`;
export function listReceptions(api: ApiClient, weddingId: string, signal?: AbortSignal) {
  return api.request(base(weddingId), {
    signal,
    schema: z.array(receptionSchema.refine((row) => row.weddingId === weddingId)),
  });
}
export function getReception(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) {
  return api.request(`${base(weddingId)}/${encodeURIComponent(receptionId)}`, {
    signal,
    schema: receptionSchema.refine((row) => row.weddingId === weddingId && row.id === receptionId),
  });
}
export function createReception(
  api: ApiClient,
  weddingId: string,
  type: (typeof receptionTypes)[number],
) {
  return api.request(base(weddingId), {
    method: "POST",
    body: { type },
    schema: receptionSchema.refine((row) => row.weddingId === weddingId && row.type === type),
  });
}
export function updateReception(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: ReceptionInformation,
) {
  return api.request(`${base(weddingId)}/${encodeURIComponent(receptionId)}`, {
    method: "PUT",
    body: input,
    schema: receptionSchema.refine((row) => row.weddingId === weddingId && row.id === receptionId),
  });
}
