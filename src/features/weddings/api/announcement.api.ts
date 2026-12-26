import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

export const ANNOUNCEMENT_TEMPLATE_KEYS = [
  "classic-red",
  "elegant-ivory",
  "botanical-sage",
  "midnight-gold",
  "minimal-editorial",
  "photo-story",
] as const;

export type AnnouncementTemplateKey = (typeof ANNOUNCEMENT_TEMPLATE_KEYS)[number];

export const ANNOUNCEMENT_FONT_PRESETS = ["default", "script", "classic", "modern"] as const;
export type AnnouncementFontPreset = (typeof ANNOUNCEMENT_FONT_PRESETS)[number];

export const ANNOUNCEMENT_PHOTO_FRAMES = [
  "default",
  "arch",
  "rounded",
  "polaroid",
  "cinematic",
] as const;
export type AnnouncementPhotoFrame = (typeof ANNOUNCEMENT_PHOTO_FRAMES)[number];

export const ANNOUNCEMENT_TONES = ["WARM", "FORMAL", "MODERN"] as const;
export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number];

export const announcementContentSchema = z.object({
  headline: z.string(),
  coupleNames: z.string(),
  message: z.string(),
  ceremonyDateText: z.string().nullable().optional(),
  coverImageUrl: z.string().nullable().optional(),
  galleryImageUrls: z.array(z.string()).default([]),
  showCeremonyDate: z.boolean().default(true),
  allowWishes: z.boolean().default(true),
  showWebsiteLink: z.boolean().default(false),
  fontPreset: z.string().default("default"),
  photoFrame: z.string().default("default"),
  photoCaption: z.string().nullable().optional(),
  showFamilyInfo: z.boolean().default(false),
  groomFamilyLabel: z.string().nullable().optional(),
  brideFamilyLabel: z.string().nullable().optional(),
  ambientEffect: z.boolean().default(true),
});

export type AnnouncementContent = z.infer<typeof announcementContentSchema>;

export const announcementTemplateConfigSchema = z.object({
  bgCanvas: z.string(),
  bgCanvasEnd: z.string(),
  surfaceCanvas: z.string(),
  borderCanvas: z.string(),
  accentCanvas: z.string(),
  inkCanvas: z.string(),
  mutedInkCanvas: z.string(),
  envelopeBodyBg: z.string(),
  envelopeFlapBg: z.string(),
  particleColor: z.string(),
  ornamentStyle: z.enum(["palace", "botanical", "sage", "starlight", "editorial", "cinematic"]).default("botanical"),
  defaultFontPreset: z.enum(["script", "classic", "modern"]).default("script"),
  defaultPhotoFrame: z.enum(["arch", "rounded", "polaroid", "cinematic"]).default("rounded"),
  isDark: z.boolean().default(false),
});

export type AnnouncementTemplateConfigDto = z.infer<typeof announcementTemplateConfigSchema>;

export const publicAnnouncementTemplateSchema = z.object({
  key: z.string(),
  name: z.string(),
  tagline: z.string(),
  badge: z.string(),
  sortOrder: z.number().int(),
  config: announcementTemplateConfigSchema,
});

export type PublicAnnouncementTemplateDto = z.infer<typeof publicAnnouncementTemplateSchema>;

export const announcementSchema = z.object({
  weddingId: z.string().min(1),
  slug: z.string(),
  publicUrl: z.string(),
  qrSvg: z.string(),
  status: z.enum(["DRAFT", "PUBLISHED", "UNPUBLISHED"]),
  templateKey: z.string(),
  content: announcementContentSchema,
  version: z.number().int().nonnegative(),
  hasUnpublishedChanges: z.boolean(),
  websitePublished: z.boolean(),
  publishedAt: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
  template: publicAnnouncementTemplateSchema.nullable().optional(),
  adminLocked: z.boolean().optional().default(false),
  adminLockReason: z.string().nullable().optional(),
  adminLockedAt: z.string().nullable().optional(),
});

