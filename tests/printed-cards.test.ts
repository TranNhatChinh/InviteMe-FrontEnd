import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, test } from "node:test";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { createApiClient } from "@/core/api/api-client";
import { ApiError } from "@/core/api/api-error";
import { env } from "@/core/config/env";
import { createRuntime, RuntimeContext } from "@/core/config/runtime";
import {
  exportPrintedCardsInputSchema,
  exportPrintedInvitationCards,
  getInvitationDeliverySummary,
  getPrintedInvitationDesignPreview,
  invitationHandDeliveryResultSchema as reExportedResultSchema,
  listReceptionInvitationTargets,
  printedCardDeliveryFilters,
  printedInvitationCardBatchSchema,
  setInvitationDeliveryPreference,
  setInvitationHandDelivery as reExportedSetHandDelivery,
  setInvitationLinkShared,
} from "@/features/invitations/api/printed-cards.api";
import {
  friendlyPrintedCardError,
  PrintedQrCardsPanel,
  resolveAllowedPrintedCardGroups,
  resolveEffectiveReceptionPublished,
} from "@/features/invitations";
import {
  formatPrintedCardModel,
  renderPrintedCardPng,
  type PrintedCardDisplayModel,
} from "@/features/invitations/utils/printed-card-canvas";
import {
  buildFolderZip,
  buildPrintedCardsCsvManifest,
  crc32,
  formatCardFileName,
  sanitizeArchiveSegment,
} from "@/features/invitations/utils/printed-card-zip";
import type { PrintedStudioDocument } from "@/features/invitations/utils/printed-studio-document";
import { createI18nInstance } from "@/i18n/client";
import {
  invitationHandDeliveryResultSchema,
  setInvitationHandDelivery,
  setInvitationHandDeliveryInputSchema,
} from "@/shared/api/invitation-hand-delivery";
import { receptionKeys, receptionSchema } from "@/shared/api/receptions";
import { WeddingAccessContext } from "@/shared/components/permission-guard";
import { ReceptionScopeContext } from "@/shared/layout/reception-scope-context";
import { WorkspaceContextProvider } from "@/shared/layout/workspace-context";
import { Session } from "./helpers/api-session";

const originalFetch = globalThis.fetch;
const originalDocument = globalThis.document;
const originalWindow = globalThis.window;
const originalSelf = Reflect.get(globalThis, "self");
const originalImage = globalThis.Image;
const originalHTMLElement = globalThis.HTMLElement;
const originalHTMLInputElement = globalThis.HTMLInputElement;
const originalHTMLIFrameElement = globalThis.HTMLIFrameElement;
const originalNode = globalThis.Node;
const originalIntersectionObserver = globalThis.IntersectionObserver;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

