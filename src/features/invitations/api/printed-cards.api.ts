import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
import {
  invitationHandDeliveryResultSchema,
  setInvitationHandDelivery,
  setInvitationHandDeliveryInputSchema,
  type InvitationHandDeliveryResult,
  type SetInvitationHandDeliveryInput,
} from "@/shared/api/invitation-hand-delivery";
import { groupKind } from "@/shared/lib/planning-groups";
import {
  printedStudioDocumentSchema,
  printedWordingPresetSchema,
  resolvePrintedStudioDocumentMedia,
} from "../utils/printed-studio-document";

export {
  invitationHandDeliveryResultSchema,
  setInvitationHandDelivery,
  setInvitationHandDeliveryInputSchema,
  type InvitationHandDeliveryResult,
  type SetInvitationHandDeliveryInput,
};

export const printedCardDeliveryFilters = [
  "ALL",
  "NOT_DELIVERED",
  "HAND_DELIVERED",
  "NOT_SENT_ANY",
] as const;

export type PrintedCardDeliveryFilter = (typeof printedCardDeliveryFilters)[number];

export const exportPrintedCardsInputSchema = z.object({
  guestIds: z.array(z.string().min(1)).max(500).nullish(),
  group: groupKind.nullish(),
  deliveryFilter: z.enum(printedCardDeliveryFilters).nullish(),
});

export type ExportPrintedCardsInput = z.infer<typeof exportPrintedCardsInputSchema>;

export const printedInvitationDesignPreviewSchema = z.object({
  weddingId: z.string(),
  receptionId: z.string(),
  published: z.boolean(),
  document: printedStudioDocumentSchema
    .nullish()
    .transform((doc) => (doc ? resolvePrintedStudioDocumentMedia(doc) : null)),
  wordingPresets: z.array(printedWordingPresetSchema).optional().default([]),
});

export type PrintedInvitationDesignPreview = z.infer<typeof printedInvitationDesignPreviewSchema>;

export function getPrintedInvitationDesignPreview(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) {
  return api.request(
    `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/invitations/print-cards/design-preview`,
    {
      ...(signal ? { signal } : {}),
      schema: printedInvitationDesignPreviewSchema,
    },
  );
}

export const printedInvitationCardSchema = z.object({
  guestId: z.string(),
  honorific: z.string().nullable(),
  recipientName: z.string(),
  group: groupKind,
  expectedPeople: z.number().int().nonnegative(),
  onlineSent: z.boolean(),
  handDeliveredAt: z.string().nullable(),
  invitationUrl: z.string(),
  qrSvg: z.string(),
  wordingContent: z.string().optional().default(""),
  recipientLabel: z.string().optional().default(""),
});

export type PrintedInvitationCard = z.infer<typeof printedInvitationCardSchema>;

export const printedInvitationCardBatchSchema = z.object({
  weddingId: z.string(),
  weddingTitle: z.string(),
  receptionId: z.string(),
  receptionType: z.string(),
  receptionName: z.string().nullable().optional(),
  invitationTitle: z.string().nullable().optional(),
  welcomeAt: z.string().nullable().optional(),
  mapUrl: z.string().nullable().optional(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  timezone: z.string(),
  venueName: z.string().nullable(),
  venueAddress: z.string().nullable(),
  document: printedStudioDocumentSchema
    .nullish()
    .transform((doc) => (doc ? resolvePrintedStudioDocumentMedia(doc) : null)),
  cards: z.array(printedInvitationCardSchema),
});

export type PrintedInvitationCardBatch = z.infer<typeof printedInvitationCardBatchSchema>;

export function exportPrintedInvitationCards(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: ExportPrintedCardsInput = {},
  signal?: AbortSignal,
) {
  const body = exportPrintedCardsInputSchema.parse(input);
  return api.request(
    `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/invitations/print-cards`,
    {
      method: "POST",
      body,
      ...(signal ? { signal } : {}),
      schema: printedInvitationCardBatchSchema,
    },
  );
}

export const printedCardTargetReceptionSchema = z.object({
  receptionId: z.string(),
  receptionInvitationId: z.string().nullable(),
  expectedPeople: z.number().int().nonnegative(),
  invitationSent: z.boolean().optional().default(false),
  handDelivered: z.boolean().optional().default(false),
  handDeliveredAt: z.string().nullable().optional().default(null),
});

export const printedCardTargetRowSchema = z.object({
  id: z.string(),
  recipientName: z.string(),
  honorific: z.string().nullable(),
  group: groupKind,
  phone: z.string().nullable(),
  email: z.string().nullable().optional().default(null),
  receptions: z.array(printedCardTargetReceptionSchema),
});

export const printedCardTargetPageSchema = z.object({
  items: z.array(printedCardTargetRowSchema),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  totalItems: z.number().int().nonnegative(),
});

export type PrintedCardTarget = {
  partyId: string;
  receptionId: string;
  receptionInvitationId: string;
  recipientName: string;
  honorific: string | null;
  group: z.infer<typeof groupKind>;
  phone: string | null;
  email: string | null;
  expectedPeople: number;
  invitationSent: boolean;
  handDelivered: boolean;
  handDeliveredAt: string | null;
};

const TARGET_PAGE_SIZE = 100;
const MAX_TARGET_PAGES = 10;

export async function listReceptionInvitationTargets(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
): Promise<PrintedCardTarget[]> {
  const seenParties = new Set<string>();
  const targets: PrintedCardTarget[] = [];
  let fetchedRows = 0;

  for (let page = 1; page <= MAX_TARGET_PAGES; page++) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(TARGET_PAGE_SIZE),
      receptionId,
    });
    const response = await api.request(
      `/weddings/${encodeURIComponent(weddingId)}/guest-planning/wedding-guests?${params}`,
      {
        ...(signal ? { signal } : {}),
        schema: printedCardTargetPageSchema,
      },
    );

    fetchedRows += response.items.length;
    for (const row of response.items) {
      if (seenParties.has(row.id)) continue;
      seenParties.add(row.id);
      const reception = row.receptions.find(
        (item) => item.receptionId === receptionId && item.receptionInvitationId !== null,
      );
      if (!reception?.receptionInvitationId) continue;
      targets.push({
        partyId: row.id,
        receptionId,
        receptionInvitationId: reception.receptionInvitationId,
        recipientName: row.recipientName,
        honorific: row.honorific,
        group: row.group,
        phone: row.phone,
        email: row.email ?? null,
        expectedPeople: reception.expectedPeople,
        invitationSent: reception.invitationSent,
        handDelivered: reception.handDelivered,
        handDeliveredAt: reception.handDeliveredAt ?? null,
      });
    }

    if (response.items.length === 0 || fetchedRows >= response.totalItems) {
      break;
    }
  }

  return targets;
}
