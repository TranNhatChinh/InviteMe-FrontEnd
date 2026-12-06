import { type RsvpDecision, type RsvpHub } from "../api/rsvp.api";
type RsvpHubReception = RsvpHub["receptions"][number];
export type MemberDecision = RsvpDecision | "NOT_REGISTERED" | "PENDING";
export interface WizardMember {
  /** Shared identity across receptions (used for companions). */
  memberIdentityId: string | null;
  fullName: string;
  isPrimary: boolean;
  isPersisted: boolean;
  duplicateConfirmedName?: string;
  /** Existing participantId mapped by planningGuestId (when already persisted). */
  participantIdByGuest: Record<string, string | null>;
}

export function newIdentityId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });
}

export function buildInitialWizardState(
  receptions: RsvpHubReception[],
  recipientDisplayName: string,
  leaderGuestId: string | null = null,
  knownMembers: RsvpHub["knownCompanions"] = [],
): {
  members: WizardMember[];
  decisions: Record<string, MemberDecision[]>;
  dietary: string;
  note: string;
} {
  const primaryMember: WizardMember = {
    memberIdentityId: leaderGuestId,
    fullName:
      receptions
        .flatMap((r) => r.rsvp.participants)
        .find((p) => p.role === "PRIMARY" && p.fullName.trim())?.fullName ?? recipientDisplayName,
    isPrimary: true,
    isPersisted: Boolean(leaderGuestId),
    participantIdByGuest: {},
  };

  for (const rec of receptions) {
    const primary = rec.rsvp.participants.find((p) => p.role === "PRIMARY");
    primaryMember.participantIdByGuest[rec.planningGuestId] = primary?.id ?? null;
    primaryMember.memberIdentityId ??= primary?.memberIdentityId ?? null;
    primaryMember.isPersisted = Boolean(primaryMember.memberIdentityId);
  }

  const members: WizardMember[] = [primaryMember];

  // Collect unique companions across receptions (preferring memberIdentityId)
  const companionIndexByKey = new Map<string, number>();
  for (const rec of receptions) {
    const companions = rec.rsvp.participants.filter((p) => p.role !== "PRIMARY");
    companions.forEach((comp) => {
      const key = comp.memberIdentityId ?? `slot:${rec.planningGuestId}:${comp.id}`;
      let memberIdx = companionIndexByKey.get(key);
      if (memberIdx === undefined) {
        memberIdx = members.length;
        companionIndexByKey.set(key, memberIdx);
        members.push({
          memberIdentityId: comp.memberIdentityId ?? newIdentityId(),
          fullName: comp.fullName,
          isPrimary: false,
          isPersisted: Boolean(comp.memberIdentityId),
          participantIdByGuest: { [rec.planningGuestId]: comp.id },
        });
      } else {
        const existing = members[memberIdx];
        if (existing) {
          existing.participantIdByGuest[rec.planningGuestId] = comp.id;
          if (!existing.fullName.trim() && comp.fullName.trim()) {
            existing.fullName = comp.fullName;
          }
        }
      }
    });
  }

  for (const person of knownMembers) {
    if (
      person.memberIdentityId === primaryMember.memberIdentityId ||
      companionIndexByKey.has(person.memberIdentityId)
    )
      continue;
    companionIndexByKey.set(person.memberIdentityId, members.length);
    members.push({
      memberIdentityId: person.memberIdentityId,
      fullName: person.fullName,
      isPrimary: false,
      isPersisted: true,
      participantIdByGuest: {},
    });
  }

  const decisions: Record<string, MemberDecision[]> = {};
  for (const rec of receptions) {
    const receipt = rec.rsvp.response?.attendees;
    decisions[rec.planningGuestId] = members.map((member) => {
      const slotId = member.participantIdByGuest[rec.planningGuestId];
      if (receipt != null) {
        const answer = receipt.find((p) =>
          member.isPersisted
            ? p.memberIdentityId === member.memberIdentityId ||
              (!p.memberIdentityId && slotId != null && p.participantId === slotId)
            : slotId != null && p.participantId === slotId,
        );
        if (answer?.participantId)
          member.participantIdByGuest[rec.planningGuestId] = answer.participantId;
        return answer?.decision ?? "NOT_REGISTERED";
      }
      const participant = rec.rsvp.participants.find((p) => p.id === slotId);
      if (!participant) return "NOT_REGISTERED";
      const status = participant.attendanceStatus;
      return status === "ATTENDING" || status === "MAYBE" || status === "DECLINED"
        ? status
        : "PENDING";
    });
  }

  const firstWithNote = receptions.find((r) => r.rsvp.response?.note || r.rsvp.note);
  const firstWithDietary = receptions.find(
    (r) => r.rsvp.response?.dietaryNote || r.rsvp.dietaryNote,
  );

  return {
    members,
    decisions,
    dietary:
      firstWithDietary?.rsvp.response?.dietaryNote ?? firstWithDietary?.rsvp.dietaryNote ?? "",
    note: firstWithNote?.rsvp.response?.note ?? firstWithNote?.rsvp.note ?? "",
  };
}

// Names are suggestions only; IDs remain the identity key. Preserve accents.
export function matchingMemberIndexes(members: WizardMember[], index: number): number[] {
  const member = members[index];
  if (!member || member.isPersisted) return [];
  const name = normalizedMemberName(member.fullName);
  if (!name) return [];
  return members.flatMap((candidate, i) =>
    i !== index &&
    (candidate.isPersisted || i < index) &&
    normalizedMemberName(candidate.fullName) === name
      ? [i]
      : [],
  );
}
export function normalizedMemberName(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}