function restoreGlobalProperty(key: string, originalValue: unknown) {
  if (originalValue === undefined) {
    Reflect.deleteProperty(globalThis, key);
  } else {
    Reflect.set(globalThis, key, originalValue);
  }
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  restoreGlobalProperty("document", originalDocument);
  restoreGlobalProperty("window", originalWindow);
  restoreGlobalProperty("self", originalSelf);
  restoreGlobalProperty("Image", originalImage);
  restoreGlobalProperty("HTMLElement", originalHTMLElement);
  restoreGlobalProperty("HTMLInputElement", originalHTMLInputElement);
  restoreGlobalProperty("HTMLIFrameElement", originalHTMLIFrameElement);
  restoreGlobalProperty("Node", originalNode);
  restoreGlobalProperty("IntersectionObserver", originalIntersectionObserver);
  Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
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

test("formatPrintedCardModel formats complete Vietnamese and English models deterministically without DOM", () => {
  assert.equal(typeof globalThis.document, "undefined");

  const batch = {
    weddingId: "wedding-1",
    weddingTitle: "Lễ Thành Hôn Minh & Lan",
    receptionId: "reception-1",
    receptionType: "GROOM" as const,
    startsAt: "2026-12-20T11:00:00Z",
    endsAt: "2026-12-20T14:00:00Z",
    timezone: "Asia/Ho_Chi_Minh",
    venueName: "Trung tâm Hội nghị White Palace",
    venueAddress: "194 Hoàng Văn Thụ, Phú Nhuận, TP. Hồ Chí Minh",
  };
  const card = {
    honorific: "Bác",
    recipientName: "Nguyễn Văn An",
    expectedPeople: 2,
  };

  const viModel = formatPrintedCardModel(batch, card, "vi");
  assert.equal(viModel.weddingTitle, "Lễ Thành Hôn Minh & Lan");
  assert.equal(viModel.receptionLabel, "Tiệc nhà trai");
  assert.equal(viModel.invitationHeading, "TRÂN TRỌNG KÍNH MỜI");
  assert.equal(viModel.guestDisplayName, "Bác Nguyễn Văn An");
  assert.match(viModel.expectedPeopleLabel, /2/);
  assert.match(viModel.timeLabel, /18:00/);
  assert.match(viModel.timeLabel, /20/);
  assert.match(viModel.timeLabel, /2026/);
  assert.equal(viModel.venueNameLabel, "Trung tâm Hội nghị White Palace");
  assert.equal(viModel.venueAddressLabel, "194 Hoàng Văn Thụ, Phú Nhuận, TP. Hồ Chí Minh");
  assert.ok(viModel.qrCaption.length > 0);

  const enBrideModel = formatPrintedCardModel(
    { ...batch, receptionType: "BRIDE" },
    { ...card, expectedPeople: 1 },
    "en",
  );
  assert.equal(enBrideModel.receptionLabel, "Bride's reception");
  assert.equal(enBrideModel.invitationHeading, "CORDIALLY INVITED");
  assert.match(enBrideModel.expectedPeopleLabel, /1/);
  assert.match(enBrideModel.timeLabel, /2026/);

  const jointVi = formatPrintedCardModel({ ...batch, receptionType: "JOINT" }, card, "vi");
  const jointEn = formatPrintedCardModel({ ...batch, receptionType: "JOINT" }, card, "en");
  assert.equal(jointVi.receptionLabel, "Tiệc chung");
  assert.equal(jointEn.receptionLabel, "Wedding reception");

  const unclassifiedVi = formatPrintedCardModel(
    { ...batch, receptionType: "UNCLASSIFIED" },
    card,
    "vi",
  );
  const unclassifiedEn = formatPrintedCardModel(
    { ...batch, receptionType: "UNCLASSIFIED" },
    card,
    "en",
  );
  assert.equal(unclassifiedVi.receptionLabel, "Tiệc cưới");
  assert.equal(unclassifiedEn.receptionLabel, "Wedding reception");
});

test("formatPrintedCardModel handles null honorific, null startsAt, null venue, and invalid timezone cleanly", () => {
  const minimalBatch = {
    weddingId: "wedding-1",
    weddingTitle: "Minh & Lan",
    receptionId: "reception-1",
    receptionType: "GROOM" as const,
    startsAt: null,
    endsAt: null,
    timezone: "Invalid/Timezone_Name",
    venueName: null,
    venueAddress: null,
  };

  const viModel = formatPrintedCardModel(
    minimalBatch,
    { honorific: null, recipientName: "Nguyễn Văn An", expectedPeople: 2 },
    "vi",
  );
  assert.equal(viModel.guestDisplayName, "Nguyễn Văn An");
  assert.equal(viModel.timeLabel, "Thời gian sẽ thông báo sau");
  assert.equal(viModel.venueNameLabel, "Địa điểm sẽ thông báo sau");
  assert.equal(viModel.venueAddressLabel, "");

  const enModel = formatPrintedCardModel(
    { ...minimalBatch, venueName: "   ", venueAddress: "   " },
    { honorific: "   ", recipientName: "   Alex Nguyen  ", expectedPeople: 3 },
    "en",
  );
  assert.equal(enModel.guestDisplayName, "Alex Nguyen");
  assert.equal(enModel.receptionLabel, "Groom's reception");
  assert.equal(enModel.timeLabel, "Time to be announced");
  assert.equal(enModel.venueNameLabel, "Venue to be announced");
  assert.equal(enModel.venueAddressLabel, "");

  const fallbackTzModel = formatPrintedCardModel(
    { ...minimalBatch, startsAt: "2026-12-20T11:00:00Z" },
    { honorific: null, recipientName: "Nguyễn Văn An", expectedPeople: 1 },
    "vi",
  );
  assert.match(fallbackTzModel.timeLabel, /2026/);
  assert.ok(!fallbackTzModel.timeLabel.includes("null"));
  assert.ok(!fallbackTzModel.timeLabel.includes("undefined"));
});

test("renderPrintedCardPng paints 1200x840 card with sharp 300x300 QR and always revokes object URL", async () => {
  const createdBlobs: Blob[] = [];
  const revokedUrls: string[] = [];
  const drawImageCalls: Array<{
    width: number;
    height: number;
    smoothing: boolean;
  }> = [];
  let createdCanvasWidth = 0;
  let createdCanvasHeight = 0;
  let fontsAwaited = false;
  const loadedFontSpecs: Array<{ font: string; text?: string }> = [];
  let shouldFailImage = false;

  URL.createObjectURL = (obj: Blob | MediaSource) => {
    if (obj instanceof Blob) {
      createdBlobs.push(obj);
    }
    return "blob:printed-qr-test";
  };
  URL.revokeObjectURL = (url: string) => {
    revokedUrls.push(url);
  };

  class FakeImage {
    onload: (() => void) | null = null;
    onerror: ((err: unknown) => void) | null = null;
    width = 0;
    height = 0;
    private currentSrc = "";

    get src() {
      return this.currentSrc;
    }

    set src(value: string) {
      this.currentSrc = value;
      queueMicrotask(() => {
        if (shouldFailImage) {
          this.onerror?.(new Error("SVG decode error"));
        } else {
          this.onload?.();
        }
      });
    }
  }

  const fakeCtx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "top",
    imageSmoothingEnabled: true,
    fillRect: () => undefined,
    strokeRect: () => undefined,
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    arc: () => undefined,
    roundRect: () => undefined,
    closePath: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    fillText: () => undefined,
    measureText: (text: string) => ({ width: text.length * 10 }),
    drawImage: (_img: unknown, _x: number, _y: number, width: number, height: number) => {
      drawImageCalls.push({
        width,
        height,
        smoothing: fakeCtx.imageSmoothingEnabled,
      });
    },
  };

  globalThis.Image = FakeImage as unknown as typeof Image;
  globalThis.document = {
    fonts: {
      load: (font: string, text?: string) => {
        loadedFontSpecs.push({ font, text });
        return Promise.resolve([]);
      },
      ready: Promise.resolve().then(() => {
        fontsAwaited = true;
      }),
    },
    createElement: (tag: string) => {
      assert.equal(tag, "canvas");
      const canvas = {
        width: 0,
        height: 0,
        getContext: (kind: string) => {
          assert.equal(kind, "2d");
          createdCanvasWidth = canvas.width;
          createdCanvasHeight = canvas.height;
          return fakeCtx;
        },
        toBlob: (cb: (blob: Blob | null) => void, mimeType?: string) => {
          assert.equal(mimeType, "image/png");
          cb(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }));
        },
      };
      return canvas;
    },
  } as unknown as Document;

  const sampleModel: PrintedCardDisplayModel = {
    weddingTitle: "Lễ Thành Hôn Minh & Lan",
    receptionLabel: "Tiệc nhà trai",
    invitationHeading: "TRÂN TRỌNG KÍNH MỜI",
    guestDisplayName: "Ông Bà Nguyễn Hoàng Minh Quân & Gia Đình Thân Thương",
    expectedPeopleLabel: "Dành cho 2 khách",
    timeLabel: "Chủ Nhật, 20/12/2026, 18:00",
    venueNameLabel: "Trung tâm Hội nghị White Palace",
    venueAddressLabel: "194 Hoàng Văn Thụ, Phường 9, Quận Phú Nhuận, Thành phố Hồ Chí Minh",
    qrCaption: "Quét mã QR để xác nhận tham dự & check-in",
  };

  const pngBytes = await renderPrintedCardPng(
    sampleModel,
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" viewBox="0 0 33 33"><rect width="33" height="33"/></svg>',
  );

  const svgText = await createdBlobs[0]?.text();
  const rootSvgTag = svgText?.match(/<svg\b[^>]*>/i)?.[0] ?? "";
  assert.equal((rootSvgTag.match(/\bwidth\s*=/gi) ?? []).length, 1);
  assert.equal((rootSvgTag.match(/\bheight\s*=/gi) ?? []).length, 1);

  assert.equal(fontsAwaited, true);
  assert.equal(loadedFontSpecs.length, 4);
  assert.equal(loadedFontSpecs[0]?.font, '700 42px "Noto Serif"');
  assert.equal(loadedFontSpecs[0]?.text, sampleModel.guestDisplayName);
  assert.equal(createdCanvasWidth, 1200);
  assert.equal(createdCanvasHeight, 840);
  assert.deepEqual(pngBytes, new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
  assert.equal(drawImageCalls.length, 1);
  assert.deepEqual(drawImageCalls[0], { width: 300, height: 300, smoothing: false });
  assert.deepEqual(revokedUrls, ["blob:printed-qr-test"]);

  shouldFailImage = true;
  await assert.rejects(() =>
    renderPrintedCardPng(
      sampleModel,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 33 33"></svg>',
    ),
  );
  assert.deepEqual(revokedUrls, ["blob:printed-qr-test", "blob:printed-qr-test"]);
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
    /^STT,Danh xưng,Tên khách mời,Nhóm,Số suất,Đã gửi Online,Đã trao tay,Tên file ảnh,Link thiệp mời/,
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

    assert.match(html, /Xuất thiệp in 2 mặt kèm QR/);
    assert.match(html, /Tiệc nhà trai/);
    assert.match(html, /Tiệc nhà gái/);
    assert.doesNotMatch(html, /chưa cập nhật đầy đủ thời gian hoặc địa điểm/);
    assert.doesNotMatch(html, /TRÂN TRỌNG KÍNH MỜI/);
    assert.doesNotMatch(html, /1200 × 840/);
    assert.match(html, /Vui lòng xuất bản thiết kế thiệp mời/);
    assert.match(html, /Bác Nguyễn Văn An/);
    assert.match(html, /Đã gửi online/);
    assert.match(html, /Đã trao thiệp/);
    assert.match(html, /Tải thư mục phiếu thiệp \(\.zip\)/);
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

function createSamplePublishedTemplateDocument(): PrintedStudioDocument {
  return {
    schemaVersion: 1,
    kind: "TEMPLATE",
    templateId: "minimalism-brown",
    nodes: {
      ROOT: {
        type: { resolvedName: "StudioFrame" },
        isCanvas: true,
        props: {
          width: 480,
          background: "#faf4ec",
          src: "/images/template-studio/collection/cream-paper.webp",
          cover: {
            enabled: true,
            style: "floral",
            names: "Minh & Lan",
            date: "20 / 12 / 2026",
            background: "#faf4ec",
            decoration: "/media/couples/cover-floral.webp",
          },
        },
        hidden: false,
        nodes: [
          "hero-names",
          "hero-photo",
          "hero-flower-a",
          "hero-flower-b",
          "ceremony-title",
          "ceremony-body",
          "venue-map",
        ],
      },
      "hero-names": {
        type: { resolvedName: "StudioText" },
        isCanvas: false,
        props: {
          x: 40,
          y: 48,
          width: 400,
          height: 70,
          text: "Minh & Lan",
          fontSize: 34,
          fontFamily: "EB Garamond",
          color: "#4a3222",
          bold: true,
          textAlign: "center",
          lineHeight: 1.2,
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
      "hero-photo": {
        type: { resolvedName: "StudioImage" },
        isCanvas: false,
        props: {
          x: 90,
          y: 140,
          width: 300,
          height: 380,
          src: "/media/couples/portrait.webp",
          images: ["/media/couples/gallery-1.webp", "/images/template-studio/collection/leaf.webp"],
          objectFit: "cover",
          imageShape: "arch",
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
      "hero-flower-a": {
        type: { resolvedName: "StudioImage" },
        isCanvas: false,
        props: {
          x: 24,
          y: 440,
          width: 96,
          height: 96,
          src: "/images/template-studio/collection/shared-sprig.webp",
          objectFit: "contain",
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
      "hero-flower-b": {
        type: { resolvedName: "StudioImage" },
        isCanvas: false,
        props: {
          x: 360,
          y: 440,
          width: 96,
          height: 96,
          src: "/images/template-studio/collection/shared-sprig.webp",
          objectFit: "contain",
          flipX: true,
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
      "ceremony-title": {
        type: { resolvedName: "StudioText" },
        isCanvas: false,
        props: {
          x: 40,
          y: 620,
          width: 400,
          height: 36,
          text: "THÔNG TIN LỄ CƯỚI",
          fontSize: 16,
          fontFamily: "EB Garamond",
          color: "#4a3222",
          bold: true,
          uppercase: true,
          textAlign: "center",
          lineHeight: 1.2,
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
      "ceremony-body": {
        type: { resolvedName: "StudioText" },
        isCanvas: false,
        props: {
          x: 40,
          y: 668,
          width: 400,
          height: 60,
          text: "Chủ Nhật · 18:00 · 20 / 12 / 2026",
          fontSize: 13,
          fontFamily: "Georgia",
          color: "#4a3222",
          textAlign: "center",
          lineHeight: 1.3,
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
      "venue-map": {
        type: { resolvedName: "StudioMap" },
        isCanvas: false,
        props: {
          x: 40,
          y: 750,
          width: 400,
          height: 220,
          title: "ĐỊA ĐIỂM TIỆC CƯỚI",
          address: "White Palace, 194 Hoàng Văn Thụ, Phú Nhuận",
          color: "#4a3222",
          accent: "#8c6d46",
          background: "#f3ece0",
          fontFamily: "Georgia",
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
    },
  };
}

function createSampleImportedDocument(pageCount: number): PrintedStudioDocument {
  return {
    schemaVersion: 1,
    kind: "IMPORTED",
    pages: Array.from({ length: pageCount }, (_, index) => ({
      id: `page-${index + 1}`,
      imageUrl: `/media/imported/card-page-${index + 1}.png`,
      width: 1200,
      height: 1800,
      order: index,
    })),
    widgets: [
      {
        id: "widget-rsvp",
        pageId: "page-1",
        type: "RSVP",
        enabled: true,
        x: 120,
        y: 1500,
        width: 300,
        height: 80,
        label: "Xác nhận tham dự",
        backgroundColor: "#7e1026",
        textColor: "#ffffff",
      },
    ],
    nodes: {
      ROOT: {
        type: { resolvedName: "StudioFrame" },
        isCanvas: true,
        props: {},
        hidden: false,
        nodes: [],
      },
    },
  };
}

test("getPrintedInvitationDesignPreview and exportPrintedInvitationCards resolve /media/... URLs in document and parse per-card wording fields", async () => {
  const previousApiUrl = env.apiUrl;
  env.apiUrl = "https://api.example.test/api";

  const seenRequests: Array<{ url: string; method: string }> = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    seenRequests.push({ url, method: init?.method ?? "GET" });

    if (url.endsWith("/invitations/print-cards/design-preview")) {
      return Response.json({
        weddingId: "wedding/1",
        receptionId: "rec/1",
        published: true,
        document: createSamplePublishedTemplateDocument(),
        wordingPresets: [
          {
            id: "preset-elder",
            name: "Bậc trưởng bối",
            content: "Kính mời {{recipientLabel}} tới dự lễ thành hôn của {{senderPronoun}}.",
            senderPronoun: "chúng cháu",
            isDefault: true,
            honorifics: ["Bác", "Cô"],
          },
        ],
      });
    }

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
      document: createSampleImportedDocument(2),
      cards: [
        {
          guestId: "inv-1",
          honorific: "Bác",
          recipientName: "Nguyễn Văn An",
          group: "FAMILY",
          expectedPeople: 2,
          onlineSent: false,
          handDeliveredAt: null,
          invitationUrl: "https://inviteme.vn/i/token-1",
          qrSvg:
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><rect width="29" height="29"/></svg>',
          wordingContent: "Kính mời bác Nguyễn Văn An tới dự lễ thành hôn của chúng cháu.",
          recipientLabel: "bác Nguyễn Văn An",
        },
      ],
    });
  };

  try {
    const api = createAuthenticatedClient();
    const preview = await getPrintedInvitationDesignPreview(api, "wedding/1", "rec/1");

    assert.equal(preview.published, true);
    assert.equal(preview.document?.kind, "TEMPLATE");
    assert.equal(
      preview.document?.nodes["hero-photo"]?.props.src,
      "https://api.example.test/media/couples/portrait.webp",
    );
    assert.deepEqual(preview.document?.nodes["hero-photo"]?.props.images, [
      "https://api.example.test/media/couples/gallery-1.webp",
      "/images/template-studio/collection/leaf.webp",
    ]);
    assert.equal(
      preview.document?.nodes.ROOT?.props.cover?.decoration,
      "https://api.example.test/media/couples/cover-floral.webp",
    );
    assert.equal(preview.wordingPresets.length, 1);

    const batch = await exportPrintedInvitationCards(api, "wedding/1", "rec/1", {
      guestIds: ["inv-1"],
    });
    assert.equal(batch.document?.kind, "IMPORTED");
    assert.deepEqual(
      batch.document?.pages?.map((p) => p.imageUrl),
      [
        "https://api.example.test/media/imported/card-page-1.png",
        "https://api.example.test/media/imported/card-page-2.png",
      ],
    );
    assert.equal(
      batch.cards[0]?.wordingContent,
      "Kính mời bác Nguyễn Văn An tới dự lễ thành hôn của chúng cháu.",
    );
    assert.equal(batch.cards[0]?.recipientLabel, "bác Nguyễn Văn An");

    assert.deepEqual(seenRequests, [
      {
        url: "https://api.example.test/api/weddings/wedding%2F1/receptions/rec%2F1/invitations/print-cards/design-preview",
        method: "GET",
      },
      {
        url: "https://api.example.test/api/weddings/wedding%2F1/receptions/rec%2F1/invitations/print-cards",
        method: "POST",
      },
    ]);
  } finally {
    env.apiUrl = previousApiUrl;
  }
});

test("PrintedQrCardsPanel renders 2-sided 1200x1800 preview when published, gates missingScheduleNotice to IMPORTED only, and hides fake beige slip when unpublished", () => {
  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const runtime = createRuntime();

  try {
    // Reception intentionally missing startsAt and venueName
    runtime.queryClient.setQueryData(receptionKeys.list(weddingId), [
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

    const renderPanel = (isPublished: boolean) =>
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
                  }),
                ),
              ),
            ),
          ),
        ),
      );

    // 1. Unpublished: shows unpublishedNotice, does NOT show fake beige slip or missingScheduleNotice
    const unpublishedHtml = renderPanel(false);
    assert.match(unpublishedHtml, /Vui lòng xuất bản thiết kế thiệp mời/);
    assert.doesNotMatch(unpublishedHtml, /TRÂN TRỌNG KÍNH MỜI/);
    assert.doesNotMatch(unpublishedHtml, /bg-\[#FCF9F4\]/);
    assert.doesNotMatch(unpublishedHtml, /chưa cập nhật đầy đủ thời gian hoặc địa điểm/);

    // 2. Published TEMPLATE design: renders 2-sided 1200 × 1800 px preview (Mặt 1 & Mặt 2) and HIDES missingScheduleNotice
    runtime.queryClient.setQueryData(["printed-card-design-preview", weddingId, groomId, true], {
      weddingId,
      receptionId: groomId,
      published: true,
      document: createSamplePublishedTemplateDocument(),
      wordingPresets: [],
    });
    const templateHtml = renderPanel(true);
    assert.match(templateHtml, /Xem trước thiệp in 2 mặt \(1200 × 1800 px\)/);
    assert.match(templateHtml, /Mặt 1 · Mặt trước dùng chung/);
    assert.match(templateHtml, /Mặt 2 · Mặt sau kèm QR cá nhân/);
    assert.match(
      templateHtml,
      /Thư mục ZIP xuất 1 ảnh mặt trước dùng chung \+ mỗi khách 1 ảnh mặt sau kèm QR/,
    );
    assert.match(templateHtml, /Đang dựng bản xem trước thiệp in…/);
    assert.match(templateHtml, /aspect-\[2\/3\]/);
    assert.doesNotMatch(templateHtml, /chưa cập nhật đầy đủ thời gian hoặc địa điểm/);

    // 3. Published multi-page IMPORTED design missing schedule: SHOWS missingScheduleNotice + shared pages badge + Trang 1 / Mặt QR labels
    runtime.queryClient.setQueryData(["printed-card-design-preview", weddingId, groomId, true], {
      weddingId,
      receptionId: groomId,
      published: true,
      document: createSampleImportedDocument(3),
      wordingPresets: [],
    });
    const importedHtml = renderPanel(true);
    assert.match(importedHtml, /chưa cập nhật đầy đủ thời gian hoặc địa điểm/);
    assert.match(importedHtml, /Mở cài đặt buổi tiệc/);
    assert.match(importedHtml, /Trang 1 · Thiết kế gốc/);
    assert.match(importedHtml, /Mặt QR cá nhân hóa/);
    assert.match(importedHtml, /Thư mục ZIP kèm 1 bộ 3 trang thiệp gốc dùng chung/);
  } finally {
    runtime.queryClient.clear();
  }
});

function dispatchBubblingEvent(startNode: MiniDomNode, ev: MiniDomEvent): boolean {
  if (!ev.target) ev.target = startNode;
  let cursor: MiniDomNode | null = startNode;
  while (cursor) {
    ev.currentTarget = cursor;
    const list = cursor.listeners.get(ev.type);
    if (list) {
      for (const fn of [...list]) {
        fn(ev);
      }
    }
    if (ev.propagationStopped) break;
    cursor = cursor.parentNode;
  }
  return !ev.defaultPrevented;
}

class MiniDomNode {
  nodeType: number;
  nodeName: string;
  tagName: string;
  namespaceURI: string;
  ownerDocument: MiniDomDocument | null;
  parentNode: MiniDomNode | null = null;
  childNodes: MiniDomNode[] = [];
  nodeValue: string | null = null;
  attributes = new Map<string, string>();
  listeners = new Map<string, Array<(ev: MiniDomEvent) => void>>();
  style: Record<string, string> = {};
  value = "";
  checked = false;
  defaultChecked = false;
  selected = false;
  defaultSelected = false;
  disabled = false;
  indeterminate = false;
  type = "";
  href = "";
  download = "";
  open = false;
  width = 0;
  height = 0;

  showModal(): void {
    this.open = true;
  }

  close(): void {
    this.open = false;
  }

  get options(): MiniDomNode[] {
    return this.childNodes.filter((child) => child.tagName === "OPTION");
  }

  constructor(
    nodeType: number,
    tagName: string,
    ownerDocument: MiniDomDocument | null,
    namespaceURI = "http://www.w3.org/1999/xhtml",
  ) {
    this.nodeType = nodeType;
    this.nodeName = tagName;
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
    this.namespaceURI = namespaceURI;
  }

  get firstChild(): MiniDomNode | null {
    return this.childNodes[0] ?? null;
  }

  get nextSibling(): MiniDomNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get textContent(): string {
    if (this.nodeType === 3) return this.nodeValue ?? "";
    return this.childNodes.map((child) => child.textContent).join("");
  }

  set textContent(val: string) {
    if (this.nodeType === 3) {
      this.nodeValue = String(val);
      return;
    }
    this.childNodes = [];
    if (val !== "" && this.ownerDocument) {
      this.appendChild(this.ownerDocument.createTextNode(String(val)));
    }
  }

  appendChild(child: MiniDomNode): MiniDomNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  removeChild(child: MiniDomNode): MiniDomNode {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  insertBefore(child: MiniDomNode, ref: MiniDomNode | null): MiniDomNode {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    child.parentNode = this;
    if (idx >= 0) {
      this.childNodes.splice(idx, 0, child);
    } else {
      this.childNodes.push(child);
    }
    return child;
  }

  remove(): void {
    if (this.parentNode) this.parentNode.removeChild(this);
  }

  setAttribute(name: string, val: string): void {
    const str = String(val);
    this.attributes.set(name, str);
    if (name === "type") this.type = str;
    if (name === "href") this.href = str;
    if (name === "download") this.download = str;
    if (name === "disabled") this.disabled = true;
  }

  setAttributeNS(_ns: string | null, name: string, val: string): void {
    this.setAttribute(name, val);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === "disabled") this.disabled = false;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  addEventListener(type: string, fn: (ev: MiniDomEvent) => void): void {
    const list = this.listeners.get(type);
    if (list) {
      list.push(fn);
    } else {
      this.listeners.set(type, [fn]);
    }
  }

  removeEventListener(type: string, fn: (ev: MiniDomEvent) => void): void {
    const list = this.listeners.get(type);
    if (!list) return;
    const idx = list.indexOf(fn);
    if (idx >= 0) list.splice(idx, 1);
  }

  dispatchEvent(ev: MiniDomEvent): boolean {
    return dispatchBubblingEvent(this, ev);
  }

  click(): void {
    if (this.disabled) return;
    if (this.tagName === "INPUT" && this.type === "checkbox") {
      this.checked = !this.checked;
    }
    const event: MiniDomEvent = {
      type: "click",
      bubbles: true,
      cancelable: true,
      defaultPrevented: false,
      propagationStopped: false,
      target: this,
      currentTarget: this,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.propagationStopped = true;
      },
    };
    this.dispatchEvent(event);
  }

  focus(): void {}
  blur(): void {}

  findAll(predicate: (node: MiniDomNode) => boolean): MiniDomNode[] {
    const matches: MiniDomNode[] = [];
    if (predicate(this)) matches.push(this);
    for (const child of this.childNodes) {
      matches.push(...child.findAll(predicate));
    }
    return matches;
  }
}

type MiniDomEvent = {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented: boolean;
  propagationStopped: boolean;
  target: MiniDomNode | null;
  currentTarget: MiniDomNode | null;
  preventDefault: () => void;
  stopPropagation: () => void;
};

class MiniDomIframe extends MiniDomNode {}

class MiniDomDocument extends MiniDomNode {
  defaultView: unknown;
  documentElement: MiniDomNode;
  body: MiniDomNode;
  activeElement: MiniDomNode;
  fonts = {
    load: () => Promise.resolve([]),
    ready: Promise.resolve(),
  };
  private createCanvasContext: (canvas: MiniDomNode) => unknown;
  private onAnchorClick: (anchor: MiniDomNode) => void;
  private pngCounter = 0;

  constructor(
    createCanvasContext: (canvas: MiniDomNode) => unknown,
    onAnchorClick: (anchor: MiniDomNode) => void,
  ) {
    super(9, "#document", null);
    this.ownerDocument = this;
    this.defaultView = globalThis;
    this.createCanvasContext = createCanvasContext;
    this.onAnchorClick = onAnchorClick;
    this.documentElement = new MiniDomNode(1, "HTML", this);
    this.body = new MiniDomNode(1, "BODY", this);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
    this.activeElement = this.body;
  }

  createElement(rawTag: string): MiniDomNode {
    const tag = String(rawTag).toUpperCase();
    const node = new MiniDomNode(1, tag, this);
    if (tag === "CANVAS") {
      const makeCtx = this.createCanvasContext;
      Reflect.set(node, "getContext", (kind: string) => {
        assert.equal(kind, "2d");
        return makeCtx(node);
      });
      Reflect.set(node, "toBlob", (cb: (blob: Blob | null) => void, mimeType?: string) => {
        assert.equal(mimeType, "image/png");
        const id = ++this.pngCounter;
        cb(
          new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, id & 0xff])], {
            type: "image/png",
          }),
        );
      });
    } else if (tag === "A") {
      const baseClick = node.click.bind(node);
      node.click = () => {
        this.onAnchorClick(node);
        baseClick();
      };
    }
    return node;
  }

  createElementNS(ns: string | null, rawTag: string): MiniDomNode {
    const tag = String(rawTag).toUpperCase();
    return new MiniDomNode(1, tag, this, ns ?? "http://www.w3.org/1999/xhtml");
  }

  createTextNode(text: string): MiniDomNode {
    const node = new MiniDomNode(3, "#text", this);
    node.nodeValue = String(text);
    return node;
  }
}

function installInteractivePrintedPanelDom() {
  const preloadedExternalUrls: string[] = [];
  const capturedZips: Array<{ downloadName: string; blob: Blob }> = [];
  const objectUrlBlobs = new Map<string, Blob>();
  const revokedUrls: string[] = [];
  let blobId = 0;

  URL.createObjectURL = (obj: Blob | MediaSource) => {
    const url = `blob:printed-panel-${++blobId}`;
    if (obj instanceof Blob) {
      objectUrlBlobs.set(url, obj);
    }
    return url;
  };
  URL.revokeObjectURL = (url: string) => {
    revokedUrls.push(url);
  };

  class FakeBrowserImage {
    onload: (() => void) | null = null;
    onerror: ((err: unknown) => void) | null = null;
    crossOrigin: string | null = null;
    width = 600;
    height = 800;
    naturalWidth = 600;
    naturalHeight = 800;
    private currentSrc = "";

    get src(): string {
      return this.currentSrc;
    }

    set src(val: string) {
      this.currentSrc = val;
      if (!val.startsWith("blob:")) {
        preloadedExternalUrls.push(val);
      }
      queueMicrotask(() => {
        this.onload?.();
      });
    }
  }

  const createCanvasContext = () => {
    const gradientStub = { addColorStop: () => undefined };
    return {
      fillStyle: "" as string | object,
      strokeStyle: "" as string | object,
      lineWidth: 1,
      globalAlpha: 1,
      font: "",
      textAlign: "left",
      textBaseline: "top",
      imageSmoothingEnabled: true,
      fillRect: () => undefined,
      strokeRect: () => undefined,
      clearRect: () => undefined,
      beginPath: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      arc: () => undefined,
      arcTo: () => undefined,
      quadraticCurveTo: () => undefined,
      bezierCurveTo: () => undefined,
      ellipse: () => undefined,
      roundRect: () => undefined,
      rect: () => undefined,
      closePath: () => undefined,
      fill: () => undefined,
      stroke: () => undefined,
      clip: () => undefined,
      save: () => undefined,
      restore: () => undefined,
      translate: () => undefined,
      rotate: () => undefined,
      scale: () => undefined,
      createLinearGradient: () => gradientStub,
      createRadialGradient: () => gradientStub,
      fillText: () => undefined,
      measureText: (text: string) => ({ width: text.length * 9 }),
      drawImage: () => undefined,
    };
  };

  const doc = new MiniDomDocument(createCanvasContext, (anchor) => {
    const blob = objectUrlBlobs.get(anchor.href);
    if (blob && anchor.download.endsWith(".zip")) {
      capturedZips.push({ downloadName: anchor.download, blob });
    }
  });

  class NoopIntersectionObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }

  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  Reflect.set(globalThis, "window", globalThis);
  Reflect.set(globalThis, "self", globalThis);
  Reflect.set(globalThis, "document", doc);
  Reflect.set(globalThis, "Image", FakeBrowserImage);
  Reflect.set(globalThis, "HTMLElement", MiniDomNode);
  Reflect.set(globalThis, "HTMLInputElement", MiniDomNode);
  Reflect.set(globalThis, "HTMLIFrameElement", MiniDomIframe);
  Reflect.set(globalThis, "Node", MiniDomNode);
  Reflect.set(globalThis, "IntersectionObserver", NoopIntersectionObserver);

  return {
    doc,
    preloadedExternalUrls,
    capturedZips,
    revokedUrls,
  };
}

async function flushReactWork(iterations = 4): Promise<void> {
  for (let i = 0; i < iterations; i++) {
    await act(async () => {
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
  }
}

async function waitForDom(check: () => boolean, maxIterations = 80): Promise<void> {
  for (let i = 0; i < maxIterations; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
  }
}

test("clicking Export ZIP on a published TEMPLATE design preloads unique template images once and writes 1 shared front card plus 1 back QR card per guest (3 PNG files total for 2 guests)", async () => {
  const { doc, preloadedExternalUrls, capturedZips, revokedUrls } =
    installInteractivePrintedPanelDom();
  const previousApiUrl = env.apiUrl;
  env.apiUrl = "https://api.example.test/api";

  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const templateDoc = createSamplePublishedTemplateDocument();

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/invitations/print-cards/design-preview")) {
      return Response.json({
        weddingId,
        receptionId: groomId,
        published: true,
        document: templateDoc,
        wordingPresets: [],
      });
    }
    if (url.endsWith("/invitations/print-cards")) {
      return Response.json({
        weddingId,
        weddingTitle: "Lễ Thành Hôn Minh & Lan",
        receptionId: groomId,
        receptionType: "GROOM",
        startsAt: "2026-12-20T11:00:00Z",
        endsAt: null,
        timezone: "Asia/Ho_Chi_Minh",
        venueName: "White Palace",
        venueAddress: "194 Hoàng Văn Thụ",
        document: templateDoc,
        cards: [
          {
            guestId: "inv-1",
            honorific: "Bác",
            recipientName: "Nguyễn Văn An",
            group: "FAMILY",
            expectedPeople: 2,
            onlineSent: false,
            handDeliveredAt: null,
            invitationUrl: "https://inviteme.vn/i/t-1",
            qrSvg:
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><rect width="29" height="29"/></svg>',
            wordingContent: "Trân trọng kính mời bác Nguyễn Văn An.",
            recipientLabel: "bác Nguyễn Văn An",
          },
          {
            guestId: "inv-2",
            honorific: "Cô",
            recipientName: "Trần Thị Bình",
            group: "RELATIVES",
            expectedPeople: 3,
            onlineSent: false,
            handDeliveredAt: null,
            invitationUrl: "https://inviteme.vn/i/t-2",
            qrSvg:
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><rect width="29" height="29"/></svg>',
            wordingContent: "Trân trọng kính mời cô Trần Thị Bình.",
            recipientLabel: "cô Trần Thị Bình",
          },
        ],
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const runtime = { ...createRuntime(), api: createAuthenticatedClient() };
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as Element);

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
          phone: "0901112222",
          email: null,
          expectedPeople: 2,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
        {
          partyId: "party-2",
          receptionId: groomId,
          receptionInvitationId: "inv-2",
          recipientName: "Trần Thị Bình",
          honorific: "Cô",
          group: "RELATIVES",
          phone: "0903334444",
          email: null,
          expectedPeople: 3,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
      ],
    );

    await act(async () => {
      root.render(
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
                    isPublished: true,
                  }),
                ),
              ),
            ),
          ),
        ),
      );
    });
    await flushReactWork();

    // Live 2-sided preview rendered 2 <img> preview cards and preloaded the 3 unique template URLs once
    const previewImagesBefore = container.findAll((node) => node.tagName === "IMG");
    assert.equal(previewImagesBefore.length, 2);
    assert.deepEqual(preloadedExternalUrls, [
      "/images/template-studio/collection/cream-paper.webp",
      "https://api.example.test/media/couples/portrait.webp",
      "/images/template-studio/collection/shared-sprig.webp",
    ]);

    // Selecting the second guest re-renders preview without re-downloading images
    const checkboxes = container.findAll(
      (node) => node.tagName === "INPUT" && node.type === "checkbox",
    );
    assert.equal(checkboxes.length, 3); // select-all + 2 guests
    await act(async () => {
      checkboxes[2]?.click(); // select Cô Trần Thị Bình first -> preview switches guest
    });
    await flushReactWork();
    assert.equal(
      preloadedExternalUrls.length,
      3,
      "Switching preview guest must reuse cached preloaded images without re-downloading",
    );

    // Now click select-all so both guests are selected
    await act(async () => {
      checkboxes[0]?.click();
    });

    // Clear preload tracker to measure batch export preloading specifically
    preloadedExternalUrls.length = 0;

    const exportBtn = container.findAll(
      (node) =>
        node.tagName === "BUTTON" && node.textContent.includes("Tải thư mục phiếu thiệp (.zip)"),
    )[0];
    assert.ok(exportBtn, "Expected Export ZIP button");
    assert.equal(exportBtn.disabled, false);

    await act(async () => {
      exportBtn.click();
    });
    await flushReactWork(10);

    assert.equal(capturedZips.length, 1);
    assert.equal(capturedZips[0]?.downloadName, "Thiep-moi-QR-Tiec-nha-trai.zip");

    // Batch export preloaded the 3 unique layout images exactly once across both guests (even though shared-sprig appears twice!)
    assert.deepEqual(preloadedExternalUrls, [
      "/images/template-studio/collection/cream-paper.webp",
      "https://api.example.test/media/couples/portrait.webp",
      "/images/template-studio/collection/shared-sprig.webp",
    ]);

    const zipBytes = new Uint8Array(
      await (capturedZips[0]?.blob.arrayBuffer() ?? new ArrayBuffer(0)),
    );
    const entries = parseStoreZip(zipBytes);
    assert.deepEqual(
      entries.map((entry) => entry.path),
      [
        "Thiep-moi-QR-Tiec-nha-trai/00-mat-truoc-thiep.png",
        "Thiep-moi-QR-Tiec-nha-trai/001-Bac-Nguyen-Van-An-mat-sau-qr.png",
        "Thiep-moi-QR-Tiec-nha-trai/002-Co-Tran-Thi-Binh-mat-sau-qr.png",
      ],
    );
    assert.match(container.textContent, /Đã tải thư mục gồm 3 ảnh thiệp PNG cho 2 khách/);

    await act(async () => {
      root.unmount();
    });
    assert.ok(
      revokedUrls.length >= 2,
      "Expected preview blob object URLs to be revoked on cleanup",
    );
  } finally {
    await act(async () => {
      root.unmount();
    });
    runtime.queryClient.clear();
    env.apiUrl = previousApiUrl;
  }
});

