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
  rsvpDeadlineOverride: z.string().nullable().optional(),
  weddingRsvpDeadline: z.string().nullable().optional(),
  usesWeddingRsvpDeadline: z.boolean().optional(),
  rsvpOpensAt: z.string().nullable().optional(),
  rsvpLocked: z.boolean().optional(),
  rsvpPhase: z.enum(["NOT_OPEN", "OPEN", "LOCKED", "EXPIRED", "CLOSED"]).optional(),
  maxCapacity: z.number().int().positive().nullable(),
  defaultPartySlots: z.number().int().min(1).max(10).optional(),
  allowExtraSlotRequests: z.boolean().optional(),
  version: z.number().int().positive(),
});
export type Reception = z.infer<typeof receptionSchema>;
export type ReceptionInformation = Pick<
  Reception,
  "startsAt" | "endsAt" | "timezone" | "venueName" | "venueAddress" | "rsvpDeadline" | "maxCapacity"
> & { expectedVersion: number; defaultPartySlots?: number; allowExtraSlotRequests?: boolean };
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
  information?: Omit<ReceptionInformation, "expectedVersion">,
) {
  return api.request(base(weddingId), {
    method: "POST",
    body: { type, ...information },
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

const deletionImpactSchema = z.object({
  receptionId: z.uuid(),
  receptionType: z.string(),
  receptionVersion: z.number().int(),
  previewHash: z.string(),
  guests: z.number(),
  invitedPlaces: z.number(),
  tables: z.number(),
  currentGuestPlaces: z.number(),
  projectedGuestPlaces: z.number(),
  currentTables: z.number(),
  projectedTables: z.number(),
  invitationJobs: z.number(),
  thankYouJobs: z.number(),
  financialRecords: z.number(),
  admissionEnabled: z.boolean(),
});
const deletionStatusSchema = z.object({
  id: z.uuid(),
  weddingId: z.uuid(),
  receptionId: z.uuid(),
  stage: z.enum([
    "REQUESTED",
    "DRAINING",
    "AWAITING_RECONCILIATION",
    "PURGE_RETRY",
    "CLEANUP_PENDING",
    "NEEDS_REVIEW",
    "COMPLETED",
  ]),
  version: z.number(),
  attemptCount: z.number(),
  errorCode: z.string().nullable(),
  nextAttemptAt: z.string().nullable(),
  completedAt: z.string().nullable(),
});
export function receptionDeletionPreview(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) {
  return api.request(`${base(weddingId)}/${receptionId}/deletion-preview`, {
    signal,
    schema: deletionImpactSchema.refine((x) => x.receptionId === receptionId),
  });
}
export function receptionDeletionOperation(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) {
  return api.request(`${base(weddingId)}/${receptionId}/deletion-operation`, {
    signal,
    schema: deletionStatusSchema
      .refine((x) => x.weddingId === weddingId && x.receptionId === receptionId)
      .nullable(),
  });
}
export function requestReceptionDeletion(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  key: string,
  input: {
    expectedVersion: number;
    previewHash: string;
    confirmationType: string;
    acknowledged: boolean;
  },
) {
  return api.request(`${base(weddingId)}/${receptionId}/deletions`, {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: input,
    schema: deletionStatusSchema.refine(
      (x) => x.weddingId === weddingId && x.receptionId === receptionId,
    ),
  });
}
export function retryReceptionDeletion(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  operationId: string,
) {
  return api.request(`${base(weddingId)}/${receptionId}/deletion-operations/${operationId}/retry`, {
    method: "POST",
    schema: deletionStatusSchema.refine(
      (x) => x.weddingId === weddingId && x.receptionId === receptionId,
    ),
  });
}

export type ReceptionRsvpWindow = {
  expectedVersion: number;
  opensAt: string | null;
  deadline: string | null;
  locked: boolean;
};
export function setReceptionRsvp(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: ReceptionRsvpWindow,
) {
  return api.request(`${base(weddingId)}/${encodeURIComponent(receptionId)}/rsvp-window`, {
    method: "PUT",
    body: input,
    schema: receptionSchema.refine((r) => r.id === receptionId && r.weddingId === weddingId),
  });
}
