import { z } from "zod";

export const WEDDING_TIME_ZONE = "Asia/Ho_Chi_Minh";
export const RESERVED_WEDDING_SLUGS = new Set([
  "admin",
  "api",
  "auth",
  "guest-invitations",
  "health",
  "hubs",
  "login",
  "register",
  "rsvp",
  "swagger",
  "weddings",
  "www",
]);

export type WeddingSlugMessages = {
  min: string;
  max: string;
  pattern: string;
  reserved: string;
};

// Validation messages in this module are i18n keys; UI forms pass translated messages or translate at display.
const defaultSlugMessages: WeddingSlugMessages = {
  min: "weddings:validation.slugMin",
  max: "weddings:validation.slugMax",
  pattern: "weddings:validation.slugPattern",
  reserved: "weddings:validation.slugReserved",
};

export function createWeddingSlugSchema(messages: WeddingSlugMessages = defaultSlugMessages) {
  return z
    .string()
    .min(3, messages.min)
    .max(80, messages.max)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, messages.pattern)
    .refine((value) => !RESERVED_WEDDING_SLUGS.has(value), messages.reserved);
}

export const weddingSlugSchema = createWeddingSlugSchema();

export const weddingProfileSchema = z.object({
  groomName: z.string().trim().max(120).nullable().optional(),
  brideName: z.string().trim().max(120).nullable().optional(),
  welcomeMessage: z.string().trim().max(1000).nullable().optional(),
  groomParents: z.string().trim().max(200).nullable().optional(),
  brideParents: z.string().trim().max(200).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  setupCompletedAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type WeddingProfile = z.infer<typeof weddingProfileSchema>;

export const onboardingReceptionInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  startsAt: z.iso.datetime({ offset: true }).nullable().optional(),
  welcomeAt: z.iso.datetime({ offset: true }).nullable().optional(),
  venueName: z.string().trim().max(200).nullable().optional(),
  venueAddress: z.string().trim().max(2000).nullable().optional(),
  maxCapacity: z.number().int().positive().nullable().optional(),
});
export type OnboardingReceptionInput = z.infer<typeof onboardingReceptionInputSchema>;

export const completeWeddingSetupInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  slug: weddingSlugSchema.refine((value) => !isTemporaryWeddingSlug(value), {
    message: "weddings:validation.slugTemporary",
  }),
  groomName: z.string().trim().min(1).max(120),
  brideName: z.string().trim().min(1).max(120),
  eventDateTime: z.iso.datetime({ offset: true }).nullable().optional(),
  welcomeMessage: z.string().trim().max(1000).nullable().optional(),
  groomParents: z.string().trim().max(200).nullable().optional(),
  brideParents: z.string().trim().max(200).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  coverImageUrl: z.string().nullable().optional(),
  expectedVersion: z.number().int().positive(),
  receptions: z.array(onboardingReceptionInputSchema).max(3).optional(),
});
export type CompleteWeddingSetupInput = z.infer<typeof completeWeddingSetupInputSchema>;

export const weddingSetupSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  eventDateTime: z.iso.datetime({ offset: true }).nullable(),
  venueName: z.string().nullable(),
  venueAddress: z.string().nullable(),
  capacity: z.number().int().positive().nullable(),
  rsvpDeadline: z.iso.datetime({ offset: true }).nullable(),
  coverImageUrl: z.string().nullable(),
  timeZoneId: z.string(),
  status: z.string(),
  version: z.number().int().positive(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  setupCompleted: z.boolean().optional(),
  canEditSlugInitially: z.boolean().optional(),
  profile: weddingProfileSchema.nullable().optional(),
});
export type WeddingSetup = z.infer<typeof weddingSetupSchema>;

const weddingInputShape = z.object({
  name: z
    .string()
    .trim()
    .min(1, "weddings:validation.nameRequired")
    .max(200, "weddings:validation.nameMax"),
  slug: weddingSlugSchema,
  eventDateTime: z.iso.datetime({ offset: true }).nullable().optional(),
  venueName: z.string().trim().max(200, "weddings:validation.venueMax").nullable().optional(),
  venueAddress: z.string().trim().max(2000, "weddings:validation.addressMax").nullable().optional(),
  capacity: z.number().int().positive("weddings:validation.capacityPositive").nullable().optional(),
  rsvpDeadline: z.iso.datetime({ offset: true }).nullable().optional(),
});

function deadlineMustNotFollowEvent<
  T extends { eventDateTime?: string | null; rsvpDeadline?: string | null },
>(value: T, ctx: z.RefinementCtx) {
  if (
    value.eventDateTime &&
    value.rsvpDeadline &&
    Date.parse(value.rsvpDeadline) > Date.parse(value.eventDateTime)
  )
    ctx.addIssue({
      code: "custom",
      path: ["rsvpDeadline"],
      message: "weddings:validation.deadlineAfterEvent",
    });
}

export const weddingCreateInputSchema = weddingInputShape
  .extend({ coverImageUrl: z.null() })
  .superRefine(deadlineMustNotFollowEvent);

export const weddingUpdateInputSchema = weddingInputShape
  .extend({
    coverImageUrl: z.string().nullable(),
    expectedVersion: z.number().int().positive(),
    profile: weddingProfileSchema.nullable().optional(),
  })
  .superRefine(deadlineMustNotFollowEvent);
export type WeddingCreateInput = z.infer<typeof weddingCreateInputSchema>;
export type WeddingUpdateInput = z.infer<typeof weddingUpdateInputSchema>;
export const weddingSlugAvailabilitySchema = z.object({ slug: z.string(), available: z.boolean() });
export const weddingCoverResultSchema = z.object({
  coverImageUrl: z.string().nullable(),
  version: z.number().int().positive(),
});

export const weddingSummarySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  weddingDate: z.iso.date().nullable(),
  participantCount: z.number().int().nonnegative(),
  maxCapacity: z.number().int().nonnegative(),
  version: z.number().int().nonnegative(),
  coverImageUrl: z.string().nullable().optional(),
  slug: z.string(),
  isOwner: z.boolean().default(false),
  activePlanName: z.string().nullable().default(null),
  setupCompleted: z.boolean().optional(),
});
export const weddingListSchema = z.object({
  items: z.array(weddingSummarySchema),
  totalCount: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  totalPages: z.number().int().nonnegative(),
});
export type WeddingSummary = z.infer<typeof weddingSummarySchema>;

export function normalizeWeddingSlug(value: string) {
  return value.trim().toLowerCase();
}

export function isTemporaryWeddingSlug(value: string | null | undefined) {
  return Boolean(value && /^khong-gian-cuoi-[0-9a-f]{12}$/i.test(value.trim()));
}

export function slugFromWeddingName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export { localDateTimeToIso, isoToLocalDateTime } from "@/shared/lib/zoned-datetime";
