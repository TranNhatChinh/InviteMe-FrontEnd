import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { createApiClient } from "@/core/api/api-client";
import { ApiError } from "@/core/api/api-error";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import {
  exportPrintedCardsInputSchema,
  exportPrintedInvitationCards,
  getInvitationDeliverySummary,
  invitationHandDeliveryResultSchema as reExportedResultSchema,
  listReceptionInvitationTargets,
  printedCardDeliveryFilters,
  printedInvitationCardBatchSchema,
  setInvitationDeliveryPreference,
  setInvitationHandDelivery as reExportedSetHandDelivery,
  setInvitationLinkShared,
} from "@/features/invitations/api/printed-cards.api";
import {
  buildHandoverChecklistCsv,
  computePrintedProgress,
  friendlyPrintedCardError,
  groupPrintedCardTargets,
  PrintedQrCardsPanel,
  resolveAdjacentPreviewId,
  resolveAllowedPrintedCardGroups,
  resolveEffectiveReceptionPublished,
  resolveHandoverDefaultFilter,
  resolvePrimaryCardStatus,
} from "@/features/invitations";
import {
  buildFolderZip,
  buildPrintedCardsCsvManifest,
  crc32,
  formatCardFileName,
  sanitizeArchiveSegment,
} from "@/features/invitations/utils/printed-card-zip";
import { createI18nInstance } from "@/i18n/client";
import {
  invitationHandDeliveryResultSchema,
  setInvitationHandDelivery,
  setInvitationHandDeliveryInputSchema,
} from "@/shared/api/invitation-hand-delivery";
import { printDesignKey } from "@/shared/api/print-design";
import { receptionKeys, receptionSchema } from "@/shared/api/receptions";
import { WeddingAccessContext } from "@/shared/components/permission-guard";
import { ReceptionScopeContext } from "@/shared/layout/reception-scope-context";
import { WorkspaceContextProvider } from "@/shared/layout/workspace-context";
import { createDefaultCard, themeFromOnline } from "@/shared/print-card/default-layout";
import { cardFormats } from "@/shared/print-card/geometry";
import { Session } from "./helpers/api-session";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function createAuthenticatedClient() {
  const session = new Session({
    refreshEnabled: false,
    refresh: async () => ({ accessToken: "unused", expiresIn: 3600 }),
    onClear: () => undefined,
  });
  session.accept({ accessToken: "host-jwt-token", expiresIn: 3600 });
  return createApiClient("https://api.example.test/api", session);
}

test("sanitizeArchiveSegment strips Vietnamese diacritics, unsafe path chars, and caps length at 80", () => {
  assert.equal(sanitizeArchiveSegment("Bác Nguyễn Văn An"), "Bac-Nguyen-Van-An");
  assert.equal(sanitizeArchiveSegment("Cô Đặng Thị Ánh Tuyết"), "Co-Dang-Thi-Anh-Tuyet");
  assert.equal(sanitizeArchiveSegment("  ---..Đám cưới Minh & Đạt..---  "), "Dam-cuoi-Minh-&-Dat");
  assert.equal(sanitizeArchiveSegment("../../etc/passwd"), "etc-passwd");
  assert.equal(
    sanitizeArchiveSegment('.. / .. \\ : * ? " < > | \u0000\u001f   ', "Khach-moi"),
    "Khach-moi",
  );
  assert.equal(sanitizeArchiveSegment("   "), "Thiep-moi-QR");

  const longInput = "Nguyễn Hoàng Minh Quân ".repeat(10);
  const capped = sanitizeArchiveSegment(longInput);
  assert.ok(capped.length <= 80);
  assert.ok(!capped.startsWith("-") && !capped.endsWith("-"));
  assert.ok(!capped.startsWith(".") && !capped.endsWith("."));
});

test("formatCardFileName creates collision-safe 1-based padded PNG names and blocks path traversal", () => {
  assert.equal(formatCardFileName(0, 25, "Bác", "Nguyễn Văn An"), "001-Bac-Nguyen-Van-An.png");
  assert.equal(formatCardFileName(1, 25, "Bác", "Nguyễn Văn An"), "002-Bac-Nguyen-Van-An.png");
  assert.equal(formatCardFileName(2, 25, null, "Trần Thị Bình"), "003-Tran-Thi-Binh.png");
  assert.equal(formatCardFileName(3, 25, "   ", "Đỗ Đức Đạt"), "004-Do-Duc-Dat.png");
  assert.equal(formatCardFileName(9, 1200, undefined, "Lê Hoàng"), "0010-Le-Hoang.png");
  assert.equal(formatCardFileName(0, 5, "../..", '  /\\:*?"<>|  '), "001-Khach-moi.png");
});

test("crc32 matches IEEE 802.3 standard check value 0xCBF43926 for '123456789'", () => {
  const vector = new TextEncoder().encode("123456789");
  assert.equal(crc32(vector), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0x00000000);
});

