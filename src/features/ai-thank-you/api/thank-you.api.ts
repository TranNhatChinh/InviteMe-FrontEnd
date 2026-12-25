import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
import { loadAllMessageRecipients } from "@/shared/lib/message-recipients";
import { groupKind, groupLabels } from "@/shared/lib/planning-groups";

export const thankYouTemplateSchema = z.object({
  id: z.string(),
  weddingId: z.string(),
  content: z.string(),
  tone: z.string(),
  language: z.string(),
  status: z.enum(["DRAFT", "APPROVED"]),
  model: z.string(),
  inputTokens: z.number().nullable(),
  outputTokens: z.number().nullable(),
  usedFallback: z.boolean(),
  version: z.number(),
  createdBy: z.string(),
  approvedBy: z.string().nullable(),
  approvedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  includesGiftAmount: z.boolean(),
});
export type ThankYouTemplate = z.infer<typeof thankYouTemplateSchema>;

export const thankYouBatchSchema = z.object({
  id: z.string(),
  status: z.string(),
  totalCount: z.number(),
  sentCount: z.number(),
  failedCount: z.number(),
  pendingCount: z.number(),
  acceptedCount: z.number().optional(),
  deliveredCount: z.number().optional(),
  unknownCount: z.number().optional(),
  simulatedCount: z.number().optional(),
  receptionId: z.string().nullable().optional(),
  receptionTypeSnapshot: z.string().nullable().optional(),
  createdAt: z.string(),
  jobs: z.array(
    z.object({
      id: z.string(),
      messageId: z.string().nullable(),
      templateId: z.string().nullable(),
      guestId: z.string(),
      channel: z.string(),
      recipient: z.string(),
      status: z.string(),
      attemptCount: z.number(),
      sentAt: z.string().nullable(),
      errorCode: z.string().nullable(),
      providerAcceptedAt: z.string().nullable().optional(),
      deliveredAt: z.string().nullable().optional(),
    }),
  ),
});
export const thankYouBatchSummarySchema = z.object({
  id: z.string(),
  status: z.string(),
  channels: z.array(z.string()),
  totalCount: z.number(),
  sentCount: z.number(),
  failedCount: z.number(),
  pendingCount: z.number(),
  acceptedCount: z.number().optional(),
  deliveredCount: z.number().optional(),
  unknownCount: z.number().optional(),
  simulatedCount: z.number().optional(),
  receptionId: z.string().nullable().optional(),
  receptionTypeSnapshot: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type ThankYouBatchSummary = z.infer<typeof thankYouBatchSummarySchema>;

export type ThankYouBatch = z.infer<typeof thankYouBatchSchema>;

const thankYouGuestPageSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      partyId: z.string().nullish(),
      receptionId: z.string().nullable().optional(),
      thankYouIdentityId: z.string().nullable().optional(),
      thankYouSendStatus: z.string().nullable().optional(),
      recipientName: z.string(),
      honorific: z.string().nullable().optional(),
      side: z.string(),
      group: z
        .union([groupKind, z.object({ name: z.string() })])
        .nullable()
        .transform((group) => (typeof group === "string" ? { name: groupLabels[group] } : group)),
      email: z.string().nullable().optional(),
      phone: z.string().nullable(),
    }),
  ),
  page: z.number(),
  pageSize: z.number(),
  totalItems: z.number(),
});
export type ThankYouGuestPage = z.infer<typeof thankYouGuestPageSchema>;
export type ThankYouRecipient = ThankYouGuestPage["items"][number];

const templatePageSchema = z.object({
  items: z.array(thankYouTemplateSchema),
  page: z.number(),
  pageSize: z.number(),
  totalCount: z.number(),
});
const templateBase = (weddingId: string) =>
  `/weddings/${encodeURIComponent(weddingId)}/ai/thank-you-templates`;
const messageBase = (weddingId: string) =>
  `/weddings/${encodeURIComponent(weddingId)}/ai/thank-you-messages`;

