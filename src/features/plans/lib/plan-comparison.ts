import type { PlanLimits } from "../api/plans.api";

/** A cell of the public comparison: yes / no, or a translation key under pricing.comparison.values with its count. */
export type ComparisonCell = boolean | { key: string; count?: number };

const quota = (value: number | null, unit: string, unlimited = "unlimited", none = "none") =>
  value === null ? { key: unlimited } : value === 0 ? { key: none } : { key: unit, count: value };

/** 183 → 6 months, 730 → 2 years; anything uneven stays in days. */
export function durationCell(days: number | null): { key: string; count?: number } {
  if (days === null) return { key: "unlimited" };
  if (days > 0 && days % 365 === 0) return { key: "years", count: days / 365 };
  const months = Math.round(days / 30.5);
  if (months > 0 && Math.abs(months * 30.5 - days) <= 0.5) return { key: "months", count: months };
  return { key: "days", count: days };
}

type Row = { name: string; cell: (limits: PlanLimits) => ComparisonCell };

/** Read from the live plan, so what an admin changes is what visitors see. */
export const COMPARISON_ROWS: { category: string; items: Row[] }[] = [
  {
    category: "scale",
    items: [
      { name: "guestPlaces", cell: (l) => quota(l.guestPlaces, "guests") },
      {
        name: "receptions",
        cell: (l) => quota(l.receptions === undefined ? 1 : l.receptions, "receptions"),
      },
      { name: "photos", cell: (l) => quota(l.mediaImages, "photos") },
      { name: "retention", cell: (l) => durationCell(l.publicLinkDaysAfterWedding) },
      { name: "customSlug", cell: (l) => l.customSlug },
      { name: "removeBranding", cell: (l) => !l.brandingBadge },
    ],
  },
  {
    category: "invitations",
    items: [
      { name: "emailInvites", cell: (l) => quota(l.emailInvites, "sends") },
      { name: "smsInvites", cell: (l) => quota(l.smsInvites, "sms") },
      { name: "reminders", cell: (l) => quota(l.reminderRounds, "rounds") },
      { name: "aiThankYou", cell: (l) => quota(l.aiThankYouRuns, "runs") },
    ],
  },
  {
    category: "reception",
    items: [
      { name: "seating", cell: (l) => quota(l.seatingTables, "tables") },
      { name: "seatLookup", cell: (l) => l.publicSeatLookup },
      { name: "checkin", cell: (l) => l.checkin },
      { name: "coHosts", cell: (l) => quota(l.coHosts, "coHosts", "unlimited", "ownerOnly") },
      { name: "giftQr", cell: (l) => l.giftQr },
      { name: "giftExport", cell: (l) => l.giftExport },
    ],
  },
];
