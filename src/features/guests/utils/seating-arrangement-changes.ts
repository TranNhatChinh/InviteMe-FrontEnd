import type { SeatingArrangementPreview, SeatingPlan } from "../api/planning-seating.api";

export type SeatChange = {
  tableId: string;
  seatNumber: number;
  releasedGuestId?: string;
  addedGuestId?: string;
};

export function seatChangeKey(tableId: string, seatNumber: number) {
  return `${tableId}:${seatNumber}`;
}

export function seatingArrangementChanges(plan: SeatingPlan, proposal: SeatingArrangementPreview) {
  const previousPlaces = new Set(plan.assignments.map(({ guestId }) => guestId));
  const bySeat = new Map<string, SeatChange>();

  for (const { tableId, seatNumber, guestId } of proposal.releasedAssignments) {
    bySeat.set(seatChangeKey(tableId, seatNumber), {
      tableId,
      seatNumber,
      releasedGuestId: guestId,
    });
  }
  for (const { tableId, seatNumber, guestId } of proposal.assignments) {
    if (previousPlaces.has(guestId)) continue;
    const key = seatChangeKey(tableId, seatNumber);
    bySeat.set(key, { ...bySeat.get(key), tableId, seatNumber, addedGuestId: guestId });
  }

  return bySeat;
}
