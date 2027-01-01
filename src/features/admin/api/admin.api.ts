import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
const colors = z.object({
  primary: z.string(),
  background: z.string(),
  accent: z.string(),
  text: z.string(),
});
const templateDefaultContentSchema = z
  .object({
    title: z.string().max(150).optional(),
    intro: z.string().max(1000).optional(),
    eyebrow: z.string().max(120).optional(),
    subtitle: z.string().max(500).optional(),
    submitLabel: z.string().max(60).optional(),
    ctaLabel: z.string().max(60).optional(),
    overlayStrength: z.enum(["none", "soft", "strong"]).optional(),
    showSeconds: z.boolean().optional(),
    completedMessage: z.string().max(200).optional(),
    defaultEventTarget: z.enum(["joint-first", "next-upcoming", "couple-chooses"]).optional(),
    displayLimit: z
      .union([z.literal(0), z.literal(3), z.literal(6), z.literal(9), z.literal(12)])
      .optional(),
    allowLikes: z.boolean().optional(),
    allowComments: z.boolean().optional(),
  })
  .strict();
const guestExperienceDefaultsSchema = z
  .object({
    tools: z
      .array(z.enum(["rsvp", "calendar", "gift", "wishes", "share"]))
      .max(4)
      .refine((items) => new Set(items).size === items.length)
      .nullish(),
    decoration: z.enum(["none", "petals", "sparkles", "hearts", "fireflies"]).nullish(),
    intensity: z.enum(["light", "medium", "vivid"]).nullish(),
  })
  .strict();
const templateSectionSchema = z
  .object({
    type: z.string(),
    variant: z.string(),
    style: z
      .object({
        // StorySectionStyle's backend fields are nullable. Treat null as "use the default"
        // so existing database snapshots still load in the Admin editor.
        background: z
          .enum(["default", "soft", "accent"])
          .nullish()
          .transform((value) => value ?? undefined),
        spacing: z
          .enum(["compact", "normal", "spacious"])
          .nullish()
          .transform((value) => value ?? undefined),
        animation: z
          .enum(["none", "fade", "rise", "stagger", "zoom"])
          .nullish()
          .transform((value) => value ?? undefined),
      })
      .strict()
      .nullable()
      .optional(),
    defaultContent: templateDefaultContentSchema.nullable().optional(),
  })
  .strict()
  .superRefine((section, context) => {
    const defaults = section.defaultContent;
    if (!defaults) return;
    const allowed =
      section.type === "hero"
        ? new Set(["title", "eyebrow", "subtitle", "ctaLabel", "overlayStrength"])
        : section.type === "rsvp"
          ? new Set(["title", "intro", "submitLabel"])
          : section.type === "countdown"
            ? new Set(["title", "intro", "showSeconds", "completedMessage", "defaultEventTarget"])
            : section.type === "wishes"
              ? new Set(["title", "intro", "displayLimit", "allowLikes", "allowComments"])
              : new Set(["title", "intro"]);
    for (const key of Object.keys(defaults)) {
      if (!allowed.has(key))
        context.addIssue({
          code: "custom",
          path: ["defaultContent", key],
          message: `Default content field ${key} is not supported for ${section.type}.`,
        });
    }
    if (defaults.intro && defaults.intro.length > (section.type === "couple" ? 1000 : 500)) {
      context.addIssue({
        code: "custom",
        path: ["defaultContent", "intro"],
        message: "Default introduction is too long for this section.",
      });
    }
  });
export const storyTemplateConfigSchema = z
  .object({
    key: z.string(),
    name: z.string(),
    sections: z.array(templateSectionSchema),
    theme: z.object({ colors, fontHeading: z.string(), fontBody: z.string() }),
    palettes: z.array(z.object({ id: z.string(), label: z.string(), colors })),
    allowedFonts: z.array(z.string()),
    assets: z.record(z.string(), z.string()).nullable().optional(),
    accessTier: z.enum(["UNCLASSIFIED", "FREE", "PREMIUM"]).default("UNCLASSIFIED"),
    guestExperienceDefaults: guestExperienceDefaultsSchema.nullish(),
    // Keep reads compatible with the V4 builder's string categories and older catalog values.
    category: z.string().max(80).nullable().optional(),
    previewImageUrl: z
      .string()
      .max(2048)
      .startsWith("/images/story-templates/")
      .nullable()
      .optional(),
  })
  .strict();

