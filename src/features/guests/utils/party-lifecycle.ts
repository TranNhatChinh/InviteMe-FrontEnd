import type { WeddingGuestRow } from "../api/planning.api";
export * from "@/shared/lib/rsvp-lifecycle";

export function defaultPartyName(party: WeddingGuestRow, receptionId?: string) {
  const members = receptionId
    ? party.members.filter((member) => Object.hasOwn(member.statusByReception, receptionId))
    : party.members;
  const list = members.length ? members : party.members;
  const names = list.map((member) => member.fullName.trim()).filter(Boolean);
  if (names.length === 0) return party.recipientName;
  if (names.length === 1) return names[0] ?? party.recipientName;
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names[0]}, ${names[1]} +${names.length - 2}`;
}

export function partyDisplayTitle(party: WeddingGuestRow, receptionId?: string) {
  return party.partyName?.trim() || defaultPartyName(party, receptionId);
}
