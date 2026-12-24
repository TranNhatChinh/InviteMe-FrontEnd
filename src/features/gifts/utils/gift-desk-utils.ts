import type { ReceptionGift } from "../api/gifts.api";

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
  nextEnvelopeNumber: number;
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
    nextEnvelopeNumber: activeTotal + 1,
  };
}

/**
 * Assigns stable 1-based desk sequence numbers (#01, #02...) ordered chronologically (oldest recorded = #1)
 * for active handed-over desk records so staff can write matching numbers onto physical envelopes/presents.
 */
export function assignDeskSequenceNumbers(gifts: readonly ReceptionGift[]): Map<string, number> {
  const numbered = gifts
    .filter((gift) => gift.status !== "CANCELLED" && !isDeclaredPendingItem(gift))
    .slice()
    .sort((a, b) => {
      const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (Number.isFinite(diff) && diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });

  const map = new Map<string, number>();
  numbered.forEach((gift, index) => {
    map.set(gift.id, index + 1);
  });
  return map;
}

export function formatSequenceNumber(seq: number): string {
  return `#${String(seq).padStart(2, "0")}`;
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}

export function findDuplicateDeskGifts(
  gifts: readonly ReceptionGift[],
  target: { guestId?: string | null; giverName?: string | null },
): ReceptionGift[] {
  const normalizedTarget = target.giverName ? normalizeName(target.giverName) : "";
  if (!target.guestId && normalizedTarget.length < 2) return [];

  return gifts.filter((gift) => {
    if (gift.status === "CANCELLED" || isDeclaredPendingItem(gift)) return false;
    if (target.guestId && gift.guestId === target.guestId) return true;
    if (normalizedTarget.length >= 2 && normalizeName(gift.giverName) === normalizedTarget) {
      return true;
    }
    return false;
  });
}

export function countActiveGiftsByGuest(gifts: readonly ReceptionGift[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const gift of gifts) {
    if (!gift.guestId || gift.status === "CANCELLED" || isDeclaredPendingItem(gift)) continue;
    counts.set(gift.guestId, (counts.get(gift.guestId) ?? 0) + 1);
  }
  return counts;
}

export function filterDeskGifts(
  gifts: readonly ReceptionGift[],
  filter: DeskFilter,
  query: string,
  sequenceNumbers: ReadonlyMap<string, number>,
): ReceptionGift[] {
  const trimmed = query.trim().toLocaleLowerCase("vi");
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
    if (gift.giverName.toLocaleLowerCase("vi").includes(trimmed)) return true;
    if (gift.itemName && gift.itemName.toLocaleLowerCase("vi").includes(trimmed)) return true;

    const seq = sequenceNumbers.get(gift.id);
    if (seq !== undefined) {
      const formatted = formatSequenceNumber(seq).toLocaleLowerCase("vi");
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