function parseStoreZip(archive: Uint8Array) {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const decoder = new TextDecoder("utf-8");

  assert.ok(archive.byteLength >= 22, "ZIP must contain at least 22-byte EOCD record");
  const eocdOffset = archive.byteLength - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 4, true), 0);
  assert.equal(view.getUint16(eocdOffset + 6, true), 0);

  const diskEntries = view.getUint16(eocdOffset + 8, true);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirSize = view.getUint32(eocdOffset + 12, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);
  const commentLength = view.getUint16(eocdOffset + 20, true);

  assert.equal(diskEntries, totalEntries);
  assert.equal(commentLength, 0);
  assert.equal(centralDirOffset + centralDirSize, eocdOffset);

  const entries: Array<{
    path: string;
    crc: number;
    dosTime: number;
    dosDate: number;
    flags: number;
    method: number;
    data: Uint8Array;
  }> = [];

  let cursor = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    assert.equal(view.getUint32(cursor, true), 0x02014b50);
    const versionMadeBy = view.getUint16(cursor + 4, true);
    const versionNeeded = view.getUint16(cursor + 6, true);
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const dosTime = view.getUint16(cursor + 12, true);
    const dosDate = view.getUint16(cursor + 14, true);
    const centralCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);

    assert.equal(versionMadeBy, 20);
    assert.equal(versionNeeded, 20);
    assert.equal(flags, 0x0800);
    assert.equal(method, 0);
    assert.equal(compressedSize, uncompressedSize);

    const centralPathBytes = archive.subarray(cursor + 46, cursor + 46 + nameLen);
    const centralPath = decoder.decode(centralPathBytes);
    cursor += 46 + nameLen + extraLen + commentLen;

    assert.equal(view.getUint32(localOffset, true), 0x04034b50);
    assert.equal(view.getUint16(localOffset + 4, true), 20);
    assert.equal(view.getUint16(localOffset + 6, true), 0x0800);
    assert.equal(view.getUint16(localOffset + 8, true), 0);
    assert.equal(view.getUint16(localOffset + 10, true), dosTime);
    assert.equal(view.getUint16(localOffset + 12, true), dosDate);
    assert.equal(view.getUint32(localOffset + 14, true), centralCrc);
    assert.equal(view.getUint32(localOffset + 18, true), compressedSize);
    assert.equal(view.getUint32(localOffset + 22, true), uncompressedSize);
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    assert.equal(localNameLen, nameLen);
    assert.equal(localExtraLen, 0);

    const localPath = decoder.decode(
      archive.subarray(localOffset + 30, localOffset + 30 + localNameLen),
    );
    assert.equal(localPath, centralPath);

    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const data = archive.subarray(dataStart, dataStart + uncompressedSize);
    assert.equal(crc32(data), centralCrc);

    entries.push({
      path: centralPath,
      crc: centralCrc,
      dosTime,
      dosDate,
      flags,
      method,
      data,
    });
  }

  assert.equal(cursor, eocdOffset);
  return entries;
}

test("buildFolderZip writes valid store-mode PKZIP headers, offsets, UTF-8 paths, and deduplicates names", () => {
  const fixedDate = new Date(2026, 11, 8, 14, 30, 20);
  const firstPayload = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x01, 0x02]);
  const secondPayload = new TextEncoder().encode("second-card-bytes");
  const utf8Payload = new TextEncoder().encode("utf8-named-card");

  const zip = buildFolderZip(
    "Thiệp mời Đám cưới / Tiệc nhà trai",
    [
      { name: "001-Bac-An.png", data: firstPayload },
      { name: "001-Bac-An.png", data: secondPayload },
      { name: "../nested\\003-Thiệp-Nguyễn.png", data: utf8Payload },
    ],
    fixedDate,
  );

  const entries = parseStoreZip(zip);
  assert.equal(entries.length, 3);
  assert.equal(entries[0]?.path, "Thiep-moi-Dam-cuoi-Tiec-nha-trai/001-Bac-An.png");
  assert.equal(entries[1]?.path, "Thiep-moi-Dam-cuoi-Tiec-nha-trai/001-Bac-An-2.png");
  assert.equal(entries[2]?.path, "Thiep-moi-Dam-cuoi-Tiec-nha-trai/nested-003-Thiệp-Nguyễn.png");

  assert.deepEqual(entries[0]?.data, firstPayload);
  assert.deepEqual(entries[1]?.data, secondPayload);
  assert.deepEqual(entries[2]?.data, utf8Payload);

  const expectedDosTime = ((14 & 0x1f) << 11) | ((30 & 0x3f) << 5) | 10;
  const expectedDosDate = (((2026 - 1980) & 0x7f) << 9) | ((12 & 0x0f) << 5) | 8;
  assert.equal(entries[0]?.dosTime, expectedDosTime);
  assert.equal(entries[0]?.dosDate, expectedDosDate);

  const emptyZip = buildFolderZip("   ", [], fixedDate);
  assert.equal(emptyZip.byteLength, 22);
  assert.equal(parseStoreZip(emptyZip).length, 0);
});

test("exportPrintedInvitationCards and setInvitationHandDelivery enforce schemas, auth, and URL encoding", async () => {
  assert.deepEqual(printedCardDeliveryFilters, [
    "ALL",
    "NOT_DELIVERED",
    "HAND_DELIVERED",
    "NOT_SENT_ANY",
    "NOT_EXPORTED",
    "EXPORTED_NOT_DELIVERED",
    "PREFER_PRINTED",
    "PREFER_ONLINE",
  ]);
  assert.equal(reExportedSetHandDelivery, setInvitationHandDelivery);
  assert.equal(reExportedResultSchema, invitationHandDeliveryResultSchema);

  assert.throws(() =>
    setInvitationHandDeliveryInputSchema.parse({ guestIds: [], delivered: true }),
  );
  assert.throws(() =>
    setInvitationHandDeliveryInputSchema.parse({ guestIds: [""], delivered: true }),
  );
  assert.throws(() =>
    setInvitationHandDeliveryInputSchema.parse({
      guestIds: Array.from({ length: 501 }, (_, i) => `g-${i}`),
      delivered: true,
    }),
  );

  assert.deepEqual(exportPrintedCardsInputSchema.parse({}), {});
  assert.throws(() =>
    exportPrintedCardsInputSchema.parse({
      guestIds: Array.from({ length: 501 }, (_, i) => `g-${i}`),
    }),
  );
  assert.throws(() =>
    exportPrintedCardsInputSchema.parse({
      deliveryFilter: "INVALID",
    }),
  );

  const seenRequests: Array<{
    url: string;
    method: string | undefined;
    auth: string | null;
    body: unknown;
  }> = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    const rawBody = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    seenRequests.push({
      url,
      method: init?.method,
      auth: headers.get("Authorization"),
      body: rawBody,
    });

    if (url.endsWith("/invitations/print-cards")) {
      return Response.json({
        weddingId: "wedding/1",
        weddingTitle: "Minh & Lan",
        receptionId: "rec/1",
        receptionType: "GROOM",
        startsAt: "2026-12-20T11:00:00Z",
        endsAt: null,
        timezone: "Asia/Ho_Chi_Minh",
        venueName: "White Palace",
        venueAddress: "194 Hoàng Văn Thụ",
        cards: [
          {
            guestId: "guest-1",
            honorific: "Bác",
            recipientName: "Nguyễn Văn An",
            group: "FAMILY",
            expectedPeople: 2,
            onlineSent: false,
            handDeliveredAt: null,
            invitationUrl: "https://inviteme.vn/i/token-1",
            qrSvg: "<svg></svg>",
          },
        ],
      });
    }

    return Response.json({
      updatedCount: 2,
      delivered: true,
      handDeliveredAt: "2026-12-08T12:00:00Z",
    });
  };

  const api = createAuthenticatedClient();

  const batch = await exportPrintedInvitationCards(api, "wedding/1", "rec/1", {
    group: "FAMILY",
    deliveryFilter: "NOT_DELIVERED",
  });
  assert.equal(batch.cards.length, 1);
  assert.equal(batch.cards[0]?.recipientName, "Nguyễn Văn An");
  assert.ok(printedInvitationCardBatchSchema.safeParse(batch).success);
  assert.ok(
    printedInvitationCardBatchSchema.safeParse({
      ...batch,
      receptionType: "UNCLASSIFIED",
    }).success,
  );

  const handResult = await setInvitationHandDelivery(api, "wedding/1", "rec/1", {
    guestIds: ["guest-1", "guest-2"],
    delivered: true,
  });
  assert.deepEqual(handResult, {
    updatedCount: 2,
    delivered: true,
    handDeliveredAt: "2026-12-08T12:00:00Z",
  });

  assert.deepEqual(seenRequests, [
    {
      url: "https://api.example.test/api/weddings/wedding%2F1/receptions/rec%2F1/invitations/print-cards",
      method: "POST",
      auth: "Bearer host-jwt-token",
      body: { group: "FAMILY", deliveryFilter: "NOT_DELIVERED" },
    },
    {
      url: "https://api.example.test/api/weddings/wedding%2F1/receptions/rec%2F1/invitations/hand-delivery",
      method: "PUT",
      auth: "Bearer host-jwt-token",
      body: { guestIds: ["guest-1", "guest-2"], delivered: true },
    },
  ]);
});

