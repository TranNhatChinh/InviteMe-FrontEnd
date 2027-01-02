import { type GuestOrigin, type RsvpDecision, type RsvpHub } from "../api/rsvp.api";
type RsvpHubReception = RsvpHub["receptions"][number];
export type MemberDecision = RsvpDecision | "NOT_REGISTERED" | "PENDING";
export interface WizardMember {
  guestId: string | null;
  fullName: string;
  isPersisted: boolean;
  origin?: GuestOrigin;
  canGuestEditName?: boolean;
  canGuestRemove?: boolean;
  guestRemoveBlockedReason?: string | null;
  duplicateConfirmedName?: string;
  dietaryNote?: string;
  /** Existing namedGuestId mapped by receptionInvitationId (when already persisted). */
  namedGuestIdByInvitation: Record<string, string | null>;
}

/** Keep original roster indexes: a filtered reception list must not edit another person's answer. */
export function receptionMemberIndexes(
  members: WizardMember[],
  decisions: readonly MemberDecision[] = [],
  selected = true,
): number[] {
  return members.flatMap((_, index) =>
    ((decisions[index] ?? "NOT_REGISTERED") !== "NOT_REGISTERED") === selected ? [index] : [],
  );
}

/** Detect whether the guest actually changed a locked/expired reception's selection, decisions or notes. */
export function hasReceptionRsvpChanged(
  receptionInvitationId: string,
  initialMembers: readonly WizardMember[],
  initialDecisions: readonly MemberDecision[] = [],
  currentMembers: readonly WizardMember[],
  currentDecisions: readonly MemberDecision[] = [],
  initialNote = "",
  currentNote = "",
  initialDietary = "",
  currentDietary = "",
  includeNotes = true,
): boolean {
  if (
    includeNotes &&
    (initialNote.trim() !== currentNote.trim() || initialDietary.trim() !== currentDietary.trim())
  ) {
    return true;
  }
  const snapshot = (members: readonly WizardMember[], decisions: readonly MemberDecision[]) =>
    members.flatMap((member, index) => {
      const decision = decisions[index] ?? "NOT_REGISTERED";
      if (decision === "NOT_REGISTERED") return [];
      const slotId = member.namedGuestIdByInvitation[receptionInvitationId] ?? "";
      const key =
        member.isPersisted && member.guestId ? `g:${member.guestId}` : `s:${slotId}:${index}`;
      const name = member.isPersisted && !member.canGuestEditName ? "" : member.fullName.trim();
      return [`${key}|${name}|${decision}`];
    });
  const before = snapshot(initialMembers, initialDecisions);
  const after = snapshot(currentMembers, currentDecisions);
  return before.length !== after.length || before.some((entry, idx) => entry !== after[idx]);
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
  knownMembers: RsvpHub["knownCompanions"] = [],
): {
  members: WizardMember[];
  decisions: Record<string, MemberDecision[]>;
  dietary: string;
  note: string;
} {
  const members: WizardMember[] = [];
  const companionIndexByKey = new Map<string, number>();
  for (const rec of receptions) {
    const companions = rec.rsvp.participants;
    companions.forEach((comp) => {
      const key = comp.guestId ?? `slot:${rec.receptionInvitationId}:${comp.id}`;
      let memberIdx = companionIndexByKey.get(key);
      if (memberIdx === undefined) {
        memberIdx = members.length;
        companionIndexByKey.set(key, memberIdx);
        members.push({
          guestId: comp.guestId ?? newIdentityId(),
          fullName: comp.fullName,
          isPersisted: Boolean(comp.guestId),
          origin: comp.origin,
          canGuestEditName: comp.canGuestEditName,
          canGuestRemove: comp.canGuestRemove,
          guestRemoveBlockedReason: comp.guestRemoveBlockedReason ?? null,
          dietaryNote: comp.dietaryNote ?? "",
          namedGuestIdByInvitation: { [rec.receptionInvitationId]: comp.id },
        });
      } else {
        const existing = members[memberIdx];
        if (existing) {
          existing.namedGuestIdByInvitation[rec.receptionInvitationId] = comp.id;
          if (!existing.fullName.trim() && comp.fullName.trim()) {
            existing.fullName = comp.fullName;
          }
          if (!existing.dietaryNote && comp.dietaryNote) {
            existing.dietaryNote = comp.dietaryNote;
          }
        }
      }
    });
  }

  for (const person of knownMembers) {
    if (companionIndexByKey.has(person.guestId)) continue;
    companionIndexByKey.set(person.guestId, members.length);
    members.push({
      guestId: person.guestId,
      fullName: person.fullName,
      isPersisted: true,
      namedGuestIdByInvitation: {},
    });
  }

  const decisions: Record<string, MemberDecision[]> = {};
  for (const rec of receptions) {
    const receipt = rec.rsvp.response?.attendees;
    decisions[rec.receptionInvitationId] = members.map((member) => {
      const slotId = member.namedGuestIdByInvitation[rec.receptionInvitationId];
      if (receipt != null) {
        const answer = receipt.find((p) =>
          member.isPersisted
            ? p.guestId === member.guestId ||
              (!p.guestId && slotId != null && p.namedGuestId === slotId)
            : slotId != null && p.namedGuestId === slotId,
        );
        if (answer?.namedGuestId)
          member.namedGuestIdByInvitation[rec.receptionInvitationId] = answer.namedGuestId;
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

  // Names still waiting for the hosts have no identity yet; without them, editing would drop them from the request.
  for (const rec of receptions) {
    for (const person of rec.rsvp.pendingRequest?.change.attendees ?? []) {
      const fullName = person.fullName?.trim();
      if (person.guestId || person.namedGuestId || !fullName) continue;
      members.push({
        guestId: newIdentityId(),
        fullName,
        isPersisted: false,
        duplicateConfirmedName: normalizedMemberName(fullName),
        namedGuestIdByInvitation: {},
      });
      for (const [invitationId, answers] of Object.entries(decisions))
        answers.push(
          invitationId === rec.receptionInvitationId ? person.decision : "NOT_REGISTERED",
        );
    }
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
