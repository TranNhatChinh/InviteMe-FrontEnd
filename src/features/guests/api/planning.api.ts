import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
import type { CoupleRow } from "../utils/couple-import";
import { groupKind, groupLabels } from "@/shared/lib/planning-groups";
import {
  DIETARY_NOTE_MAX,
  PARTY_RECEPTION_PLACES_LIMIT,
  PARTY_RECEPTION_PLACES_MESSAGE,
} from "../utils/party-limits";
export { groupLabels };

const group = groupKind.transform((id) => ({ id, name: groupLabels[id] }));
export const planningGuestSchema = z.object({
  id: z.string(),
  partyId: z.string().nullable().optional(),
  receptionId: z.uuid().nullable().optional(),
  version: z.number(),
  recipientName: z.string(),
  honorific: z.string().nullable(),
  expectedPeople: z.number(),
  side: z.enum(["BRIDE", "GROOM", "MUTUAL", "UNSPECIFIED"]),
  group: group.nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable().optional(),
  archivedAt: z.iso.datetime({ offset: true }).nullable().optional(),
  possibleDuplicate: z.boolean().optional(),
  rsvpStatus: z.string().nullable().optional(),
  note: z.string().nullable(),
  invitationPath: z
    .string()
    .regex(/^\/invite\/[a-f0-9]{64}$/)
    .nullable()
    .optional(),
  invitationSent: z.boolean().optional(),
  handDelivered: z.boolean().optional(),
  handDeliveredAt: z.string().nullable().optional(),
  deliveryPreference: z.enum(["UNASSIGNED", "ONLINE", "PRINTED", "BOTH"]).optional(),
  printedExportedAt: z.string().nullable().optional(),
  linkSharedAt: z.string().nullable().optional(),
});
export const planningDetailSchema = planningGuestSchema.extend({
  places: z.array(
    z.object({
      id: z.string(),
      person: z
        .object({
          id: z.string(),
          fullName: z.string(),
          role: z.string(),
          attendanceStatus: z.string(),
        })
        .nullable(),
    }),
  ),
});
const issue = z.object({
  rowNumber: z.number(),
  field: z.string(),
  code: z.string(),
  message: z.string(),
});
export const importTaskSchema = z.object({
  id: z.string(),
  guestId: z.string(),
  recipientName: z.string(),
  kind: z.string(),
  reason: z.string(),
  path: z.string(),
  resolvedAt: z.string().nullable(),
});
export type PlanningImportTask = z.infer<typeof importTaskSchema>;
const updatedRow = z.object({
  rowNumber: z.number(),
  guestId: z.string(),
  expectedPeople: z.number(),
  action: z.enum(["UPDATE", "NO_CHANGE"]),
});
export const importResultSchema = z.object({
  importId: z.string(),
  createdGuestCount: z.number(),
  createdPlaceCount: z.number(),
  items: z.array(
    z.object({
      rowNumber: z.number(),
      guestId: z.string(),
      expectedPeople: z.number(),
      action: z.literal("CREATE_SEPARATE"),
    }),
  ),
  warnings: z.array(issue),
  updatedGuestCount: z.number().default(0),
  noChangeCount: z.number().default(0),
  updated: z
    .array(updatedRow)
    .nullish()
    .transform((x) => x ?? []),
  noChange: z
    .array(updatedRow)
    .nullish()
    .transform((x) => x ?? []),
  tasks: z
    .array(importTaskSchema)
    .nullish()
    .transform((x) => x ?? []),
  skippedCount: z.number(),
  skipped: z.array(z.object({ rowNumber: z.number(), action: z.literal("SKIP") })),
});
export type PlanningImportResult = z.infer<typeof importResultSchema>;
const updateGuestSnapshot = z.object({
  id: z.string().nullable(),
  version: z.number(),
  recipientName: z.string(),
  honorific: z.string().nullable(),
  expectedPeople: z.number(),
  side: z.string(),
  group: groupKind,
  phone: z.string().nullable(),
  email: z.string().nullable(),
  note: z.string().nullable(),
  seated: z.boolean(),
  invitationSent: z.boolean(),
  hasRsvp: z.boolean(),
  confirmedPeople: z.number(),
  protectedPlaces: z.number(),
  memberNames: z.array(z.string()).nullish(),
  existingReceptions: z
    .array(
      z.object({
        receptionId: z.string(),
        receptionType: z.string(),
        expectedPeople: z.number(),
      }),
    )
    .nullish(),
  memberDetails: z
    .array(
      z.object({
        id: z.string(),
        fullName: z.string(),
        invitedReceptionIds: z.array(z.string()),
        phone: z.string().nullable().optional(),
        email: z.string().nullable().optional(),
      }),
    )
    .nullish(),
});
export const importPreviewSchema = z.object({
  updates: z
    .array(
      z.object({
        rowNumber: z.number(),
        guestId: z.string(),
        fields: z.array(z.string()),
        noChange: z.boolean(),
        placeDelta: z.number(),
        receptionDeltas: z.record(z.string(), z.number()).nullable().optional(),
        errors: z.array(issue),
        warnings: z.array(issue),
      }),
    )
    .nullish()
    .transform((x) => x ?? []),
  previewToken: z.string().nullable(),
  expiresAt: z.string().nullable(),
  quotaRemaining: z.number().nullable(),
  capacityRemaining: z.number().nullable().optional(),
  receptionCapacities: z.record(z.string(), z.number().nullable()).optional(),
  proposedPlaces: z.number(),
  errors: z.array(issue),
  rows: z.array(
    z.object({
      rowNumber: z.number(),
      status: z.enum(["NEW", "WARNING", "NEED_DECISION"]),
      reasons: z.array(z.string()),
      matchCount: z.number(),
      matches: z.array(
        z.object({
          guestId: z.string().nullable(),
          sourceRowNumber: z.number().nullable(),
          recipientName: z.string(),
          matchedMemberId: z.string().nullish(),
          guest: updateGuestSnapshot.nullish(),
          differences: z.array(
            z.object({
              field: z.string(),
              existing: z.string().nullable(),
              incoming: z.string().nullable(),
            }),
          ),
        }),
      ),
      contactConflicts: z
        .array(
          z.object({
            incomingName: z.string().nullable().optional(),
            phone: z.string().nullable().optional(),
            phoneOwners: z.array(
              z.object({
                guestId: z.string(),
                fullName: z.string(),
                partyName: z.string(),
              }),
            ),
            email: z.string().nullable().optional(),
            emailOwners: z.array(
              z.object({
                guestId: z.string(),
                fullName: z.string(),
                partyName: z.string(),
              }),
            ),
          }),
        )
        .nullable()
        .optional(),
    }),
  ),
});
export type PlanningImportPreview = Omit<z.infer<typeof importPreviewSchema>, "updates"> & {
  updates?: z.infer<typeof importPreviewSchema>["updates"];
};
export type PlanningImportDecision = {
  rowNumber: number;
  action: "SKIP" | "CREATE_SEPARATE" | "UPDATE" | "ALLOCATE_EXISTING";
  targetGuestId?: string;
  targetMemberId?: string;
  expectedVersion?: number;
  selectedFields?: string[];
  allowSharedContact?: boolean;
  addMissingMembers?: boolean;
  addMissingMemberRowNumbers?: number[];
  includeExistingMemberIds?: string[];
  memberUpdates?: {
    guestId: string;
    selectedFields: string[];
    fullName?: string | null;
    phone?: string | null;
    email?: string | null;
  }[];
  updateValues?: ReturnType<typeof importBody>["rows"][number];
};
export type PlanningImportReceptionAllocation = {
  receptionId: string;
  expectedPeople: number;
  memberRowNumbers?: number[];
};
export type PlanningImportCommit = ReturnType<typeof importBody> & {
  previewToken: string;
  decisions: PlanningImportDecision[];
};
export type PlanningGuest = z.infer<typeof planningGuestSchema>;
export type PlanningDetail = z.infer<typeof planningDetailSchema>;
export type PlanningGuestValidationMessages = {
  nameRequired: string;
  nameMax: string;
  honorificMax: string;
  phoneMax: string;
  phoneInvalid: string;
  noteMax: string;
  emailInvalid: string;
  versionInvalid: string;
  expectedPeopleMin: string;
  expectedPeopleMax: string;
};