test("listReceptionInvitationTargets paginates with pageSize=100 and extracts invited reception targets", async () => {
  const requestedUrls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    const parsed = new URL(url);
    const page = Number(parsed.searchParams.get("page"));

    if (page === 1) {
      return Response.json({
        items: [
          {
            id: "party-1",
            recipientName: "Nguyễn Văn An",
            honorific: "Bác",
            group: "FAMILY",
            phone: "0901112222",
            email: "an@example.com",
            receptions: [
              {
                receptionId: "rec-groom",
                receptionInvitationId: "inv-groom-1",
                expectedPeople: 2,
                invitationSent: true,
                handDelivered: false,
                handDeliveredAt: null,
              },
            ],
          },
          {
            id: "party-uninvited",
            recipientName: "Khách Tiệc Khác",
            honorific: null,
            group: "FRIENDS",
            phone: null,
            receptions: [
              {
                receptionId: "rec-groom",
                receptionInvitationId: null,
                expectedPeople: 0,
              },
            ],
          },
        ],
        page: 1,
        pageSize: 100,
        totalItems: 3,
      });
    }

    return Response.json({
      items: [
        {
          id: "party-2",
          recipientName: "Trần Thị Bình",
          honorific: "Cô",
          group: "RELATIVES",
          phone: null,
          receptions: [
            {
              receptionId: "rec-groom",
              receptionInvitationId: "inv-groom-2",
              expectedPeople: 3,
              invitationSent: false,
              handDelivered: true,
              handDeliveredAt: "2026-12-08T08:00:00Z",
            },
          ],
        },
      ],
      page: 2,
      pageSize: 100,
      totalItems: 3,
    });
  };

  const api = createAuthenticatedClient();
  const targets = await listReceptionInvitationTargets(api, "wedding-1", "rec-groom");

  assert.equal(requestedUrls.length, 2);
  assert.match(requestedUrls[0] ?? "", /page=1&pageSize=100&receptionId=rec-groom/);
  assert.match(requestedUrls[1] ?? "", /page=2&pageSize=100&receptionId=rec-groom/);
  assert.equal(targets.length, 2);
  assert.equal(targets[0]?.receptionInvitationId, "inv-groom-1");
  assert.equal(targets[0]?.invitationSent, true);
  assert.equal(targets[0]?.handDelivered, false);
  assert.equal(targets[1]?.receptionInvitationId, "inv-groom-2");
  assert.equal(targets[1]?.handDelivered, true);
});

test("buildPrintedCardsCsvManifest emits UTF-8 BOM, escapes CSV cells, and neutralizes formula prefixes", () => {
  const bytes = buildPrintedCardsCsvManifest([
    {
      index: 1,
      honorific: "Bác",
      recipientName: "=Nguyễn, Văn An",
      groupLabel: "Gia đình",
      expectedPeople: 2,
      onlineSent: true,
      handDelivered: false,
      fileName: "001-Bac-Nguyen-Van-An-mat-sau-qr.png",
      invitationUrl: "https://inviteme.vn/invite/abc",
    },
  ]);

  assert.equal(bytes[0], 0xef);
  assert.equal(bytes[1], 0xbb);
  assert.equal(bytes[2], 0xbf);
  const text = new TextDecoder("utf-8").decode(bytes.subarray(3));
  assert.match(
    text,
    /^STT,Danh xưng,Tên khách mời,Nhóm,Số khách,Đã gửi Online,Đã trao tay,Tên file ảnh,Link thiệp mời/,
  );
  assert.match(
    text,
    /1,Bác,"'=Nguyễn, Văn An",Gia đình,2,Có,Chưa,001-Bac-Nguyen-Van-An-mat-sau-qr\.png,https:\/\/inviteme\.vn\/invite\/abc/,
  );
});