export const adminStoryTemplateSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  version: z.number(),
  publishedVersion: z.number(),
  draft: storyTemplateConfigSchema,
  published: storyTemplateConfigSchema.nullable(),
  isArchived: z.boolean(),
  updatedAt: z.string(),
  publishedAt: z.string().nullable(),
  weddingUsageCount: z.number().int().nonnegative().default(0),
});
export type AdminStoryTemplate = z.infer<typeof adminStoryTemplateSchema>;
export type StoryTemplateConfig = z.infer<typeof storyTemplateConfigSchema>;

export const storyTemplateAdminApi = {
  list: (api: ApiClient) =>
    api.request("/admin/story-templates", { schema: z.array(adminStoryTemplateSchema) }),
  create: (api: ApiClient, key: string, draft: StoryTemplateConfig) =>
    api.request("/admin/story-templates", {
      method: "POST",
      body: { key, draft: storyTemplateConfigSchema.parse(draft) },
      schema: adminStoryTemplateSchema,
    }),
  save: (api: ApiClient, id: string, expectedVersion: number, draft: StoryTemplateConfig) =>
    api.request(`/admin/story-templates/${encodeURIComponent(id)}/draft`, {
      method: "PUT",
      body: { expectedVersion, draft: storyTemplateConfigSchema.parse(draft) },
      schema: adminStoryTemplateSchema,
    }),
  publish: (api: ApiClient, id: string, expectedVersion: number) =>
    api.request(`/admin/story-templates/${encodeURIComponent(id)}/publish`, {
      method: "POST",
      body: { expectedVersion },
      schema: adminStoryTemplateSchema,
    }),
  archive: (api: ApiClient, id: string, expectedVersion: number, shouldArchive: boolean) =>
    api.request(
      `/admin/story-templates/${encodeURIComponent(id)}/${shouldArchive ? "archive" : "unarchive"}`,
      {
        method: "POST",
        body: { expectedVersion },
        schema: adminStoryTemplateSchema,
      },
    ),
  delete: (api: ApiClient, id: string, expectedVersion: number) =>
    api.request(
      `/admin/story-templates/${encodeURIComponent(id)}?expectedVersion=${expectedVersion}`,
      {
        method: "DELETE",
        schema: z.undefined(),
      },
    ),
};

export const storyTemplateMetaApi = {
  variants: (api: ApiClient) =>
    api.request("/story-template-meta/variants", {
      schema: z.record(z.string(), z.array(z.string())),
    }),
  fonts: (api: ApiClient) =>
    api.request("/story-template-meta/fonts", { schema: z.array(z.string()) }),
};

const pageSchema = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    page: z.number(),
    pageSize: z.number(),
    totalCount: z.number(),
    totalPages: z.number(),
  });

export const adminDashboardSchema = z.object({
  totalAccounts: z.number(),
  activeAccounts: z.number(),
  suspendedAccounts: z.number(),
  totalWeddings: z.number(),
  draftWeddings: z.number(),
  publishedWeddings: z.number(),
  closedWeddings: z.number(),
  activeGuests: z.number(),
  invitationsSent: z.number(),
});
export type AdminDashboard = z.infer<typeof adminDashboardSchema>;

export const adminDashboardAnalyticsSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  bucket: z.enum(["day", "week"]),
  accountGrowth: z.array(z.object({ bucket: z.iso.date(), count: z.number() })),
  weddingGrowth: z.array(z.object({ bucket: z.iso.date(), count: z.number() })),
  invitationDelivery: z.array(
    z.object({
      bucket: z.iso.date(),
      channel: z.string(),
      status: z.string(),
      count: z.number(),
    }),
  ),
  rsvpStatus: z.array(z.object({ status: z.string(), count: z.number() })),
  nonArchivedWeddings: z.number(),
  publishedWebsites: z.number(),
  failedInvitations: z.number(),
  delayedInvitations: z.number(),
});
export type AdminDashboardAnalytics = z.infer<typeof adminDashboardAnalyticsSchema>;

export const adminUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string(),
  role: z.enum(["ADMIN", "USER"]),
  status: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type AdminUser = z.infer<typeof adminUserSchema>;
