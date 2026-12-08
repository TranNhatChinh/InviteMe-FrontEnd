import type { SeatingArrangementPreview, SeatingPlan } from "../api/planning-seating.api";

export type SeatChange = {
  tableId: string;
  seatNumber: number;
  releasedPlaceId?: string;
  addedPlaceId?: string;
};

export function seatChangeKey(tableId: string, seatNumber: number) {
  return `${tableId}:${seatNumber}`;
}

export function seatingArrangementChanges(plan: SeatingPlan, proposal: SeatingArrangementPreview) {
  const previousPlaces = new Set(plan.assignments.map(({ placeId }) => placeId));
  const bySeat = new Map<string, SeatChange>();

  for (const { tableId, seatNumber, placeId } of proposal.releasedAssignments) {
    bySeat.set(seatChangeKey(tableId, seatNumber), {
      tableId,
      seatNumber,
      releasedPlaceId: placeId,
    });
  }
  for (const { tableId, seatNumber, placeId } of proposal.assignments) {
    if (previousPlaces.has(placeId)) continue;
    const key = seatChangeKey(tableId, seatNumber);
    bySeat.set(key, { ...bySeat.get(key), tableId, seatNumber, addedPlaceId: placeId });
  }

  return bySeat;
}
