import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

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
export const demoRsvpInputSchema = z.object({
  delaySeconds: z.number().min(0).max(60),
  recordGifts: z.boolean(),
  defaultGiftAmount: z.number().int().min(10_000).max(100_000_000),
  giftRate: z.number().min(0).max(1).optional(),
  giftAmounts: z.partialRecord(
    z.enum(demoGiftGroups),
    z.number().int().min(10_000).max(100_000_000),
  ),
});
export type DemoRsvpInput = z.infer<typeof demoRsvpInputSchema>;
export const demoRsvpProgressSchema = z.object({
  weddingId: z.string(),
  receptionId: z.string(),
  status: z.enum([
    "NOT_STARTED",
    "QUEUED",
    "RUNNING",
    "COMPLETED",
    "COMPLETED_WITH_ERRORS",
    "FAILED",
  ]),
  total: z.number().int().nonnegative(),
  declinedTarget: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  errorCode: z.string().nullable(),
  elapsedMilliseconds: z.number().nonnegative().nullable().optional(),
  maybeTarget: z.number().int().nonnegative().optional(),
  rsvpSucceeded: z.number().int().nonnegative().optional(),
  giftTarget: z.number().int().nonnegative().optional(),
  giftSucceeded: z.number().int().nonnegative().optional(),
  partialFailures: z.number().int().nonnegative().optional(),
  skipped: z.number().int().nonnegative().optional(),
});
export type DemoRsvpProgress = z.infer<typeof demoRsvpProgressSchema>;
export const demoRsvpKey = (weddingId: string, receptionId: string) =>
  ["demo-rsvp", weddingId, receptionId] as const;
const path = (weddingId: string, receptionId: string) =>
  `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/demo-rsvp`;

export function getDemoRsvp(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  signal?: AbortSignal,
) {
  return api.request(path(weddingId, receptionId), { signal, schema: demoRsvpProgressSchema });
}
export function startDemoRsvp(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: DemoRsvpInput,
) {
  return api.request(path(weddingId, receptionId), {
    method: "POST",
    body: demoRsvpInputSchema.parse(input),
    schema: demoRsvpProgressSchema,
  });
}
export function resetDemoRsvp(api: ApiClient, weddingId: string, receptionId: string) {
  return api.request(path(weddingId, receptionId), {
    method: "DELETE",
    schema: demoRsvpProgressSchema,
  });
}