export type AnnouncementDto = z.infer<typeof announcementSchema>;

export const publicAnnouncementSchema = z.object({
  slug: z.string(),
  weddingTitle: z.string(),
  templateKey: z.string(),
  content: announcementContentSchema,
  brandingBadge: z.boolean(),
  websitePublished: z.boolean(),
  publishedAt: z.string().nullable().optional(),
  template: publicAnnouncementTemplateSchema.nullable().optional(),
});

export type PublicAnnouncementDto = z.infer<typeof publicAnnouncementSchema>;

export const generatedAnnouncementCopySchema = z.object({
  message: z.string(),
  usedFallback: z.boolean(),
  model: z.string(),
});

export type GeneratedAnnouncementCopyDto = z.infer<typeof generatedAnnouncementCopySchema>;

export const announcementWishSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  message: z.string(),
  createdAt: z.string(),
  likeCount: z.number().int().nonnegative().optional().default(0),
  commentCount: z.number().int().nonnegative().optional().default(0),
  likedByMe: z.boolean().optional().default(false),
});

export type AnnouncementWishDto = z.infer<typeof announcementWishSchema>;

export function listPublicAnnouncementTemplates(api: ApiClient, signal?: AbortSignal) {
  return api.request("/announcement-templates", {
    auth: "none",
    schema: z.array(publicAnnouncementTemplateSchema),
    signal,
  });
}

export function getAnnouncement(api: ApiClient, weddingId: string, signal?: AbortSignal) {
  return api.request(`/weddings/${encodeURIComponent(weddingId)}/announcement`, {
    schema: announcementSchema,
    signal,
  });
}

export function saveAnnouncement(
  api: ApiClient,
  weddingId: string,
  input: {
    templateKey: string;
    content: AnnouncementContent;
    expectedVersion: number;
  },
) {
  return api.request(`/weddings/${encodeURIComponent(weddingId)}/announcement`, {
    method: "PUT",
    body: input,
    schema: announcementSchema,
  });
}

export function publishAnnouncement(api: ApiClient, weddingId: string, expectedVersion: number) {
  return api.request(`/weddings/${encodeURIComponent(weddingId)}/announcement/publish`, {
    method: "POST",
    body: { expectedVersion },
    schema: announcementSchema,
  });
}

export function unpublishAnnouncement(api: ApiClient, weddingId: string, expectedVersion: number) {
  return api.request(`/weddings/${encodeURIComponent(weddingId)}/announcement/unpublish`, {
    method: "POST",
    body: { expectedVersion },
    schema: announcementSchema,
  });
}

export function generateAnnouncementCopy(
  api: ApiClient,
  weddingId: string,
  input: { tone: AnnouncementTone; additionalInstructions?: string },
) {
  return api.request(`/weddings/${encodeURIComponent(weddingId)}/announcement/ai-copy`, {
    method: "POST",
    body: input,
    schema: generatedAnnouncementCopySchema,
  });
}

export function getPublicAnnouncement(api: ApiClient, slug: string, signal?: AbortSignal) {
  return api.request(`/public/weddings/${encodeURIComponent(slug)}/announcement`, {
    auth: "none",
    schema: publicAnnouncementSchema,
    signal,
  });
}

export function listPublicAnnouncementWishes(api: ApiClient, slug: string, signal?: AbortSignal) {
  return api.request(`/public/weddings/${encodeURIComponent(slug)}/announcement/wishes`, {
    auth: "none",
    schema: z.array(announcementWishSchema),
    signal,
  });
}

export function addPublicAnnouncementWish(
  api: ApiClient,
  slug: string,
  input: { name: string; message: string },
) {
  return api.request(`/public/weddings/${encodeURIComponent(slug)}/announcement/wishes`, {
    method: "POST",
    auth: "none",
    body: input,
    schema: announcementWishSchema,
  });
}
