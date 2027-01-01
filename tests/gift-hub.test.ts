import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import enGifts from "../src/i18n/locales/en/gifts.json";
import viGifts from "../src/i18n/locales/vi/gifts.json";
import {
  computeChannelBreakdown,
  filterLedgerByStatus,
  giftWaitingTextKey,
  mapAccountsByRole,
  mergeWeddingWishes,
  senderInitials,
  type GiftLedgerItem,
} from "../src/features/gifts/lib/gift-hub-utils";

test("computeChannelBreakdown computes accurate percentages across QR, cash and transfer", () => {
  const breakdown = computeChannelBreakdown({
    totalReceived: 10_000_000,
    receivedCount: 10,
    qrTotal: 5_000_000,
    qrCount: 5,
    cashTotal: 3_000_000,
    cashCount: 3,
    transferTotal: 2_000_000,
    transferCount: 2,
    waiting: 1,
    claimed: 0,
    expired: 0,
    amountMismatches: 0,
    needsReview: 0,
    accounts: 2,
  });

  assert.equal(breakdown[0]?.key, "QR");
  assert.equal(breakdown[0]?.percent, 50);
  assert.equal(breakdown[1]?.key, "CASH");
  assert.equal(breakdown[1]?.percent, 30);
  assert.equal(breakdown[2]?.key, "TRANSFER");
  assert.equal(breakdown[2]?.percent, 20);
});

test("computeChannelBreakdown leaves transfers out until some transfer money was received", () => {
  const summary = {
    totalReceived: 8_000_000,
    receivedCount: 8,
    qrTotal: 5_000_000,
    qrCount: 5,
    cashTotal: 3_000_000,
    cashCount: 3,
    transferTotal: 0,
    transferCount: 0,
    waiting: 0,
    claimed: 0,
    expired: 0,
    amountMismatches: 0,
    needsReview: 0,
    accounts: 1,
  };
  const keys = (value: Parameters<typeof computeChannelBreakdown>[0]) =>
    computeChannelBreakdown(value).map((item) => item.key);
  assert.deepEqual(keys(undefined), ["QR", "CASH"]);
  assert.deepEqual(keys(summary), ["QR", "CASH"]);
  // Money that is part of the total must stay visible, or the parts no longer add up.
  assert.deepEqual(keys({ ...summary, totalReceived: 8_000_001, transferTotal: 1 }), [
    "QR",
    "CASH",
    "TRANSFER",
  ]);
});

test("a waiting envelope or present is never described as a bank transfer", () => {
  const label = (
    method: string,
    status: "PENDING" | "CLAIMED",
    amountExpected: number | null = null,
    texts: object = viGifts,
  ) =>
    giftWaitingTextKey({ method, status, amountExpected, amountReceived: null })
      .split(".")
      .reduce<unknown>((value, key) => (value as Record<string, unknown>)[key], texts);

  assert.equal(label("CASH", "CLAIMED"), "Chưa mở phong bì");
  // The amount is already written down, so only the couple's confirmation is missing.
  assert.equal(label("CASH", "CLAIMED", 500_000), "Chờ xác nhận");
  assert.equal(label("ITEM", "PENDING"), "Chưa nhận quà");
  // Real transfers keep their own words.
  for (const method of ["QR", "TRANSFER"]) {
    assert.equal(label(method, "CLAIMED", 500_000), "Khách báo đã chuyển");
    assert.equal(label(method, "PENDING", 500_000), "Chờ chuyển");
  }
  // Shown in place of the amount, next to the "not opened" status, so it must not repeat it.
  assert.equal(viGifts.desk.sealed, "Chưa nhập tiền");
  assert.doesNotMatch(JSON.stringify(viGifts), /dán kín/i);
  assert.equal(label("CASH", "CLAIMED", null, enGifts), "Envelope not opened");
  assert.equal(label("ITEM", "PENDING", null, enGifts), "Present not received");
});