export const adminUsersSchema = pageSchema(adminUserSchema);
export const adminWeddingSchema = z.object({
  id: z.string(),
  ownerUserId: z.string(),
  ownerEmail: z.string(),
  title: z.string(),
  slug: z.string(),
  status: z.string(),
  capacity: z.number().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export const adminWeddingsSchema = pageSchema(adminWeddingSchema);
export const adminUserDetailSchema = z.object({
  account: adminUserSchema,
  weddingCount: z.number(),
  recentWeddings: z.array(adminWeddingSchema),
});
export type AdminUserDetail = z.infer<typeof adminUserDetailSchema>;
export const adminWeddingDetailSchema = z.object({
  wedding: adminWeddingSchema,
  plan: z.object({
    weddingId: z.string(),
    planCode: z.string(),
    planName: z.string(),
    legacy: z.boolean(),
    usage: z.object({
      guestPlaces: z.number(),
      mediaImages: z.number(),
      emailInvites: z.number(),
      smsInvites: z.number(),
      reminderRounds: z.number(),
      coHosts: z.number(),
      seatingTables: z.number(),
      aiThankYouRuns: z.number(),
    }),
    publicLinkUntil: z.iso.datetime({ offset: true }).nullable(),
  }),
  websiteStatus: z.string(),
  activeGuests: z.number(),
  emailInvitationsSent: z.number(),
  smsInvitationsSent: z.number(),
  failedInvitationJobs: z.number(),
  pendingInvitationJobs: z.number(),
  announcement: z
    .object({
      status: z.string(),
      templateKey: z.string(),
      publishedAt: z.iso.datetime({ offset: true }).nullable().optional(),
      updatedAt: z.iso.datetime({ offset: true }).nullable().optional(),
      version: z.number().int(),
      adminLocked: z.boolean().optional().default(false),
      adminLockReason: z.string().nullable().optional(),
      adminLockedAt: z.iso.datetime({ offset: true }).nullable().optional(),
    })
    .nullable()
    .optional(),
});
export type AdminWeddingDetail = z.infer<typeof adminWeddingDetailSchema>;

export const adminTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  theme: z.string().nullable(),
  previewUrl: z.string().nullable(),
  configurationJson: z.string().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE", "DRAFT"]),
  publishedVersion: z.number().int().nonnegative(),
  hasUnpublishedChanges: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type AdminTemplate = z.infer<typeof adminTemplateSchema>;
export const adminTemplatesSchema = pageSchema(adminTemplateSchema);

export const adminPermissionSchema = z.object({
  code: z.string(),
  name: z.string(),
  scope: z.string(),
  description: z.string().nullable(),
  assignable: z.boolean(),
});
export const adminRoleSchema = z.object({
  code: z.string(),
  name: z.string(),
  description: z.string(),
  scope: z.string(),
  permissions: z.array(z.string()),
  assignablePermissions: z.array(z.string()),
});
export const adminAccessControlSchema = z.object({
  roles: z.array(adminRoleSchema),
  permissions: z.array(adminPermissionSchema),
  model: z.string(),
});
export type AdminAccessControl = z.infer<typeof adminAccessControlSchema>;

export const adminAuditLogSchema = z.object({
  id: z.string(),
  weddingId: z.string().nullable(),
  weddingTitle: z.string().nullable(),
  actorType: z.string(),
  actorUserId: z.string().nullable(),
  actorEmail: z.string().nullable(),
  actorName: z.string().nullable(),
  legacyActorGuestId: z.string().nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  metadata: z.unknown().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export const adminAuditLogsSchema = pageSchema(adminAuditLogSchema);

export const planLimitsSchema = z.object({
  receptions: z.number().nullable().optional(),
  guestPlaces: z.number().nullable().optional(),
  mediaImages: z.number().nullable().optional(),
  emailInvites: z.number().nullable().optional(),
  smsInvites: z.number().nullable().optional(),
  reminderRounds: z.number().nullable().optional(),
  coHosts: z.number().nullable().optional(),
  seatingTables: z.number().nullable().optional(),
  checkin: z.boolean().optional(),
  giftQr: z.boolean().optional(),
  giftExport: z.boolean().optional(),
  aiThankYouRuns: z.number().nullable().optional(),
  premiumTemplates: z.boolean().optional(),
  brandingBadge: z.boolean().optional(),
  customSlug: z.boolean().optional(),
  publicLinkDaysAfterWedding: z.number().nullable().optional(),
  publicSeatLookup: z.boolean().optional(),
  retentionDaysAfterWedding: z.number().nullable().optional(),
});
export type PlanLimits = z.infer<typeof planLimitsSchema>;

export const adminPlanSchema = z.object({
  code: z.string(),
  name: z.string(),
  price: z.number(),
  currency: z.string(),
  status: z.string(),
  limits: planLimitsSchema,
  activeWeddings: z.number(),
});
export type AdminPlan = z.infer<typeof adminPlanSchema>;

const publicPlanForGrantSchema = z.object({
  code: z.string(),
  name: z.string(),
  price: z.number(),
  currency: z.string(),
  limits: planLimitsSchema,
});

export const adminPlanOrderSchema = z.object({
  id: z.string(),
  weddingId: z.string().nullable().optional(),
  weddingTitle: z.string().nullable().optional(),
  ownerEmail: z.string().nullable().optional(),
  planCode: z.string(),
  code: z.string(),
  amount: z.number(),
  paidAmount: z.number(),
  status: z.string(),
  note: z.string().nullable().optional(),
  createdAt: z.string(),
  expiresAt: z.string(),
  paidAt: z.string().nullable().optional(),
  cancelledAt: z.string().nullable().optional(),
});
export type AdminPlanOrder = z.infer<typeof adminPlanOrderSchema>;
export const adminPlanOrdersPageSchema = pageSchema(adminPlanOrderSchema);

export const adminPlanPaymentSchema = z.object({
  id: z.string(),
  providerTransactionId: z.number(),
  orderId: z.string().nullable().optional(),
  code: z.string().nullable().optional(),
  amount: z.number(),
  accountNumber: z.string(),
  content: z.string(),
  referenceCode: z.string().nullable().optional(),
  status: z.string(),
  reason: z.string().nullable().optional(),
  transactionAt: z.string(),
  receivedAt: z.string(),
});
export type AdminPlanPayment = z.infer<typeof adminPlanPaymentSchema>;
export const adminPlanPaymentsPageSchema = pageSchema(adminPlanPaymentSchema);

export const planRevenueRowSchema = z.object({
  key: z.string(),
  amount: z.number(),
  orders: z.number(),
});
export const planRevenueSchema = z.object({
  from: z.string().nullable().optional(),
  to: z.string().nullable().optional(),
  total: z.number(),
  paidOrders: z.number(),
  byPlan: z.array(planRevenueRowSchema),
  byMonth: z.array(planRevenueRowSchema),
  paymentsToReview: z.number(),
});
export type PlanRevenue = z.infer<typeof planRevenueSchema>;

function queryString(values: Record<string, string | number | boolean | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== "") params.set(key, String(value));
  return params.toString();
}

export const adminApi = {
  myPermissions: (api: ApiClient, signal?: AbortSignal) =>
    api.request("/admin/me/permissions", { signal, schema: z.array(z.string()) }),
  dashboard: (api: ApiClient, signal?: AbortSignal) =>
    api.request("/admin/dashboard", { signal, schema: adminDashboardSchema }),
  dashboardAnalytics: (
    api: ApiClient,
    input: { from: string; to: string; bucket: "day" | "week" },
    signal?: AbortSignal,
  ) =>
    api.request(`/admin/dashboard/analytics?${queryString(input)}`, {
      signal,
      schema: adminDashboardAnalyticsSchema,
    }),
  users: (
    api: ApiClient,
    input: { page: number; pageSize?: number; search?: string; status?: string; role?: string },
    signal?: AbortSignal,
  ) => api.request(`/admin/users?${queryString(input)}`, { signal, schema: adminUsersSchema }),
  userDetail: (api: ApiClient, userId: string, signal?: AbortSignal) =>
    api.request(`/admin/users/${encodeURIComponent(userId)}`, {
      signal,
      schema: adminUserDetailSchema,
    }),
  setUserStatus: (api: ApiClient, userId: string, status: "ACTIVE" | "SUSPENDED") =>
    api.request(`/admin/users/${encodeURIComponent(userId)}/status`, {
      method: "PUT",
      body: { status },
      schema: adminUserSchema,
    }),
  setUserRole: (api: ApiClient, userId: string, role: "ADMIN" | "USER") =>
    api.request(`/admin/users/${encodeURIComponent(userId)}/role`, {
      method: "PUT",
      body: { role },
      schema: adminUserSchema,
    }),
  weddings: (
    api: ApiClient,
    input: { page: number; pageSize?: number; search?: string; status?: string },
    signal?: AbortSignal,
  ) =>
    api.request(`/admin/weddings?${queryString(input)}`, { signal, schema: adminWeddingsSchema }),
  weddingDetail: (api: ApiClient, weddingId: string, signal?: AbortSignal) =>
    api.request(`/admin/weddings/${encodeURIComponent(weddingId)}`, {
      signal,
      schema: adminWeddingDetailSchema,
    }),
  templates: (
    api: ApiClient,
    input: {
      page: number;
      pageSize?: number;
      search?: string;
      status?: string;
      hasUnpublishedChanges?: boolean;
    },
    signal?: AbortSignal,
  ) =>
    api.request(`/admin/templates?${queryString(input)}`, { signal, schema: adminTemplatesSchema }),
  template: (api: ApiClient, id: string, signal?: AbortSignal) =>
    api.request(`/admin/templates/${encodeURIComponent(id)}`, {
      signal,
      schema: adminTemplateSchema,
    }),
  publishTemplate: (api: ApiClient, id: string) =>
    api.request(`/admin/templates/${encodeURIComponent(id)}/publish`, {
      method: "POST",
      schema: adminTemplateSchema,
    }),
  uploadTemplateAsset: (api: ApiClient, id: string, file: File) => {
    const body = new FormData();
    body.set("file", file);
    return api.request(`/admin/templates/${encodeURIComponent(id)}/assets`, {
      method: "POST",
      body,
      schema: z.object({ src: z.string(), name: z.string() }),
    });
  },
  createTemplate: (
    api: ApiClient,
    input: {
      name: string;
      slug: string;
      theme?: string | null;
      previewUrl?: string | null;
      configurationJson?: string | null;
      status: string;
    },
  ) =>
    api.request("/admin/templates", { method: "POST", body: input, schema: adminTemplateSchema }),
  updateTemplate: (
    api: ApiClient,
    id: string,
    input: {
      name: string;
      slug: string;
      theme?: string | null;
      previewUrl?: string | null;
      configurationJson?: string | null;
      status: string;
    },
  ) =>
    api.request(`/admin/templates/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: input,
      schema: adminTemplateSchema,
    }),
  setTemplateStatus: (api: ApiClient, id: string, status: string) =>
    api.request(`/admin/templates/${encodeURIComponent(id)}/status`, {
      method: "PUT",
      body: { status },
      schema: adminTemplateSchema,
    }),
  accessControl: (api: ApiClient, signal?: AbortSignal) =>
    api.request("/admin/access-control", { signal, schema: adminAccessControlSchema }),
  updateRolePermissions: (api: ApiClient, role: string, permissions: string[]) =>
    api.request(`/admin/roles/${encodeURIComponent(role)}/permissions`, {
      method: "PUT",
      body: { permissions },
      schema: adminAccessControlSchema,
    }),
  auditLogs: (
    api: ApiClient,
    input: {
      page: number;
      pageSize?: number;
      action?: string;
      entityType?: string;
      entityId?: string;
      from?: string;
      to?: string;
    },
    signal?: AbortSignal,
  ) =>
    api.request(`/admin/audit-logs?${queryString(input)}`, {
      signal,
      schema: adminAuditLogsSchema,
    }),
  plans: (api: ApiClient, signal?: AbortSignal) =>
    api.request("/admin/plans", { signal, schema: z.array(adminPlanSchema) }),
  publicPlansForGrant: (api: ApiClient, signal?: AbortSignal) =>
    api.request("/plans", { auth: "none", signal, schema: z.array(publicPlanForGrantSchema) }),
  updatePlan: (
    api: ApiClient,
    code: string,
    input: { name: string; price: number; status: string; limits: PlanLimits },
  ) =>
    api.request(`/admin/plans/${encodeURIComponent(code)}`, {
      method: "PUT",
      body: input,
      schema: adminPlanSchema,
    }),
  planOrders: (
    api: ApiClient,
    input: { page: number; pageSize?: number; status?: string; search?: string },
    signal?: AbortSignal,
  ) =>
    api.request(`/admin/plan-orders?${queryString(input)}`, {
      signal,
      schema: adminPlanOrdersPageSchema,
    }),
  approvePlanOrder: (api: ApiClient, orderId: string, note?: string) =>
    api.request(`/admin/plan-orders/${encodeURIComponent(orderId)}/approve`, {
      method: "POST",
      body: { note },
      schema: adminPlanOrderSchema,
    }),
  cancelPlanOrder: (api: ApiClient, orderId: string, note?: string) =>
    api.request(`/admin/plan-orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      body: { note },
      schema: adminPlanOrderSchema,
    }),
  planPayments: (
    api: ApiClient,
    input: { page: number; pageSize?: number; status?: string },
    signal?: AbortSignal,
  ) =>
    api.request(`/admin/plan-payments?${queryString(input)}`, {
      signal,
      schema: adminPlanPaymentsPageSchema,
    }),
  grantWeddingPlan: (
    api: ApiClient,
    weddingId: string,
    input: { planCode: string; note?: string },
  ) =>
    api.request(`/admin/weddings/${encodeURIComponent(weddingId)}/plan`, {
      method: "PUT",
      body: input,
      schema: z.object({
        weddingId: z.string(),
        planCode: z.string(),
        planName: z.string(),
        legacy: z.boolean(),
        limits: planLimitsSchema,
      }),
    }),
  planRevenue: (api: ApiClient, input?: { from?: string; to?: string }, signal?: AbortSignal) =>
    api.request(`/admin/plan-revenue?${queryString(input ?? {})}`, {
      signal,
      schema: planRevenueSchema,
    }),
  forceUnpublishAnnouncement: (api: ApiClient, weddingId: string, reason: string) =>
    api.request(`/admin/weddings/${encodeURIComponent(weddingId)}/announcement/unpublish`, {
      method: "POST",
      body: { reason },
      schema: z.object({
        weddingId: z.string(),
        status: z.string(),
        version: z.number().int(),
        adminLocked: z.boolean().optional(),
      }),
    }),
  unlockAnnouncement: (api: ApiClient, weddingId: string) =>
    api.request(`/admin/weddings/${encodeURIComponent(weddingId)}/announcement/unlock`, {
      method: "POST",
      schema: z.object({
        weddingId: z.string(),
        status: z.string(),
        version: z.number().int(),
        adminLocked: z.boolean().optional(),
      }),
    }),
};

export const adminAnnouncementTemplateConfigSchema = z.object({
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
  ornamentStyle: z.enum(["palace", "botanical", "sage", "starlight", "editorial", "cinematic"]),
  defaultFontPreset: z.enum(["script", "classic", "modern"]),
  defaultPhotoFrame: z.enum(["arch", "rounded", "polaroid", "cinematic"]),
  isDark: z.boolean(),
});

export type AdminAnnouncementTemplateConfig = z.infer<typeof adminAnnouncementTemplateConfigSchema>;

export const adminAnnouncementTemplateSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  tagline: z.string(),
  badge: z.string(),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  sortOrder: z.number().int(),
  config: adminAnnouncementTemplateConfigSchema,
  version: z.number().int(),
  usageCount: z.number().int().nonnegative(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type AdminAnnouncementTemplate = z.infer<typeof adminAnnouncementTemplateSchema>;

export const announcementTemplateAdminApi = {
  list: (api: ApiClient, signal?: AbortSignal) =>
    api.request("/admin/announcement-templates", {
      signal,
      schema: z.array(adminAnnouncementTemplateSchema),
    }),
  create: (
    api: ApiClient,
    input: {
      key: string;
      name: string;
      tagline: string;
      badge: string;
      sortOrder: number;
      config: AdminAnnouncementTemplateConfig;
    },
  ) =>
    api.request("/admin/announcement-templates", {
      method: "POST",
      body: input,
      schema: adminAnnouncementTemplateSchema,
    }),
  update: (
    api: ApiClient,
    id: string,
    input: {
      name: string;
      tagline: string;
      badge: string;
      sortOrder: number;
      config: AdminAnnouncementTemplateConfig;
      expectedVersion: number;
    },
  ) =>
    api.request(`/admin/announcement-templates/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: input,
      schema: adminAnnouncementTemplateSchema,
    }),
  publish: (api: ApiClient, id: string, expectedVersion: number) =>
    api.request(`/admin/announcement-templates/${encodeURIComponent(id)}/publish`, {
      method: "POST",
      body: { expectedVersion },
      schema: adminAnnouncementTemplateSchema,
    }),
  archive: (api: ApiClient, id: string, expectedVersion: number) =>
    api.request(`/admin/announcement-templates/${encodeURIComponent(id)}/archive`, {
      method: "POST",
      body: { expectedVersion },
      schema: adminAnnouncementTemplateSchema,
    }),
  unarchive: (api: ApiClient, id: string, expectedVersion: number) =>
    api.request(`/admin/announcement-templates/${encodeURIComponent(id)}/unarchive`, {
      method: "POST",
      body: { expectedVersion },
      schema: adminAnnouncementTemplateSchema,
    }),
  remove: (api: ApiClient, id: string, expectedVersion: number) =>
    api.request(
      `/admin/announcement-templates/${encodeURIComponent(id)}?expectedVersion=${expectedVersion}`,
      { method: "DELETE", schema: z.undefined() },
    ),
};