function createPhoneSchema(messages: PlanningGuestValidationMessages) {
  return z
    .string()
    .trim()
    .max(30, messages.phoneMax)
    .refine(
      (value) =>
        value.length === 0 ||
        (/^\+?[0-9][0-9 ().-]*$/.test(value) &&
          value.replace(/[^0-9]/g, "").length >= 7 &&
          value.replace(/[^0-9]/g, "").length <= 15),
      messages.phoneInvalid,
    )
    .nullable();
}

export function createPlanningGuestUpdateSchema(messages: PlanningGuestValidationMessages) {
  return z.object({
    expectedVersion: z.number().int().positive(messages.versionInvalid),
    recipientName: z.string().trim().min(1, messages.nameRequired).max(150, messages.nameMax),
    honorific: z.string().trim().max(50, messages.honorificMax).nullable(),
    side: z.enum(["BRIDE", "GROOM", "MUTUAL", "UNSPECIFIED"]),
    groupId: z
      .string()
      .refine((value) => groupKind.safeParse(value).success)
      .nullable(),
    phone: createPhoneSchema(messages),
    note: z.string().trim().max(2000, messages.noteMax).nullable(),
    dietaryNote: z.string().trim().max(DIETARY_NOTE_MAX).nullable().optional(),
    email: z.union([z.email({ error: messages.emailInvalid }), z.literal("")]).nullable(),
  });
}