test("getInvitationDeliverySummary, setInvitationDeliveryPreference, and setInvitationLinkShared validate contracts", async () => {
  const requests: Array<{ url: string; method: string | undefined; body: unknown }> = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    requests.push({ url, method: init?.method, body });

    if (url.endsWith("/invitations/delivery-summary")) {
      return Response.json({
        weddingId: "w-1",
        receptionId: "r-1",
        totalInvitations: 20,
        onlineSentCount: 8,
        linkSharedCount: 3,
        onlineTotalCount: 10,
        printedExportedCount: 6,
        handDeliveredCount: 4,
        bothDeliveredCount: 2,
        notSentAnyCount: 8,
        preferOnlineCount: 9,
        preferPrintedCount: 6,
        preferBothCount: 2,
        unassignedPreferenceCount: 3,
      });
    }
    if (url.endsWith("/invitations/delivery-preference")) {
      return Response.json({ updatedCount: 2, preference: "PRINTED" });
    }
    return Response.json({
      updatedCount: 1,
      shared: true,
      linkSharedAt: "2026-12-24T05:00:00Z",
    });
  };

  const api = createAuthenticatedClient();
  const summary = await getInvitationDeliverySummary(api, "w-1", "r-1");
  assert.equal(summary.totalInvitations, 20);
  assert.equal(summary.onlineTotalCount, 10);
  assert.equal(summary.printedExportedCount, 6);

  const pref = await setInvitationDeliveryPreference(api, "w-1", "r-1", {
    guestIds: ["inv-1", "inv-2"],
    preference: "PRINTED",
  });
  assert.deepEqual(pref, { updatedCount: 2, preference: "PRINTED" });

  const link = await setInvitationLinkShared(api, "w-1", "r-1", {
    guestIds: ["inv-1"],
    shared: true,
  });
  assert.equal(link.shared, true);
  assert.equal(requests.length, 3);
});

test("PrintedQrCardsPanel renders multi-reception selector, card preview, unpublished gate, and guest badges", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const brideId = "c0861487-8158-443b-b6e8-9f70a7809953";

  const receptions = [
    receptionSchema.parse({
      id: groomId,
      weddingId,
      name: "Tiệc nhà trai",
      status: "ACTIVE",
      startsAt: null,
      endsAt: null,
      timezone: "Asia/Ho_Chi_Minh",
      venueName: null,
      venueAddress: null,
      rsvpDeadline: null,
      maxCapacity: null,
      version: 1,
    }),
    receptionSchema.parse({
      id: brideId,
      weddingId,
      name: "Tiệc nhà gái",
      status: "ACTIVE",
      startsAt: "2026-12-20T11:00:00Z",
      endsAt: null,
      timezone: "Asia/Ho_Chi_Minh",
      venueName: "White Palace",
      venueAddress: "194 Hoàng Văn Thụ",
      rsvpDeadline: null,
      maxCapacity: null,
      version: 1,
    }),
  ];

  const runtime = createRuntime();
  try {
    runtime.queryClient.setQueryData(receptionKeys.list(weddingId), receptions);
    runtime.queryClient.setQueryData(
      ["printed-card-targets", weddingId, groomId],
      [
        {
          partyId: "party-1",
          receptionId: groomId,
          receptionInvitationId: "inv-1",
          recipientName: "Nguyễn Văn An",
          honorific: "Bác",
          group: "FAMILY",
          phone: "0901234567",
          email: null,
          expectedPeople: 2,
          invitationSent: true,
          handDelivered: true,
          handDeliveredAt: "2026-12-08T09:00:00Z",
        },
      ],
    );

    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n: createI18nInstance("vi") },
        createElement(
          RuntimeContext.Provider,
          { value: runtime },
          createElement(
            QueryClientProvider,
            { client: runtime.queryClient },
            createElement(
              WeddingAccessContext.Provider,
              {
                value: {
                  weddingId,
                  isOwner: true,
                  permissions: ["INVITATION_SEND", "GUEST_VIEW", "GUEST_EDIT"],
                },
              },
              createElement(
                WorkspaceContextProvider,
                null,
                createElement(PrintedQrCardsPanel, {
                  weddingId,
                  isPublished: false,
                }),
              ),
            ),
          ),
        ),
      ),
    );

    assert.match(html, /In thiệp giấy &amp; theo dõi trao tay/);
    assert.match(html, /Tiệc nhà trai/);
    assert.match(html, /Tiệc nhà gái/);
    assert.doesNotMatch(html, /chưa cập nhật đầy đủ thời gian hoặc địa điểm/);
    assert.doesNotMatch(html, /TRÂN TRỌNG KÍNH MỜI/);
    assert.doesNotMatch(html, /1200 × 840/);
    assert.match(html, /Vui lòng xuất bản thiết kế thiệp mời/);
    assert.match(html, /Bác Nguyễn Văn An/);
    assert.match(html, /Đã gửi online/);
    assert.match(html, /Đã trao thiệp/);
    assert.doesNotMatch(html, /\.zip|PNG/);
  } finally {
    runtime.queryClient.clear();
  }
});