export function listThankYouGuests(
  api: ApiClient,
  weddingId: string,
  page: number,
  signal?: AbortSignal,
  pageSize = 20,
  receptionId?: string,
) {
  return api.request(
    `${messageBase(weddingId)}/recipients?${new URLSearchParams({ page: String(page), pageSize: String(pageSize), ...(receptionId ? { receptionId } : {}) })}`,
    { signal, schema: thankYouGuestPageSchema },
  );
}

export function listAllThankYouGuests(
  api: ApiClient,
  weddingId: string,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return loadAllMessageRecipients((page) =>
    listThankYouGuests(api, weddingId, page, signal, 100, receptionId),
  );
}

export function linkDuplicateThankYouGuests(api: ApiClient, weddingId: string, guestIds: string[]) {
  return api.request(`${messageBase(weddingId)}/recipients/link-duplicates`, {
    method: "POST",
    body: { guestIds },
    schema: z.object({ thankYouIdentityId: z.string() }),
  });
}

export function listThankYouTemplates(api: ApiClient, weddingId: string, signal?: AbortSignal) {
  return api.request(`${templateBase(weddingId)}?page=1&pageSize=100`, {
    signal,
    schema: templatePageSchema,
  });
}

export function generateThankYouTemplateOptions(
  api: ApiClient,
  weddingId: string,
  input: {
    guestIds: string[];
    includeGiftAmount: boolean;
    receptionId?: string;
    tone?: "WARM" | "FORMAL" | "FRIENDLY";
    variantCount?: 1 | 2 | 3;
    additionalInstructions?: string;
  },
) {
  const trimmedInstructions = input.additionalInstructions?.trim();
  if (!input.guestIds.length) {
    return api
      .request(`${templateBase(weddingId)}/generate`, {
        method: "POST",
        body: {
          includeGiftAmount: input.includeGiftAmount,
          ...(input.tone ? { tone: input.tone } : {}),
          ...(trimmedInstructions ? { additionalInstructions: trimmedInstructions } : {}),
        },
        schema: thankYouTemplateSchema,
      })
      .then((template) => [template]);
  }
  return api.request(`${templateBase(weddingId)}/generate-options`, {
    method: "POST",
    body: {
      guestIds: input.guestIds,
      includeGiftAmount: input.includeGiftAmount,
      ...(input.receptionId ? { receptionId: input.receptionId } : {}),
      ...(input.tone ? { tone: input.tone } : {}),
      ...(trimmedInstructions ? { additionalInstructions: trimmedInstructions } : {}),
      variantCount: input.variantCount ?? 1,
    },
    schema: z.array(thankYouTemplateSchema),
  });
}

export function deleteThankYouTemplate(
  api: ApiClient,
  weddingId: string,
  id: string,
  expectedVersion: number,
) {
  return api.request(
    `${templateBase(weddingId)}/${encodeURIComponent(id)}?expectedVersion=${encodeURIComponent(String(expectedVersion))}`,
    {
      method: "DELETE",
      schema: z.unknown(),
    },
  );
}

export function editThankYouTemplate(
  api: ApiClient,
  weddingId: string,
  id: string,
  input: { content: string; expectedVersion: number; includeGiftAmount: boolean },
) {
  return api.request(`${templateBase(weddingId)}/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: input,
    schema: thankYouTemplateSchema,
  });
}

/** Starts a new draft from a letter, which may be approved and locked, with revised wording. */
export function copyThankYouTemplate(
  api: ApiClient,
  weddingId: string,
  id: string,
  content: string,
) {
  return api.request(`${templateBase(weddingId)}/${encodeURIComponent(id)}/copy`, {
    method: "POST",
    body: { content },
    schema: thankYouTemplateSchema,
  });
}

export function approveThankYouTemplate(
  api: ApiClient,
  weddingId: string,
  id: string,
  expectedVersion: number,
) {
  return api.request(`${templateBase(weddingId)}/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    body: { expectedVersion },
    schema: thankYouTemplateSchema,
  });
}

