import type { ReceptionGift, RecordGiftInput } from "../api/gifts.api";

export type DeskFilter = "ALL" | "CASH" | "ITEM" | "PENDING_DECLARED" | "CANCELLED";

export const DESK_ITEM_PRESET_KEYS = [
  "gold",
  "teaSet",
  "bedding",
  "wine",
  "flowers",
  "appliance",
] as const;

export type DeskItemPresetKey = (typeof DESK_ITEM_PRESET_KEYS)[number];

export function isDeclaredPendingItem(gift: ReceptionGift): boolean {
  return Boolean(gift.declaredByGuest && gift.method === "ITEM" && gift.status === "PENDING");
}

export type DeskStats = {
  cash: number;
  items: number;
  transfers: number;
  pendingDeclared: number;
  activeTotal: number;
  cancelled: number;
};

export function computeDeskStats(gifts: readonly ReceptionGift[]): DeskStats {
  let cash = 0;
  let items = 0;
  let transfers = 0;
  let pendingDeclared = 0;
  let cancelled = 0;

  for (const gift of gifts) {
    if (gift.status === "CANCELLED") {
      cancelled += 1;
      continue;
    }
    if (isDeclaredPendingItem(gift)) {
      pendingDeclared += 1;
      continue;
    }
    if (gift.method === "CASH") {
      cash += 1;
    } else if (gift.method === "ITEM") {
      items += 1;
    } else if (gift.method === "TRANSFER") {
      transfers += 1;
    }
  }

  const activeTotal = cash + items + transfers;
  return {
    cash,
    items,
    transfers,
    pendingDeclared,
    activeTotal,
    cancelled,
  };
}

export const DESK_PAGE_SIZE = 10;

/** Falls back to the last page when the list got shorter while a later page was open. */
export function deskPage<T>(items: readonly T[], page: number): { page: number; items: T[] } {
  const last = Math.max(1, Math.ceil(items.length / DESK_PAGE_SIZE));
  const current = Math.min(Math.max(1, page), last);
  return {
    page: current,
    items: items.slice((current - 1) * DESK_PAGE_SIZE, current * DESK_PAGE_SIZE),
  };
}

/** Numbers the server gave each desk record; staff write them on the envelope, so they never move. */
export function assignDeskSequenceNumbers(gifts: readonly ReceptionGift[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const gift of gifts) if (gift.deskNumber) map.set(gift.id, gift.deskNumber);
  return map;
}

export type DeskAttempt = { signature: string; key: string };

/** A retry of the same gift keeps its key; any other gift gets a new one, so it can never be taken for the previous guest's. */
export function attemptKeyFor(
  previous: DeskAttempt | null,
  input: RecordGiftInput,
  newKey: () => string,
): DeskAttempt {
  const signature = JSON.stringify(input);
  return previous?.signature === signature ? previous : { signature, key: newKey() };
}

/** Counted money stays; an envelope or present written down by mistake can be taken back. */
export function canCancelDeskGift(gift: ReceptionGift): boolean {
  if (gift.status === "CANCELLED" || isDeclaredPendingItem(gift)) return false;
  return gift.status !== "PAID" || gift.method === "ITEM";
}

function foldSearch(value: string): string {
  return value
    .toLocaleLowerCase("vi")
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatSequenceNumber(seq: number): string {
  return `#${String(seq).padStart(2, "0")}`;
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}

export function findDuplicateDeskGifts(
  gifts: readonly ReceptionGift[],
  target: { receptionInvitationId?: string | null; giverName?: string | null },
): ReceptionGift[] {
  const normalizedTarget = target.giverName ? normalizeName(target.giverName) : "";
  if (!target.receptionInvitationId && normalizedTarget.length < 2) return [];

  return gifts.filter((gift) => {
    if (gift.status === "CANCELLED" || isDeclaredPendingItem(gift)) return false;
    if (target.receptionInvitationId && gift.receptionInvitationId === target.receptionInvitationId)
      return true;
    if (normalizedTarget.length >= 2 && normalizeName(gift.giverName) === normalizedTarget) {
      return true;
    }
    return false;
  });
}

export function countActiveGiftsByGuest(gifts: readonly ReceptionGift[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const gift of gifts) {
    if (!gift.receptionInvitationId || gift.status === "CANCELLED" || isDeclaredPendingItem(gift))
      continue;
    counts.set(gift.receptionInvitationId, (counts.get(gift.receptionInvitationId) ?? 0) + 1);
  }
  return counts;
}

export function filterDeskGifts(
  gifts: readonly ReceptionGift[],
  filter: DeskFilter,
  query: string,
  sequenceNumbers: ReadonlyMap<string, number>,
): ReceptionGift[] {
  const trimmed = foldSearch(query);
  const numericNeedle = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;

  return gifts.filter((gift) => {
    const cancelled = gift.status === "CANCELLED";
    const pendingDeclared = isDeclaredPendingItem(gift);

    if (filter === "CANCELLED" && !cancelled) return false;
    if (filter === "PENDING_DECLARED" && !pendingDeclared) return false;
    if (filter === "CASH" && (cancelled || pendingDeclared || gift.method !== "CASH")) return false;
    if (filter === "ITEM" && (cancelled || pendingDeclared || gift.method !== "ITEM")) return false;
    if (filter === "ALL" && pendingDeclared) return false;

    if (!trimmed) return true;
    if (foldSearch(gift.giverName).includes(trimmed)) return true;
    if (gift.itemName && foldSearch(gift.itemName).includes(trimmed)) return true;

    const seq = sequenceNumbers.get(gift.id);
    if (seq !== undefined) {
      const formatted = formatSequenceNumber(seq);
      if (formatted.includes(trimmed) || String(seq) === numericNeedle) return true;
    }
    return false;
  });
}

export function playDeskBeep(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1046.5, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.17);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Ignore autoplay or unavailable AudioContext errors
  }
}
