import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient } from "@/core/api/api-client";
import {
  addPublicAnnouncementWish,
  generateAnnouncementCopy,
  getAnnouncement,
  getPublicAnnouncement,
  publishAnnouncement,
  saveAnnouncement,
} from "@/features/weddings/api/announcement.api";
import {
  ANNOUNCEMENT_TEMPLATES,
  allocateMiddleExportSpace,
  buildAnnouncementShareText,
  computeAnnouncementExportLayout,
  computeAnnouncementHeaderStack,
  computeCoverFrameBox,
  extractCoupleMonogram,
  getAnnouncementTypography,
  resolveAnnouncementTemplate,
  resolveEffectiveFontPreset,
  resolveEffectivePhotoFrame,
  styleFromTemplateDto,
  toCanvasCorsUrl,
} from "@/features/weddings/lib/announcement-templates";
import { adminApi, announcementTemplateAdminApi } from "@/features/admin/api/admin.api";

test("extractCoupleMonogram extracts initials from Vietnamese couple names", () => {
  assert.equal(extractCoupleMonogram("Minh Anh & Quốc Bảo"), "A & B");
  assert.equal(extractCoupleMonogram("Hoàng Nam và Ngọc Linh"), "N & L");
  assert.equal(extractCoupleMonogram("   "), "囍");
});

test("resolveAnnouncementTemplate returns matched theme and falls back to classic-red", () => {
  assert.equal(ANNOUNCEMENT_TEMPLATES.length, 6);
  assert.equal(resolveAnnouncementTemplate("elegant-ivory").key, "elegant-ivory");
  assert.equal(resolveAnnouncementTemplate("botanical-sage").key, "botanical-sage");
  assert.equal(resolveAnnouncementTemplate("midnight-gold").key, "midnight-gold");
  assert.equal(resolveAnnouncementTemplate("photo-story").key, "photo-story");
  assert.equal(resolveAnnouncementTemplate("unknown-key").key, "classic-red");

  assert.equal(resolveEffectiveFontPreset("botanical-sage", "default"), "script");
  assert.equal(resolveEffectiveFontPreset("botanical-sage", "modern"), "modern");
  assert.equal(resolveEffectivePhotoFrame("botanical-sage", "default"), "polaroid");
  assert.equal(resolveEffectivePhotoFrame("classic-red", "cinematic"), "cinematic");
});

test("buildAnnouncementShareText includes optional ceremony date only when enabled", () => {
  const base = {
    headline: "Trân trọng báo tin vui",
    coupleNames: "Minh Anh & Quốc Bảo",
    message: "Chúng mình xin gửi lời báo hỷ chân thành đến những người thân thương.",
    ceremonyDateText: "Chủ Nhật, 20 tháng 12 năm 2026",
    coverImageUrl: null,
    galleryImageUrls: [],
    showCeremonyDate: true,
    allowWishes: true,
    showWebsiteLink: false,
    fontPreset: "default",
    photoFrame: "default",
    photoCaption: null,
    showFamilyInfo: false,
    groomFamilyLabel: null,
    brideFamilyLabel: null,
    ambientEffect: true,
  };
  const withDate = buildAnnouncementShareText(base, "https://inviteme.asia/wedding/minh-bao/announcement");
  assert.match(withDate, /Ngày vui: Chủ Nhật, 20 tháng 12 năm 2026/);
  assert.match(withDate, /https:\/\/inviteme\.asia\/wedding\/minh-bao\/announcement/);

  const withoutDate = buildAnnouncementShareText(
    { ...base, showCeremonyDate: false },
    "https://inviteme.asia/wedding/minh-bao/announcement",
  );
  assert.doesNotMatch(withoutDate, /Ngày vui:/);
});