test("resolveEffectiveReceptionPublished and reception-scoped PrintedQrCardsPanel honor inherited wedding publication vs custom reception draft", () => {
  // Explicit backend effectivePublished takes precedence without needing root wedding design access
  assert.equal(
    resolveEffectiveReceptionPublished(
      { status: "DRAFT", hasCustomDraft: false, effectivePublished: true },
      false,
    ),
    true,
  );
  assert.equal(
    resolveEffectiveReceptionPublished(
      { status: "DRAFT", hasCustomDraft: true, effectivePublished: false },
      true,
    ),
    false,
  );
  assert.equal(
    resolveEffectiveReceptionPublished(
      { status: "PUBLISHED", hasCustomDraft: true, effectivePublished: false },
      true,
    ),
    false,
  );

  // Fallback when effectivePublished is omitted
  assert.equal(
    resolveEffectiveReceptionPublished({ status: "DRAFT", hasCustomDraft: false }, true),
    true,
  );
  assert.equal(
    resolveEffectiveReceptionPublished({ status: "DRAFT", hasCustomDraft: true }, true),
    false,
  );
  assert.equal(
    resolveEffectiveReceptionPublished({ status: "PUBLISHED", hasCustomDraft: true }, false),
    true,
  );
  assert.equal(
    resolveEffectiveReceptionPublished({ status: "DRAFT", hasCustomDraft: false }, false),
    false,
  );

  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const runtime = createRuntime();

  try {
    runtime.queryClient.setQueryData(
      ["printed-card-targets", weddingId, groomId],
      [
        {
          partyId: "party-1",
          receptionId: groomId,
          receptionInvitationId: "inv-1",
          recipientName: "Nguyễn Văn An",
          honorific: "Bác",
          group: "FAMILY",
          phone: "0901234567",
          email: null,
          expectedPeople: 2,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
      ],
    );

    const renderScopedPanel = (props: { isPublished: boolean; isDesignLoading?: boolean }) =>
      renderToStaticMarkup(
        createElement(
          I18nextProvider,
          { i18n: createI18nInstance("vi") },
          createElement(
            RuntimeContext.Provider,
            { value: runtime },
            createElement(
              QueryClientProvider,
              { client: runtime.queryClient },
              createElement(
                WeddingAccessContext.Provider,
                {
                  value: {
                    weddingId,
                    isOwner: false,
                    permissions: ["INVITATION_SEND", "GUEST_VIEW"],
                  },
                },
                createElement(
                  ReceptionScopeContext.Provider,
                  {
                    value: {
                      weddingId,
                      receptionId: groomId,
                      name: "Tiệc nhà trai",
                      startsAt: "2026-12-20T11:00:00Z",
                      timezone: "Asia/Ho_Chi_Minh",
                      venueName: "White Palace",
                      venueAddress: "194 Hoàng Văn Thụ",
                    },
                  },
                  createElement(
                    WorkspaceContextProvider,
                    null,
                    createElement(PrintedQrCardsPanel, {
                      weddingId,
                      ...props,
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      );

    // Reception-scoped co-host without explicit access.scopes + inherited published wedding design:
    // guests remain visible and unpublished warning is NOT shown.
    const inheritedPublishedHtml = renderScopedPanel({
      isPublished: resolveEffectiveReceptionPublished(
        { status: "DRAFT", hasCustomDraft: false },
        true,
      ),
    });
    assert.match(inheritedPublishedHtml, /Bác Nguyễn Văn An/);
    assert.doesNotMatch(inheritedPublishedHtml, /Vui lòng xuất bản thiết kế thiệp mời/);

    // Reception with custom unpublished draft blocks export and renders unpublished warning
    // even when wedding-level design was published.
    const customDraftHtml = renderScopedPanel({
      isPublished: resolveEffectiveReceptionPublished(
        { status: "DRAFT", hasCustomDraft: true },
        true,
      ),
    });
    assert.match(customDraftHtml, /Vui lòng xuất bản thiết kế thiệp mời/);

    // While wedding-level fallback design query is pending, unpublished notice does not flash prematurely.
    const loadingHtml = renderScopedPanel({
      isPublished: false,
      isDesignLoading: true,
    });
    assert.doesNotMatch(loadingHtml, /Vui lòng xuất bản thiết kế thiệp mời/);
  } finally {
    runtime.queryClient.clear();
  }
});

test("PrintedQrCardsPanel with checkReceptionDesign refetches reception publication when inline wedding isPublished flips false to true", async () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const runtime = createRuntime();

  try {
    runtime.queryClient.setQueryData(receptionKeys.list(weddingId), [
      receptionSchema.parse({
        id: groomId,
        weddingId,
        name: "Tiệc nhà trai",
        status: "ACTIVE",
        startsAt: "2026-12-20T11:00:00Z",
        endsAt: null,
        timezone: "Asia/Ho_Chi_Minh",
        venueName: "White Palace",
        venueAddress: "194 Hoàng Văn Thụ",
        rsvpDeadline: null,
        maxCapacity: null,
        version: 1,
      }),
    ]);
    runtime.queryClient.setQueryData(
      ["printed-card-targets", weddingId, groomId],
      [
        {
          partyId: "party-1",
          receptionId: groomId,
          receptionInvitationId: "inv-1",
          recipientName: "Nguyễn Văn An",
          honorific: "Bác",
          group: "FAMILY",
          phone: "0901234567",
          email: null,
          expectedPeople: 2,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
      ],
    );

    let serverWeddingPublished = false;
    const checkCalls: string[] = [];
    const checkReceptionDesign = async (receptionId: string) => {
      checkCalls.push(receptionId);
      return {
        status: "DRAFT" as const,
        hasCustomDraft: false,
        effectivePublished: serverWeddingPublished,
      };
    };

    const renderUnscopedPanel = (isPublished: boolean) =>
      renderToStaticMarkup(
        createElement(
          I18nextProvider,
          { i18n: createI18nInstance("vi") },
          createElement(
            RuntimeContext.Provider,
            { value: runtime },
            createElement(
              QueryClientProvider,
              { client: runtime.queryClient },
              createElement(
                WeddingAccessContext.Provider,
                {
                  value: {
                    weddingId,
                    isOwner: true,
                    permissions: ["INVITATION_SEND", "GUEST_VIEW", "GUEST_EDIT"],
                  },
                },
                createElement(
                  WorkspaceContextProvider,
                  null,
                  createElement(PrintedQrCardsPanel, {
                    weddingId,
                    isPublished,
                    checkReceptionDesign,
                  }),
                ),
              ),
            ),
          ),
        ),
      );

    const settlePendingReceptionDesignQueries = async () => {
      const queries = runtime.queryClient
        .getQueryCache()
        .findAll({ queryKey: ["printed-card-reception-design", weddingId] });
      for (const query of queries) {
        if (query.state.status === "pending" || query.isStale()) {
          await query.fetch();
        }
      }
    };

    // 1. Initial render while wedding-level design is unpublished (isPublished=false)
    renderUnscopedPanel(false);
    await settlePendingReceptionDesignQueries();
    assert.deepEqual(checkCalls, [groomId]);

    const unpublishedHtml = renderUnscopedPanel(false);
    assert.match(unpublishedHtml, /Vui lòng xuất bản thiết kế thiệp mời/);

    // 2. Owner publishes wedding-level design inline -> isPublished flips to true
    serverWeddingPublished = true;
    const transitionalHtml = renderUnscopedPanel(true);
    // While the fresh reception design query is pending, stale unpublished notice must not stick
    assert.doesNotMatch(transitionalHtml, /Vui lòng xuất bản thiết kế thiệp mời/);

    await settlePendingReceptionDesignQueries();
    assert.deepEqual(checkCalls, [groomId, groomId]);

    const publishedHtml = renderUnscopedPanel(true);
    assert.match(publishedHtml, /Bác Nguyễn Văn An/);
    assert.doesNotMatch(publishedHtml, /Vui lòng xuất bản thiết kế thiệp mời/);

    // 3. Prefix invalidation ["printed-card-reception-design", weddingId] continues to match 4-part key
    const activeQuery = runtime.queryClient
      .getQueryCache()
      .find({ queryKey: ["printed-card-reception-design", weddingId, groomId, true] });
    assert.ok(activeQuery);
    assert.equal(activeQuery.isStale(), false);
    await runtime.queryClient.invalidateQueries({
      queryKey: ["printed-card-reception-design", weddingId],
    });
    assert.equal(activeQuery.isStale(), true);
  } finally {
    runtime.queryClient.clear();
  }
});

test("friendlyPrintedCardError maps TOO_MANY_PRINT_CARDS and other backend problem codes", () => {
  const viI18n = createI18nInstance("vi");
  const enI18n = createI18nInstance("en");
  const tVi = (key: string) => viI18n.t(key, { ns: "invitations" });
  const tEn = (key: string) => enI18n.t(key, { ns: "invitations" });

  const tooManyError = new ApiError(
    422,
    "business-rule",
    "Cannot export more than 500 printed QR cards in a single batch.",
    {},
    "TOO_MANY_PRINT_CARDS",
  );
  assert.match(friendlyPrintedCardError(tooManyError, tVi), /500/);
  assert.match(friendlyPrintedCardError(tooManyError, tEn), /500/);

  const legacyLimitError = new ApiError(
    422,
    "business-rule",
    "Limit exceeded",
    {},
    "PRINTED_CARD_LIMIT_EXCEEDED",
  );
  assert.equal(
    friendlyPrintedCardError(tooManyError, tVi),
    friendlyPrintedCardError(legacyLimitError, tVi),
  );

  const unpublishedError = new ApiError(
    422,
    "business-rule",
    "Unpublished",
    {},
    "INVITATION_NOT_PUBLISHED",
  );
  assert.match(friendlyPrintedCardError(unpublishedError, tVi), /xuất bản/);
});

test("resolveAllowedPrintedCardGroups allows all groups when co-host access.scopes is undefined and intersects explicit scopes", () => {
  assert.deepEqual(
    resolveAllowedPrintedCardGroups({
      weddingId: "w-1",
      isOwner: false,
      permissions: ["INVITATION_SEND", "GUEST_VIEW"],
    }),
    ["FAMILY", "VIP", "RELATIVES", "FRIENDS", "COLLEAGUES", "PARTNERS", "NEIGHBORS", "OTHER"],
  );

  assert.deepEqual(
    resolveAllowedPrintedCardGroups({
      weddingId: "w-1",
      isOwner: false,
      permissions: ["INVITATION_SEND"],
    }),
    [],
  );

  assert.deepEqual(
    resolveAllowedPrintedCardGroups({
      weddingId: "w-1",
      isOwner: false,
      permissions: ["INVITATION_SEND", "GUEST_VIEW"],
      scopes: [
        {
          permission: "INVITATION_SEND",
          weddingWide: false,
          groups: [
            { id: "FRIENDS", name: "Bạn bè" },
            { id: "COLLEAGUES", name: "Đồng nghiệp" },
          ],
        },
        {
          permission: "GUEST_VIEW",
          weddingWide: false,
          groups: [
            { id: "FAMILY", name: "Gia đình" },
            { id: "FRIENDS", name: "Bạn bè" },
          ],
        },
      ],
    }),
    ["FRIENDS"],
  );
});

test("PrintedQrCardsPanel previews the finalised paper card and offers no preview without one", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const receptionId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const format = cardFormats[0];
  assert.ok(format);
  const facts = {
    coupleNames: "Minh & Lan",
    invitationTitle: "Lễ thành hôn",
    startsAt: "2027-06-18T11:30:00Z",
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "White Palace",
    venueAddress: "194 Hoàng Văn Thụ",
  };
  const design = {
    id: "design-1",
    cardType: format.cardType,
    size: format.size,
    version: 2,
    document: createDefaultCard(format, themeFromOnline(null), facts, []),
    isActive: true,
    finalizedVersion: 1,
    finalizedAt: "2026-12-24T00:00:00Z",
    hasUnfinalizedChanges: true,
    outdated: false,
    updatedAt: "2026-12-24T00:00:00Z",
  };
  const render = (designs: unknown[]) => {
    const runtime = createRuntime();
    runtime.queryClient.setQueryData(printDesignKey(weddingId, receptionId), {
      ...facts,
      designs,
      onlinePublished: true,
      sampleQrSvg: "",
      giftOptions: [],
      guests: [],
      reprintGuestIds: [],
    });
    runtime.queryClient.setQueryData(
      ["printed-card-targets", weddingId, receptionId],
      [
        {
          partyId: "party-1",
          receptionId,
          receptionInvitationId: "inv-1",
          recipientName: "Nguyễn Văn An",
          honorific: "Bác",
          group: "FAMILY",
          phone: null,
          email: null,
          expectedPeople: 2,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
      ],
    );
    const panel = createElement(PrintedQrCardsPanel, {
      weddingId,
      isPublished: true,
      onGoToDesign: () => undefined,
    });
    const scoped = createElement(
      ReceptionScopeContext.Provider,
      { value: { weddingId, receptionId, name: "Tiệc nhà trai", ...facts } },
      createElement(WorkspaceContextProvider, null, panel),
    );
    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n: createI18nInstance("vi") },
        createElement(
          RuntimeContext.Provider,
          { value: runtime },
          createElement(
            QueryClientProvider,
            { client: runtime.queryClient },
            createElement(
              WeddingAccessContext.Provider,
              {
                value: { weddingId, isOwner: true, permissions: ["INVITATION_SEND", "GUEST_VIEW"] },
              },
              scoped,
            ),
          ),
        ),
      ),
    );
    runtime.queryClient.clear();
    return html;
  };

  const withDesign = render([design]);
  assert.match(withDesign, /Thiệp của Bác Nguyễn Văn An/);
  assert.match(withDesign, /Bạn có chỉnh sửa chưa chốt/);
  assert.match(withDesign, /2 khách/);
  assert.doesNotMatch(withDesign, /suất/);
  assert.doesNotMatch(withDesign, /print-design-setup-gate/);
  assert.equal(withDesign.match(/<canvas/g)?.length, 2);

  const without = render([{ ...design, isActive: false }]);
  assert.match(without, /print-design-setup-gate/);
  assert.match(without, /Chưa có mẫu thiệp giấy cho buổi tiệc này/);
  assert.match(without, /Chuyển sang Checklist trao tay/);
  assert.doesNotMatch(without, /Bác Nguyễn Văn An/);
  assert.doesNotMatch(without, /<canvas|Xem thử thiệp/);

  const outdated = render([{ ...design, outdated: true }]);
  assert.doesNotMatch(outdated, /print-design-setup-gate/);
  assert.match(outdated, /Bản thiết kế thiệp giấy cần chốt lại/);
  assert.match(outdated, /Bác Nguyễn Văn An/);
});

test("printed card workflow helpers compute progress, primary status, grouping, preview navigation and safe CSV", () => {
  const sampleTargets = [
    {
      partyId: "p-1",
      receptionId: "r-1",
      receptionInvitationId: "inv-1",
      recipientName: "Nguyễn Văn An",
      honorific: "Bác",
      group: "FRIENDS" as const,
      phone: "0901111111",
      email: null,
      expectedPeople: 2,
      invitationSent: false,
      handDelivered: false,
      handDeliveredAt: null,
      deliveryPreference: "PRINTED" as const,
      printedExportedAt: "2026-12-25T10:00:00Z",
      linkSharedAt: null,
    },
    {
      partyId: "p-2",
      receptionId: "r-1",
      receptionInvitationId: "inv-2",
      recipientName: "=SUM(A1)",
      honorific: "Cô",
      group: "FAMILY" as const,
      phone: "0902222222",
      email: "co@example.com",
      expectedPeople: 1,
      invitationSent: true,
      handDelivered: true,
      handDeliveredAt: "2026-12-26T08:00:00Z",
      deliveryPreference: "BOTH" as const,
      printedExportedAt: "2026-12-25T10:00:00Z",
      linkSharedAt: null,
    },
    {
      partyId: "p-3",
      receptionId: "r-1",
      receptionInvitationId: "inv-3",
      recipientName: "Lê Minh, Tuấn",
      honorific: null,
      group: "FAMILY" as const,
      phone: null,
      email: null,
      expectedPeople: 3,
      invitationSent: false,
      handDelivered: false,
      handDeliveredAt: null,
      deliveryPreference: "UNASSIGNED" as const,
      printedExportedAt: null,
      linkSharedAt: null,
    },
  ];

  assert.equal(resolvePrimaryCardStatus(sampleTargets[0]!), "EXPORTED");
  assert.equal(resolvePrimaryCardStatus(sampleTargets[1]!), "HAND_DELIVERED");
  assert.equal(resolvePrimaryCardStatus(sampleTargets[2]!), "NOT_EXPORTED");

  const progress = computePrintedProgress(sampleTargets);
  assert.equal(progress.total, 3);
  assert.equal(progress.handDelivered, 1);
  assert.equal(progress.exported, 2);
  assert.equal(progress.exportedNotDelivered, 1);
  assert.equal(progress.notExported, 1);
  assert.equal(progress.preferPrinted, 2);
  assert.equal(progress.notSentAny, 2);
  assert.equal(progress.deliveredPct, 33);
  assert.equal(progress.exportedPendingPct, 33);
  assert.equal(progress.isAllDelivered, false);

  const allDone = computePrintedProgress([sampleTargets[1]!]);
  assert.equal(allDone.deliveredPct, 100);
  assert.equal(allDone.isAllDelivered, true);

  const emptyProgress = computePrintedProgress([]);
  assert.equal(emptyProgress.total, 0);
  assert.equal(emptyProgress.isAllDelivered, false);

  const buckets = groupPrintedCardTargets(sampleTargets, ["FAMILY", "VIP", "FRIENDS"]);
  assert.deepEqual(
    buckets.map((b) => ({ group: b.group, handed: b.handedCount, total: b.totalCount })),
    [
      { group: "FAMILY", handed: 1, total: 2 },
      { group: "FRIENDS", handed: 0, total: 1 },
    ],
  );

  assert.equal(resolveAdjacentPreviewId(sampleTargets, "inv-1", "next"), "inv-2");
  assert.equal(resolveAdjacentPreviewId(sampleTargets, "inv-3", "next"), "inv-1");
  assert.equal(resolveAdjacentPreviewId(sampleTargets, "inv-1", "prev"), "inv-3");
  assert.equal(resolveAdjacentPreviewId([], "inv-1", "next"), null);

  assert.equal(
    resolveHandoverDefaultFilter({ exportedNotDelivered: 2, notDelivered: 5 }),
    "EXPORTED_NOT_DELIVERED",
  );
  assert.equal(
    resolveHandoverDefaultFilter({ exportedNotDelivered: 0, notDelivered: 3 }),
    "NOT_DELIVERED",
  );
  assert.equal(resolveHandoverDefaultFilter({ exportedNotDelivered: 0, notDelivered: 0 }), "ALL");

  const csv = buildHandoverChecklistCsv(sampleTargets, {
    headers: ["STT", "Khách", "Nhóm", "Số khách", "SĐT", "Trạng thái", "Online", "Trao tay"],
    groupLabel: (g) => g,
    statusLabel: (s) => s,
    yesLabel: "Có",
    noLabel: "Chưa",
  });
  assert.ok(csv.startsWith("\uFEFFSTT,"));
  assert.match(csv, /"Lê Minh, Tuấn"/);
  assert.match(csv, /Cô =SUM\(A1\)/);

  const dangerousFormula = buildHandoverChecklistCsv(
    [{ ...sampleTargets[2]!, recipientName: "=cmd|' /C calc'!A0" }],
    {
      headers: ["STT", "Khách", "Nhóm", "Số khách", "SĐT", "Trạng thái", "Online", "Trao tay"],
      groupLabel: (g) => g,
      statusLabel: (s) => s,
      yesLabel: "Có",
      noLabel: "Chưa",
    },
  );
  assert.match(dangerousFormula, /'=cmd\|' \/C calc'!A0/);
});

test("PrintedQrCardsPanel Step 2 handover mode renders distraction-free checklist, CSV export, group toggle, and celebration state", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const receptionId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const runtime = createRuntime();
  try {
    runtime.queryClient.setQueryData(
      ["printed-card-targets", weddingId, receptionId],
      [
        {
          partyId: "party-1",
          receptionId,
          receptionInvitationId: "inv-1",
          recipientName: "Nguyễn Văn An",
          honorific: "Bác",
          group: "FAMILY",
          phone: "0901234567",
          email: null,
          expectedPeople: 2,
          invitationSent: false,
          handDelivered: true,
          handDeliveredAt: "2026-12-26T08:00:00Z",
          printedExportedAt: "2026-12-25T10:00:00Z",
        },
      ],
    );
    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n: createI18nInstance("vi") },
        createElement(
          RuntimeContext.Provider,
          { value: runtime },
          createElement(
            QueryClientProvider,
            { client: runtime.queryClient },
            createElement(
              WeddingAccessContext.Provider,
              {
                value: { weddingId, isOwner: true, permissions: ["INVITATION_SEND", "GUEST_VIEW"] },
              },
              createElement(
                ReceptionScopeContext.Provider,
                {
                  value: {
                    weddingId,
                    receptionId,
                    name: "Tiệc nhà trai",
                    startsAt: "2026-12-28T11:00:00Z",
                    timezone: "Asia/Ho_Chi_Minh",
                    venueName: "White Palace",
                  },
                },
                createElement(
                  WorkspaceContextProvider,
                  null,
                  createElement(PrintedQrCardsPanel, {
                    weddingId,
                    isPublished: true,
                    initialStep: "handover",
                    initialDeliveryFilter: "ALL",
                  }),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    assert.match(html, /Gộp theo nhóm/);
    assert.match(html, /Tải checklist CSV/);
    assert.match(html, /Hoàn tác/);
    assert.match(html, /2 khách/);
    assert.doesNotMatch(html, /suất/);
    assert.match(html, /Tuyệt vời! Bạn đã trao đủ 1\/1 thiệp giấy/);
    assert.doesNotMatch(html, /<canvas/);
  } finally {
    runtime.queryClient.clear();
  }
});

test("PrintedQrCardsPanel handover checklist stays usable without a finalised paper card and enforces permissions", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const receptionId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const facts = {
    coupleNames: "Minh & Lan",
    invitationTitle: "Lễ thành hôn",
    startsAt: "2027-06-18T11:30:00Z",
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "White Palace",
    venueAddress: "194 Hoàng Văn Thụ",
  };
  const renderWith = (
    access: { weddingId: string; isOwner: boolean; permissions: string[] },
    initialStep: "export" | "handover",
  ) => {
    const runtime = createRuntime();
    runtime.queryClient.setQueryData(printDesignKey(weddingId, receptionId), {
      ...facts,
      designs: [],
      onlinePublished: true,
      sampleQrSvg: "",
      giftOptions: [],
      guests: [],
      reprintGuestIds: [],
    });
    runtime.queryClient.setQueryData(
      ["printed-card-targets", weddingId, receptionId],
      [
        {
          partyId: "party-1",
          receptionId,
          receptionInvitationId: "inv-1",
          recipientName: "Trần Thị Bình",
          honorific: "Cô",
          group: "RELATIVES",
          phone: "0909999999",
          email: null,
          expectedPeople: 3,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
      ],
    );
    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n: createI18nInstance("vi") },
        createElement(
          RuntimeContext.Provider,
          { value: runtime },
          createElement(
            QueryClientProvider,
            { client: runtime.queryClient },
            createElement(
              WeddingAccessContext.Provider,
              { value: access as never },
              createElement(
                ReceptionScopeContext.Provider,
                { value: { weddingId, receptionId, name: "Lễ Thành Hôn", ...facts } },
                createElement(
                  WorkspaceContextProvider,
                  null,
                  createElement(PrintedQrCardsPanel, {
                    weddingId,
                    isPublished: true,
                    initialStep,
                    initialDeliveryFilter: "ALL",
                    onGoToDesign: () => undefined,
                  }),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    runtime.queryClient.clear();
    return html;
  };

  // External-print host can still check off hand delivery even with zero finalised paper card designs
  const handoverNoDesignHtml = renderWith(
    { weddingId, isOwner: true, permissions: ["INVITATION_SEND", "GUEST_VIEW", "WEDDING_EDIT"] },
    "handover",
  );
  assert.doesNotMatch(handoverNoDesignHtml, /print-design-setup-gate/);
  assert.match(handoverNoDesignHtml, /Cô Trần Thị Bình/);
  assert.match(handoverNoDesignHtml, /3 khách/);
  assert.doesNotMatch(handoverNoDesignHtml, /suất/);

  // Co-host without WEDDING_EDIT gets fallback design button instead of Paper Studio link
  const cohostNoEditHtml = renderWith(
    { weddingId, isOwner: false, permissions: ["INVITATION_SEND", "GUEST_VIEW"] },
    "export",
  );
  assert.match(cohostNoEditHtml, /print-design-setup-gate/);
  assert.match(cohostNoEditHtml, /Mở tab Thiết kế thiệp/);
  assert.doesNotMatch(cohostNoEditHtml, /Thiết kế thiệp giấy/);

  // User without GUEST_VIEW cannot view guest list or setup gate
  const noGuestViewHtml = renderWith(
    { weddingId, isOwner: false, permissions: ["INVITATION_SEND"] },
    "handover",
  );
  assert.match(noGuestViewHtml, /GUEST_VIEW/);
  assert.doesNotMatch(noGuestViewHtml, /Cô Trần Thị Bình/);
});
