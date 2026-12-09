import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createApiClient } from "@/core/api/api-client";
import { env } from "@/core/config/env";
import {
  exportPrintedInvitationCards,
  getPrintedInvitationDesignPreview,
} from "@/features/invitations/api/printed-cards.api";
import {
  DESIGNED_PRINTED_CARD_HEIGHT,
  DESIGNED_PRINTED_CARD_WIDTH,
  preloadPrintedCardImages,
  renderDesignedPrintedCardPages,
  renderGuestPrintedBackCardPage,
  renderSharedImportedArtworkPages,
  renderSharedPrintedFrontPages,
} from "@/features/invitations/utils/printed-card-canvas";
import {
  formatCardPageFileName,
  formatSharedArtworkFileName,
  formatSharedFrontCardFileName,
} from "@/features/invitations/utils/printed-card-zip";
import {
  printedStudioDocumentSchema,
  renderClientWordingPreview,
  resolvePrintedStudioDocumentMedia,
  type PrintedStudioDocument,
  type PrintedWordingPreset,
} from "@/features/invitations/utils/printed-studio-document";
import {
  collectPrintedLayoutImageUrls,
  planPrintedStudioLayout,
  type PlannedForegroundItem,
} from "@/features/invitations/utils/printed-studio-layout";
import { templateCatalog } from "@/features/template-studio/templates/catalog";
import { Session } from "./helpers/api-session";

const originalFetch = globalThis.fetch;
const originalDocument = globalThis.document;
const originalImage = globalThis.Image;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalDocument === undefined) {
    Reflect.deleteProperty(globalThis, "document");
  } else {
    globalThis.document = originalDocument;
  }
  if (originalImage === undefined) {
    Reflect.deleteProperty(globalThis, "Image");
  } else {
    globalThis.Image = originalImage;
  }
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

function normalizeForCheck(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("Đ", "D")
    .replaceAll("đ", "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function installFakeCanvasEnvironment(options?: { brokenUrlSubstring?: string }) {
  const loadedImageUrls: Array<{ src: string; crossOrigin: string | null }> = [];
  const revokedObjectUrls: string[] = [];
  const createdCanvases: Array<{
    width: number;
    height: number;
    filledTexts: string[];
    drawImageCalls: Array<{ width: number; height: number; smoothing: boolean }>;
  }> = [];

  let blobCounter = 0;
  URL.createObjectURL = () => `blob:designed-qr-${++blobCounter}`;
  URL.revokeObjectURL = (url: string) => {
    revokedObjectUrls.push(url);
  };

  class FakeImage {
    onload: (() => void) | null = null;
    onerror: ((err: unknown) => void) | null = null;
    crossOrigin: string | null = null;
    width = 600;
    height = 800;
    naturalWidth = 600;
    naturalHeight = 800;
    private currentSrc = "";

    get src() {
      return this.currentSrc;
    }

    set src(value: string) {
      this.currentSrc = value;
      if (!value.startsWith("blob:")) {
        loadedImageUrls.push({ src: value, crossOrigin: this.crossOrigin });
      }
      queueMicrotask(() => {
        if (options?.brokenUrlSubstring && value.includes(options.brokenUrlSubstring)) {
          this.onerror?.(new Error(`Broken image: ${value}`));
        } else {
          this.onload?.();
        }
      });
    }
  }

  globalThis.Image = FakeImage as unknown as typeof Image;
  globalThis.document = {
    fonts: {
      load: () => Promise.resolve([]),
      ready: Promise.resolve(),
    },
    createElement: (tag: string) => {
      assert.equal(tag, "canvas");
      const record = {
        width: 0,
        height: 0,
        filledTexts: [] as string[],
        drawImageCalls: [] as Array<{ width: number; height: number; smoothing: boolean }>,
      };
      createdCanvases.push(record);

      const gradientStub = {
        addColorStop: () => undefined,
      };

      const ctx = {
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
        fillText: (text: string) => {
          record.filledTexts.push(text);
        },
        measureText: (text: string) => ({ width: text.length * 9 }),
        drawImage: (...args: unknown[]) => {
          const width =
            typeof args[7] === "number" ? args[7] : typeof args[3] === "number" ? args[3] : 0;
          const height =
            typeof args[8] === "number" ? args[8] : typeof args[4] === "number" ? args[4] : 0;
          record.drawImageCalls.push({
            width,
            height,
            smoothing: ctx.imageSmoothingEnabled,
          });
        },
      };

      const canvas = {
        get width() {
          return record.width;
        },
        set width(value: number) {
          record.width = value;
        },
        get height() {
          return record.height;
        },
        set height(value: number) {
          record.height = value;
        },
        getContext: (kind: string) => {
          assert.equal(kind, "2d");
          return ctx;
        },
        toBlob: (cb: (blob: Blob | null) => void, mimeType?: string) => {
          assert.equal(mimeType, "image/png");
          cb(
            new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], {
              type: "image/png",
            }),
          );
        },
      };
      return canvas;
    },
  } as unknown as Document;

  return { loadedImageUrls, revokedObjectUrls, createdCanvases };
}

