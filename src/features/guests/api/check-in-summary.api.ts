import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

export const checkInSummarySchema = z.object({
  confirmedGuestCount: z.number(),
  checkedIn: z.number(),
  confirmedGuestsCheckedIn: z.number(),
  checkedInConfirmed: z.number(),
  checkedInWithoutRsvp: z.number(),
  checkedInExceptions: z.number(),
  checkedInWalkIns: z.number(),
  checkedInCounterVerified: z.number(),
  checkedInInvitedCompanions: z.number(),
  checkedInUnassigned: z.number(),
  bySide: z.array(
    z.object({
      side: z.string(),
      confirmedGuestCount: z.number(),
      confirmedGuestsCheckedIn: z.number(),
      checkedIn: z.number(),
    }),
  ),
});

export type CheckInSummary = z.infer<typeof checkInSummarySchema>;

const checkInBase = (weddingId: string, receptionId?: string) =>
  receptionId
    ? `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/guest-planning/check-ins`
    : `/weddings/${encodeURIComponent(weddingId)}/guest-planning/check-ins`;

export function getCheckInSummary(
  api: ApiClient,
  weddingId: string,
  signal?: AbortSignal,
  receptionId?: string,
) {
  return api.request(`${checkInBase(weddingId, receptionId)}/summary`, {
    signal,
    schema: checkInSummarySchema,
  });
}

export function exportCheckInsExcel(api: ApiClient, weddingId: string, receptionId?: string) {
  return api.download(`${checkInBase(weddingId, receptionId)}/export.xlsx`);
}