export function createPlanningGuestCreateSchema(messages: PlanningGuestValidationMessages) {
  return z.object({
    recipientName: z.string().trim().min(1, messages.nameRequired).max(150, messages.nameMax),
    honorific: z.string().trim().max(50, messages.honorificMax).nullable(),
    expectedPeople: z
      .number()
      .int()
      .min(1, messages.expectedPeopleMin)
      .max(PARTY_RECEPTION_PLACES_LIMIT, messages.expectedPeopleMax),
    side: z.enum(["BRIDE", "GROOM", "MUTUAL", "UNSPECIFIED"]),
    groupId: z
      .string()
      .refine((value) => groupKind.safeParse(value).success)
      .nullable(),
    phone: createPhoneSchema(messages),
    note: z.string().trim().max(2000, messages.noteMax).nullable(),
    dietaryNote: z.string().trim().max(DIETARY_NOTE_MAX).nullable().optional(),
    email: z.union([z.email({ error: messages.emailInvalid }), z.literal("")]).nullable(),
  });
}

const defaultGuestValidationMessages: PlanningGuestValidationMessages = {
  nameRequired: "Vui lòng nhập tên người nhận.",
  nameMax: "Tên người nhận không được vượt quá 150 ký tự.",
  honorificMax: "Xưng hô không được vượt quá 50 ký tự.",
  phoneMax: "Số điện thoại không được vượt quá 30 ký tự.",
  phoneInvalid:
    "Số điện thoại cần có 7–15 chữ số; có thể dùng dấu +, khoảng trắng, dấu chấm, gạch nối hoặc ngoặc.",
  noteMax: "Ghi chú không được vượt quá 2.000 ký tự.",
  emailInvalid: "Email không hợp lệ.",
  versionInvalid: "Phiên bản thông tin không hợp lệ.",
  expectedPeopleMin: "Cần có ít nhất một chỗ mời.",
  expectedPeopleMax: PARTY_RECEPTION_PLACES_MESSAGE,
};

