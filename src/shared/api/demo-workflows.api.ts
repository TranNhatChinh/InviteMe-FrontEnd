import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

export const demoStatusSchema = z.enum([
  "NOT_STARTED",
  "QUEUED",
  "RUNNING",
  "COMPLETED",
  "COMPLETED_WITH_ERRORS",
  "FAILED",
]);
export type DemoStatus = z.infer<typeof demoStatusSchema>;

export const demoGiftGroups = [
  "FAMILY",
  "RELATIVES",
  "FRIENDS",
  "COLLEAGUES",
  "PARTNERS",
  "NEIGHBORS",
  "VIP",
  "OTHER",
] as const;
export type DemoGiftGroup = (typeof demoGiftGroups)[number];

export const demoRsvpInputSchema = z.object({
  delaySeconds: z.number().min(0).max(60),
});
export type DemoRsvpInput = z.infer<typeof demoRsvpInputSchema>;

export const demoRsvpProgressSchema = z.object({
  weddingId: z.string(),
  receptionId: z.string(),
  status: demoStatusSchema,
  total: z.number().int().nonnegative(),
  declinedTarget: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  errorCode: z.string().nullable(),
  elapsedMilliseconds: z.number().nonnegative().nullable().optional(),
  maybeTarget: z.number().int().nonnegative().optional(),
  rsvpSucceeded: z.number().int().nonnegative().optional(),
  skipped: z.number().int().nonnegative().optional(),
});
export type DemoRsvpProgress = z.infer<typeof demoRsvpProgressSchema>;

export const demoRsvpKey = (weddingId: string, receptionId: string) =>
  ["demo-rsvp", weddingId, receptionId] as const;

const demoRsvpPath = (weddingId: string, receptionId: string) =>
  `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/demo-rsvp`;

export function getDemoRsvp(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) {
  return api.request(demoRsvpPath(weddingId, receptionId), {
    signal,
    schema: demoRsvpProgressSchema,
  });
}

export function startDemoRsvp(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: DemoRsvpInput,
) {
  return api.request(demoRsvpPath(weddingId, receptionId), {
    method: "POST",
    body: demoRsvpInputSchema.parse(input),
    schema: demoRsvpProgressSchema,
  });
}

export function resetDemoRsvp(api: ApiClient, weddingId: string, receptionId: string) {
  return api.request(demoRsvpPath(weddingId, receptionId), {
    method: "DELETE",
    schema: demoRsvpProgressSchema,
  });
}

export const demoGiftsInputSchema = z.object({
  delaySeconds: z.number().min(0).max(60),
  giftRate: z.number().gt(0).max(1),
  defaultGiftAmount: z.number().int().min(10_000).max(100_000_000),
  giftAmounts: z.partialRecord(
    z.enum(demoGiftGroups),
    z.number().int().min(10_000).max(100_000_000),
  ),
});
export type DemoGiftsInput = z.infer<typeof demoGiftsInputSchema>;
export type DemoGiftInput = DemoGiftsInput;

export const demoGiftProgressSchema = z.object({
  weddingId: z.string(),
  receptionId: z.string(),
  status: demoStatusSchema,
  total: z.number().int().nonnegative(),
  giftTarget: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  giftSucceeded: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative().optional(),
  errorCode: z.string().nullable(),
  elapsedMilliseconds: z.number().nonnegative().nullable().optional(),
});
export type DemoGiftProgress = z.infer<typeof demoGiftProgressSchema>;

export const demoGiftsKey = (weddingId: string, receptionId: string) =>
  ["demo-gifts", weddingId, receptionId] as const;

const demoGiftsPath = (weddingId: string, receptionId: string) =>
  `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/demo-gifts`;

export function getDemoGifts(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) {
  return api.request(demoGiftsPath(weddingId, receptionId), {
    signal,
    schema: demoGiftProgressSchema,
  });
}

export function startDemoGifts(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: DemoGiftsInput,
) {
  return api.request(demoGiftsPath(weddingId, receptionId), {
    method: "POST",
    body: demoGiftsInputSchema.parse(input),
    schema: demoGiftProgressSchema,
  });
}

export function resetDemoGifts(api: ApiClient, weddingId: string, receptionId: string) {
  return api.request(demoGiftsPath(weddingId, receptionId), {
    method: "DELETE",
    schema: demoGiftProgressSchema,
  });
}

export const demoCheckInInputSchema = z.object({
  delaySeconds: z.number().min(0).max(60),
  arrivalRate: z.number().gt(0).max(1),
});
export type DemoCheckInInput = z.infer<typeof demoCheckInInputSchema>;

export const demoCheckInProgressSchema = z.object({
  weddingId: z.string(),
  receptionId: z.string(),
  status: demoStatusSchema,
  total: z.number().int().nonnegative(),
  checkedInPlaces: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative().optional(),
  errorCode: z.string().nullable(),
  elapsedMilliseconds: z.number().nonnegative().nullable().optional(),
});
export type DemoCheckInProgress = z.infer<typeof demoCheckInProgressSchema>;

export const demoCheckInKey = (weddingId: string, receptionId: string) =>
  ["demo-check-in", weddingId, receptionId] as const;

const demoCheckInPath = (weddingId: string, receptionId: string) =>
  `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/demo-check-in`;

export function getDemoCheckIn(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) {
  return api.request(demoCheckInPath(weddingId, receptionId), {
    signal,
    schema: demoCheckInProgressSchema,
  });
}

export function startDemoCheckIn(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: DemoCheckInInput,
) {
  return api.request(demoCheckInPath(weddingId, receptionId), {
    method: "POST",
    body: demoCheckInInputSchema.parse(input),
    schema: demoCheckInProgressSchema,
  });
}

export function resetDemoCheckIn(api: ApiClient, weddingId: string, receptionId: string) {
  return api.request(demoCheckInPath(weddingId, receptionId), {
    method: "DELETE",
    schema: demoCheckInProgressSchema,
  });
}

export const demoActiveReceptionSchema = z.object({
  id: z.string(),
  type: z.enum(["GROOM", "BRIDE", "JOINT", "UNCLASSIFIED"]),
  venueName: z.string().nullable().optional().default(null),
  startsAt: z.string().nullable().optional().default(null),
  timezone: z.string().nullable().optional().default(null),
  status: z.string(),
});
export type DemoActiveReception = z.infer<typeof demoActiveReceptionSchema>;

export const demoActiveReceptionsKey = (weddingId: string) =>
  ["demo-active-receptions", weddingId] as const;

const demoReceptionsResponseSchema = z.union([
  z.array(demoActiveReceptionSchema),
  z.object({ items: z.array(demoActiveReceptionSchema) }),
]);

export async function listDemoActiveReceptions(
  api: ApiClient,
  weddingId: string,
  signal?: AbortSignal,
): Promise<DemoActiveReception[]> {
  const response = await api.request(`/weddings/${encodeURIComponent(weddingId)}/receptions`, {
    signal,
    schema: demoReceptionsResponseSchema,
  });
  const items = Array.isArray(response) ? response : response.items;
  return items.filter((item) => item.status === "ACTIVE");
}

export const DEMO_GIFT_MARKERS = ["[DEMO_GIFT_V1]", "[DEMO_RSVP_V1]"] as const;

export function isDemoGiftMessage(message: string | null | undefined): boolean {
  if (typeof message !== "string") return false;
  const trimmed = message.trim();
  return (DEMO_GIFT_MARKERS as readonly string[]).includes(trimmed);
}
