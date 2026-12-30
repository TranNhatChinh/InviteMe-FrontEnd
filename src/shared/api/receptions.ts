import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

export const receptionLabels = {
  GROOM: "Tiệc nhà trai",
  BRIDE: "Tiệc nhà gái",
  JOINT: "Tiệc chung",
  UNCLASSIFIED: "Tiệc cưới",
} as const;

export function resolveReceptionLabel(
  raw: string | null | undefined,
  fallback = "Tiệc cưới",
): string {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return fallback;
  if (trimmed in receptionLabels) {
    return receptionLabels[trimmed as keyof typeof receptionLabels];
  }
  return trimmed;
}

export function receptionDisplayName(
  reception: { name?: string | null; invitationTitle?: string | null } | null | undefined,
  fallback = "Tiệc cưới",
): string {
  return resolveReceptionLabel(reception?.name, fallback);
}

export function receptionPublicTitle(
  reception: { name?: string | null; invitationTitle?: string | null } | null | undefined,
  fallback = "Tiệc cưới",
): string {
  const title = reception?.invitationTitle?.trim();
  if (title) return title;
  return receptionDisplayName(reception, fallback);
}

export const receptionSchema = z.object({
  id: z.uuid(),
  weddingId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  invitationTitle: z.string().max(150).nullable().optional(),
  usesNameAsInvitationTitle: z.boolean().optional(),
  readyForGuests: z.boolean().optional(),
  readyForPublish: z.boolean().optional(),
  status: z.enum(["ACTIVE", "DELETING", "FINALIZED"]),
  welcomeAt: z.string().nullable().optional(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  timezone: z.string(),
  venueName: z.string().nullable(),
  venueAddress: z.string().nullable(),
  mapUrl: z.string().max(2048).nullable().optional(),
  rsvpDeadline: z.string().nullable(),
  rsvpOpensAt: z.string().nullable().optional(),
  rsvpLocked: z.boolean().optional(),
  rsvpPhase: z.enum(["NOT_OPEN", "OPEN", "LOCKED", "EXPIRED", "CLOSED"]).optional(),
  maxCapacity: z.number().int().positive().nullable(),
  defaultPartySlots: z.number().int().min(1).max(10).optional(),
  allowExtraSlotRequests: z.boolean().optional(),
  notifyOnReceptionStart: z.boolean().optional(),
  notifyOnVipArrival: z.boolean().optional(),
  notifyOnCheckInExceptions: z.boolean().optional(),
  receptionStartedAt: z.string().nullable().optional(),
  finalizedAt: z.string().nullable().optional(),
  finalizedBy: z.uuid().nullable().optional(),
  finalizedByName: z.string().nullable().optional(),
  version: z.number().int().positive(),
});
export type Reception = z.infer<typeof receptionSchema>;
export type CreateReceptionInput = {
  name: string;
  invitationTitle?: string | null;
  welcomeAt?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  timezone?: string;
  venueName?: string | null;
  venueAddress?: string | null;
  mapUrl?: string | null;
  rsvpDeadline?: string | null;
  maxCapacity?: number | null;
  defaultPartySlots?: number;
  allowExtraSlotRequests?: boolean;
  notifyOnReceptionStart?: boolean;
  notifyOnVipArrival?: boolean;
  notifyOnCheckInExceptions?: boolean;
};
export type ReceptionInformation = Pick<
  Reception,
  | "name"
  | "startsAt"
  | "endsAt"
  | "timezone"
  | "venueName"
  | "venueAddress"
  | "rsvpDeadline"
  | "maxCapacity"
> & {
  expectedVersion: number;
  invitationTitle?: string | null;
  welcomeAt?: string | null;
  mapUrl?: string | null;
  defaultPartySlots?: number;
  allowExtraSlotRequests?: boolean;
  notifyOnReceptionStart?: boolean;
  notifyOnVipArrival?: boolean;
  notifyOnCheckInExceptions?: boolean;
  confirmInvitationImpact?: boolean | null;
};

export const receptionFieldChangeSchema = z.object({
  field: z.string(),
  label: z.string(),
  before: z.string().nullish(),
  after: z.string().nullish(),
});

export const receptionUpdateImpactSchema = z.object({
  requiresConfirmation: z.boolean(),
  changes: z.array(receptionFieldChangeSchema),
  invitationDesignPublished: z.boolean(),
  activeElectronicInvitationsCount: z.number().int().nonnegative(),
  sentOnlineMessagesCount: z.number().int().nonnegative(),
  handDeliveredOrPrintedCount: z.number().int().nonnegative(),
  queuedJobsCount: z.number().int().nonnegative(),
  staticTextWarning: z.string(),
  sentArtifactNotice: z.string(),
  queuedJobsNotice: z.string(),
});
export type ReceptionUpdateImpact = z.infer<typeof receptionUpdateImpactSchema>;
export const receptionKeys = {
  list: (weddingId: string) => ["receptions", weddingId] as const,
  detail: (weddingId: string, receptionId: string) =>
    ["receptions", weddingId, receptionId] as const,
  finalizationPreview: (weddingId: string, receptionId: string) =>
    ["receptions", weddingId, receptionId, "finalization-preview"] as const,
  summary: (weddingId: string, receptionId: string) =>
    ["receptions", weddingId, receptionId, "summary"] as const,
  overviewMetrics: (weddingId: string) => ["receptions", weddingId, "overview-metrics"] as const,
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
export function createReception(api: ApiClient, weddingId: string, input: CreateReceptionInput) {
  return api.request(base(weddingId), {
    method: "POST",
    body: {
      timezone: "Asia/Ho_Chi_Minh",
      ...input,
      name: input.name.trim(),
    },
    schema: receptionSchema.refine((row) => row.weddingId === weddingId),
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
    body: {
      ...input,
      name: input.name.trim(),
    },
    schema: receptionSchema.refine((row) => row.weddingId === weddingId && row.id === receptionId),
  });
}

export function previewReceptionUpdateImpact(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: ReceptionInformation,
) {
  return api.request(`${base(weddingId)}/${encodeURIComponent(receptionId)}/impact-preview`, {
    method: "POST",
    body: {
      ...input,
      name: input.name.trim(),
    },
    schema: receptionUpdateImpactSchema,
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
  allowExtraSlotRequests?: boolean;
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

export const finalizationPreviewSchema = z.object({
  receptionId: z.uuid(),
  name: z.string(),
  invitationTitle: z.string().nullable().optional(),
  version: z.number().int().positive(),
  pendingRsvpChangeRequests: z.number().int().nonnegative(),
  pendingRsvpExtraPlaces: z.number().int().nonnegative(),
  pendingArrivalRecords: z.number().int().nonnegative(),
  pendingArrivalPeople: z.number().int().nonnegative(),
  pendingInvitationJobs: z.number().int().nonnegative(),
});
export type ReceptionFinalizationPreview = z.infer<typeof finalizationPreviewSchema>;

export const postReceptionSummarySchema = z.object({
  reception: z.object({
    id: z.uuid(),
    weddingId: z.uuid(),
    name: z.string(),
    invitationTitle: z.string().nullable().optional(),
    welcomeAt: z.string().nullable().optional(),
    mapUrl: z.string().nullable().optional(),
    status: z.enum(["ACTIVE", "DELETING", "FINALIZED"]),
    startsAt: z.string().nullable(),
    endsAt: z.string().nullable(),
    timezone: z.string(),
    venueName: z.string().nullable(),
    venueAddress: z.string().nullable(),
    finalizedAt: z.string().nullable(),
    finalizedBy: z.uuid().nullable(),
    finalizedByName: z.string().nullable(),
    version: z.number().int().positive(),
  }),
  overview: z.object({
    maxCapacity: z.number().int().nullable(),
    invitedParties: z.number().int().nonnegative(),
    invitedPlaces: z.number().int().nonnegative(),
    namedInvitedPlaces: z.number().int().nonnegative(),
    unnamedInvitedPlaces: z.number().int().nonnegative(),
    rsvpConfirmedPlaces: z.number().int().nonnegative(),
    checkedInTotal: z.number().int().nonnegative(),
    exceptionAdmittedPeople: z.number().int().nonnegative(),
    actualEnteredTotal: z.number().int().nonnegative(),
    capacityUtilizationRate: z.number().nullable(),
    varianceVsConfirmed: z.number().int(),
    confirmedCheckInRate: z.number().nullable(),
  }),
  rsvpAnalysis: z.object({
    attendingPlaces: z.number().int().nonnegative(),
    maybePlaces: z.number().int().nonnegative(),
    declinedPlaces: z.number().int().nonnegative(),
    notRespondedPlaces: z.number().int().nonnegative(),
    attendingParties: z.number().int().nonnegative(),
    maybeParties: z.number().int().nonnegative(),
    declinedParties: z.number().int().nonnegative(),
    notRespondedParties: z.number().int().nonnegative(),
    confirmedAndCheckedIn: z.number().int().nonnegative(),
    confirmedWithoutCheckIn: z.number().int().nonnegative(),
    confirmedCheckInRate: z.number().nullable(),
    unplannedArrivalsFromMaybe: z.number().int().nonnegative(),
    unplannedArrivalsFromNotResponded: z.number().int().nonnegative(),
    unplannedArrivalsFromDeclined: z.number().int().nonnegative(),
    onlineParties: z.number().int().nonnegative(),
    onlinePlaces: z.number().int().nonnegative(),
    manualParties: z.number().int().nonnegative(),
    manualPlaces: z.number().int().nonnegative(),
    notRespondedSourceParties: z.number().int().nonnegative(),
    notRespondedSourcePlaces: z.number().int().nonnegative(),
    pendingChangeRequests: z.number().int().nonnegative(),
    pendingExtraPlaces: z.number().int().nonnegative(),
  }),
  checkInAndArrival: z.object({
    arrivalOnlyPeople: z.number().int().nonnegative().optional(),
    officialCheckInsTotal: z.number().int().nonnegative(),
    invitedPrimary: z.number().int().nonnegative(),
    invitedCompanion: z.number().int().nonnegative(),
    walkIn: z.number().int().nonnegative(),
    counterVerified: z.number().int().nonnegative(),
    unassignedSlotCheckIns: z.number().int().nonnegative(),
    methodNormal: z.number().int().nonnegative(),
    methodCounterVerified: z.number().int().nonnegative(),
    convertedOfficialArrivalsExcluded: z.number().int().nonnegative(),
    exceptionEntryRecords: z.number().int().nonnegative(),
    exceptionEntryPeople: z.number().int().nonnegative(),
    waitingRecords: z.number().int().nonnegative(),
    waitingPeople: z.number().int().nonnegative(),
    notAdmittedRecords: z.number().int().nonnegative(),
    notAdmittedPeople: z.number().int().nonnegative(),
  }),
  seatingAndCapacity: z.object({
    reserveTables: z.number().int().nonnegative().optional(),
    openReserveTables: z.number().int().nonnegative().optional(),
    extraEmergencyReserveTables: z.number().int().nonnegative().optional(),
    baselineComparison: z
      .object({
        hasBaseline: z.boolean(),
        capturedAt: z.string().nullish(),
        trigger: z.string().nullish(),
        plannedSeatedCount: z.number().int(),
        officialSeatedCount: z.number().int(),
        actualCheckedInCount: z.number().int(),
        stayedAtPlannedTableCount: z.number().int(),
        adherenceRate: z.number().nullish(),
        movedTableCount: z.number().int(),
        newlySeatedCount: z.number().int(),
        removedOrReleasedCount: z.number().int(),
        noShowCount: z.number().int(),
        plannedActiveTables: z.number().int(),
        officialActiveTables: z.number().int(),
        openedReserveTables: z.number().int(),
        mergedEmptyTables: z.number().int(),
      })
      .nullish(),
    configuredTables: z.number().int().nonnegative(),
    configuredSeats: z.number().int().nonnegative(),
    allocatedSeats: z.number().int().nonnegative(),
    unallocatedSeats: z.number().int().nonnegative(),
    checkedInWithAssignedSeat: z.number().int().nonnegative(),
    checkedInWithoutSeat: z.number().int().nonnegative(),
    gapCapacityVsAllocated: z.number().int().nullable(),
    gapAllocatedVsActualEntered: z.number().int(),
    tables: z.array(
      z.object({
        tableId: z.uuid(),
        name: z.string(),
        side: z.string().nullable(),
        group: z.string().nullable(),
        capacity: z.number().int().nonnegative(),
        isReserve: z.boolean().optional(),
        isOpen: z.boolean().optional(),
        isExtraEmergency: z.boolean().optional(),
        emergencyReserveReason: z.string().nullish(),
        walkInSeats: z.number().int().nonnegative().optional(),
        allocated: z.number().int().nonnegative(),
        checkedIn: z.number().int().nonnegative(),
      }),
    ),
  }),
  guestGroups: z.array(
    z.object({
      group: z.string(),
      invitedPlaces: z.number().int().nonnegative(),
      confirmedPlaces: z.number().int().nonnegative(),
      maybePlaces: z.number().int().nonnegative(),
      declinedPlaces: z.number().int().nonnegative(),
      notRespondedPlaces: z.number().int().nonnegative(),
      checkedInInvited: z.number().int().nonnegative(),
      checkInRate: z.number().nullable(),
      varianceVsConfirmed: z.number().int(),
    }),
  ),
  // Null for people without GIFT_VIEW (desk staff): the API never sends them gift figures.
  giftSummary: z
    .object({
      receptionTransactions: z.number().int().nonnegative(),
      cashAndTransferCount: z.number().int().nonnegative(),
      physicalItemCount: z.number().int().nonnegative(),
      confirmedAmountVnd: z.number(),
      pendingReconciliationCount: z.number().int().nonnegative(),
      pendingAmountVnd: z.number(),
      weddingLevelUnmatchedCount: z.number().int().nonnegative(),
      weddingLevelUnmatchedAmountVnd: z.number(),
    })
    .nullable(),
});
export type PostReceptionSummary = z.infer<typeof postReceptionSummarySchema>;

export function getFinalizationPreview(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) {
  return api.request(`${base(weddingId)}/${encodeURIComponent(receptionId)}/finalization-preview`, {
    signal,
    schema: finalizationPreviewSchema.refine((r) => r.receptionId === receptionId),
  });
}

export function startReception(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  expectedVersion: number,
  enableWalkIns: boolean,
  rsvpCheckInPolicy: "REQUIRED" | "OPTIONAL",
) {
  return api.request(
    `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/start-reception`,
    {
      method: "POST",
      body: { expectedVersion, enableWalkIns, rsvpCheckInPolicy },
      schema: receptionSchema,
    },
  );
}

export function finalizeReception(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  expectedVersion: number,
) {
  return api.request(`${base(weddingId)}/${encodeURIComponent(receptionId)}/finalize`, {
    method: "POST",
    body: { expectedVersion },
    schema: receptionSchema.refine((r) => r.id === receptionId && r.weddingId === weddingId),
  });
}

export function getPostReceptionSummary(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) {
  return api.request(`${base(weddingId)}/${encodeURIComponent(receptionId)}/summary`, {
    signal,
    schema: postReceptionSummarySchema.refine(
      (s) => s.reception.id === receptionId && s.reception.weddingId === weddingId,
    ),
  });
}

export type DisambiguatedReceptionOption = {
  id: string;
  label: string;
  description: string;
  selectLabel: string;
};

export function disambiguateReceptions<
  T extends Pick<Reception, "id" | "name" | "startsAt" | "timezone" | "venueName">,
>(
  rows: readonly T[],
  formatDateLabel: (startsAt: string | null, timezone: string) => string,
): DisambiguatedReceptionOption[] {
  const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
  const nameCounts = new Map<string, number>();
  for (const row of rows) {
    const key = normalize(row.name);
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }

  const drafts = rows.map((row) => {
    const datePart = formatDateLabel(row.startsAt, row.timezone);
    const venuePart = row.venueName?.trim() ?? "";
    const description = [datePart, venuePart].filter(Boolean).join(" · ");
    const duplicateName = (nameCounts.get(normalize(row.name)) ?? 0) > 1;
    return { row, datePart, venuePart, description, duplicateName };
  });

  const compositeCounts = new Map<string, number>();
  for (const item of drafts) {
    if (!item.duplicateName) continue;
    const compKey = `${normalize(item.row.name)}|${normalize(item.description)}`;
    compositeCounts.set(compKey, (compositeCounts.get(compKey) ?? 0) + 1);
  }

  return drafts.map((item) => {
    const compKey = `${normalize(item.row.name)}|${normalize(item.description)}`;
    const needsShortCode = item.duplicateName && (compositeCounts.get(compKey) ?? 0) > 1;
    const shortCode = `#${item.row.id.slice(0, 4).toUpperCase()}`;
    const label = needsShortCode ? `${item.row.name} (${shortCode})` : item.row.name;
    const selectSuffix = item.duplicateName
      ? [item.description, needsShortCode ? shortCode : ""].filter(Boolean).join(" · ")
      : item.description;
    return {
      id: item.row.id,
      label,
      description: item.description,
      selectLabel: selectSuffix ? `${item.row.name} — ${selectSuffix}` : label,
    };
  });
}

export const receptionOperationalMetricsSchema = z.object({
  receptionId: z.uuid(),
  name: z.string().min(1),
  invitationTitle: z.string().nullable().optional().default(null),
  status: z.enum(["ACTIVE", "DELETING", "FINALIZED"]),
  startsAt: z.string().nullable(),
  welcomeAt: z.string().nullable().optional().default(null),
  endsAt: z.string().nullable(),
  timezone: z.string().min(1),
  venueName: z.string().nullable(),
  venueAddress: z.string().nullable(),
  maxCapacity: z.number().int().nullable(),
  readyForGuests: z.boolean().optional().default(false),
  readyForPublish: z.boolean().optional().default(false),
  canViewGuests: z.boolean(),
  canViewRsvp: z.boolean(),
  canViewCheckIn: z.boolean(),
  invitedParties: z.number().int().nullable(),
  invitedPlaces: z.number().int().nullable(),
  namedGuests: z.number().int().nullable(),
  attendingRegistrations: z.number().int().nullable(),
  maybeRegistrations: z.number().int().nullable(),
  declinedRegistrations: z.number().int().nullable(),
  unrespondedParties: z.number().int().nullable(),
  unrespondedPlaces: z.number().int().nullable(),
  checkedInCount: z.number().int().nullable(),
});

export const weddingOperationalOverviewSchema = z.object({
  receptions: z.array(receptionOperationalMetricsSchema),
  totalInvitedPartiesAcrossReceptions: z.number().int(),
  totalInvitedPlacesAcrossReceptions: z.number().int(),
  totalNamedRegistrationsAcrossReceptions: z.number().int(),
  totalAttendingRegistrations: z.number().int(),
  totalMaybeRegistrations: z.number().int(),
  totalDeclinedRegistrations: z.number().int(),
  totalUnrespondedParties: z.number().int(),
  totalUnrespondedPlaces: z.number().int(),
  totalCheckedInRegistrations: z.number().int(),
});

export type ReceptionOperationalMetrics = z.infer<typeof receptionOperationalMetricsSchema>;
export type WeddingOperationalOverview = z.infer<typeof weddingOperationalOverviewSchema>;

export function getWeddingOperationalOverview(
  api: ApiClient,
  weddingId: string,
  signal?: AbortSignal,
) {
  return api.request(`${base(weddingId)}/overview-metrics`, {
    signal,
    schema: weddingOperationalOverviewSchema,
  });
}