export const planningGuestUpdateSchema = createPlanningGuestUpdateSchema(
  defaultGuestValidationMessages,
);
export type PlanningGuestUpdate = z.infer<typeof planningGuestUpdateSchema>;
export const planningGuestCreateSchema = createPlanningGuestCreateSchema(
  defaultGuestValidationMessages,
);
export type PlanningGuestCreate = z.infer<typeof planningGuestCreateSchema>;
export const sideLabels = {
  BRIDE: "Nhà gái",
  GROOM: "Nhà trai",
  MUTUAL: "Chung",
  UNSPECIFIED: "Chưa xác định",
};
export function importBody(
  rows: CoupleRow[],
  rowAllocations?: Record<number, PlanningImportReceptionAllocation[]>,
  defaultReceptionIds?: string[],
) {
  if (rows.some((row) => row.errors.length))
    throw new Error("Sửa hoặc loại các dòng lỗi trước khi kiểm tra.");
  return {
    ...(defaultReceptionIds ? { defaultReceptionIds } : {}),
    rows: rows.map((r) => {
      const firstLine = r.people?.[0]?.line ?? r.line;
      const payloadLine = (line: number) =>
        line === firstLine ? r.line : line === r.line ? firstLine : line;
      const allocations = rowAllocations?.[r.line];
      return {
        rowNumber: r.line,
        recipientName: r.values[0],
        honorific: r.values[1] || null,
        expectedPeople: r.defaulted ? null : r.expected,
        side:
          ({ "Nhà gái": "BRIDE", "Nhà trai": "GROOM", Chung: "MUTUAL" } as Record<string, string>)[
            r.values[3] ?? ""
          ] ?? null,
        group: r.values[4]
          ? groupKind.parse(
              Object.entries(groupLabels).find(([, label]) => label === r.values[4])?.[0],
            )
          : null,
        phone: r.values[5] || null,
        email: r.values[7] || null,
        note: r.values[6] || null,
        ...(r.people
          ? {
              members: r.people
                .filter((person) => person.line !== firstLine)
                .map((person) => ({
                  rowNumber: payloadLine(person.line),
                  fullName: person.values[0] ?? "",
                  honorific: person.values[1] || null,
                  side:
                    (
                      { "Nhà gái": "BRIDE", "Nhà trai": "GROOM", Chung: "MUTUAL" } as Record<
                        string,
                        string
                      >
                    )[person.values[3] ?? ""] ?? "UNSPECIFIED",
                  group: person.values[4]
                    ? groupKind.parse(
                        Object.entries(groupLabels).find(
                          ([, label]) => label === person.values[4],
                        )?.[0],
                      )
                    : "OTHER",
                  note: person.values[6] || null,
                  phone: person.values[5] || null,
                  email: person.values[7] || null,
                })),
            }
          : {}),
        ...(allocations
          ? {
              receptionAllocations: allocations.map((allocation) => ({
                ...allocation,
                ...(allocation.memberRowNumbers
                  ? { memberRowNumbers: allocation.memberRowNumbers.map(payloadLine) }
                  : {}),
              })),
            }
          : {}),
      };
    }),
  };
}
const path = (id: string, receptionId?: string) =>
  `/weddings/${encodeURIComponent(id)}${receptionId ? `/receptions/${encodeURIComponent(receptionId)}` : ""}/guest-planning`;
export function importGuests(
  api: ApiClient,
  id: string,
  body: PlanningImportCommit,
  key: string,
  receptionId?: string,
) {
  return api.request(`${path(id, receptionId)}/imports`, {
    method: "POST",
    body,
    headers: { "Idempotency-Key": key },
    schema: importResultSchema,
  });
}
export function checkImportGuests(
  api: ApiClient,
  id: string,
  rows: CoupleRow[],
  decisions?: PlanningImportDecision[],
  rowAllocations?: Record<number, PlanningImportReceptionAllocation[]>,
  defaultReceptionIds?: string[],
  receptionId?: string,
) {
  return api.request(`${path(id, receptionId)}/imports/check`, {
    method: "POST",
    body: { ...importBody(rows, rowAllocations, defaultReceptionIds), decisions },
    schema: importPreviewSchema,
  });
}
export function getPlanningCapacity(
  api: ApiClient,
  id: string,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return api.request(`${path(id, receptionId)}/capacity`, {
    signal,
    schema: z.object({
      remaining: z.number().nullable(),
      limit: z.number().nullable(),
      allocated: z.number(),
    }),
  });
}

const manualGuestCapacitySchema = z.object({
  weddingRemaining: z.number().int().nullable(),
  planRemaining: z.number().int().nullable(),
  receptionRemaining: z.record(z.string(), z.number().int().nullable()),
});

export type ManualGuestCapacity = z.infer<typeof manualGuestCapacitySchema>;
export type ManualGuestInvitations = {
  companions: string[];
  receptions: { receptionId: string; companionIndexes: number[]; unnamedPlaces: number }[];
};

export function getManualGuestCapacity(
  api: ApiClient,
  id: string,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return api.request(`${path(id, receptionId)}/manual-capacity`, {
    signal,
    schema: manualGuestCapacitySchema,
  });
}