test("clicking Export ZIP on a published 3-page IMPORTED design writes 3 shared artwork pages once plus 1 QR card per guest (5 PNG files total for 2 guests)", async () => {
  const { doc, preloadedExternalUrls, capturedZips } = installInteractivePrintedPanelDom();
  const previousApiUrl = env.apiUrl;
  env.apiUrl = "https://api.example.test/api";

  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const importedDoc = createSampleImportedDocument(3);

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/invitations/print-cards/design-preview")) {
      return Response.json({
        weddingId,
        receptionId: groomId,
        published: true,
        document: importedDoc,
        wordingPresets: [],
      });
    }
    if (url.endsWith("/invitations/print-cards")) {
      return Response.json({
        weddingId,
        weddingTitle: "Lễ Thành Hôn Minh & Lan",
        receptionId: groomId,
        receptionType: "GROOM",
        startsAt: "2026-12-20T11:00:00Z",
        endsAt: null,
        timezone: "Asia/Ho_Chi_Minh",
        venueName: "White Palace",
        venueAddress: "194 Hoàng Văn Thụ",
        document: importedDoc,
        cards: [
          {
            guestId: "inv-1",
            honorific: "Bác",
            recipientName: "Nguyễn Văn An",
            group: "FAMILY",
            expectedPeople: 2,
            onlineSent: false,
            handDeliveredAt: null,
            invitationUrl: "https://inviteme.vn/i/t-1",
            qrSvg:
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><rect width="29" height="29"/></svg>',
            wordingContent: "Trân trọng kính mời bác Nguyễn Văn An.",
            recipientLabel: "bác Nguyễn Văn An",
          },
          {
            guestId: "inv-2",
            honorific: "Cô",
            recipientName: "Trần Thị Bình",
            group: "RELATIVES",
            expectedPeople: 3,
            onlineSent: false,
            handDeliveredAt: null,
            invitationUrl: "https://inviteme.vn/i/t-2",
            qrSvg:
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><rect width="29" height="29"/></svg>',
            wordingContent: "Trân trọng kính mời cô Trần Thị Bình.",
            recipientLabel: "cô Trần Thị Bình",
          },
        ],
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const runtime = { ...createRuntime(), api: createAuthenticatedClient() };
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as Element);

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
          phone: "0901112222",
          email: null,
          expectedPeople: 2,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
        {
          partyId: "party-2",
          receptionId: groomId,
          receptionInvitationId: "inv-2",
          recipientName: "Trần Thị Bình",
          honorific: "Cô",
          group: "RELATIVES",
          phone: "0903334444",
          email: null,
          expectedPeople: 3,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
      ],
    );

    await act(async () => {
      root.render(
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
                    isPublished: true,
                  }),
                ),
              ),
            ),
          ),
        ),
      );
    });
    await flushReactWork();

    const checkboxes = container.findAll(
      (node) => node.tagName === "INPUT" && node.type === "checkbox",
    );
    await act(async () => {
      checkboxes[0]?.click(); // select all 2 guests
    });

    preloadedExternalUrls.length = 0;

    const exportBtn = container.findAll(
      (node) =>
        node.tagName === "BUTTON" && node.textContent.includes("Tải thư mục phiếu thiệp (.zip)"),
    )[0];
    assert.ok(exportBtn, "Expected Export ZIP button");

    await act(async () => {
      exportBtn.click();
    });
    await flushReactWork(10);

    assert.equal(capturedZips.length, 1);
    assert.deepEqual(preloadedExternalUrls, [
      "https://api.example.test/media/imported/card-page-1.png",
      "https://api.example.test/media/imported/card-page-2.png",
      "https://api.example.test/media/imported/card-page-3.png",
    ]);

    const zipBytes = new Uint8Array(
      await (capturedZips[0]?.blob.arrayBuffer() ?? new ArrayBuffer(0)),
    );
    const entries = parseStoreZip(zipBytes);
    assert.equal(entries.length, 5);
    assert.deepEqual(
      entries.map((entry) => entry.path),
      [
        "Thiep-moi-QR-Tiec-nha-trai/00-thiep-goc-trang-01.png",
        "Thiep-moi-QR-Tiec-nha-trai/00-thiep-goc-trang-02.png",
        "Thiep-moi-QR-Tiec-nha-trai/00-thiep-goc-trang-03.png",
        "Thiep-moi-QR-Tiec-nha-trai/001-Bac-Nguyen-Van-An-mat-qr.png",
        "Thiep-moi-QR-Tiec-nha-trai/002-Co-Tran-Thi-Binh-mat-qr.png",
      ],
    );
    assert.match(container.textContent, /Đã tải thư mục gồm 5 ảnh thiệp PNG cho 2 khách/);
  } finally {
    await act(async () => {
      root.unmount();
    });
    runtime.queryClient.clear();
    env.apiUrl = previousApiUrl;
  }
});

