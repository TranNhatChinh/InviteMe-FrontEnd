import assert from "node:assert/strict";
import test from "node:test";
import type { ReceptionGift } from "../src/features/gifts/api/gifts.api";
import {
  deskPage,
  assignDeskSequenceNumbers,
  attemptKeyFor,
  computeDeskStats,
  countActiveGiftsByGuest,
  filterDeskGifts,
  findDuplicateDeskGifts,
  formatSequenceNumber,
  canCancelDeskGift,
  isDeclaredPendingItem,
} from "../src/features/gifts/utils/gift-desk-utils";

function makeGift(overrides: Partial<ReceptionGift> & { id: string }): ReceptionGift {
  return {
    receptionInvitationId: null,
    giverGuestId: null,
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
    makeGift({
      id: "g2",
      method: "CASH",
      status: "PAID",
      amountReceived: 1_000_000,
      deskNumber: 2,
    }),
    makeGift({ id: "g3", method: "ITEM", status: "PAID", itemName: "Bộ ấm trà" }),
    makeGift({
      id: "g4",
      method: "ITEM",
      status: "PENDING",
      itemName: "Chăn ga gối",
      declaredByGuest: true,
    }),
    makeGift({ id: "g5", method: "CASH", status: "CANCELLED", deskNumber: 6 }),
  ];

  const stats = computeDeskStats(gifts);
  assert.equal(stats.cash, 2);
  assert.equal(stats.items, 1);
  assert.equal(stats.transfers, 0);
  assert.equal(stats.pendingDeclared, 1);
  assert.equal(stats.activeTotal, 3);
  assert.equal(stats.cancelled, 1);
  assert.equal(isDeclaredPendingItem(gifts[3]!), true);
  assert.equal(isDeclaredPendingItem(gifts[2]!), false);
});

test("desk numbers come from the server and stay put when another gift is cancelled", () => {
  const gifts: ReceptionGift[] = [
    makeGift({ id: "g-first", createdAt: "2026-12-24T10:01:00Z", deskNumber: 1 }),
    makeGift({
      id: "g-cancelled",
      createdAt: "2026-12-24T10:02:00Z",
      status: "CANCELLED",
      deskNumber: 2,
    }),
    makeGift({ id: "g-third", createdAt: "2026-12-24T10:00:00Z", deskNumber: 3 }),
    makeGift({ id: "g-book", createdAt: "2026-12-24T10:04:00Z", deskNumber: null }),
  ];

  const seq = assignDeskSequenceNumbers(gifts);
  assert.equal(seq.get("g-first"), 1);
  assert.equal(seq.get("g-cancelled"), 2);
  assert.equal(seq.get("g-third"), 3);
  assert.equal(seq.has("g-book"), false);
  assert.equal(formatSequenceNumber(1), "#01");
  assert.equal(formatSequenceNumber(12), "#12");
});

test("a retry keeps its key, the next guest's envelope gets a new one", () => {
  let made = 0;
  const newKey = () => `key-${++made}`;
  const lan = attemptKeyFor(null, { method: "CASH", giverName: "Cô Lan" }, newKey);
  const retry = attemptKeyFor(lan, { method: "CASH", giverName: "Cô Lan" }, newKey);
  assert.equal(retry.key, lan.key);

  const bay = attemptKeyFor(retry, { method: "CASH", giverName: "Chú Bảy" }, newKey);
  assert.notEqual(bay.key, lan.key);

  const an = attemptKeyFor(
    bay,
    { method: "CASH", receptionInvitationId: "g1", giverGuestId: "p1" },
    newKey,
  );
  const hoa = attemptKeyFor(
    an,
    { method: "CASH", receptionInvitationId: "g1", giverGuestId: "p2" },
    newKey,
  );
  assert.notEqual(hoa.key, an.key);
});

test("canCancelDeskGift allows envelopes and presents but not counted money", () => {
  assert.equal(canCancelDeskGift(makeGift({ id: "a", status: "CLAIMED" })), true);
  assert.equal(canCancelDeskGift(makeGift({ id: "b", method: "ITEM", status: "PAID" })), true);
  assert.equal(canCancelDeskGift(makeGift({ id: "c", method: "CASH", status: "PAID" })), false);
  assert.equal(
    canCancelDeskGift(makeGift({ id: "d", method: "ITEM", status: "CANCELLED" })),
    false,
  );
  assert.equal(
    canCancelDeskGift(
      makeGift({ id: "e", method: "ITEM", status: "PENDING", declaredByGuest: true }),
    ),
    false,
  );
});

test("findDuplicateDeskGifts and countActiveGiftsByGuest detect duplicates by receptionInvitationId or normalized name", () => {
  const gifts: ReceptionGift[] = [
    makeGift({ id: "g1", receptionInvitationId: "guest-1", giverName: "Anh Minh", method: "CASH" }),
    makeGift({
      id: "g2",
      receptionInvitationId: "guest-2",
      giverName: "Chị Lan",
      method: "CASH",
      status: "CANCELLED",
    }),
    makeGift({
      id: "g3",
      receptionInvitationId: null,
      giverName: "  Trần   Hùng ",
      method: "ITEM",
    }),
  ];

  assert.equal(findDuplicateDeskGifts(gifts, { receptionInvitationId: "guest-1" }).length, 1);
  assert.equal(findDuplicateDeskGifts(gifts, { giverName: "trần hùng" }).length, 1);
  assert.equal(findDuplicateDeskGifts(gifts, { receptionInvitationId: "guest-2" }).length, 0);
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
      deskNumber: 2,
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
  assert.equal(filterDeskGifts(gifts, "ALL", "am tra", seq)[0]?.id, "g2");
  assert.equal(filterDeskGifts(gifts, "ALL", "chi hoa", seq)[0]?.id, "g2");
  assert.equal(filterDeskGifts(gifts, "ALL", "#02", seq)[0]?.id, "g2");
});

test("deskPage cuts the list and never leaves the desk on a page that no longer exists", () => {
  const list = Array.from({ length: 23 }, (_, index) => index + 1);
  assert.deepEqual(deskPage(list, 1), { page: 1, items: list.slice(0, 10) });
  assert.deepEqual(deskPage(list, 3), { page: 3, items: [21, 22, 23] });
  // A gift was cancelled or a filter left fewer rows while page 3 was open.
  assert.deepEqual(deskPage(list.slice(0, 20), 3), { page: 2, items: list.slice(10, 20) });
  assert.deepEqual(deskPage([], 3), { page: 1, items: [] });
});