export function listPlanningGuests(
  api: ApiClient,
  id: string,
  page: number,
  search: string,
  signal?: AbortSignal,
  archivedOnly = false,
  filters: { side?: string; groupId?: string; receptionId?: string } = {},
) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "20",
    search,
    archivedOnly: String(archivedOnly),
  });
  if (filters.side) params.set("side", filters.side);
  if (filters.groupId) params.set("group", filters.groupId);
  return api.request(`${path(id, filters.receptionId)}/guests?${params}`, {
    signal,
    schema: z.object({
      items: z.array(planningGuestSchema),
      page: z.number(),
      pageSize: z.number(),
      totalItems: z.number(),
    }),
  });
}
export function getPlanningGuest(
  api: ApiClient,
  id: string,
  guestId: string,
  signal?: AbortSignal,
  includeArchived = false,
  receptionId?: string,
) {
  return api.request(
    `${path(id, receptionId)}/guests/${encodeURIComponent(guestId)}${includeArchived ? "?includeArchived=true" : ""}`,
    {
      signal,
      schema: planningDetailSchema,
    },
  );
}

export function updatePlanningGuest(
  api: ApiClient,
  id: string,
  guestId: string,
  input: PlanningGuestUpdate & { confirmDuplicate?: boolean },
  receptionId?: string,
) {
  const { confirmDuplicate, ...parsedInput } = input;
  return api.request(`${path(id, receptionId)}/guests/${encodeURIComponent(guestId)}`, {
    method: "PUT",
    body: (({ groupId, ...rest }) => ({
      ...rest,
      group: groupId ?? "OTHER",
      ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
    }))(planningGuestUpdateSchema.parse(parsedInput)),
    schema: planningGuestSchema,
  });
}

export function createPlanningGuest(
  api: ApiClient,
  id: string,
  input: PlanningGuestCreate,
  key: string,
  receptionId?: string,
  invitations?: ManualGuestInvitations,
  options?: {
    companions?: string[];
    memberDetails?: {
      fullName: string;
      side?: string;
      group?: string;
      note?: string;
      dietaryNote?: string;
      phone?: string;
      email?: string;
      honorific?: string;
    }[];
    confirmDuplicate?: boolean;
  },
) {
  return api.request(
    receptionId
      ? `/weddings/${id}/receptions/${receptionId}/guest-planning/guests`
      : `${path(id)}/guests`,
    {
      method: "POST",
      body: (({ groupId, ...rest }) => ({
        ...rest,
        group: groupId ?? "OTHER",
        ...(invitations ? { invitations } : {}),
        ...(options?.memberDetails?.length ? { memberDetails: options.memberDetails } : {}),
        ...(options?.companions && options.companions.length > 0
          ? { companions: options.companions }
          : {}),
        ...(options?.confirmDuplicate ? { confirmDuplicate: true } : {}),
      }))(planningGuestCreateSchema.parse(input)),
      headers: { "Idempotency-Key": key },
      schema: planningGuestSchema,
    },
  );
}

export function archivePlanningGuest(
  api: ApiClient,
  id: string,
  guestId: string,
  expectedVersion: number,
  receptionId?: string,
) {
  return api.request(
    `${path(id, receptionId)}/guests/${encodeURIComponent(guestId)}?${new URLSearchParams({ expectedVersion: String(expectedVersion) })}`,
    {
      method: "DELETE",
      schema: z.object({ id: z.string(), version: z.number(), archivedAt: z.string() }),
    },
  );
}

export async function listPlanningGroups(
  api: ApiClient,
  id: string,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return api.request(`${path(id, receptionId)}/groups`, {
    signal,
    schema: z.object({ isWeddingWide: z.boolean(), items: z.array(group) }),
  });
}

export function restorePlanningGuest(
  api: ApiClient,
  id: string,
  guestId: string,
  expectedVersion: number,
  receptionId?: string,
  confirmDuplicate = false,
) {
  const params = new URLSearchParams({ expectedVersion: String(expectedVersion) });
  if (confirmDuplicate) params.set("confirmDuplicate", "true");
  return api.request(
    `${path(id, receptionId)}/guests/${encodeURIComponent(guestId)}/restore?${params}`,
    {
      method: "POST",
      schema: planningGuestSchema,
    },
  );
}

export function exportPlanningGuestsCsv(
  api: ApiClient,
  id: string,
  receptionId: string,
  filters: { search?: string; side?: string; groupId?: string; archivedOnly?: boolean } = {},
) {
  const params = new URLSearchParams();
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  if (filters.side) params.set("side", filters.side);
  if (filters.groupId) params.set("group", filters.groupId);
  if (filters.archivedOnly) params.set("archivedOnly", "true");
  const query = params.toString();
  return api.download(`${path(id, receptionId)}/guests/export${query ? `?${query}` : ""}`);
}

