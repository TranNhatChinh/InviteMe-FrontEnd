import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

// Same limits as the backend SubmitRsvpValidator (hard party cap = 10 guests).
export const RSVP_MAX_PARTY_SIZE = 10;
export const RSVP_NOTE_MAX = 500;
export const RSVP_DIETARY_NOTE_MAX = 200;

export const guestOriginSchema = z.enum([
  "HOST_INVITED",
  "GUEST_PLUS_ONE",
  "HOST_APPROVED_EXTRA",
  "WALK_IN",
]);
export type GuestOrigin = z.infer<typeof guestOriginSchema>;

const decisionSchema = z.enum(["ATTENDING", "MAYBE", "DECLINED"]);
const attendeeSchema = z.object({
  namedGuestId: z.string().uuid().nullable(),
  fullName: z.string().trim().max(150).nullable(),
  decision: decisionSchema,
  guestId: z.string().uuid().nullable().optional(),
  dietaryNote: z.string().max(RSVP_DIETARY_NOTE_MAX).nullable().optional(),
});
const placeStatusSchema = z.enum(["PENDING", "USED", "UNUSED"]);
const requestStatusSchema = z.enum(["PENDING", "APPROVED", "REJECTED", "SUPERSEDED"]);

// partySize counts the recipient; it is required for ATTENDING / MAYBE and left out for DECLINED.
// The backend refuses unknown fields, so only these keys are ever sent.
const submitRsvpSchema = z.object({
  expectedVersion: z.number().int().nonnegative(),
  decision: decisionSchema,
  partySize: z.number().int().min(1).max(RSVP_MAX_PARTY_SIZE).nullable().optional(),
  note: z.string().max(RSVP_NOTE_MAX).nullable().optional(),
  dietaryNote: z.string().max(RSVP_DIETARY_NOTE_MAX).nullable().optional(),
  source: z.string().nullable().optional(),
  attendees: z.array(attendeeSchema).max(RSVP_MAX_PARTY_SIZE).nullable().optional(),
  removeGuestIds: z.array(z.string().uuid()).max(RSVP_MAX_PARTY_SIZE).nullable().optional(),
  people: z
    .array(
      z.object({
        namedGuestId: z.string().uuid().nullable(),
        fullName: z.string().trim().min(1).max(150),
      }),
    )
    .max(RSVP_MAX_PARTY_SIZE)
    .nullable()
    .optional(),
});

// The guest link determines the source. Strip it from public requests even if a caller supplies it.
export const guestRsvpInputSchema = submitRsvpSchema.omit({ source: true });

export const rsvpRequestSchema = z
  .object({
    id: z.string(),
    guestId: z.string(),
    recipientName: z.string(),
    reason: z.enum(["DEADLINE_PASSED", "LOCKED", "EXTRA_PEOPLE"]),
    status: requestStatusSchema,
    change: submitRsvpSchema,
    extraAttendees: z.array(attendeeSchema).nullable().optional(),
    requestedAt: z.string(),
    resolvedAt: z.string().nullable(),
  })
  .refine(
    (request) =>
      request.status !== "PENDING" ||
      request.reason !== "EXTRA_PEOPLE" ||
      Array.isArray(request.extraAttendees),
    { path: ["extraAttendees"], message: "Missing people awaiting approval" },
  );

export const rsvpSchema = z.object({
  guestId: z.string(),
  recipientName: z.string(),
  version: z.number().int().nonnegative(),
  rsvpId: z.string().nullable(),
  status: z.enum(["PENDING", "ATTENDING", "MAYBE", "DECLINED"]),
  partySize: z.number().int().nonnegative(),
  maxAllowedGuests: z.number().int().nonnegative(),
  overLimit: z.boolean(),
  thankYouMessage: z.string().nullable(),
  message: z.string().nullable(),
  note: z.string().nullable(),
  dietaryNote: z.string().nullable(),
  places: z.array(
    z.object({
      id: z.string(),
      position: z.number().int().positive(),
      status: placeStatusSchema,
    }),
  ),
  participants: z.array(
    z.object({
      id: z.string(),
      fullName: z.string(),
      role: z.string(),
      attendanceStatus: z.string(),
      guestId: z.string().uuid().nullable().optional(),
      dietaryNote: z.string().nullable().optional(),
      origin: guestOriginSchema.optional().default("HOST_INVITED"),
      canGuestEditName: z.boolean().optional().default(false),
      canGuestRemove: z.boolean().optional().default(false),
      guestRemoveBlockedReason: z.string().nullable().optional(),
    }),
  ),
  locked: z.boolean(),
  phase: z.enum(["NOT_OPEN", "OPEN", "LOCKED", "EXPIRED", "CLOSED"]).optional(),
  rsvpDeadline: z.string().nullable(),
  pendingRequest: rsvpRequestSchema.nullable(),
  submittedAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  response: submitRsvpSchema.nullable().optional(),
  responseReceivedAt: z.string().nullable().optional(),
  receiptNotice: z.string().nullable().optional(),
  // The last change was not accepted; receiptNotice explains it and the saved answer still stands.
  changeRejected: z.boolean().optional(),
  maybePartySize: z.number().int().nonnegative().optional(),
  additionalGuestLimitOverride: z.number().int().nonnegative().nullable().optional(),
  effectiveAdditionalGuestLimit: z.number().int().nonnegative().optional().default(0),
  usedAdditionalGuestCount: z.number().int().nonnegative().optional().default(0),
  remainingAdditionalGuestCount: z.number().int().nonnegative().optional().default(0),
  pendingAdditionalGuestCount: z.number().int().nonnegative().optional().default(0),
  allowAdditionalGuestRequests: z.boolean().optional().default(true),
});

