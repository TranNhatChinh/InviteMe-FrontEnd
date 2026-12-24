import assert from "node:assert/strict";
import test from "node:test";
import type { ReceptionGift } from "../src/features/gifts/api/gifts.api";
import {
  assignDeskSequenceNumbers,
  computeDeskStats,
  countActiveGiftsByGuest,
  filterDeskGifts,
  findDuplicateDeskGifts,
  formatSequenceNumber,
  isDeclaredPendingItem,
} from "../src/features/gifts/utils/gift-desk-utils";

function makeGift(overrides: Partial<ReceptionGift> & { id: string }): ReceptionGift {
  return {
    guestId: null,
    participantId: null,
    giverName: "Nguyễn Văn A",
    method: "CASH",
    status: "PENDING",
    amountExpected: null,
    amountReceived: null,
    message: null,
    createdAt: "2026-12-24T10:00:00Z",
    paidAt: null,
    itemName: null,
    itemQuantity: null,
    itemValue: null,
    hasProof: false,
    declaredByGuest: false,
    ...overrides,
  };
}

test("computeDeskStats separates active envelopes, items, pending declared items, and cancelled records", () => {
  const gifts: ReceptionGift[] = [
    makeGift({ id: "g1", method: "CASH", status: "PENDING" }),
    makeGift({ id: "g2", method: "CASH", status: "PAID", amountReceived: 1_000_000 }),
    makeGift({ id: "g3", method: "ITEM", status: "PAID", itemName: "Bộ ấm trà" }),
    makeGift({
      id: "g4",
      method: "ITEM",
      status: "PENDING",
      itemName: "Chăn ga gối",
      declaredByGuest: true,
    }),
    makeGift({ id: "g5", method: "CASH", status: "CANCELLED" }),
  ];

  const stats = computeDeskStats(gifts);
  assert.equal(stats.cash, 2);
  assert.equal(stats.items, 1);
  assert.equal(stats.transfers, 0);
  assert.equal(stats.pendingDeclared, 1);
  assert.equal(stats.activeTotal, 3);
  assert.equal(stats.cancelled, 1);
  assert.equal(stats.nextEnvelopeNumber, 4);
  assert.equal(isDeclaredPendingItem(gifts[3]!), true);
  assert.equal(isDeclaredPendingItem(gifts[2]!), false);
});

test("assignDeskSequenceNumbers numbers active desk gifts chronologically and skips cancelled or pending declared items", () => {
  const gifts: ReceptionGift[] = [
    makeGift({ id: "g-newest", createdAt: "2026-12-24T10:10:00Z" }),
    makeGift({ id: "g-oldest", createdAt: "2026-12-24T10:01:00Z" }),
    makeGift({ id: "g-cancelled", createdAt: "2026-12-24T10:02:00Z", status: "CANCELLED" }),
    makeGift({
      id: "g-declared",
      createdAt: "2026-12-24T10:03:00Z",
      method: "ITEM",
      status: "PENDING",
      declaredByGuest: true,
    }),
    makeGift({ id: "g-middle", createdAt: "2026-12-24T10:05:00Z", method: "ITEM", status: "PAID" }),
  ];

  const seq = assignDeskSequenceNumbers(gifts);
  assert.equal(seq.get("g-oldest"), 1);
  assert.equal(seq.get("g-middle"), 2);
  assert.equal(seq.get("g-newest"), 3);
  assert.equal(seq.get("g-cancelled"), undefined);
  assert.equal(seq.get("g-declared"), undefined);
  assert.equal(formatSequenceNumber(1), "#01");
  assert.equal(formatSequenceNumber(12), "#12");
});

test("findDuplicateDeskGifts and countActiveGiftsByGuest detect duplicates by guestId or normalized name", () => {
  const gifts: ReceptionGift[] = [
    makeGift({ id: "g1", guestId: "guest-1", giverName: "Anh Minh", method: "CASH" }),
    makeGift({
      id: "g2",
      guestId: "guest-2",
      giverName: "Chị Lan",
      method: "CASH",
      status: "CANCELLED",
    }),
    makeGift({ id: "g3", guestId: null, giverName: "  Trần   Hùng ", method: "ITEM" }),
  ];

  assert.equal(findDuplicateDeskGifts(gifts, { guestId: "guest-1" }).length, 1);
  assert.equal(findDuplicateDeskGifts(gifts, { giverName: "trần hùng" }).length, 1);
  assert.equal(findDuplicateDeskGifts(gifts, { guestId: "guest-2" }).length, 0);
  assert.equal(findDuplicateDeskGifts(gifts, { giverName: "A" }).length, 0);

  const counts = countActiveGiftsByGuest(gifts);
  assert.equal(counts.get("guest-1"), 1);
  assert.equal(counts.get("guest-2"), undefined);
});

test("filterDeskGifts filters by tab and matches giverName, itemName, or sequence number", () => {
  const gifts: ReceptionGift[] = [
    makeGift({
      id: "g1",
      giverName: "Anh Minh",
      method: "CASH",
      createdAt: "2026-12-24T10:00:00Z",
    }),
    makeGift({
      id: "g2",
      giverName: "Chị Hoa",
      method: "ITEM",
      status: "PAID",
      itemName: "Bộ ấm trà gốm",
      createdAt: "2026-12-24T10:05:00Z",
    }),
    makeGift({
      id: "g3",
      giverName: "Chú Bảy",
      method: "ITEM",
      status: "PENDING",
      itemName: "Rượu vang",
      declaredByGuest: true,
      createdAt: "2026-12-24T10:06:00Z",
    }),
    makeGift({
      id: "g4",
      giverName: "Anh Tuấn",
      method: "CASH",
      status: "CANCELLED",
      createdAt: "2026-12-24T10:07:00Z",
    }),
  ];
  const seq = assignDeskSequenceNumbers(gifts);

  assert.equal(filterDeskGifts(gifts, "ALL", "", seq).length, 3);
  assert.equal(filterDeskGifts(gifts, "CASH", "", seq).length, 1);
  assert.equal(filterDeskGifts(gifts, "ITEM", "", seq).length, 1);
  assert.equal(filterDeskGifts(gifts, "PENDING_DECLARED", "", seq).length, 1);
  assert.equal(filterDeskGifts(gifts, "CANCELLED", "", seq).length, 1);
  assert.equal(filterDeskGifts(gifts, "ALL", "ấm trà", seq)[0]?.id, "g2");
  assert.equal(filterDeskGifts(gifts, "ALL", "#02", seq)[0]?.id, "g2");
});