test("PrintedQrCardsPanel renders non-blocking role=alert with Retry when design-preview fails and recovers 2-sided preview on Retry click", async () => {
  const { doc } = installInteractivePrintedPanelDom();
  const previousApiUrl = env.apiUrl;
  env.apiUrl = "https://api.example.test/api";

  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";
  const templateDoc = createSamplePublishedTemplateDocument();

  let shouldFailPreview = true;
  let designPreviewAttempts = 0;

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/invitations/print-cards/design-preview")) {
      designPreviewAttempts += 1;
      if (shouldFailPreview) {
        return new Response(
          JSON.stringify({
            type: "https://inviteme.vn/problems/internal",
            title: "Preview failed",
            status: 500,
          }),
          {
            status: 500,
            headers: { "Content-Type": "application/problem+json" },
          },
        );
      }
      return Response.json({
        weddingId,
        receptionId: groomId,
        published: true,
        document: templateDoc,
        wordingPresets: [],
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const runtime = { ...createRuntime(), api: createAuthenticatedClient() };
  runtime.queryClient.setDefaultOptions({
    queries: {
      retry: false,
      staleTime: 30_000,
    },
  });

  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as Element);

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
          phone: "0901112222",
          email: null,
          expectedPeople: 2,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
      ],
    );

    await act(async () => {
      root.render(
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
                    isPublished: true,
                  }),
                ),
              ),
            ),
          ),
        ),
      );
    });
    await waitForDom(
      () => container.findAll((node) => node.getAttribute("role") === "alert").length > 0,
    );

    assert.equal(designPreviewAttempts, 1);

    // 1. Non-blocking role="alert" banner with Retry ("Thử lại") button is displayed
    const alerts = container.findAll((node) => node.getAttribute("role") === "alert");
    assert.equal(
      alerts.length,
      1,
      "Expected non-blocking role=alert banner when preview query fails",
    );
    assert.match(alerts[0]?.textContent ?? "", /Không thể hoàn tất thao tác lúc này/);

    const retryBtn = alerts[0]?.findAll(
      (node) => node.tagName === "BUTTON" && node.textContent.includes("Thử lại"),
    )[0];
    assert.ok(retryBtn, "Expected Thử lại retry button inside preview error banner");

    // 2. Guest table and Export ZIP controls below remain interactive while preview is errored
    const checkboxes = container.findAll(
      (node) => node.tagName === "INPUT" && node.type === "checkbox",
    );
    assert.equal(checkboxes.length, 2);
    await act(async () => {
      checkboxes[0]?.click();
    });
    assert.match(container.textContent, /Đã chọn 1 \/ 1 khách của buổi tiệc/);

    // 3. Clicking Retry refetches design-preview and renders the 2-sided preview once healthy
    shouldFailPreview = false;
    await act(async () => {
      retryBtn.click();
    });
    await waitForDom(() => container.findAll((node) => node.tagName === "IMG").length === 2);

    assert.equal(designPreviewAttempts, 2);
    assert.equal(container.findAll((node) => node.getAttribute("role") === "alert").length, 0);
    assert.equal(container.findAll((node) => node.tagName === "IMG").length, 2);
    assert.match(container.textContent, /Mặt 1 · Mặt trước dùng chung/);
    assert.match(container.textContent, /Mặt 2 · Mặt sau kèm QR cá nhân/);
  } finally {
    await act(async () => {
      root.unmount();
    });
    runtime.queryClient.clear();
    env.apiUrl = previousApiUrl;
  }
});

