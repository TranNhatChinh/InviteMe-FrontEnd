import { isDemoGiftMessage } from "@/shared/api/demo-workflows.api";
import type { GiftBankAccount, GiftLedger, GiftSummary, HostStoryWish } from "../api/gifts.api";

export type GiftLedgerItem = GiftLedger["items"][number];
export type GiftAccountRole = "BRIDE" | "GROOM";
export type GiftStatusFilter = "ALL" | "PAID" | "PENDING_ACTION" | "MISMATCH";
export type WishSourceFilter = "ALL" | "GIFT" | "WEBSITE";

export const QUICK_GIFT_AMOUNTS = [500_000, 1_000_000, 2_000_000, 5_000_000] as const;

export type ChannelBreakdownItem = {
  key: "QR" | "CASH" | "TRANSFER";
  total: number;
  count: number;
  percent: number;
};

/** Transfers entered by hand are rare: they are listed only when some of that money was received. */
export function computeChannelBreakdown(summary: GiftSummary | undefined): ChannelBreakdownItem[] {
  if (!summary) {
    return [
      { key: "QR", total: 0, count: 0, percent: 0 },
      { key: "CASH", total: 0, count: 0, percent: 0 },
    ];
  }
  const sum =
    Math.max(0, summary.qrTotal) +
    Math.max(0, summary.cashTotal) +
    Math.max(0, summary.transferTotal);
  const pct = (value: number) => (sum > 0 ? Math.round((Math.max(0, value) / sum) * 100) : 0);
  return [
    { key: "QR", total: summary.qrTotal, count: summary.qrCount, percent: pct(summary.qrTotal) },
    {
      key: "CASH",
      total: summary.cashTotal,
      count: summary.cashCount,
      percent: pct(summary.cashTotal),
    },
    ...(summary.transferTotal > 0
      ? [
          {
            key: "TRANSFER" as const,
            total: summary.transferTotal,
            count: summary.transferCount,
            percent: pct(summary.transferTotal),
          },
        ]
      : []),
  ];
}

/** Text key for a gift that is not settled yet: only QR and transfer gifts wait for a bank transfer. */
export function giftWaitingTextKey(
  gift: Pick<GiftLedgerItem, "method" | "status" | "amountExpected" | "amountReceived">,
) {
  if (gift.method === "ITEM") return "hub.status.presentWaiting";
  if (gift.method === "CASH")
    return gift.amountExpected == null && gift.amountReceived == null
      ? "hub.status.envelopeSealed"
      : "desk.status.CLAIMED";
  return gift.status === "CLAIMED" ? "transferClaimed" : "waitingTransfer";
}

export function matchAccountRole(account: GiftBankAccount): GiftAccountRole | null {
  const text = (account.label ?? "").toLowerCase();
  if (text.includes("gái") || text.includes("dâu") || text === "bride") return "BRIDE";
  if (text.includes("trai") || text.includes("rể") || text === "groom") return "GROOM";
  return null;
}

export function maskAccountNumber(accountNumber: string): string {
  const clean = accountNumber.trim();
  if (clean.length <= 4) return clean;
  return `•••• ${clean.slice(-4)}`;
}

export function mapAccountsByRole(
  list: readonly GiftBankAccount[],
): Record<GiftAccountRole, { linked?: GiftBankAccount; unlinked?: GiftBankAccount }> {
  const result: Record<GiftAccountRole, { linked?: GiftBankAccount; unlinked?: GiftBankAccount }> =
    {
      BRIDE: {},
      GROOM: {},
    };
  const unassignedLinked: GiftBankAccount[] = [];
  const unassignedUnlinked: GiftBankAccount[] = [];

  for (const acc of list) {
    const role = matchAccountRole(acc);
    if (role) {
      if (acc.bankHubLinked && !result[role].linked) result[role].linked = acc;
      else if (!acc.bankHubLinked && !result[role].unlinked) result[role].unlinked = acc;
      else if (acc.bankHubLinked) unassignedLinked.push(acc);
      else unassignedUnlinked.push(acc);
    } else if (acc.bankHubLinked) {
      unassignedLinked.push(acc);
    } else {
      unassignedUnlinked.push(acc);
    }
  }

  for (const acc of unassignedLinked) {
    if (!result.BRIDE.linked) result.BRIDE.linked = acc;
    else if (!result.GROOM.linked) result.GROOM.linked = acc;
  }
  for (const acc of unassignedUnlinked) {
    if (!result.BRIDE.unlinked) result.BRIDE.unlinked = acc;
    else if (!result.GROOM.unlinked) result.GROOM.unlinked = acc;
  }
  return result;
}

export function filterLedgerByStatus(
  items: readonly GiftLedgerItem[],
  filter: GiftStatusFilter,
): GiftLedgerItem[] {
  if (filter === "ALL") return [...items];
  if (filter === "PAID") return items.filter((item) => item.status === "PAID");
  if (filter === "PENDING_ACTION")
    return items.filter((item) => item.status === "PENDING" || item.status === "CLAIMED");
  return items.filter(
    (item) => item.amountMismatch || item.status === "CLAIMED" || item.status === "EXPIRED",
  );
}

export function isActionableGift(item: GiftLedgerItem): boolean {
  return item.status === "PENDING" || item.status === "CLAIMED" || item.amountMismatch;
}

export function senderInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]?.slice(0, 2).toUpperCase() ?? "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts[parts.length - 1]?.[0] ?? "";
  return `${first}${last}`.toUpperCase();
}

export type UnifiedWishItem = {
  id: string;
  source: "GIFT" | "WEBSITE";
  authorName: string;
  message: string;
  createdAt: string;
  receptionName?: string | null;
  giftMethod?: string;
  giftAmount?: number | null;
  giftItemLabel?: string | null;
  likeCount?: number;
  commentCount?: number;
  websiteWishId?: string;
};

export function mergeWeddingWishes(
  gifts: readonly GiftLedgerItem[],
  websiteWishes: readonly HostStoryWish[],
): UnifiedWishItem[] {
  const fromGifts: UnifiedWishItem[] = gifts
    .filter((gift) => {
      const msg = gift.message?.trim();
      return Boolean(msg && !isDemoGiftMessage(msg));
    })
    .map((gift) => ({
      id: `gift:${gift.id}`,
      source: "GIFT" as const,
      authorName: gift.giverName,
      message: gift.message?.trim() ?? "",
      createdAt: gift.paidAt || gift.createdAt,
      receptionName: gift.receptionName ?? null,
      giftMethod: gift.method,
      giftAmount:
        gift.method === "ITEM" ? null : (gift.amountReceived ?? gift.amountExpected ?? null),
      giftItemLabel:
        gift.method === "ITEM" && gift.itemName
          ? `${gift.itemName}${gift.itemQuantity && gift.itemQuantity > 1 ? ` × ${gift.itemQuantity}` : ""}`
          : null,
    }));

  const fromWebsite: UnifiedWishItem[] = websiteWishes
    .filter((wish) => Boolean(wish.message.trim()))
    .map((wish) => ({
      id: `web:${wish.id}`,
      source: "WEBSITE" as const,
      authorName: wish.name,
      message: wish.message.trim(),
      createdAt: wish.createdAt,
      likeCount: wish.likeCount,
      commentCount: wish.commentCount,
      websiteWishId: wish.id,
    }));

  return [...fromGifts, ...fromWebsite].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}