test("all 15 Studio catalog templates sanitize web-only widgets and plan crisp 2-sided 1200x1800 print layouts", () => {
  assert.equal(templateCatalog.length, 15);

  const forbiddenSnippets = [
    "so luu but",
    "hop qua mung",
    "mo hop mung cuoi",
    "them vao lich",
    "xac nhan tham du",
    "dress code",
    "trang phuc du tiec",
    "lich trinh ngay cuoi",
    "inviteme",
  ];

  for (const entry of templateCatalog) {
    const parsed = printedStudioDocumentSchema.parse(entry.document);
    const plan = planPrintedStudioLayout(parsed, {
      venueName: "Fallback Venue",
      venueAddress: "123 Fallback Street",
    });

    assert.equal(plan.kind, "TEMPLATE", `Expected TEMPLATE plan for ${entry.id}`);
    assert.equal(plan.side1.mode, "ITEMS", `Expected Hero ITEMS on Side 1 for ${entry.id}`);
    assert.ok(
      plan.side1.items.length >= 2,
      `Expected at least 2 Side 1 Hero items for ${entry.id}, got ${plan.side1.items.length}`,
    );
    assert.ok(
      plan.side1.items.some((item) => item.kind === "StudioText" && item.text.trim().length > 0),
      `Expected couple names/heading StudioText on Side 1 for ${entry.id}`,
    );

    const side1Ids = new Set(plan.side1.items.map((item) => item.id));
    const allItems: PlannedForegroundItem[] = [...plan.side1.items, ...plan.side2.items];
    const allIds = new Set(allItems.map((item) => item.id));

    if (entry.id === "minimalism-brown") {
      assert.ok(side1Ids.has("brown-004"), "Couple names brown-004 must stay on Side 1");
      assert.ok(side1Ids.has("brown-005"), "Hero wedding photo brown-005 must stay on Side 1");
      assert.ok(side1Ids.has("brown-006"), "Hero Polaroid frame brown-006 must stay on Side 1");
      assert.ok(!allIds.has("brown-070"), "Wishes paper-note backdrop brown-070 must be stripped");
      assert.ok(!allIds.has("brown-071"), "StudioWishes brown-071 must be stripped");
      assert.ok(!allIds.has("brown-072"), "Gift heading brown-072 must be stripped");
      assert.ok(!allIds.has("brown-073"), "Gift action brown-073 must be stripped");
      assert.ok(
        !allIds.has("brown-074"),
        "Orphan closing text brown-074 below Gift must be stripped",
      );
      assert.ok(!allIds.has("brown-075"), "InviteMe watermark brown-075 must be stripped");
      assert.ok(!allIds.has("brown-049"), "Timeline backing paper brown-049 must be stripped");
      assert.ok(!allIds.has("brown-050"), "Timeline flower brown-050 must be stripped");
      assert.ok(!allIds.has("brown-067"), "Timeline icon brown-067 must be stripped");

      const receptionPaper = plan.side2.items.find((item) => item.id === "brown-027");
      assert.ok(receptionPaper, "Reception backing paper brown-027 should remain");
      assert.ok(
        receptionPaper.height < 420,
        `brown-027 height should be trimmed after omitting StudioCalendar, got ${receptionPaper.height}`,
      );

      const mapBackdrop = plan.side2.items.find((item) => item.id === "brown-041");
      assert.ok(mapBackdrop, "Map backdrop brown-041 should remain");
      assert.ok(
        mapBackdrop.height <= 140,
        `brown-041 height should be trimmed to <= 140, got ${mapBackdrop.height}`,
      );
    }

    if (entry.id === "minimalism-burgundy") {
      const receptionCard = plan.side2.items.find((item) => item.id === "burgundy-027");
      assert.ok(receptionCard, "Reception backing panel burgundy-027 should remain");
      assert.ok(
        receptionCard.height < 420,
        `burgundy-027 height should be trimmed after omitting StudioCalendar, got ${receptionCard.height}`,
      );
    }

    for (const item of allItems) {
      if (item.kind === "StudioText" && item.text.trim().length > 0) {
        const normalized = normalizeForCheck(item.text);
        for (const snippet of forbiddenSnippets) {
          assert.ok(
            !normalized.includes(snippet),
            `Template ${entry.id} leaked forbidden text "${item.text}" (matched "${snippet}")`,
          );
        }
      }
    }

    // Side 2 checks: ceremony + reception + static venue + legibility floor + QR footer
    const side2Texts = plan.side2.items.filter(
      (item): item is Extract<PlannedForegroundItem, { kind: "StudioText" }> =>
        item.kind === "StudioText" && item.text.trim().length > 0,
    );
    const normalizedSide2 = side2Texts.map((t) => normalizeForCheck(t.text)).join(" | ");
    assert.ok(
      normalizedSide2.includes("thong tin le cuoi"),
      `Side 2 for ${entry.id} must include Ceremony info`,
    );
    assert.ok(
      normalizedSide2.includes("thong tin tiec cuoi"),
      `Side 2 for ${entry.id} must include Reception heading`,
    );

    const scheduleBlocks = plan.side2.items.filter((i) => i.kind === "StaticScheduleBlock");
    if (entry.id === "minimalism-brown" || entry.id === "minimalism-burgundy") {
      assert.equal(
        scheduleBlocks.length,
        0,
        `${entry.id} already has explicit reception time/date StudioText so StudioCalendar must be omitted`,
      );
      assert.ok(
        normalizedSide2.includes("18:00"),
        `${entry.id} Side 2 must retain explicit 18:00 reception time StudioText`,
      );
    } else {
      assert.equal(
        scheduleBlocks.length,
        1,
        `Recipe ${entry.id} must convert StudioCalendar into 1 StaticScheduleBlock`,
      );
      assert.match(scheduleBlocks[0]?.title ?? "", /18:00/);
      assert.match(scheduleBlocks[0]?.dateText ?? "", /^\d{2} \/ \d{2} \/ 20\d{2}$/);
    }

    const venueBlocks = plan.side2.items.filter((i) => i.kind === "StaticVenueBlock");
    assert.equal(venueBlocks.length, 1, `Template ${entry.id} must have 1 StaticVenueBlock`);
    assert.ok((venueBlocks[0]?.address.length ?? 0) > 0);

    for (const textItem of side2Texts) {
      const expectedFloor = textItem.logicalFontSize <= 9 ? 20 : 23;
      assert.ok(
        textItem.renderedFontSize >= expectedFloor,
        `Template ${entry.id} node ${textItem.id} ("${textItem.text}") renderedFontSize ${textItem.renderedFontSize} < floor ${expectedFloor}`,
      );
    }

    for (const item of plan.side2.items) {
      assert.ok(
        item.renderedY + item.renderedHeight <= plan.side2.qrFooter.y,
        `Template ${entry.id} item ${item.id} (${item.renderedY + item.renderedHeight}) must fit above QR footer (${plan.side2.qrFooter.y})`,
      );
    }

    assert.deepEqual(
      {
        x: plan.side2.qrFooter.x,
        y: plan.side2.qrFooter.y,
        width: plan.side2.qrFooter.width,
        height: plan.side2.qrFooter.height,
        includeScheduleSummary: plan.side2.qrFooter.includeScheduleSummary,
      },
      {
        x: 72,
        y: 1392,
        width: 1056,
        height: 360,
        includeScheduleSummary: false,
      },
    );

    if (entry.id === "long-phung-v3-do" || entry.id === "long-phung-v2-do") {
      assert.equal(plan.isDarkBackground, true, `${entry.id} must detect dark background`);
      assert.equal(plan.side2.qrFooter.palette.surfaceColor, "#FFF4E3");
      assert.equal(plan.side2.qrFooter.palette.qrPadColor, "#FFFFFF");
    } else {
      assert.equal(plan.isDarkBackground, false, `${entry.id} must detect light background`);
      assert.equal(plan.side2.qrFooter.palette.qrPadColor, "#FFFFFF");
    }
  }
});

