import type { WeddingGuestRow } from "../api/planning.api";
export * from "@/shared/lib/rsvp-lifecycle";

export function defaultPartyName(party: WeddingGuestRow, receptionId?: string) {
  const first = receptionId
    ? party.members.find((member) => Object.hasOwn(member.statusByReception, receptionId))
    : party.members[0];
  return "Nhóm " + (first?.fullName ?? party.members[0]?.fullName ?? party.recipientName);
}
