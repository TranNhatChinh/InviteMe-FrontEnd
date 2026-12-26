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
  buildAnnouncementShareText,
  extractCoupleMonogram,
  resolveAnnouncementTemplate,
  resolveEffectiveFontPreset,
  resolveEffectivePhotoFrame,
  styleFromTemplateDto,
} from "@/features/weddings/lib/announcement-templates";
import { announcementTemplateAdminApi } from "@/features/admin/api/admin.api";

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
