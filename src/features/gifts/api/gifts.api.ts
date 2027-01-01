import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

export const giftBankAccountSchema = z.object({
  id: z.string(),
  bankBin: z.string(),
  bankName: z.string(),
  accountNumber: z.string(),
  accountName: z.string(),
  label: z.string().nullable(),
  /** Linked through SePay Bank Hub: transfers into it are confirmed automatically. */
  bankHubLinked: z.boolean().optional().default(false),
  showInInvitation: z.boolean().optional().default(true),
});
export type GiftBankAccount = z.infer<typeof giftBankAccountSchema>;
const bank = giftBankAccountSchema;
const guestGift = z.object({
  id: z.string(),
  code: z.string().nullable(),
  amount: z.number().nullable(),
  status: z.string(),
  message: z.string().nullable(),
  messagePublic: z.boolean(),
  account: bank.nullable(),
  qrImageUrl: z.string().nullable(),
  transferContent: z.string().nullable(),
  createdAt: z.string(),
  expiresAt: z.string(),
  paidAt: z.string().nullable(),
  notice: z.string().nullable(),
});
export const guestGiftPageSchema = z.object({
  manualQrCards: z
    .array(
      z.object({
        role: z.enum(["BRIDE", "GROOM"]),
        bankBin: z.string(),
        bankName: z.string(),
        accountNumber: z.string(),
        accountName: z.string(),
        qrImageUrl: z.string(),
      }),
    )
    .nullish()
    .transform((v) => v ?? []),
  mode: z.enum(["UPLOADED", "LINKED", "MANUAL"]).optional().default("LINKED"),
  uploadedQrCards: z
    .array(z.object({ role: z.enum(["BRIDE", "GROOM"]), imageUrl: z.string() }))
    .nullable()
    .optional()
    .transform((v) => v ?? []),
  recipientName: z.string(),
  weddingTitle: z.string(),
  accounts: z.array(bank),
  suggestedAmounts: z.array(z.number()),
  minAmount: z.number(),
  maxAmount: z.number(),
  myGifts: z.array(guestGift),
  qrEnabled: z.boolean().optional().default(true),
  qrCards: z
    .array(z.object({ account: bank, qrImageUrl: z.string(), transferContent: z.string() }))
    .optional()
    .default([]),
});
export type GuestGiftPage = z.infer<typeof guestGiftPageSchema>;
export type GuestGift = z.infer<typeof guestGift>;
export const giftSummarySchema = z.object({
  totalReceived: z.number(),
  receivedCount: z.number(),
  qrTotal: z.number(),
  qrCount: z.number(),
  cashTotal: z.number(),
  cashCount: z.number(),
  transferTotal: z.number(),
  transferCount: z.number(),
  waiting: z.number(),
  claimed: z.number(),
  expired: z.number(),
  amountMismatches: z.number(),
  needsReview: z.number(),
  accounts: z.number(),
});
export type GiftSummary = z.infer<typeof giftSummarySchema>;
export const giftLedgerSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      receptionInvitationId: z.string().nullable(),
      giverName: z.string(),
      method: z.string(),
      status: z.string(),
      confirmation: z.string().nullable(),
      code: z.string().nullable(),
      amountExpected: z.number().nullable(),
      amountReceived: z.number().nullable(),
      amountMismatch: z.boolean(),
      message: z.string().nullable(),
      messagePublic: z.boolean(),
      accountId: z.string().nullable(),
      createdAt: z.string(),
      claimedAt: z.string().nullable(),
      paidAt: z.string().nullable(),
      itemName: z.string().nullish(),
      itemQuantity: z.number().nullish(),
      receptionId: z.string().nullish(),
      receptionName: z.string().nullish(),
    }),
  ),
  page: z.number(),
  pageSize: z.number(),
  totalCount: z.number(),
});
export type GiftLedger = z.infer<typeof giftLedgerSchema>;
const host = (id: string) => `/weddings/${encodeURIComponent(id)}/gifts`;
export function setGiftAccountDisplay(
  api: ApiClient,
  weddingId: string,
  accountId: string,
  body: { showInInvitation: boolean; label?: string | null },
) {
  return api.request(`${host(weddingId)}/accounts/${encodeURIComponent(accountId)}/display`, {
    method: "PUT",
    body,
    schema: bank,
  });
}
export function getGiftAccounts(api: ApiClient, weddingId: string, signal?: AbortSignal) {
  return api.request(`${host(weddingId)}/accounts`, { signal, schema: z.array(bank) });
}
export function getGiftBanks(api: ApiClient, weddingId: string, signal?: AbortSignal) {
  return api.request(`${host(weddingId)}/banks`, {
    signal,
    schema: z.array(z.object({ bin: z.string(), name: z.string() })),
  });
}
export function addGiftAccount(
  api: ApiClient,
  weddingId: string,
  body: { bankBin: string; accountNumber: string; accountName: string; label?: string },
) {
  return api.request(`${host(weddingId)}/accounts`, { method: "POST", body, schema: bank });
}
export function removeGiftAccount(api: ApiClient, weddingId: string, accountId: string) {
  return api.request(`${host(weddingId)}/accounts/${encodeURIComponent(accountId)}`, {
    method: "DELETE",
    schema: z.undefined(),
  });
}
const bankHubLink = z.object({ hostedLinkUrl: z.string(), expiresAt: z.string().nullable() });
/** SePay Bank Hub page (iframe) where the couple links an account; the link works once. */
export function linkGiftBankHub(api: ApiClient, weddingId: string) {
  return api.request(`${host(weddingId)}/bank-hub/link`, { method: "POST", schema: bankHubLink });
}
export function unlinkGiftBankHub(api: ApiClient, weddingId: string, accountId: string) {
  return api.request(
    `${host(weddingId)}/accounts/${encodeURIComponent(accountId)}/bank-hub/unlink`,
    {
      method: "POST",
      schema: bankHubLink,
    },
  );
}
/** After the Bank Hub page: linked accounts become receiving accounts; notAdded = linked but over the 2-account limit. */
export function syncGiftBankHub(api: ApiClient, weddingId: string) {
  return api.request(`${host(weddingId)}/bank-hub/sync`, {
    method: "POST",
    schema: z.object({ accounts: z.array(bank), notAdded: z.array(z.string()) }),
  });
}
export function getGiftSummary(api: ApiClient, weddingId: string, signal?: AbortSignal) {
  return api.request(`${host(weddingId)}/summary`, { signal, schema: giftSummarySchema });
}
export function getGiftLedger(
  api: ApiClient,
  weddingId: string,
  page: number,
  search = "",
  signal?: AbortSignal,
  pageSize = 25,
  filter?: { receptionId?: string; unassignedOnly?: boolean; method?: string },
) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    search,
  });
  if (filter?.receptionId) params.set("receptionId", filter.receptionId);
  if (filter?.unassignedOnly) params.set("unassignedOnly", "true");
  if (filter?.method) params.set("method", filter.method);
  return api.request(`${host(weddingId)}?${params.toString()}`, {
    signal,
    schema: giftLedgerSchema,
  });
}