export const rsvpHubCompanionSchema = z.object({
  guestId: z.string(),
  fullName: z.string(),
  sourceReceptionType: z.string(),
});
export const rsvpHubReceptionSchema = z.object({
  receptionInvitationId: z.string(),
  receptionId: z.string(),
  receptionType: z.string(),
  venueName: z.string().nullable(),
  startsAt: z.string().nullable(),
  rsvp: rsvpSchema,
});
export const rsvpHubSchema = z.object({
  weddingGuestId: z.string(),
  weddingTitle: z.string(),
  recipientName: z.string(),
  honorific: z.string().nullable(),
  receptions: z.array(rsvpHubReceptionSchema),
  knownCompanions: z.array(rsvpHubCompanionSchema),
});

export type GuestRsvpInput = z.infer<typeof guestRsvpInputSchema>;
export type Rsvp = z.infer<typeof rsvpSchema>;
export type RsvpHub = z.infer<typeof rsvpHubSchema>;
export type RsvpHubCompanion = z.infer<typeof rsvpHubCompanionSchema>;
export type RsvpDecision = z.infer<typeof decisionSchema>;
export type RsvpRequest = z.infer<typeof rsvpRequestSchema>;
export type RsvpWriteResponse = { rsvp: Rsvp; status: number; queued: boolean };

const path = (token: string) => `/rsvp/${encodeURIComponent(token)}`;

export function getMyRsvp(api: ApiClient, token: string, signal?: AbortSignal) {
  return api.request(path(token), { auth: "none", signal, schema: rsvpSchema });
}

export function getMyRsvpHub(api: ApiClient, token: string, signal?: AbortSignal) {
  return api.request(`${path(token)}/hub`, { auth: "none", signal, schema: rsvpHubSchema });
}

export async function createMyHubRsvp(
  api: ApiClient,
  token: string,
  receptionInvitationId: string,
  input: GuestRsvpInput,
): Promise<RsvpWriteResponse> {
  const response = await api.requestWithStatus(
    `${path(token)}/receptions/${encodeURIComponent(receptionInvitationId)}`,
    {
      method: "POST",
      auth: "none",
      body: guestRsvpInputSchema.parse(input),
      schema: rsvpSchema,
    },
  );
  return { rsvp: response.data, status: response.status, queued: response.status === 202 };
}

export async function replaceMyHubRsvp(
  api: ApiClient,
  token: string,
  receptionInvitationId: string,
  input: GuestRsvpInput,
): Promise<RsvpWriteResponse> {
  const response = await api.requestWithStatus(
    `${path(token)}/receptions/${encodeURIComponent(receptionInvitationId)}`,
    {
      method: "PUT",
      auth: "none",
      body: guestRsvpInputSchema.parse(input),
      schema: rsvpSchema,
    },
  );
  return { rsvp: response.data, status: response.status, queued: response.status === 202 };
}

async function writeMyRsvp(
  api: ApiClient,
  token: string,
  method: "POST" | "PUT",
  input: GuestRsvpInput,
): Promise<RsvpWriteResponse> {
  const response = await api.requestWithStatus(path(token), {
    method,
    auth: "none",
    body: guestRsvpInputSchema.parse(input),
    schema: rsvpSchema,
  });
  return { rsvp: response.data, status: response.status, queued: response.status === 202 };
}

export function createMyRsvp(api: ApiClient, token: string, input: GuestRsvpInput) {
  return writeMyRsvp(api, token, "POST", input);
}

export function replaceMyRsvp(api: ApiClient, token: string, input: GuestRsvpInput) {
  return writeMyRsvp(api, token, "PUT", input);
}

// Creates draft companion records in receipt before final RSVP submission; RequestId makes retries safe.
export function createMyPartyMembers(
  api: ApiClient,
  token: string,
  members: { requestId: string; fullName: string }[],
) {
  return api.request(`${path(token)}/members/batch`, {
    method: "POST",
    auth: "none",
    body: { members },
    schema: z.array(z.object({ requestId: z.uuid(), id: z.uuid(), fullName: z.string() })),
  });
}
