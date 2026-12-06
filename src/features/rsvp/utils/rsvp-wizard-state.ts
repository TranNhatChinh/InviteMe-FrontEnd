import { RSVP_MAX_PARTY_SIZE, type RsvpDecision, type RsvpHub } from "../api/rsvp.api";
type RsvpHubReception = RsvpHub["receptions"][number];
export type MemberDecision = RsvpDecision | "NOT_REGISTERED";
export interface WizardMember {
  /** Shared identity across receptions (used for companions). */
  memberIdentityId: string | null;
  fullName: string;
  isPrimary: boolean;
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
    participantIdByGuest: {},
  };

  for (const rec of receptions) {
    const primary = rec.rsvp.participants.find((p) => p.role === "PRIMARY");
    primaryMember.participantIdByGuest[rec.planningGuestId] = primary?.id ?? null;
    primaryMember.memberIdentityId ??= primary?.memberIdentityId ?? null;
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
    if (companionIndexByKey.has(person.memberIdentityId)) continue;
    companionIndexByKey.set(person.memberIdentityId, members.length);
    members.push({
      memberIdentityId: person.memberIdentityId,
      fullName: person.fullName,
      isPrimary: false,
      participantIdByGuest: {},
    });
  }

  // Ensure at least max(expectedPeople) slots are pre-populated so Step 1 shows Người đi cùng 1, 2...
  const maxExpected = Math.max(1, ...receptions.map((r) => r.rsvp.maxPeople || 1));
  while (members.length < maxExpected && members.length < RSVP_MAX_PARTY_SIZE) {
    members.push({
      memberIdentityId: newIdentityId(),
      fullName: "",
      isPrimary: false,
      participantIdByGuest: {},
    });
  }

  // Build per-reception decision array aligned with `members`
  const decisions: Record<string, MemberDecision[]> = {};
  for (const rec of receptions) {
    const existingPrimary = rec.rsvp.participants.find((p) => p.role === "PRIMARY");
    const recResponded = Boolean(rec.rsvp.rsvpId || rec.rsvp.pendingRequest);
    const defaultPrimary: MemberDecision =
      existingPrimary?.attendanceStatus === "MAYBE" ||
      existingPrimary?.attendanceStatus === "DECLINED" ||
      existingPrimary?.attendanceStatus === "ATTENDING"
        ? existingPrimary.attendanceStatus
        : !existingPrimary && (recResponded || leaderGuestId !== null)
          ? "NOT_REGISTERED"
          : rec.rsvp.status === "DECLINED"
            ? "DECLINED"
            : rec.rsvp.status === "MAYBE"
              ? "MAYBE"
              : "ATTENDING";

    decisions[rec.planningGuestId] = members.map((m, idx) => {
      if (idx === 0) return defaultPrimary;
      const matchedId = m.participantIdByGuest[rec.planningGuestId];
      const matchedPart = matchedId
        ? rec.rsvp.participants.find((p) => p.id === matchedId)
        : undefined;
      if (
        matchedPart &&
        (matchedPart.attendanceStatus === "ATTENDING" ||
          matchedPart.attendanceStatus === "MAYBE" ||
          matchedPart.attendanceStatus === "DECLINED")
      ) {
        return matchedPart.attendanceStatus;
      }
      if (matchedPart && !recResponded) return "ATTENDING";
      if (Object.values(m.participantIdByGuest).some(Boolean) && !matchedPart)
        return "NOT_REGISTERED";
      if (recResponded || m.fullName.trim()) return "NOT_REGISTERED";
      return idx < rec.rsvp.maxPeople ? "ATTENDING" : "NOT_REGISTERED";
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
