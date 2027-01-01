import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

// Kinds written by the backend (NotificationTypes). Unknown kinds are still listed with a generic text.
export const notificationTypes = [
  "RSVP_SUBMITTED",
  "RSVP_UPDATED",
  "RSVP_OVER_LIMIT",
  "RSVP_CHANGE_REQUESTED",
  "GIFT_CLAIMED",
  "GIFT_DESK_PENDING",
  "GIFT_ITEM_DECLARED",
  "GIFT_RECEIVED",
  "GIFT_UNMATCHED",
  "ARRIVAL_PENDING_REVIEW",
] as const;

export const notificationCategories = ["ALL", "ACTION_REQUIRED", "UPDATES"] as const;
export type NotificationCategory = (typeof notificationCategories)[number];

export const unreadCountsSchema = z.object({
  count: z.number().int().nonnegative(),
  actionRequired: z.number().int().nonnegative().optional(),
  updates: z.number().int().nonnegative().optional(),
});

// Data of RSVP kinds: guestId, guestName, decision, people, maxAllowedGuests. Gift kinds: giftId, giverName, method, amount.
export const notificationSchema = z.object({
  id: z.string(),
  weddingId: z.string(),
  weddingTitle: z.string(),
  type: z.string(),
  data: z.record(z.string(), z.unknown()).catch({}),
  createdAt: z.string(),
  readAt: z.string().nullable(),
  category: z.enum(["ACTION_REQUIRED", "UPDATES"]).optional(),
  receptionId: z.string().nullable().optional(),
  receptionName: z.string().nullable().optional(),
  businessStatus: z.string().nullable().optional(),
  canAct: z.boolean().optional(),
});
export const notificationPageSchema = z.object({
  items: z.array(notificationSchema),
  unreadCount: z.number().int().nonnegative(),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalCount: z.number().int().nonnegative(),
  unreadByCategory: unreadCountsSchema.nullable().optional(),
});
const readResultSchema = z.object({
  updated: z.number().int().nonnegative(),
  unreadCount: z.number().int().nonnegative(),
});

export type AppNotification = z.infer<typeof notificationSchema>;
export type NotificationPage = z.infer<typeof notificationPageSchema>;
export type NotificationUnreadCounts = z.infer<typeof unreadCountsSchema>;

export const notificationKeys = {
  all: ["notifications"] as const,
  list: (
    category: NotificationCategory,
    unreadOnly: boolean,
    page: number,
    pageSize: number,
  ) => ["notifications", "list", category, unreadOnly, page, pageSize] as const,
  unread: () => ["notifications", "unread"] as const,
};

export interface ListNotificationsParams {
  category?: NotificationCategory;
  unreadOnly?: boolean;
  page?: number;
  pageSize?: number;
}

export function listNotifications(
  api: ApiClient,
  params: ListNotificationsParams | number = {},
  signal?: AbortSignal,
) {
  const normalized = typeof params === "number" ? { pageSize: params } : params;
  const page = normalized.page ?? 1;
  const pageSize = normalized.pageSize ?? 20;
  const category = normalized.category ?? "ALL";
  const unreadOnly = normalized.unreadOnly ?? false;
  const search = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    category,
    unreadOnly: String(unreadOnly),
  });
  return api.request(`/notifications?${search.toString()}`, {
    signal,
    schema: notificationPageSchema,
  });
}

export function countUnreadNotifications(api: ApiClient, signal?: AbortSignal) {
  return api.request("/notifications/unread-count", {
    signal,
    schema: unreadCountsSchema,
  });
}

export function markNotificationRead(api: ApiClient, id: string) {
  return api.request(`/notifications/${encodeURIComponent(id)}/read`, {
    method: "POST",
    schema: readResultSchema,
  });
}

export function markAllNotificationsRead(api: ApiClient) {
  return api.request("/notifications/read-all", { method: "POST", schema: readResultSchema });
}