test("every gift text used on screen exists in both languages", () => {
  // A missing text shows its raw key, such as "desk.sealed", to the couple.
  const folder = new URL("../src/features/gifts/components/", import.meta.url);
  const used = readdirSync(folder)
    .filter((name) => name.endsWith(".tsx"))
    .flatMap((name) =>
      [
        ...readFileSync(new URL(name, folder), "utf8").matchAll(
          /\bt\(\s*"((?:desk|hub|demoGifts)\.[\w.]+)"/g,
        ),
      ].map((match) => match[1]!),
    );
  assert.ok(used.includes("desk.sealed"));
  for (const texts of [viGifts, enGifts]) {
    const missing = used.filter((key) => {
      const find = (path: string) =>
        path
          .split(".")
          .reduce<unknown>((value, part) => (value as Record<string, unknown>)?.[part], texts);
      return typeof (find(key) ?? find(`${key}_other`)) !== "string";
    });
    assert.deepEqual([...new Set(missing)], []);
  }
});

test("mergeWeddingWishes merges gift wishes and website wishes sorted newest first and excludes demo markers", () => {
  const gifts: GiftLedgerItem[] = [
    {
      id: "g1",
      receptionInvitationId: null,
      giverName: "Anh Tuấn",
      method: "QR",
      status: "PAID",
      confirmation: "WEBHOOK",
      code: "IM-001",
      amountExpected: 1_000_000,
      amountReceived: 1_000_000,
      amountMismatch: false,
      message: "Chúc hai bạn trăm năm hạnh phúc!",
      messagePublic: true,
      accountId: "a1",
      createdAt: "2026-12-20T10:00:00Z",
      claimedAt: null,
      paidAt: "2026-12-20T10:05:00Z",
      receptionName: "Tiệc nhà trai",
    },
    {
      id: "g2",
      receptionInvitationId: null,
      giverName: "Demo Guest",
      method: "CASH",
      status: "PAID",
      confirmation: "MANUAL",
      code: null,
      amountExpected: 500_000,
      amountReceived: 500_000,
      amountMismatch: false,
      message: "[DEMO_GIFT_V1]",
      messagePublic: false,
      accountId: null,
      createdAt: "2026-12-22T10:00:00Z",
      claimedAt: null,
      paidAt: "2026-12-22T10:00:00Z",
    },
  ];

  const websiteWishes = [
    {
      id: "w1",
      name: "Chị Lan",
      message: "Chúc mừng đám cưới thật lung linh!",
      createdAt: "2026-12-23T08:00:00Z",
      likeCount: 5,
      commentCount: 2,
    },
  ];

  const merged = mergeWeddingWishes(gifts, websiteWishes);
  assert.equal(merged.length, 2);
  assert.equal(merged[0]?.source, "WEBSITE");
  assert.equal(merged[0]?.authorName, "Chị Lan");
  assert.equal(merged[1]?.source, "GIFT");
  assert.equal(merged[1]?.authorName, "Anh Tuấn");
  assert.equal(merged[1]?.giftAmount, 1_000_000);
});

test("filterLedgerByStatus and mapAccountsByRole and senderInitials handle edge cases", () => {
  const sample: GiftLedgerItem[] = [
    {
      id: "1",
      receptionInvitationId: null,
      giverName: "Nguyễn Minh Khôi",
      method: "CASH",
      status: "PENDING",
      confirmation: null,
      code: null,
      amountExpected: null,
      amountReceived: null,
      amountMismatch: false,
      message: null,
      messagePublic: false,
      accountId: null,
      createdAt: "2026-12-20T10:00:00Z",
      claimedAt: null,
      paidAt: null,
    },
    {
      id: "2",
      receptionInvitationId: null,
      giverName: "Lê Bảo Ngọc",
      method: "QR",
      status: "PAID",
      confirmation: "WEBHOOK",
      code: "IM-2",
      amountExpected: 1_000_000,
      amountReceived: 900_000,
      amountMismatch: true,
      message: null,
      messagePublic: false,
      accountId: "a1",
      createdAt: "2026-12-21T10:00:00Z",
      claimedAt: null,
      paidAt: "2026-12-21T10:01:00Z",
    },
  ];

  assert.equal(filterLedgerByStatus(sample, "PENDING_ACTION").length, 1);
  assert.equal(filterLedgerByStatus(sample, "MISMATCH").length, 1);
  assert.equal(filterLedgerByStatus(sample, "PAID").length, 1);
  assert.equal(senderInitials("Nguyễn Minh Khôi"), "NK");

  const mapped = mapAccountsByRole([
    {
      id: "a1",
      bankBin: "970422",
      bankName: "MBBank",
      accountNumber: "123456789",
      accountName: "NGUYEN A",
      label: "Cô dâu",
      bankHubLinked: true,
      showInInvitation: true,
    },
    {
      id: "a2",
      bankBin: "970436",
      bankName: "Vietcombank",
      accountNumber: "987654321",
      accountName: "TRAN B",
      label: "Chú rể",
      bankHubLinked: false,
      showInInvitation: true,
    },
  ]);
  assert.equal(mapped.BRIDE.linked?.id, "a1");
  assert.equal(mapped.GROOM.unlinked?.id, "a2");
});
