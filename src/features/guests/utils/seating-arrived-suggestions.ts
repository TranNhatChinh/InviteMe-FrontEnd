import type { SeatingPlan } from "../api/planning-seating.api";

export type TableSuggestionReason =
  | "sameParty"
  | "sideAndGroup"
  | "sideOrGroup"
  | "mainFit"
  | "openReserve";

export type ArrivedTableSuggestion = {
  table: SeatingPlan["tables"][number];
  freeSeats: number;
  reason: TableSuggestionReason;
  /** Non-checked-in DECLINED place IDs on this table that can be released to seat the incoming party. */
  releaseDeclinedGuestIds?: string[];
};

/** Returns place IDs of guests who have checked in, are not declined, and still have no table assignment. */
export function getArrivedUnseatedGuestIds(plan: SeatingPlan): string[] {
  const assigned = new Set(plan.assignments.map((a) => a.guestId));
  return plan.places
    .filter((p) => p.isCheckedIn && !p.isDeclined && !assigned.has(p.id))
    .map((p) => p.id);
}

/**
 * Ranks up to `limit` tables that can fit all `guestIds` at once.
 * Priority:
 *  0.   Table where another member of the same guest party is already seated (direct free seats)
 *  0.5  Same-party table that fits once non-checked-in DECLINED seats on it are released
 *  1.   Main table matching both side and group (direct free seats)
 *  2.   Main table matching side or group (direct free seats)
 *  3.   Any other main table (tightest fit first, direct free seats)
 *  3.5  Main table that fits once non-checked-in DECLINED seats on it are released
 *  4.   Open reserve table (never closed reserve tables)
 */
export function suggestTablesForArrivedPlaces(
  plan: SeatingPlan,
  guestIds: string[],
  limit = 3,
): ArrivedTableSuggestion[] {
  if (guestIds.length === 0 || limit <= 0) return [];

  const movingSet = new Set(guestIds);
  const placeById = new Map(plan.places.map((p) => [p.id, p]));
  const guestById = new Map(plan.guests.map((g) => [g.id, g]));

  const receptionInvitationIds = new Set<string>();
  const sides = new Set<string>();
  const groupIds = new Set<string>();

  for (const id of guestIds) {
    const place = placeById.get(id);
    if (!place) continue;
    receptionInvitationIds.add(place.receptionInvitationId);
    const guest = guestById.get(place.receptionInvitationId);
    if (guest) {
      if (guest.side === "BRIDE" || guest.side === "GROOM") sides.add(guest.side);
      if (guest.group?.id) groupIds.add(guest.group.id);
    }
  }

  // Tables where another member of the same party is already seated
  const samePartyTables = new Set<string>();
  const occupiedByTable = new Map<string, number>();
  const declinedByTable = new Map<string, Array<{ guestId: string; seatNumber: number }>>();

  for (const assignment of plan.assignments) {
    if (!movingSet.has(assignment.guestId)) {
      occupiedByTable.set(assignment.tableId, (occupiedByTable.get(assignment.tableId) ?? 0) + 1);
      const place = placeById.get(assignment.guestId);
      if (place) {
        if (receptionInvitationIds.has(place.receptionInvitationId) && !place.isDeclined && place.person?.attendanceStatus !== "DECLINED") {
          samePartyTables.add(assignment.tableId);
        }
        if (
          !place.isCheckedIn &&
          (place.isDeclined || place.person?.attendanceStatus === "DECLINED")
        ) {
          const list = declinedByTable.get(assignment.tableId) ?? [];
          list.push({ guestId: assignment.guestId, seatNumber: assignment.seatNumber });
          declinedByTable.set(assignment.tableId, list);
        }
      }
    }
  }

  for (const arrival of plan.arrivalSeats ?? []) {
    occupiedByTable.set(arrival.tableId, (occupiedByTable.get(arrival.tableId) ?? 0) + 1);
  }

  const needed = guestIds.length;
  const ranked: Array<{
    tier: number;
    leftover: number;
    suggestion: ArrivedTableSuggestion;
  }> = [];

  for (const table of plan.tables) {
    // Never suggest a closed reserve table — staff must explicitly open it first.
    if (table.isReserve && !table.reserveOpenedAt) continue;

    const occupied = occupiedByTable.get(table.id) ?? 0;
    const freeSeats = Math.max(0, table.capacity - occupied);
    const declined = table.isReserve
      ? []
      : [...(declinedByTable.get(table.id) ?? [])].sort((a, b) => a.seatNumber - b.seatNumber);

    let releaseDeclinedGuestIds: string[] | undefined;
    if (freeSeats < needed) {
      const shortfall = needed - freeSeats;
      if (declined.length < shortfall) continue;
      releaseDeclinedGuestIds = declined.slice(0, shortfall).map((item) => item.guestId);
    }

    const sideMatch = table.side != null && sides.has(table.side);
    const groupMatch = table.groupId != null && groupIds.has(table.groupId);
    const isReplace = Boolean(releaseDeclinedGuestIds?.length);

    let tier: number;
    let reason: TableSuggestionReason;

    if (samePartyTables.has(table.id)) {
      tier = isReplace ? 0.5 : 0;
      reason = "sameParty";
    } else if (table.isReserve) {
      tier = 4;
      reason = "openReserve";
    } else if (sideMatch && groupMatch) {
      tier = isReplace ? 3.5 : 1;
      reason = "sideAndGroup";
    } else if (sideMatch || groupMatch) {
      tier = isReplace ? 3.6 : 2;
      reason = "sideOrGroup";
    } else {
      tier = isReplace ? 3.7 : 3;
      reason = "mainFit";
    }

    const effectiveFree = freeSeats + (releaseDeclinedGuestIds?.length ?? 0);
    ranked.push({
      tier,
      leftover: effectiveFree - needed,
      suggestion: {
        table,
        freeSeats,
        reason,
        ...(releaseDeclinedGuestIds ? { releaseDeclinedGuestIds } : {}),
      },
    });
  }

  ranked.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.leftover !== b.leftover) return a.leftover - b.leftover;
    return a.suggestion.table.name.localeCompare(b.suggestion.table.name, "vi");
  });

  return ranked.slice(0, limit).map((item) => item.suggestion);
}