export const weddingGuestReceptionStatusSchema = z.object({
  receptionId: z.string(),
  receptionType: z.string(),
  receptionInvitationId: z.string().nullable(),
  expectedPeople: z.number(),
  rsvpStatus: z.string().nullable(),
  confirmedPartySize: z.number(),
  maybePartySize: z.number(),
  invitationPath: z.string().nullable(),
  invitationSent: z.boolean().optional().default(false),
  phase: z
    .enum(["NOT_INVITED", "NOT_OPEN", "OPEN", "LOCKED", "EXPIRED", "CLOSED"])
    .default("NOT_OPEN"),
  rsvpDeadline: z.string().nullable().optional(),
  unnamedSlots: z.number().default(0),
  additionalGuestAllowance: z.number().int().nonnegative().optional(),
  unregisteredSlots: z.number().int().nonnegative().default(0),
  unnamedConfirmed: z.number().default(0),
  version: z.number().default(0),
  lockedSeparately: z.boolean().default(false),
  declinedPartySize: z.number().default(0),
  handDelivered: z.boolean().optional().default(false),
  handDeliveredAt: z.string().nullable().optional().default(null),
  deliveryPreference: z
    .enum(["UNASSIGNED", "ONLINE", "PRINTED", "BOTH"])
    .optional()
    .default("UNASSIGNED"),
  printedExportedAt: z.string().nullable().optional().default(null),
  linkSharedAt: z.string().nullable().optional().default(null),
});
export const weddingGuestMemberSchema = z.object({
  key: z.string(),
  fullName: z.string(),
  role: z.string(),
  phone: z.string().nullish(),
  email: z.string().nullish(),
  honorific: z.string().nullish(),
  side: z.string().nullish(),
  group: groupKind.nullish(),
  note: z.string().nullish(),
  dietaryNote: z.string().nullish(),
  statusByReception: z.record(z.string(), z.string()),
});
export const weddingGuestRowSchema = z.object({
  partyName: z.string().nullish(),
  id: z.string(),
  version: z.number(),
  recipientName: z.string(),
  honorific: z.string().nullable(),
  side: z.string(),
  group: groupKind,
  phone: z.string().nullable(),
  email: z.string().nullable(),
  note: z.string().nullable(),
  totalSlots: z.number(),
  totalConfirmed: z.number(),
  published: z.boolean().default(false),
  receptions: z.array(weddingGuestReceptionStatusSchema),
  members: z.array(weddingGuestMemberSchema),
  invitationPath: z.string().nullable().optional(),
});
export const weddingGuestListSummarySchema = z.object({
  namedGuests: z.number().default(0),
  totalGuests: z.number(),
  totalInvitations: z.number(),
  totalSlots: z.number(),
  totalConfirmed: z.number(),
  attendingCount: z.number(),
  maybeCount: z.number(),
  declinedCount: z.number(),
  pendingCount: z.number(),
  incompleteRsvpParties: z.number().default(0),
  incompleteRsvpSlots: z.number().default(0),
  uniqueAttendingGuests: z.number().default(0),
  filteredSlots: z.number().default(0),
  archivedParties: z.number().default(0),
});
export const weddingGuestListPageSchema = z.object({
  summary: weddingGuestListSummarySchema,
  items: z.array(weddingGuestRowSchema),
  page: z.number(),
  pageSize: z.number(),
  totalItems: z.number(),
});
export type WeddingGuestRow = z.infer<typeof weddingGuestRowSchema>;
export type WeddingGuestListPage = z.infer<typeof weddingGuestListPageSchema>;

export function listWeddingGuests(
  api: ApiClient,
  id: string,
  page: number,
  search: string,
  signal?: AbortSignal,
  filters: {
    side?: string;
    groupId?: string;
    receptionId?: string;
    scopedReceptionId?: string;
    status?: string;
    delivery?: string;
  } = {},
) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "20",
    search,
  });
  if (filters.side) params.set("side", filters.side);
  if (filters.groupId) params.set("group", filters.groupId);
  if (filters.receptionId) params.set("receptionId", filters.receptionId);
  if (filters.status) params.set("status", filters.status);
  if (filters.delivery) params.set("delivery", filters.delivery);
  return api.request(`${path(id, filters.scopedReceptionId)}/wedding-guests?${params}`, {
    signal,
    schema: weddingGuestListPageSchema,
  });
}