function loadSavedInvitationWithCssStub(): (props: {
  weddingId: string;
}) => ReturnType<typeof createElement> {
  const req = createRequire(`${process.cwd()}/package.json`);
  if (!req.extensions[".css"]) {
    req.extensions[".css"] = (mod) => {
      mod.exports = {};
    };
  }
  const loaded = req("./src/features/template-studio/components/saved-invitation.tsx") as {
    SavedInvitation: (props: { weddingId: string }) => ReturnType<typeof createElement>;
  };
  return loaded.SavedInvitation;
}

function createStrictStudioImportedDocument(pageCount: number) {
  return {
    schemaVersion: 1 as const,
    kind: "IMPORTED" as const,
    pages: Array.from({ length: pageCount }, (_, index) => ({
      id: `page-${index + 1}`,
      imageUrl: `/media/imported/republish-page-${index + 1}.png`,
      width: 1200,
      height: 1800,
      order: index,
    })),
    widgets: [],
    nodes: {
      ROOT: {
        type: { resolvedName: "StudioFrame" as const },
        isCanvas: true,
        props: {},
        displayName: "Khung",
        custom: {},
        hidden: false,
        nodes: [],
        linkedNodes: {},
      },
    },
  };
}

test("re-publishing an already-published invitation via SavedInvitation invalidates printed-card-design-preview and refreshes PrintedQrCardsPanel live preview", async () => {
  const SavedInvitation = loadSavedInvitationWithCssStub();
  const { doc } = installInteractivePrintedPanelDom();
  const previousApiUrl = env.apiUrl;
  env.apiUrl = "https://api.example.test/api";

  const weddingId = "c0861487-8158-443b-b6e8-9f70a7809951";
  const groomId = "c0861487-8158-443b-b6e8-9f70a7809952";

  let publishedPageCount = 2;
  let designPreviewFetchCount = 0;
  let publishPostCount = 0;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    if (url.endsWith(`/weddings/${weddingId}/invitation-design`) && method === "GET") {
      return Response.json({
        version: 3,
        wordingVersion: 2,
        status: "PUBLISHED",
        hasUnpublishedChanges: true,
        warnings: [],
        document: createStrictStudioImportedDocument(3),
      });
    }

    if (url.endsWith(`/weddings/${weddingId}/invitation-design/publish`) && method === "POST") {
      publishPostCount += 1;
      publishedPageCount = 3;
      return Response.json({
        version: 3,
        wordingVersion: 2,
        status: "PUBLISHED",
        hasUnpublishedChanges: false,
        warnings: [],
        document: createStrictStudioImportedDocument(3),
      });
    }

    if (url.endsWith("/invitations/print-cards/design-preview") && method === "GET") {
      designPreviewFetchCount += 1;
      return Response.json({
        weddingId,
        receptionId: groomId,
        published: true,
        document: createStrictStudioImportedDocument(publishedPageCount),
        wordingPresets: [],
      });
    }

    throw new Error(`Unexpected request: ${method} ${url}`);
  };

  const runtime = { ...createRuntime(), api: createAuthenticatedClient() };
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as Element);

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
    runtime.queryClient.setQueryData(["printed-card-targets", weddingId, groomId], []);

    await act(async () => {
      root.render(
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
                    permissions: ["WEDDING_EDIT", "INVITATION_SEND", "GUEST_VIEW", "GUEST_EDIT"],
                  },
                },
                createElement(
                  WorkspaceContextProvider,
                  null,
                  createElement(
                    "div",
                    null,
                    createElement(SavedInvitation, { weddingId }),
                    createElement(PrintedQrCardsPanel, {
                      weddingId,
                      isPublished: true,
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    });
    await waitForDom(() =>
      container.textContent.includes("Thư mục ZIP kèm 1 bộ 2 trang thiệp gốc dùng chung"),
    );

    // Initially reflects the previously published 2-page snapshot despite draft having 3 pages
    assert.equal(designPreviewFetchCount, 1);
    assert.match(container.textContent, /Thư mục ZIP kèm 1 bộ 2 trang thiệp gốc dùng chung/);

    const publishButton = container.findAll(
      (node) => node.tagName === "BUTTON" && node.textContent.trim() === "Xuất bản thiệp",
    )[0];
    assert.ok(publishButton, "Expected Xuất bản thiệp button in SavedInvitation");

    await act(async () => {
      publishButton.click();
    });
    await waitForDom(() =>
      container.textContent.includes("Thư mục ZIP kèm 1 bộ 3 trang thiệp gốc dùng chung"),
    );

    assert.equal(publishPostCount, 1);
    assert.equal(
      designPreviewFetchCount,
      2,
      "Re-publishing via SavedInvitation must invalidate and refetch printed-card-design-preview",
    );
    assert.match(container.textContent, /Thư mục ZIP kèm 1 bộ 3 trang thiệp gốc dùng chung/);
  } finally {
    await act(async () => {
      root.unmount();
    });
    runtime.queryClient.clear();
    env.apiUrl = previousApiUrl;
  }
});