export function listGiftReceptions(api: ApiClient, weddingId: string, signal?: AbortSignal) {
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
export function confirmGift(api: ApiClient, weddingId: string, giftId: string, amount?: number) {
  return api.request(`${host(weddingId)}/${encodeURIComponent(giftId)}/confirm`, {
    method: "POST",
    body: amount !== undefined ? { amount } : {},
    schema: z.unknown(),
  });
}
export function getGuestGiftPage(api: ApiClient, token: string, signal?: AbortSignal) {
  return api.request(`/gifts/${encodeURIComponent(token)}`, {
    auth: "none",
    signal,
    schema: guestGiftPageSchema,
  });
}

// ---------- reception desk (owner or co-host with GIFT_RECORD) ----------

export const receptionGiftSchema = z.object({
  id: z.string(),
  receptionInvitationId: z.string().nullable(),
  giverGuestId: z.string().nullish(),
  giverName: z.string(),
  method: z.string(),
  status: z.string(),
  amountExpected: z.number().nullable(),
  amountReceived: z.number().nullable(),
  message: z.string().nullable().optional(),
  createdAt: z.string(),
  paidAt: z.string().nullable(),
  itemName: z.string().nullable().optional(),
  itemQuantity: z.number().nullable().optional(),
  itemValue: z.number().nullable().optional(),
  hasProof: z.boolean().optional(),
  declaredByGuest: z.boolean().optional().default(false),
  deskNumber: z.number().nullish(),
});
export type ReceptionGift = z.infer<typeof receptionGiftSchema>;

export type RecordGiftInput =
  | {
      method: "CASH";
      amount?: number;
      receptionInvitationId?: string;
      giverGuestId?: string;
      giverName?: string;
    }
  | {
      method: "TRANSFER";
      amount: number;
      proofId?: string;
      receptionInvitationId?: string;
      giverName?: string;
    }
  | {
      method: "ITEM";
      itemName: string;
      quantity?: number;
      estimatedValue?: number;
      receptionInvitationId?: string;
      giverGuestId?: string;
      giverName?: string;
    };

const desk = (weddingId: string, receptionId?: string) =>
  receptionId
    ? `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/gifts`
    : host(weddingId);

export function getReceptionGifts(
  api: ApiClient,
  weddingId: string,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return api.request(`${desk(weddingId, receptionId)}/reception`, {
    signal,
    schema: z.array(receptionGiftSchema),
  });
}

/** Recorded on the desk screen: a transfer there waits for the couple to confirm, whoever records it. */
export function recordGift(
  api: ApiClient,
  weddingId: string,
  body: RecordGiftInput,
  key: string,
  fromDesk = true,
  receptionId?: string,
) {
  return api.request(desk(weddingId, receptionId), {
    method: "POST",
    body: { ...body, fromDesk },
    headers: { "Idempotency-Key": key },
    schema: receptionGiftSchema,
  });
}

/** Photo of the guest's transfer screen; its id goes in RecordGiftInput.proofId. */
export function uploadGiftProof(api: ApiClient, weddingId: string, image: File) {
  const body = new FormData();
  body.set("image", image);
  return api.request(`${host(weddingId)}/proofs`, {
    method: "POST",
    body,
    schema: z.object({ id: z.string() }),
  });
}

export function cancelGift(api: ApiClient, weddingId: string, giftId: string) {
  return api.request(`${host(weddingId)}/${encodeURIComponent(giftId)}/cancel`, {
    method: "POST",
    schema: receptionGiftSchema,
  });
}

/** Marks a present previously declared by a guest on their invitation as physically received at the desk. */
export function receiveDeclaredGift(
  api: ApiClient,
  weddingId: string,
  giftId: string,
  receptionId?: string,
) {
  return api.request(`${desk(weddingId, receptionId)}/${encodeURIComponent(giftId)}/receive`, {
    method: "POST",
    schema: receptionGiftSchema,
  });
}

export const deskGuestSearchSchema = z.object({
  receptionInvitationId: z.string(),
  giverGuestId: z.string().nullish(),
  recipientName: z.string(),
  honorific: z.string().nullable(),
  side: z.string(),
});
export type DeskGuestSearchResult = z.infer<typeof deskGuestSearchSchema>;

/** Invitations found at the desk (needs CHECKIN_MANAGE); contact details are never returned. */
export function searchDeskGuests(
  api: ApiClient,
  weddingId: string,
  query: string,
  signal?: AbortSignal,
  receptionId?: string,
) {
  const path = receptionId
    ? `${desk(weddingId, receptionId)}/guests/search`
    : `/weddings/${encodeURIComponent(weddingId)}/guest-planning/reception/search`;
  return api.request(`${path}?${new URLSearchParams({ q: query })}`, {
    signal,
    schema: z.array(deskGuestSearchSchema),
  });
}

export function exportGiftsExcel(
  api: ApiClient,
  weddingId: string,
  filter?: {
    status?: string;
    method?: string;
    search?: string;
    receptionInvitationId?: string;
    receptionId?: string;
    unassignedOnly?: boolean;
  },
) {
  const query = new URLSearchParams();
  if (filter?.status) query.set("status", filter.status);
  if (filter?.method) query.set("method", filter.method);
  if (filter?.search?.trim()) query.set("search", filter.search.trim());
  if (filter?.receptionInvitationId)
    query.set("receptionInvitationId", filter.receptionInvitationId);
  if (filter?.receptionId) query.set("receptionId", filter.receptionId);
  if (filter?.unassignedOnly) query.set("unassignedOnly", "true");
  const qs = query.toString();
  return api.download(`${host(weddingId)}/export.xlsx${qs ? `?${qs}` : ""}`);
}

export const hostStoryWishSchema = z.object({
  id: z.string(),
  name: z.string(),
  message: z.string(),
  createdAt: z.string(),
  likeCount: z.number().int().nonnegative().optional().default(0),
  commentCount: z.number().int().nonnegative().optional().default(0),
});
export type HostStoryWish = z.infer<typeof hostStoryWishSchema>;

export function listHostStoryWishes(api: ApiClient, weddingId: string, signal?: AbortSignal) {
  return api.request(`/weddings/${encodeURIComponent(weddingId)}/website/wishes`, {
    signal,
    schema: z.array(hostStoryWishSchema),
  });
}

export function deleteHostStoryWish(api: ApiClient, weddingId: string, wishId: string) {
  return api.request(
    `/weddings/${encodeURIComponent(weddingId)}/website/wishes/${encodeURIComponent(wishId)}`,
    {
      method: "DELETE",
      schema: z.undefined(),
    },
  );
}