export function setWeddingGuestReceptions(
  api: ApiClient,
  id: string,
  weddingGuestId: string,
  allocations: PlanningImportReceptionAllocation[],
  expectedVersion?: number,
  receptionVersions?: Record<string, number>,
  scopedReceptionId?: string,
) {
  return api.request(
    `${path(id, scopedReceptionId)}/wedding-guests/${encodeURIComponent(weddingGuestId)}/receptions`,
    {
      method: "PUT",
      body: { allocations, expectedVersion, receptionVersions },
      schema: weddingGuestRowSchema,
    },
  );
}

export function toggleMemberReception(
  api: ApiClient,
  id: string,
  weddingGuestId: string,
  memberKey: string,
  receptionId: string,
  invited: boolean,
  attendanceStatus?: "ATTENDING" | "MAYBE" | "DECLINED" | "PENDING",
  expectedVersion?: number,
  scopedReceptionId?: string,
) {
  return api.request(
    `${path(id, scopedReceptionId)}/wedding-guests/${encodeURIComponent(weddingGuestId)}/member-reception`,
    {
      method: "PUT",
      body: { memberKey, receptionId, invited, attendanceStatus, expectedVersion },
      schema: weddingGuestRowSchema,
    },
  );
}

export function listImportTasks(api: ApiClient, id: string, receptionId?: string) {
  return api.request(`${path(id, receptionId)}/imports/tasks`, {
    schema: z.array(importTaskSchema),
  });
}
export function resolveImportTask(
  api: ApiClient,
  id: string,
  taskId: string,
  resolved: boolean,
  receptionId?: string,
) {
  return api.request(
    `${path(id, receptionId)}/imports/tasks/${encodeURIComponent(taskId)}?resolved=${resolved}`,
    { method: "PUT", schema: z.unknown() },
  );
}

export function createPartyMember(
  api: ApiClient,
  weddingId: string,
  partyId: string,
  fullName: string,
  requestId: string,
  receptionId?: string,
  details?: {
    honorific?: string;
    side?: string;
    group?: string;
    note?: string;
    dietaryNote?: string;
    phone?: string;
    email?: string;
  },
) {
  return api.request(
    `${path(weddingId, receptionId)}/wedding-guests/${encodeURIComponent(partyId)}/members`,
    {
      method: "POST",
      body: { fullName, requestId, ...details },
      schema: z.object({ id: z.uuid(), partyId: z.uuid(), fullName: z.string() }),
    },
  );
}

export function getParty(
  api: ApiClient,
  weddingId: string,
  partyId: string,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return api.request(
    `${path(weddingId, receptionId)}/wedding-guests/${encodeURIComponent(partyId)}`,
    {
      signal,
      schema: weddingGuestRowSchema,
    },
  );
}
export type PartyUpdate = Pick<
  WeddingGuestRow,
  "recipientName" | "honorific" | "side" | "group" | "phone" | "email" | "note"
> & {
  expectedVersion: number;
  memberId?: string;
  confirmDuplicate?: boolean;
  dietaryNote?: string | null;
};
export function renameParty(
  api: ApiClient,
  weddingId: string,
  partyId: string,
  expectedVersion: number,
  name: string | null,
  receptionId?: string,
) {
  return api.request(
    `${path(weddingId, receptionId)}/wedding-guests/${encodeURIComponent(partyId)}/name`,
    { method: "PUT", body: { expectedVersion, name }, schema: weddingGuestRowSchema },
  );
}

export function updateParty(
  api: ApiClient,
  weddingId: string,
  partyId: string,
  input: PartyUpdate,
  receptionId?: string,
) {
  return api.request(
    `${path(weddingId, receptionId)}/wedding-guests/${encodeURIComponent(partyId)}`,
    {
      method: "PUT",
      body: input,
      schema: weddingGuestRowSchema,
    },
  );
}

export function removePartyMember(
  api: ApiClient,
  weddingId: string,
  partyId: string,
  memberId: string,
  expectedVersion: number,
  receptionId?: string,
) {
  return api.request(
    `${path(weddingId, receptionId)}/wedding-guests/${encodeURIComponent(partyId)}/members/${encodeURIComponent(memberId)}?expectedVersion=${expectedVersion}`,
    { method: "DELETE", schema: z.unknown() },
  );
}
export function setPartyRsvpLock(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  invitationId: string,
  locked: boolean,
) {
  return api.request(`/weddings/${weddingId}/receptions/${receptionId}/rsvps/locks`, {
    method: "PUT",
    body: { locked, guestIds: [invitationId] },
    schema: z.unknown(),
  });
}