test("clicking Export ZIP on a published 1-page IMPORTED design writes 1 shared front artwork once plus 1 back QR card per guest (3 PNG files total for 2 guests)", async () => {
  const { doc, preloadedExternalUrls, capturedZips } = installInteractivePrintedPanelDom();
  const previousApiUrl = env.apiUrl;
  env.apiUrl = "https://api.example.test/api";

  const weddingId = "d1861487-8158-443b-b6e8-9f70a7809961";
  const groomId = "d1861487-8158-443b-b6e8-9f70a7809962";
  const importedOnePageDoc = createSampleImportedDocument(1);

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/invitations/print-cards/design-preview")) {
      return Response.json({
        weddingId,
        receptionId: groomId,
        published: true,
        document: importedOnePageDoc,
        wordingPresets: [],
      });
    }
    if (url.endsWith("/invitations/print-cards")) {
      return Response.json({
        weddingId,
        weddingTitle: "Lễ Thành Hôn Minh & Lan",
        receptionId: groomId,
        receptionType: "GROOM",
        startsAt: "2026-12-20T11:00:00Z",
        endsAt: null,
        timezone: "Asia/Ho_Chi_Minh",
        venueName: "White Palace",
        venueAddress: "194 Hoàng Văn Thụ",
        document: importedOnePageDoc,
        cards: [
          {
            guestId: "inv-1",
            honorific: "Bác",
            recipientName: "Nguyễn Văn An",
            group: "FAMILY",
            expectedPeople: 2,
            onlineSent: false,
            handDeliveredAt: null,
            invitationUrl: "https://inviteme.vn/i/t-1",
            qrSvg:
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><rect width="29" height="29"/></svg>',
            wordingContent: "Trân trọng kính mời bác Nguyễn Văn An.",
            recipientLabel: "bác Nguyễn Văn An",
          },
          {
            guestId: "inv-2",
            honorific: "Cô",
            recipientName: "Trần Thị Bình",
            group: "RELATIVES",
            expectedPeople: 3,
            onlineSent: false,
            handDeliveredAt: null,
            invitationUrl: "https://inviteme.vn/i/t-2",
            qrSvg:
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><rect width="29" height="29"/></svg>',
            wordingContent: "Trân trọng kính mời cô Trần Thị Bình.",
            recipientLabel: "cô Trần Thị Bình",
          },
        ],
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const runtime = { ...createRuntime(), api: createAuthenticatedClient() };
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as Element);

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
          phone: "0901112222",
          email: null,
          expectedPeople: 2,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
        {
          partyId: "party-2",
          receptionId: groomId,
          receptionInvitationId: "inv-2",
          recipientName: "Trần Thị Bình",
          honorific: "Cô",
          group: "RELATIVES",
          phone: "0903334444",
          email: null,
          expectedPeople: 3,
          invitationSent: false,
          handDelivered: false,
          handDeliveredAt: null,
        },
      ],
    );

    await act(async () => {
      root.render(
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
                    isPublished: true,
                  }),
                ),
              ),
            ),
          ),
        ),
      );
    });
    await flushReactWork();

    const checkboxes = container.findAll(
      (node) => node.tagName === "INPUT" && node.type === "checkbox",
    );
    await act(async () => {
      checkboxes[0]?.click();
    });

    preloadedExternalUrls.length = 0;

    const exportBtn = container.findAll(
      (node) =>
        node.tagName === "BUTTON" && node.textContent.includes("Tải thư mục phiếu thiệp (.zip)"),
    )[0];
    assert.ok(exportBtn, "Expected Export ZIP button");

    await act(async () => {
      exportBtn.click();
    });
    await flushReactWork(10);

    assert.equal(capturedZips.length, 1);
    assert.deepEqual(preloadedExternalUrls, [
      "https://api.example.test/media/imported/card-page-1.png",
    ]);

    const zipBytes = new Uint8Array(
      await (capturedZips[0]?.blob.arrayBuffer() ?? new ArrayBuffer(0)),
    );
    const entries = parseStoreZip(zipBytes);
    assert.deepEqual(
      entries.map((entry) => entry.path),
      [
        "Thiep-moi-QR-Tiec-nha-trai/00-mat-truoc-thiep.png",
        "Thiep-moi-QR-Tiec-nha-trai/001-Bac-Nguyen-Van-An-mat-sau-qr.png",
        "Thiep-moi-QR-Tiec-nha-trai/002-Co-Tran-Thi-Binh-mat-sau-qr.png",
      ],
    );
    assert.match(container.textContent, /Đã tải thư mục gồm 3 ảnh thiệp PNG cho 2 khách/);
  } finally {
    await act(async () => {
      root.unmount();
    });
    runtime.queryClient.clear();
    env.apiUrl = previousApiUrl;
  }
});
