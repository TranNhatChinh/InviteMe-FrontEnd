import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
import { env } from "@/core/config/env";
import { resolveMediaUrl } from "@/core/config/media-url";
import { mapCardMedia, printCardSchema, type PrintCard } from "@/shared/print-card/document";

const nullable = z.string().nullish();
const resolve = (src: string) => resolveMediaUrl(src) ?? src;

/** Pictures are stored by path so a saved card keeps working when the API address changes. */
function toStoredSource(src: string) {
  try {
    const url = new URL(src);
    const own = env.apiUrl ? url.origin === new URL(env.apiUrl).origin : false;
    if (
      url.pathname.startsWith("/media/") &&
      (own || /^(localhost|127\.0\.0\.1)$/.test(url.hostname))
    )
      return url.pathname;
  } catch {
    /* Relative paths are already portable. */
  }
  return src;
}

export const storedCard = (card: PrintCard) => mapCardMedia(card, toStoredSource);

export const printDocumentSchema = printCardSchema.transform((card) => mapCardMedia(card, resolve));

export const printDesignSchema = z.object({
  id: z.string(),
  cardType: z.enum(["FLAT", "BIFOLD", "TRIFOLD"]),
  size: z.string(),
  version: z.number().int(),
  document: printDocumentSchema,
  isActive: z.boolean(),
  finalizedVersion: z.number().int(),
  finalizedAt: nullable,
  hasUnfinalizedChanges: z.boolean(),
  outdated: z.boolean(),
  updatedAt: z.string(),
});
export type PrintDesign = z.infer<typeof printDesignSchema>;

const giftRole = z.enum(["BRIDE", "GROOM"]);
const imageUrl = nullable.transform((value) => (value ? resolve(value) : null));

export const printWorkspaceSchema = z.object({
  designs: z.array(printDesignSchema),
  onlinePublished: z.boolean(),
  coupleNames: nullable,
  invitationTitle: z.string(),
  startsAt: nullable,
  timezone: z.string(),
  venueName: nullable,
  venueAddress: nullable,
  sampleQrSvg: z.string(),
  giftOptions: z.array(
    z.object({
      role: giftRole,
      mode: z.enum(["LINKED", "MANUAL", "UPLOADED"]),
      bankName: nullable,
      accountNumber: nullable,
      accountName: nullable,
      imageUrl,
      sampleQrSvg: nullable,
      available: z.boolean(),
      unavailableReason: nullable,
    }),
  ),
  guests: z.array(
    z.object({
      id: z.string(),
      recipientName: z.string(),
      honorific: nullable,
      recipientLabel: z.string(),
      wordingContent: z.string(),
      missingHonorific: z.boolean().optional(),
    }),
  ),
  reprintGuestIds: z.array(z.string()),
});
export type PrintWorkspace = z.infer<typeof printWorkspaceSchema>;

/** Selected guests whose card shows a name without any form of address in front of it. */
export const namesPrintedBare = (guests: PrintWorkspace["guests"], selectedIds: string[]) =>
  guests
    .filter(
      (guest) =>
        selectedIds.includes(guest.id) && (guest.missingHonorific ?? !guest.honorific?.trim()),
    )
    .map((guest) => guest.recipientName);

export const printedGiftQrSchema = z.object({
  role: giftRole,
  mode: z.string(),
  bankName: nullable,
  accountNumber: nullable,
  accountName: nullable,
  imageUrl,
  qrSvg: nullable,
  code: nullable,
});

export const printDesignKey = (weddingId: string, receptionId: string) => [
  "print-design",
  weddingId,
  receptionId,
];

const path = (weddingId: string, receptionId: string) =>
  `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/print-design`;

export const getPrintWorkspace = (
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) =>
  api.request(path(weddingId, receptionId), {
    ...(signal ? { signal } : {}),
    schema: printWorkspaceSchema,
  });

export const savePrintDesign = (
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  document: PrintCard,
  expectedVersion: number,
) =>
  api.request(path(weddingId, receptionId), {
    method: "PUT",
    body: { document: storedCard(document), expectedVersion },
    schema: printDesignSchema,
  });

export const finalizePrintDesign = (
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: { cardType: string; size: string; expectedVersion: number },
) =>
  api.request(`${path(weddingId, receptionId)}/finalize`, {
    method: "POST",
    body: input,
    schema: printDesignSchema,
  });

export const copyPrintDesign = (
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: { sourceReceptionId: string; cardType: string; size: string; expectedVersion: number },
) =>
  api.request(`${path(weddingId, receptionId)}/copy`, {
    method: "POST",
    body: input,
    schema: printDesignSchema,
  });
