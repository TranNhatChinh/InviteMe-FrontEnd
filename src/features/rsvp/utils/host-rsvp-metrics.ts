import type { RsvpDashboard, RsvpListStatus } from "../api/host-rsvp.api";

export type RsvpBreakdown = {
  totalInvited: number;
  respondedCount: number;
  respondedPct: number;
  attendingPct: number;
  maybePct: number;
  declinedPct: number;
  notRespondedPct: number;
  filterCounts: Record<RsvpListStatus | "", number>;
};

export type CapacityTone = "unlimited" | "over" | "warning" | "healthy";

export function computeRsvpBreakdown(stats: RsvpDashboard): RsvpBreakdown {
  const { invited, attending, maybe, declined, notResponded } = stats.invitations;
  const totalInvited = Math.max(0, invited);
  const respondedCount = Math.max(0, totalInvited - Math.max(0, notResponded));
  const denom = Math.max(1, totalInvited);

  const attendingPct = totalInvited > 0 ? Math.min(100, Math.round((attending / denom) * 100)) : 0;
  const maybePct =
    totalInvited > 0 ? Math.min(100 - attendingPct, Math.round((maybe / denom) * 100)) : 0;
  const declinedPct =
    totalInvited > 0
      ? Math.min(100 - attendingPct - maybePct, Math.round((declined / denom) * 100))
      : 0;
  const notRespondedPct =
    totalInvited > 0 ? Math.max(0, 100 - attendingPct - maybePct - declinedPct) : 0;
  const respondedPct =
    totalInvited > 0 ? Math.min(100, Math.round((respondedCount / denom) * 100)) : 0;

  return {
    totalInvited,
    respondedCount,
    respondedPct,
    attendingPct,
    maybePct,
    declinedPct,
    notRespondedPct,
    filterCounts: {
      "": totalInvited,
      ATTENDING: attending,
      NOT_RESPONDED: notResponded,
      MAYBE: maybe,
      DECLINED: declined,
      NEEDS_ACTION: stats.needsAction.invitations,
    },
  };
}

export function formatCapacityTone(capacity: RsvpDashboard["capacity"]): CapacityTone {
  const remaining = capacity.allocationRemaining ?? capacity.remaining;
  if (capacity.max === null && remaining === null) return "unlimited";
  if (capacity.overCapacity || (remaining !== null && remaining <= 0)) return "over";
  if (capacity.maybeMayExceed || (capacity.max !== null && remaining !== null && remaining <= Math.max(5, Math.round(capacity.max * 0.1)))) {
    return "warning";
  }
  return "healthy";
}

export function rsvpGuestInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return (words[0] ?? "?").slice(0, 2).toUpperCase();
  const first = words[0]?.[0] ?? "";
  const last = words[words.length - 1]?.[0] ?? "";
  return `${first}${last}`.toUpperCase();
}