test("announcement API client targets host and anonymous public endpoints with typed schemas", async () => {
  const calls: Array<{ path: string; method?: string; auth?: string }> = [];
  const weddingId = "11111111-1111-4111-8111-111111111111";
  const sampleHost = {
    weddingId,
    slug: "minh-bao",
    publicUrl: "https://inviteme.asia/wedding/minh-bao/announcement",
    qrSvg: '<svg viewBox="0 0 21 21"><path d="M0 0h1v1h-1z"/></svg>',
    status: "PUBLISHED",
    templateKey: "elegant-ivory",
    content: {
      headline: "Trân trọng báo tin vui",
      coupleNames: "Minh & Bảo",
      message: "Chúng mình xin gửi lời báo hỷ chân thành tới bạn bè và người thân.",
      ceremonyDateText: "20/12/2026",
      coverImageUrl: null,
      galleryImageUrls: [],
      showCeremonyDate: true,
      allowWishes: true,
      showWebsiteLink: false,
    },
    version: 2,
    hasUnpublishedChanges: false,
    websitePublished: false,
    publishedAt: "2026-12-20T05:00:00Z",
    updatedAt: "2026-12-20T05:00:00Z",
  };

  const api = {
    request: async (
      path: string,
      options: { method?: string; auth?: string; schema?: { parse: (v: unknown) => unknown } } = {},
    ) => {
      calls.push({ path, method: options.method ?? "GET", auth: options.auth });
      const parse = (value: unknown) => (options.schema ? options.schema.parse(value) : value);
      if (path.endsWith("/ai-copy")) {
        return parse({
          message: "Chúng mình rất hạnh phúc được chia sẻ tin vui ngày thành hôn cùng bạn.",
          usedFallback: false,
          model: "gpt-5.4-nano",
        });
      }
      if (path.endsWith("/wishes")) {
        return parse({
          id: "22222222-2222-4222-8222-222222222222",
          name: "Anh Tuấn",
          message: "Chúc mừng hạnh phúc hai bạn!",
          createdAt: "2026-12-20T06:00:00Z",
        });
      }
      if (path.startsWith("/public/")) {
        return parse({
          slug: "minh-bao",
          weddingTitle: "Lễ cưới Minh & Bảo",
          templateKey: "elegant-ivory",
          content: sampleHost.content,
          brandingBadge: false,
          websitePublished: false,
          publishedAt: "2026-12-20T05:00:00Z",
        });
      }
      return parse(sampleHost);
    },
  } as unknown as ApiClient;

  const loaded = await getAnnouncement(api, weddingId);
  assert.equal(loaded.slug, "minh-bao");

  await saveAnnouncement(api, weddingId, {
    templateKey: "elegant-ivory",
    content: loaded.content,
    expectedVersion: 1,
  });
  await publishAnnouncement(api, weddingId, 2);
  const generated = await generateAnnouncementCopy(api, weddingId, { tone: "WARM" });
  assert.equal(generated.usedFallback, false);

  const pub = await getPublicAnnouncement(api, "minh-bao");
  assert.equal(pub.templateKey, "elegant-ivory");
  const wish = await addPublicAnnouncementWish(api, "minh-bao", {
    name: "Anh Tuấn",
    message: "Chúc mừng hạnh phúc hai bạn!",
  });
  assert.equal(wish.name, "Anh Tuấn");

  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.path} (${c.auth ?? "bearer"})`),
    [
      `GET /weddings/${weddingId}/announcement (bearer)`,
      `PUT /weddings/${weddingId}/announcement (bearer)`,
      `POST /weddings/${weddingId}/announcement/publish (bearer)`,
      `POST /weddings/${weddingId}/announcement/ai-copy (bearer)`,
      `GET /public/weddings/minh-bao/announcement (none)`,
      `POST /public/weddings/minh-bao/announcement/wishes (none)`,
    ],
  );
});

test("styleFromTemplateDto maps custom admin template colors and admin API hits admin endpoints", async () => {
  const customStyle = styleFromTemplateDto({
    key: "lavender-silk",
    name: "Lụa Tím Oải Hương",
    tagline: "Dịu nhẹ lãng mạn",
    badge: "Mới",
    sortOrder: 7,
    config: {
      bgCanvas: "#3B2E58",
      bgCanvasEnd: "#241B38",
      surfaceCanvas: "#FAF6FF",
      borderCanvas: "#C6B1E1",
      accentCanvas: "#6B4E9B",
      inkCanvas: "#2A1F3D",
      mutedInkCanvas: "#6E5E88",
      envelopeBodyBg: "#49386C",
      envelopeFlapBg: "#342652",
      particleColor: "#DECFF4",
      ornamentStyle: "botanical",
      defaultFontPreset: "script",
      defaultPhotoFrame: "arch",
      isDark: false,
    },
  });
  assert.equal(customStyle.key, "lavender-silk");
  assert.equal(customStyle.accentCanvas, "#6B4E9B");
  assert.equal(resolveAnnouncementTemplate("lavender-silk", [customStyle]).name, "Lụa Tím Oải Hương");

  const calls: string[] = [];
  const sampleAdmin = {
    id: "33333333-3333-4333-8333-333333333333",
    key: "lavender-silk",
    name: "Lụa Tím Oải Hương",
    tagline: "Dịu nhẹ lãng mạn",
    badge: "Mới",
    status: "DRAFT",
    sortOrder: 7,
    config: {
      bgCanvas: "#3B2E58",
      bgCanvasEnd: "#241B38",
      surfaceCanvas: "#FAF6FF",
      borderCanvas: "#C6B1E1",
      accentCanvas: "#6B4E9B",
      inkCanvas: "#2A1F3D",
      mutedInkCanvas: "#6E5E88",
      envelopeBodyBg: "#49386C",
      envelopeFlapBg: "#342652",
      particleColor: "#DECFF4",
      ornamentStyle: "botanical",
      defaultFontPreset: "script",
      defaultPhotoFrame: "arch",
      isDark: false,
    },
    version: 1,
    usageCount: 0,
    createdAt: "2026-12-26T08:00:00Z",
    updatedAt: "2026-12-26T08:00:00Z",
  };

  const api = {
    request: async (
      path: string,
      options: { method?: string; schema?: { parse: (v: unknown) => unknown } } = {},
    ) => {
      calls.push(`${options.method ?? "GET"} ${path}`);
      if (options.method === "DELETE") return options.schema ? options.schema.parse(undefined) : undefined;
      if (!options.schema) return undefined;
      return options.schema.parse(path === "/admin/announcement-templates" && !options.method ? [sampleAdmin] : sampleAdmin);
    },
  } as unknown as ApiClient;

  await announcementTemplateAdminApi.list(api);
  await announcementTemplateAdminApi.publish(api, sampleAdmin.id, 1);
  await announcementTemplateAdminApi.archive(api, sampleAdmin.id, 2);
  await announcementTemplateAdminApi.remove(api, sampleAdmin.id, 3);
  assert.deepEqual(calls, [
    "GET /admin/announcement-templates",
    `POST /admin/announcement-templates/${sampleAdmin.id}/publish`,
    `POST /admin/announcement-templates/${sampleAdmin.id}/archive`,
    `DELETE /admin/announcement-templates/${sampleAdmin.id}?expectedVersion=3`,
  ]);
});

test("archived custom template and admin moderation lock fields parse cleanly on announcement API", async () => {
  const weddingId = "44444444-4444-4444-8444-444444444444";
  const archivedTemplate = {
    key: "rose-archived",
    name: "Hồng Cổ Đã Lưu Trữ",
    tagline: "Mẫu tự tạo đã lưu trữ",
    badge: "Cũ",
    sortOrder: 9,
    config: {
      bgCanvas: "#7A1F3D",
      bgCanvasEnd: "#4A1023",
      surfaceCanvas: "#FFF8FA",
      borderCanvas: "#DFB0BE",
      accentCanvas: "#A82B54",
      inkCanvas: "#3A1723",
      mutedInkCanvas: "#7C5663",
      envelopeBodyBg: "#8B2245",
      envelopeFlapBg: "#661732",
      particleColor: "#F2C6D4",
      ornamentStyle: "botanical" as const,
      defaultFontPreset: "script" as const,
      defaultPhotoFrame: "arch" as const,
      isDark: false,
    },
  };
  const calls: string[] = [];
  const api = {
    request: async (
      path: string,
      options: { method?: string; schema?: { parse: (v: unknown) => unknown } } = {},
    ) => {
      calls.push(`${options.method ?? "GET"} ${path}`);
      if (!options.schema) return undefined;
      if (path.endsWith("/unlock")) {
        return options.schema.parse({
          weddingId,
          status: "UNPUBLISHED",
          version: 5,
          adminLocked: false,
        });
      }
      if (path.startsWith("/public/")) {
        return options.schema.parse({
          slug: "archived-demo",
          weddingTitle: "Lễ cưới Demo",
          templateKey: "rose-archived",
          template: archivedTemplate,
          content: {
            headline: "Trân trọng báo tin vui",
            coupleNames: "Minh & Lan",
            message: "Chúng mình xin gửi lời báo hỷ chân thành đến mọi người.",
            galleryImageUrls: [],
            showCeremonyDate: true,
            allowWishes: true,
            showWebsiteLink: false,
          },
          brandingBadge: false,
          websitePublished: false,
          publishedAt: "2026-12-26T08:00:00Z",
        });
      }
      return options.schema.parse({
        weddingId,
        slug: "archived-demo",
        publicUrl: "https://inviteme.asia/wedding/archived-demo/announcement",
        qrSvg: "<svg></svg>",
        status: "UNPUBLISHED",
        templateKey: "rose-archived",
        template: archivedTemplate,
        content: {
          headline: "Trân trọng báo tin vui",
          coupleNames: "Minh & Lan",
          message: "Chúng mình xin gửi lời báo hỷ chân thành đến mọi người.",
          galleryImageUrls: [],
          showCeremonyDate: true,
          allowWishes: true,
          showWebsiteLink: false,
        },
        version: 4,
        hasUnpublishedChanges: true,
        websitePublished: false,
        publishedAt: "2026-12-26T08:00:00Z",
        updatedAt: "2026-12-26T09:00:00Z",
        adminLocked: true,
        adminLockReason: "Vi phạm chính sách nội dung",
        adminLockedAt: "2026-12-26T09:00:00Z",
      });
    },
  } as unknown as ApiClient;

  const hostDto = await getAnnouncement(api, weddingId);
  assert.equal(hostDto.adminLocked, true);
  assert.equal(hostDto.adminLockReason, "Vi phạm chính sách nội dung");
  assert.equal(hostDto.template?.key, "rose-archived");
  assert.equal(styleFromTemplateDto(hostDto.template!).bgCanvas, "#7A1F3D");

  const pubDto = await getPublicAnnouncement(api, "archived-demo");
  assert.equal(pubDto.template?.key, "rose-archived");
  assert.equal(styleFromTemplateDto(pubDto.template!).accentCanvas, "#A82B54");

  const unlocked = await adminApi.unlockAnnouncement(api, weddingId);
  assert.equal(unlocked.adminLocked, false);
  assert.equal(calls.at(-1), `POST /admin/weddings/${weddingId}/announcement/unlock`);
});

test("toCanvasCorsUrl isolates cross-origin media cache for PNG export and layout includes gallery in both 4:5 and 9:16", () => {
  assert.equal(
    toCanvasCorsUrl(
      "https://localhost:7043/media/wedding-covers/abc/cover.jpg",
      "http://localhost:3000/weddings/1/announcement",
    ),
    "https://localhost:7043/media/wedding-covers/abc/cover.jpg?canvas=1",
  );
  assert.equal(
    toCanvasCorsUrl("/local/photo.jpg", "http://localhost:3000/weddings/1/announcement"),
    "/local/photo.jpg",
  );
  assert.equal(
    toCanvasCorsUrl("blob:http://localhost:3000/123", "http://localhost:3000/weddings/1/announcement"),
    "blob:http://localhost:3000/123",
  );

  const postWithAll = computeAnnouncementExportLayout({
    format: "post-4-5",
    includeQr: true,
    hasCover: true,
    galleryCount: 3,
    effectiveFrame: "rounded",
  });
  assert.equal(postWithAll.showGalleryStrip, true);
  assert.ok(postWithAll.coverHeight > 0);
  assert.ok(postWithAll.galleryTileHeight > 0);
  assert.ok(postWithAll.coverHeight + postWithAll.footerReserve < 700);

  const storyWithAll = computeAnnouncementExportLayout({
    format: "story-9-16",
    includeQr: true,
    hasCover: true,
    galleryCount: 3,
    effectiveFrame: "arch",
  });
  assert.equal(storyWithAll.showGalleryStrip, true);
  assert.ok(storyWithAll.coverHeight >= 450);
  assert.ok(storyWithAll.galleryTileHeight >= 150);

  const noGallery = computeAnnouncementExportLayout({
    format: "post-4-5",
    includeQr: true,
    hasCover: true,
    galleryCount: 0,
    effectiveFrame: "rounded",
  });
  assert.equal(noGallery.showGalleryStrip, false);
  assert.equal(noGallery.galleryTileHeight, 0);
  assert.equal(noGallery.coverHeight, 380);

  // Portrait and landscape cover frames keep natural proportions (never a 3.6:1 slit that slices faces)
  const landscapePolaroid = computeCoverFrameBox({
    imgWidth: 1500,
    imgHeight: 1000,
    maxWidth: 716,
    maxHeight: 270,
    effectiveFrame: "polaroid",
  });
  assert.ok(landscapePolaroid.width / landscapePolaroid.height <= 1.56);
  assert.equal(landscapePolaroid.height, 270);

  const portraitPolaroid = computeCoverFrameBox({
    imgWidth: 900,
    imgHeight: 1350,
    maxWidth: 716,
    maxHeight: 270,
    effectiveFrame: "polaroid",
  });
  assert.ok(portraitPolaroid.width < portraitPolaroid.height);
  assert.equal(portraitPolaroid.height, 270);

  // Custom Admin template defaultFontPreset & defaultPhotoFrame are honored when templateStyle is passed
  const modernAdminStyle = styleFromTemplateDto({
    key: "custom-modern-2026-long-template-key-exceeding-forty-chars",
    name: "Hiện đại Tự tạo",
    tagline: "Tối giản",
    badge: "Mới",
    sortOrder: 8,
    config: {
      bgCanvas: "#111827",
      bgCanvasEnd: "#030712",
      surfaceCanvas: "#FFFFFF",
      borderCanvas: "#D1D5DB",
      accentCanvas: "#2563EB",
      inkCanvas: "#111827",
      mutedInkCanvas: "#4B5563",
      envelopeBodyBg: "#1F2937",
      envelopeFlapBg: "#111827",
      particleColor: "#93C5FD",
      ornamentStyle: "editorial",
      defaultFontPreset: "modern",
      defaultPhotoFrame: "polaroid",
      isDark: false,
    },
  });
  assert.equal(resolveEffectiveFontPreset(modernAdminStyle.key, "default", modernAdminStyle), "modern");
  assert.equal(resolveEffectivePhotoFrame(modernAdminStyle.key, "default", modernAdminStyle), "polaroid");

  // Middle space budget with tall header (family + long headline + long couple name) never overflows footerTopY
  const tightPostBudget = allocateMiddleExportSpace({
    headerBottomY: 510,
    footerTopY: 1084,
    hasCover: true,
    effectiveFrame: "polaroid",
    preferredCoverHeight: 270,
    hasGallery: true,
    preferredGalleryHeight: 122,
    isStory: false,
  });
  const totalAllocated =
    (tightPostBudget.coverHeight > 0 ? tightPostBudget.coverHeight + 62 + tightPostBudget.coverGap : tightPostBudget.coverGap) +
    tightPostBudget.messageHeight +
    (tightPostBudget.galleryHeight > 0 ? tightPostBudget.galleryHeight + tightPostBudget.galleryGap : 0);
  assert.ok(tightPostBudget.messageHeight >= 148);
  assert.ok(totalAllocated <= 1084 - 510 + 1);
});

test("computeAnnouncementHeaderStack guarantees non-overlapping clearance for script Great Vibes names and date pill", () => {
  // Script 74px names below 32px headline (normal 4:5 or 9:16)
  const scriptNormal = computeAnnouncementHeaderStack({
    startY: 260,
    headlineFontSize: 32,
    headlineLines: 1,
    coupleFontSize: 74,
    coupleLines: 1,
    effectiveFont: "script",
    compactPost: false,
  });
  assert.ok(
    scriptNormal.coupleTopY - scriptNormal.headlineBottomY >= 14,
    `Expected >= 14px clearance, got ${scriptNormal.coupleTopY - scriptNormal.headlineBottomY}`,
  );
  // Pill top is dateBaselineY - 22; must sit clearly below couple descender bottom
  assert.ok(scriptNormal.dateBaselineY - 22 >= scriptNormal.coupleBottomY + 8);

  // Two-line script names in compact 4:5 mode must have enough line-height for Vietnamese diacritics
  const scriptTwoLines = computeAnnouncementHeaderStack({
    startY: 240,
    headlineFontSize: 26,
    headlineLines: 2,
    coupleFontSize: 64,
    coupleLines: 2,
    effectiveFont: "script",
    compactPost: true,
    measuredCoupleAscent: 62,
    measuredCoupleDescent: 24,
  });
  assert.ok(scriptTwoLines.coupleTopY - scriptTwoLines.headlineBottomY >= 12);
  assert.ok(scriptTwoLines.coupleLineH >= Math.round(64 * 1.15));
  assert.ok(scriptTwoLines.dateBaselineY - 22 >= scriptTwoLines.coupleBottomY + 8);
});

test("getAnnouncementTypography applies modern sans-serif without italic on both card and envelope", () => {
  const modern = getAnnouncementTypography("modern");
  assert.equal(modern.headlineItalic, false);
  assert.match(modern.headlineStyle.fontFamily, /Be Vietnam Pro/);
  assert.match(modern.coupleStyle.fontFamily, /Be Vietnam Pro/);
  assert.match(modern.envelopeCoupleClass, /tracking-tight/);

  const script = getAnnouncementTypography("script");
  assert.equal(script.headlineItalic, true);
  assert.match(script.coupleStyle.fontFamily, /Great Vibes/);

  const classic = getAnnouncementTypography("classic");
  assert.equal(classic.headlineItalic, true);
  assert.match(classic.coupleStyle.fontFamily, /Noto Serif/);
});
