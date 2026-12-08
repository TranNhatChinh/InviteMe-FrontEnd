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
});

export type PrintedInvitationCard = z.infer<typeof printedInvitationCardSchema>;

export const printedInvitationCardBatchSchema = z.object({
  weddingId: z.string(),
  weddingTitle: z.string(),
  receptionId: z.string(),
  receptionType: z.enum(["GROOM", "BRIDE", "JOINT"]),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  timezone: z.string(),
  venueName: z.string().nullable(),
  venueAddress: z.string().nullable(),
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
