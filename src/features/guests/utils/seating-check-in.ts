import type { SeatingPlan } from "../api/planning-seating.api";

/** Named people already checked in, seated or not; null until the reception starts receiving guests. */
export function seatingCheckedInCount(
  places: readonly Pick<SeatingPlan["places"][number], "isCheckedIn">[],
  receptionStartedAt: string | null | undefined,
) {
  if (!receptionStartedAt) return null;
  return places.filter((place) => place.isCheckedIn).length;
}

export function changesSeatingCheckIn(type: string) {
  return [
    "GuestCheckedIn",
    "GuestCheckInVoided",
    "PlanningWalkInAdded",
    "ReceptionArrivalChanged",
  ].includes(type);
}