const copyDuplicateCandidateSchema = z.object({
  partyId: z.string(),
  guestId: z.string().nullable().optional(),
  recipientName: z.string(),
  phone: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  group: groupKind,
  matchedFields: z.array(z.string()),
  conflictingFields: z.array(z.string()),
});

const copyGuestPreviewRowSchema = z.object({
  sourcePartyId: z.string(),
  sourceInvitationId: z.string(),
  recipientName: z.string(),
  honorific: z.string().nullable().optional(),
  side: z.string(),
  sourceGroup: groupKind,
  effectiveTargetGroup: groupKind,
  phone: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  sourceExpectedPeople: z.number().int(),
  targetExpectedPeople: z.number().int(),
  copiedMembers: z.array(z.string()),
  status: z.enum(["NEW", "WARNING", "NEED_DECISION", "ERROR"]),
  reasons: z.array(z.string()),
  targetDuplicates: z.array(copyDuplicateCandidateSchema),
  errorCode: z.string().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
});

const copyGuestsPreviewSchema = z.object({
  sourceReceptionId: z.string(),
  sourceReceptionName: z.string(),
  targetReceptionId: z.string(),
  targetReceptionName: z.string(),
  totalParties: z.number().int(),
  proposedPlaces: z.number().int(),
  quotaRemaining: z.number().int().nullable(),
  targetCapacityRemaining: z.number().int().nullable(),
  weddingCapacityRemaining: z.number().int().nullable(),
  rows: z.array(copyGuestPreviewRowSchema),
});

const copyGuestsResultSchema = z.object({
  copyBatchId: z.string(),
  sourceReceptionId: z.string(),
  targetReceptionId: z.string(),
  createdPartyCount: z.number().int(),
  createdPlaceCount: z.number().int(),
  skippedCount: z.number().int(),
  createdInvitationIds: z.array(z.string()),
});

export type CopyGuestDecision = {
  sourcePartyId: string;
  action: "CREATE_SEPARATE" | "SKIP";
};

export type CopyGuestsRequest = {
  sourceReceptionId: string;
  partyIds?: string[];
  copyContacts?: boolean;
  copyMembers?: boolean;
  keepExpectedPeople?: boolean;
  targetGroupOverride?: z.infer<typeof groupKind> | null;
  decisions?: CopyGuestDecision[];
};

export type CopyGuestPreviewRow = z.infer<typeof copyGuestPreviewRowSchema>;
export type CopyGuestsPreview = z.infer<typeof copyGuestsPreviewSchema>;
export type CopyGuestsResult = z.infer<typeof copyGuestsResultSchema>;

export function previewCopyGuests(
  api: ApiClient,
  weddingId: string,
  targetReceptionId: string,
  body: CopyGuestsRequest,
  signal?: AbortSignal,
) {
  return api.request(`${path(weddingId, targetReceptionId)}/copy/preview`, {
    method: "POST",
    body,
    signal,
    schema: copyGuestsPreviewSchema,
  });
}

export function copyGuestsFromReception(
  api: ApiClient,
  weddingId: string,
  targetReceptionId: string,
  body: CopyGuestsRequest,
  idempotencyKey: string,
) {
  return api.request(`${path(weddingId, targetReceptionId)}/copy`, {
    method: "POST",
    body,
    headers: { "Idempotency-Key": idempotencyKey },
    schema: copyGuestsResultSchema,
  });
}

const revokeGuestInvitationTokenResultSchema = z.object({
  guestId: z.string().uuid(),
  version: z.number().int().positive(),
  invitationPath: z.string().min(1),
  revokedAt: z.string(),
  hadPrintedCard: z.boolean().optional().default(false),
});
export type RevokeGuestInvitationTokenResult = z.infer<
  typeof revokeGuestInvitationTokenResultSchema
>;

export function revokePlanningGuestToken(
  api: ApiClient,
  weddingId: string,
  guestId: string,
  expectedVersion: number,
  receptionId?: string,
) {
  return api.request(`${path(weddingId, receptionId)}/guests/${guestId}/revoke-token`, {
    method: "POST",
    body: { expectedVersion },
    schema: revokeGuestInvitationTokenResultSchema,
  });
}