test("TEMPLATE edge cases: bound invitationWording deduplication, cover fallback, and fallback venue address", async () => {
  const singleClusterWithCover: PrintedStudioDocument = printedStudioDocumentSchema.parse({
    schemaVersion: 1,
    nodes: {
      ROOT: {
        type: { resolvedName: "StudioFrame" },
        isCanvas: true,
        props: {
          width: 480,
          height: 1800,
          background: "#faf4ec",
          cover: {
            enabled: true,
            names: "Minh Quân\n&\nThu Hà",
            date: "20 / 12 / 2026",
            background: "#79604c",
            style: "botanical",
            decoration: "/media/weddings/cover-leaf.webp",
          },
        },
        displayName: "Khung",
        hidden: false,
        nodes: ["ceremony-heading", "bound-wording", "wishes-1", "map-empty"],
      },
      "ceremony-heading": {
        type: { resolvedName: "StudioText" },
        isCanvas: false,
        props: {
          x: 40,
          y: 620,
          width: 400,
          height: 40,
          text: "THÔNG TIN LỄ CƯỚI",
          fontSize: 22,
          color: "#493a34",
          fontFamily: "EB Garamond",
          textAlign: "center",
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
      "bound-wording": {
        type: { resolvedName: "StudioText" },
        isCanvas: false,
        props: {
          x: 40,
          y: 1350,
          width: 400,
          height: 75,
          text: "Placeholder wording",
          textBinding: "invitationWording",
          fontSize: 16,
          color: "#493a34",
          fontFamily: "EB Garamond",
          textAlign: "center",
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
      "wishes-1": {
        type: { resolvedName: "StudioWishes" },
        isCanvas: false,
        props: {
          x: 40,
          y: 900,
          width: 400,
          height: 300,
          title: "Sổ lưu bút",
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
      "map-empty": {
        type: { resolvedName: "StudioMap" },
        isCanvas: false,
        props: {
          x: 40,
          y: 720,
          width: 400,
          height: 260,
          title: "ĐỊA ĐIỂM",
          address: "   ",
        },
        hidden: false,
        nodes: [],
        parent: "ROOT",
      },
    },
  });

  const planWithBound = planPrintedStudioLayout(singleClusterWithCover, {
    venueName: "White Palace",
    venueAddress: "194 Hoàng Văn Thụ",
  });

  assert.equal(planWithBound.kind, "TEMPLATE");
  assert.equal(planWithBound.side1.mode, "COVER");
  assert.equal(planWithBound.hasBoundWordingInBody, true);
  assert.equal(planWithBound.side2.qrFooter.includeWordingContent, false);
  assert.ok(
    planWithBound.side2.items.some(
      (item) => item.kind === "StudioText" && item.textBinding === "invitationWording",
    ),
    "Bound invitationWording StudioText must never be stripped even when placed below StudioWishes",
  );

  const venueBlock = planWithBound.side2.items.find((i) => i.kind === "StaticVenueBlock");
  assert.equal(venueBlock?.address, "White Palace · 194 Hoàng Văn Thụ");

  // Without textBinding, qrFooter includes wordingContent
  const existingBoundNode = singleClusterWithCover.nodes["bound-wording"];
  assert.ok(existingBoundNode);
  const unboundDoc: PrintedStudioDocument = {
    ...singleClusterWithCover,
    nodes: {
      ...singleClusterWithCover.nodes,
      "bound-wording": {
        ...existingBoundNode,
        props: {
          ...existingBoundNode.props,
          text: "Trân trọng đón tiếp",
          textBinding: undefined,
        },
      },
    },
  };
  const planWithoutBound = planPrintedStudioLayout(unboundDoc);
  assert.equal(planWithoutBound.kind, "TEMPLATE");
  assert.equal(planWithoutBound.hasBoundWordingInBody, false);
  assert.equal(planWithoutBound.side2.qrFooter.includeWordingContent, true);

  // Verify COVER canvas rendering omits "Mở thiệp" button and Side 2 deduplicates bound wording
  const { createdCanvases } = installFakeCanvasEnvironment();
  const coverCache = await preloadPrintedCardImages(collectPrintedLayoutImageUrls(planWithBound));
  const coverPages = await renderDesignedPrintedCardPages({
    plan: planWithBound,
    batch: {
      weddingTitle: "Minh Quân & Thu Hà",
      receptionType: "GROOM",
      startsAt: null,
      timezone: "Asia/Ho_Chi_Minh",
      venueName: "White Palace",
      venueAddress: "194 Hoàng Văn Thụ",
    },
    card: {
      honorific: "Bác",
      recipientName: "Nguyễn Văn An",
      expectedPeople: 2,
      wordingContent: "UNIQUE_BOUND_WORDING_LINE",
      recipientLabel: "bác Nguyễn Văn An",
    },
    qrSvg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 33 33"><rect width="33" height="33"/></svg>',
    language: "vi",
    imageCache: coverCache,
  });
  assert.equal(coverPages.length, 2);
  const side1Texts = createdCanvases[0]?.filledTexts.join(" ") ?? "";
  assert.ok(side1Texts.includes("Minh Quân"), "COVER Side 1 must render couple names");
  assert.ok(
    side1Texts.includes("Trân trọng kính mời Quý khách"),
    "Shared COVER Side 1 must render neutral greeting without embedding a single guest's name",
  );
  assert.ok(
    !side1Texts.includes("Nguyễn Văn An"),
    "Shared COVER Side 1 must never leak an individual guest name onto the shared front sheet",
  );
  assert.ok(!side1Texts.includes("Mở thiệp"), 'COVER Side 1 must omit "Mở thiệp" button');

  const sharedCoverFrontPages = await renderSharedPrintedFrontPages({
    plan: planWithBound,
    language: "vi",
    imageCache: coverCache,
  });
  assert.equal(sharedCoverFrontPages.length, 1);
  assert.equal(sharedCoverFrontPages[0]?.fileName, "00-mat-truoc-thiep.png");
  assert.equal(sharedCoverFrontPages[0]?.width, 1200);
  assert.equal(sharedCoverFrontPages[0]?.height, 1800);

  const side2Wordings = (createdCanvases[1]?.filledTexts ?? []).filter((line) =>
    line.includes("UNIQUE_BOUND_WORDING_LINE"),
  );
  assert.equal(
    side2Wordings.length,
    1,
    "Bound invitationWording must render once in body and not repeat in QR footer",
  );

  // Verify resolvePrintedStudioDocumentMedia maps /media/... across cover, src, images, and pages
  const previousApiUrl = env.apiUrl;
  env.apiUrl = "https://api.example.test/api";
  try {
    const mediaDoc = printedStudioDocumentSchema.parse({
      ...singleClusterWithCover,
      nodes: {
        ...singleClusterWithCover.nodes,
        "img-1": {
          type: { resolvedName: "StudioImage" },
          isCanvas: false,
          props: {
            x: 10,
            y: 10,
            width: 100,
            height: 100,
            src: "/media/photos/couple.webp",
            images: ["/media/photos/a.webp", "/images/template-studio/collection/magnolia.webp"],
          },
          hidden: false,
          nodes: [],
          parent: "ROOT",
        },
        ROOT: {
          ...singleClusterWithCover.nodes.ROOT,
          nodes: [...(singleClusterWithCover.nodes.ROOT?.nodes ?? []), "img-1"],
        },
      },
    });
    const resolved = resolvePrintedStudioDocumentMedia(mediaDoc);
    assert.equal(
      resolved.nodes.ROOT?.props.cover?.decoration,
      "https://api.example.test/media/weddings/cover-leaf.webp",
    );
    assert.equal(
      resolved.nodes["img-1"]?.props.src,
      "https://api.example.test/media/photos/couple.webp",
    );
    assert.deepEqual(resolved.nodes["img-1"]?.props.images, [
      "https://api.example.test/media/photos/a.webp",
      "/images/template-studio/collection/magnolia.webp",
    ]);
  } finally {
    env.apiUrl = previousApiUrl;
  }
});

test("renderClientWordingPreview matches Backend InvitationWording.Render 1:1 with single-pass safety", () => {
  const presets: PrintedWordingPreset[] = [
    {
      id: "10000000-0000-4000-8000-000000000001",
      name: "Trung tính",
      content: "Trân trọng mời {{recipientLabel}} đến chung vui trong ngày cưới.",
      senderPronoun: "",
      isDefault: true,
      honorifics: [],
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      name: "Trang trọng · chúng cháu",
      content:
        "Trân trọng kính mời {{recipientLabel}} ({{honorific}} {{recipientName}}) đến chung vui cùng {{senderPronoun}}.",
      senderPronoun: "chúng cháu",
      isDefault: false,
      honorifics: ["Ông", "Bà", "Bác", "Cô giáo"],
    },
  ];

  const matched = renderClientWordingPreview(presets, {
    recipientName: "  Nguyễn   Văn  An ",
    honorific: "  bÁc ",
  });
  assert.equal(matched.recipientLabel, "bác Nguyễn Văn An");
  assert.equal(
    matched.content,
    "Trân trọng kính mời bác Nguyễn Văn An (bÁc Nguyễn Văn An) đến chung vui cùng chúng cháu.",
  );

  // Injection / single-pass check: placeholders inside guest name must NOT be expanded
  const singlePass = renderClientWordingPreview(presets, {
    recipientName: "An {{senderPronoun}} {{recipientLabel}}",
    honorific: "Bác",
  });
  assert.equal(singlePass.recipientLabel, "bác An {{senderPronoun}} {{recipientLabel}}");
  assert.ok(singlePass.content.includes("bác An {{senderPronoun}} {{recipientLabel}}"));

  // Default fallback when honorific unmatched or null
  const fallbackDefault = renderClientWordingPreview(presets, {
    recipientName: "Phạm Hải",
    honorific: null,
  });
  assert.equal(fallbackDefault.recipientLabel, "Phạm Hải");
  assert.equal(fallbackDefault.content, "Trân trọng mời Phạm Hải đến chung vui trong ngày cưới.");

  // Empty name + empty presets fallback
  const emptyFallback = renderClientWordingPreview([], {
    recipientName: "   ",
    honorific: "Bác",
  });
  assert.equal(emptyFallback.recipientLabel, "Quý khách");
  assert.equal(emptyFallback.content, "Trân trọng mời Quý khách đến chung vui trong ngày cưới.");
});

test("IMPORTED 1-page vs 3-page layout strips RSVP/GIFT widgets and deduplicates multi-page shared artwork", async () => {
  installFakeCanvasEnvironment();

  const onePageDoc = printedStudioDocumentSchema.parse({
    schemaVersion: 1,
    kind: "IMPORTED",
    pages: [
      {
        id: "p1",
        imageUrl: "/media/imported/page-1.png",
        width: 1200,
        height: 1800,
        order: 0,
      },
    ],
    widgets: [
      {
        id: "w1",
        pageId: "p1",
        type: "RSVP",
        enabled: true,
        x: 0.2,
        y: 0.8,
        width: 0.6,
        height: 0.08,
        label: "Xác nhận tham dự",
        backgroundColor: "#79604c",
        textColor: "#ffffff",
      },
      {
        id: "w2",
        pageId: "p1",
        type: "GIFT",
        enabled: true,
        x: 0.2,
        y: 0.9,
        width: 0.6,
        height: 0.08,
        label: "Mừng cưới",
        backgroundColor: "#79604c",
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
  });

  const resolvedOnePage = resolvePrintedStudioDocumentMedia(onePageDoc);
  const plan1 = planPrintedStudioLayout(resolvedOnePage);
  assert.equal(plan1.kind, "IMPORTED");
  assert.equal(plan1.sharedArtworkMode, false);
  assert.equal(plan1.pages.length, 1);

  const cache1 = await preloadPrintedCardImages(collectPrintedLayoutImageUrls(plan1));
  const shared1 = await renderSharedImportedArtworkPages(plan1, cache1);
  assert.equal(shared1.length, 0);

  const sharedFront1 = await renderSharedPrintedFrontPages({
    plan: plan1,
    language: "vi",
    imageCache: cache1,
  });
  assert.equal(sharedFront1.length, 1);
  assert.equal(sharedFront1[0]?.fileName, "00-mat-truoc-thiep.png");
  assert.equal(sharedFront1[0]?.width, DESIGNED_PRINTED_CARD_WIDTH);
  assert.equal(sharedFront1[0]?.height, DESIGNED_PRINTED_CARD_HEIGHT);

  const guestBack1 = await renderGuestPrintedBackCardPage({
    plan: plan1,
    batch: {
      weddingTitle: "Lễ Thành Hôn Minh & Lan",
      receptionType: "GROOM",
      startsAt: "2026-12-20T11:00:00Z",
      timezone: "Asia/Ho_Chi_Minh",
      venueName: "White Palace",
      venueAddress: "194 Hoàng Văn Thụ",
    },
    card: {
      honorific: "Bác",
      recipientName: "Nguyễn Văn An",
      expectedPeople: 2,
      wordingContent: "Trân trọng kính mời bác Nguyễn Văn An đến chung vui cùng chúng cháu.",
      recipientLabel: "bác Nguyễn Văn An",
    },
    qrSvg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 33 33"><rect width="33" height="33"/></svg>',
    language: "vi",
    imageCache: cache1,
  });
  assert.equal(guestBack1.suffix, "mat-sau-qr");
  assert.equal(guestBack1.width, 1200);
  assert.equal(guestBack1.height, 1800);

  const guestPages1 = await renderDesignedPrintedCardPages({
    plan: plan1,
    batch: {
      weddingTitle: "Lễ Thành Hôn Minh & Lan",
      receptionType: "GROOM",
      startsAt: "2026-12-20T11:00:00Z",
      timezone: "Asia/Ho_Chi_Minh",
      venueName: "White Palace",
      venueAddress: "194 Hoàng Văn Thụ",
    },
    card: {
      honorific: "Bác",
      recipientName: "Nguyễn Văn An",
      expectedPeople: 2,
      wordingContent: "Trân trọng kính mời bác Nguyễn Văn An đến chung vui cùng chúng cháu.",
      recipientLabel: "bác Nguyễn Văn An",
    },
    qrSvg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 33 33"><rect width="33" height="33"/></svg>',
    language: "vi",
    imageCache: cache1,
  });

  assert.equal(guestPages1.length, 2);
  assert.equal(guestPages1[0]?.suffix, "mat-1");
  assert.equal(guestPages1[0]?.width, DESIGNED_PRINTED_CARD_WIDTH);
  assert.equal(guestPages1[0]?.height, DESIGNED_PRINTED_CARD_HEIGHT);
  assert.equal(guestPages1[1]?.suffix, "mat-2");
  assert.equal(guestPages1[1]?.width, 1200);
  assert.equal(guestPages1[1]?.height, 1800);

  // 3-page IMPORTED document (deliberately unsorted input order to verify sorting by order)
  const threePageDoc = printedStudioDocumentSchema.parse({
    schemaVersion: 1,
    kind: "IMPORTED",
    pages: [
      { id: "p3", imageUrl: "/media/imported/page-3.png", width: 1200, height: 1800, order: 2 },
      { id: "p1", imageUrl: "/media/imported/page-1.png", width: 1200, height: 1800, order: 0 },
      { id: "p2", imageUrl: "/media/imported/page-2.png", width: 1200, height: 1800, order: 1 },
    ],
    widgets: [
      {
        id: "w-gift",
        pageId: "p3",
        type: "GIFT",
        enabled: true,
        x: 0.2,
        y: 0.85,
        width: 0.6,
        height: 0.08,
        label: "Hộp quà mừng",
        backgroundColor: "#79604c",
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
  });

  const plan3 = planPrintedStudioLayout(threePageDoc);
  assert.equal(plan3.kind, "IMPORTED");
  assert.equal(plan3.sharedArtworkMode, true);
  assert.deepEqual(
    plan3.pages.map((p) => p.id),
    ["p1", "p2", "p3"],
  );

  const cache3 = await preloadPrintedCardImages(collectPrintedLayoutImageUrls(plan3));
  const shared3 = await renderSharedImportedArtworkPages(plan3, cache3);
  assert.deepEqual(
    shared3.map((f) => f.fileName),
    ["00-thiep-goc-trang-01.png", "00-thiep-goc-trang-02.png", "00-thiep-goc-trang-03.png"],
  );

  const guestPages3 = await renderDesignedPrintedCardPages({
    plan: plan3,
    batch: {
      weddingTitle: "Lễ Thành Hôn Minh & Lan",
      receptionType: "BRIDE",
      startsAt: "2026-12-20T11:00:00Z",
      timezone: "Asia/Ho_Chi_Minh",
      venueName: "White Palace",
      venueAddress: "194 Hoàng Văn Thụ",
    },
    card: {
      honorific: "Cô",
      recipientName: "Trần Thị Bình",
      expectedPeople: 1,
      wordingContent: "Trân trọng kính mời cô Trần Thị Bình đến dự tiệc.",
      recipientLabel: "cô Trần Thị Bình",
    },
    qrSvg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 33 33"><rect width="33" height="33"/></svg>',
    language: "vi",
    imageCache: cache3,
  });

  assert.equal(guestPages3.length, 1);
  assert.equal(guestPages3[0]?.suffix, "mat-qr");
  assert.equal(guestPages3[0]?.width, 1200);
  assert.equal(guestPages3[0]?.height, 1800);
});

test("preloadPrintedCardImages deduplicates URLs with anonymous CORS and survives broken images during 1200x1800 TEMPLATE render", async () => {
  const { loadedImageUrls, revokedObjectUrls, createdCanvases } = installFakeCanvasEnvironment({
    brokenUrlSubstring: "broken-flower.webp",
  });

  const brownEntry = templateCatalog.find((item) => item.id === "minimalism-brown");
  assert.ok(brownEntry);
  const rawDoc = printedStudioDocumentSchema.parse(brownEntry.document);
  // Inject a broken decorative URL + duplicate URL to verify resilience and deduplication
  const existingFlower = rawDoc.nodes["brown-007"];
  assert.ok(existingFlower);
  rawDoc.nodes["brown-007"] = {
    ...existingFlower,
    props: {
      ...existingFlower.props,
      src: "/media/uploads/broken-flower.webp",
    },
  };

  const plan = planPrintedStudioLayout(rawDoc);
  const urls = collectPrintedLayoutImageUrls(plan);
  const cache = await preloadPrintedCardImages([...urls, ...urls]);

  assert.equal(loadedImageUrls.length, urls.length, "Each unique URL must be loaded only once");
  for (const loaded of loadedImageUrls) {
    assert.equal(loaded.crossOrigin, "anonymous");
  }
  assert.equal(cache.get("/media/uploads/broken-flower.webp"), null);

  const pages = await renderDesignedPrintedCardPages({
    plan,
    batch: {
      weddingTitle: "Hoàng Nam & Thảo Vy",
      receptionType: "GROOM",
      startsAt: "2026-01-03T11:00:00Z",
      timezone: "Asia/Ho_Chi_Minh",
      venueName: "Hall A",
      venueAddress: "123 Le Loi",
    },
    card: {
      honorific: "Bác",
      recipientName: "Nguyễn Văn An",
      expectedPeople: 2,
      wordingContent: "Trân trọng kính mời bác Nguyễn Văn An đến chung vui cùng chúng cháu.",
      recipientLabel: "bác Nguyễn Văn An",
    },
    qrSvg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 33 33"><rect width="33" height="33"/></svg>',
    language: "vi",
    imageCache: cache,
  });

  assert.equal(pages.length, 2);
  assert.equal(pages[0]?.suffix, "mat-1");
  assert.equal(pages[1]?.suffix, "mat-2");
  assert.equal(createdCanvases[0]?.width, 1200);
  assert.equal(createdCanvases[0]?.height, 1800);
  assert.equal(createdCanvases[1]?.width, 1200);
  assert.equal(createdCanvases[1]?.height, 1800);

  // Side 2 must draw crisp 260x260 QR code with imageSmoothingEnabled = false and revoke object URL
  const qrDraw = createdCanvases[1]?.drawImageCalls.find(
    (call) => call.width === 260 && call.height === 260,
  );
  assert.ok(qrDraw, "Expected 260x260 QR drawImage call on Side 2");
  assert.equal(qrDraw.smoothing, false);
  assert.equal(revokedObjectUrls.length, 1);

  // Side 2 QR footer must NOT print batch venueName "Hall A" (no conflicting/duplicate schedule)
  const side2AllText = createdCanvases[1]?.filledTexts.join(" ") ?? "";
  assert.ok(side2AllText.includes("Bác Nguyễn Văn An"));
  assert.ok(!side2AllText.includes("Hall A"));
});

test("formatCardPageFileName, formatSharedArtworkFileName, and getPrintedInvitationDesignPreview follow safe naming and API contracts", async () => {
  assert.equal(
    formatCardPageFileName(0, 25, "Bác", "Nguyễn Văn An", "mat-1"),
    "001-Bac-Nguyen-Van-An-mat-1.png",
  );
  assert.equal(
    formatCardPageFileName(0, 25, "Bác", "Nguyễn Văn An", "mat-2"),
    "001-Bac-Nguyen-Van-An-mat-2.png",
  );
  assert.equal(
    formatCardPageFileName(0, 25, "Bác", "Nguyễn Văn An", "mat-qr"),
    "001-Bac-Nguyen-Van-An-mat-qr.png",
  );
  assert.equal(
    formatCardPageFileName(0, 25, "Bác", "Nguyễn Văn An", "mat-sau-qr"),
    "001-Bac-Nguyen-Van-An-mat-sau-qr.png",
  );
  assert.equal(formatSharedFrontCardFileName(), "00-mat-truoc-thiep.png");
  assert.equal(formatSharedArtworkFileName(1, 3), "00-thiep-goc-trang-01.png");
  assert.equal(formatSharedArtworkFileName(12, 24), "00-thiep-goc-trang-12.png");

  const seenUrls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    seenUrls.push(url);
    if (url.endsWith("/design-preview")) {
      return Response.json({
        weddingId: "w-1",
        receptionId: "r-1",
        published: true,
        document: {
          schemaVersion: 1,
          kind: "IMPORTED",
          pages: [
            { id: "p1", imageUrl: "/media/cards/p1.png", width: 1200, height: 1800, order: 0 },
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
        },
        wordingPresets: [
          {
            id: "10000000-0000-4000-8000-000000000001",
            name: "Mặc định",
            content: "Trân trọng mời {{recipientLabel}}.",
            senderPronoun: "",
            isDefault: true,
            honorifics: [],
          },
        ],
      });
    }

    return Response.json({
      weddingId: "w-1",
      weddingTitle: "Minh & Lan",
      receptionId: "r-1",
      receptionType: "GROOM",
      startsAt: null,
      endsAt: null,
      timezone: "Asia/Ho_Chi_Minh",
      venueName: null,
      venueAddress: null,
      document: {
        schemaVersion: 1,
        kind: "IMPORTED",
        pages: [{ id: "p1", imageUrl: "/media/cards/p1.png", width: 1200, height: 1800, order: 0 }],
        nodes: {
          ROOT: {
            type: { resolvedName: "StudioFrame" },
            isCanvas: true,
            props: {},
            hidden: false,
            nodes: [],
          },
        },
      },
      cards: [
        {
          guestId: "g-1",
          honorific: "Bác",
          recipientName: "Nguyễn Văn An",
          group: "FAMILY",
          expectedPeople: 2,
          onlineSent: false,
          handDeliveredAt: null,
          invitationUrl: "https://inviteme.vn/i/t1",
          qrSvg: "<svg></svg>",
          wordingContent: "Trân trọng kính mời bác Nguyễn Văn An.",
          recipientLabel: "bác Nguyễn Văn An",
        },
      ],
    });
  };

  const api = createAuthenticatedClient();
  const preview = await getPrintedInvitationDesignPreview(api, "w/1", "r/1");
  assert.equal(preview.published, true);
  assert.equal(preview.document?.kind, "IMPORTED");
  assert.equal(preview.wordingPresets.length, 1);

  const batch = await exportPrintedInvitationCards(api, "w/1", "r/1", {});
  assert.equal(batch.document?.kind, "IMPORTED");
  assert.equal(batch.cards[0]?.wordingContent, "Trân trọng kính mời bác Nguyễn Văn An.");
  assert.equal(batch.cards[0]?.recipientLabel, "bác Nguyễn Văn An");
  assert.deepEqual(seenUrls, [
    "https://api.example.test/api/weddings/w%2F1/receptions/r%2F1/invitations/print-cards/design-preview",
    "https://api.example.test/api/weddings/w%2F1/receptions/r%2F1/invitations/print-cards",
  ]);
});
