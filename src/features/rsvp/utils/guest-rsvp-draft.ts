import type { Rsvp, RsvpDecision, GuestRsvpInput } from "../api/rsvp.api";
import { RSVP_MAX_PARTY_SIZE } from "../api/rsvp.api";

export type DraftPerson = {
  participantId: string | null;
  fullName: string;
  decision: RsvpDecision;
  memberIdentityId?: string | null;
};

export function responsePeople(rsvp: Rsvp): DraftPerson[] {
  if (rsvp.response?.attendees?.length)
    return rsvp.response.attendees.map((p) => ({
      ...p,
      fullName: p.fullName ?? "",
      memberIdentityId:
        p.memberIdentityId ??
        rsvp.participants?.find((person) => person.id === p.participantId)?.memberIdentityId ??
        null,
    }));
  const source = rsvp.response;
  const count = Math.min(
    RSVP_MAX_PARTY_SIZE,
    Math.max(1, source?.partySize ?? (rsvp.partySize || rsvp.maxPeople)),
  );
  return Array.from({ length: count }, (_, index) => {
    const named = source?.people?.[index];
    const person = named?.participantId
      ? rsvp.participants?.find((p) => p.id === named.participantId)
      : rsvp.participants?.[index];
    const rawName = named?.fullName ?? person?.fullName ?? (index === 0 ? rsvp.recipientName : "");
    return {
      participantId: named?.participantId ?? person?.id ?? null,
      memberIdentityId: person?.memberIdentityId ?? null,
      fullName:
        rawName.startsWith("KhÃ¡ch Ä‘i kÃ¨m ") || rawName.startsWith("Khách đi kèm ")
          ? ""
          : rawName,
      decision:
        source?.decision ??
        (!rsvp.rsvpId
          ? "ATTENDING"
          : person?.attendanceStatus === "MAYBE"
            ? "MAYBE"
            : person?.attendanceStatus === "DECLINED"
              ? "DECLINED"
              : person?.attendanceStatus === "ATTENDING"
                ? "ATTENDING"
                : rsvp.status === "PENDING"
                  ? "ATTENDING"
                  : rsvp.status),
    };
  });
}

export function draftCounts(people: DraftPerson[]) {
  return {
    attending: people.filter((p) => p.decision === "ATTENDING").length,
    maybe: people.filter((p) => p.decision === "MAYBE").length,
    declined: people.filter((p) => p.decision === "DECLINED").length,
  };
}

export function draftInput(
  version: number,
  people: DraftPerson[],
  note: string,
  dietaryNote: string,
): GuestRsvpInput {
  const count = draftCounts(people);
  return {
    expectedVersion: version,
    decision: count.attending > 0 ? "ATTENDING" : count.maybe > 0 ? "MAYBE" : "DECLINED",
    partySize: count.attending || count.maybe || null,
    attendees: people.map((p) => ({
      participantId: p.participantId,
      fullName: p.fullName.trim() || null,
      decision: p.decision,
      memberIdentityId: p.memberIdentityId ?? null,
    })),
    note: note.trim(),
    dietaryNote: dietaryNote.trim(),
  };
}