export function previewThankYouTemplate(
  api: ApiClient,
  weddingId: string,
  id: string,
  guestId: string,
  /** Unsaved wording to preview in place of the stored letter. */
  content?: string,
) {
  return api.request(`${templateBase(weddingId)}/${encodeURIComponent(id)}/preview`, {
    method: "POST",
    body: { weddingGuestId: guestId, content },
    schema: z.object({
      templateId: z.string(),
      weddingGuestId: z.string(),
      guestName: z.string(),
      renderedContent: z.string(),
    }),
  });
}

export function queueThankYouTemplateMessages(
  api: ApiClient,
  weddingId: string,
  templateId: string,
  guestIds: string[],
  channels: string[],
  key: string,
  smsContent?: string,
  receptionId?: string,
  confirmReceptionsEnded = false,
  allowSeparateDuplicates = false,
) {
  return api.request(`${messageBase(weddingId)}/send`, {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: {
      templateId,
      guestIds,
      channels,
      smsContent,
      receptionId,
      confirmReceptionsEnded,
      ...(allowSeparateDuplicates ? { allowSeparateDuplicates: true } : {}),
    },
    schema: z.object({ id: z.string(), replayed: z.boolean() }),
  });
}

export function generateThankYouSms(
  api: ApiClient,
  weddingId: string,
  guestIds: string[],
  receptionId?: string,
  additionalInstructions?: string,
) {
  const trimmed = additionalInstructions?.trim();
  return api.request(`${messageBase(weddingId)}/sms/generate`, {
    method: "POST",
    body: {
      guestIds,
      receptionId,
      ...(trimmed ? { additionalInstructions: trimmed } : {}),
    },
    schema: z.object({ content: z.string() }),
  });
}

export function previewThankYouSms(
  api: ApiClient,
  weddingId: string,
  guestIds: string[],
  smsContent: string,
  receptionId?: string,
  signal?: AbortSignal,
) {
  return api.request(`${messageBase(weddingId)}/sms/preview`, {
    method: "POST",
    signal,
    body: { guestIds, smsContent, receptionId },
    schema: z.array(
      z.object({
        guestId: z.string(),
        guestName: z.string(),
        content: z.string(),
        encoding: z.string(),
        units: z.number(),
        segments: z.number(),
        hasPhone: z.boolean(),
      }),
    ),
  });
}

export function listThankYouBatches(
  api: ApiClient,
  weddingId: string,
  limit = 20,
  signal?: AbortSignal,
) {
  return api.request(
    `${messageBase(weddingId)}/batches?limit=${encodeURIComponent(String(limit))}`,
    {
      ...(signal ? { signal } : {}),
      schema: z.array(thankYouBatchSummarySchema),
    },
  );
}

export function getThankYouBatch(
  api: ApiClient,
  weddingId: string,
  batchId: string,
  signal?: AbortSignal,
) {
  return api.request(`${messageBase(weddingId)}/batches/${encodeURIComponent(batchId)}`, {
    signal,
    schema: thankYouBatchSchema,
  });
}

export function retryThankYouBatch(api: ApiClient, weddingId: string, batchId: string) {
  return api.request(`${messageBase(weddingId)}/batches/${encodeURIComponent(batchId)}/retry`, {
    method: "POST",
    schema: z.object({ retried: z.number() }),
  });
}

export function getPublicThankYou(api: ApiClient, token: string, signal?: AbortSignal) {
  return api.request(`/guest-thank-you/${encodeURIComponent(token)}`, {
    auth: "none",
    signal,
    schema: z.object({
      guestName: z.string(),
      weddingTitle: z.string(),
      content: z.string(),
      sentAt: z.string(),
    }),
  });
}

export function listThankYouReceptions(api: ApiClient, weddingId: string, signal?: AbortSignal) {
  return api.request(`/weddings/${encodeURIComponent(weddingId)}/receptions`, {
    signal,
    schema: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        status: z.enum(["ACTIVE", "DELETING", "FINALIZED"]),
      }),
    ),
  });
}
