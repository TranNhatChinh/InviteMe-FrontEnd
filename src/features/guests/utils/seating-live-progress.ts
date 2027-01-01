import type { SeatingPlan } from "../api/planning-seating.api";

/** Tables with at least 80% of assigned guests checked in are highlighted as ready to serve. */
export const TABLE_READY_THRESHOLD = 0.8;

export type TableLiveStatus = "unassigned" | "empty" | "filling" | "ready";

export type TableLiveProgress = {
  tableId: string;
  arrived: number;
  assigned: number;
  capacity: number;
  rate: number;
  status: TableLiveStatus;
};

export type SeatingLiveSummary = {
  byTable: Map<string, TableLiveProgress>;
  totalArrived: number;
  totalAssigned: number;
  readyTables: number;
  activeTables: number;
  arrivedUnseated: number;
};

export type LiveArrivalItem = {
  guestId: string;
  guestName: string;
  tableName: string | null;
};

/** Computes per-table and hall-wide live check-in progress from the current SeatingPlan snapshot. */
export function computeSeatingLiveProgress(plan: SeatingPlan): SeatingLiveSummary {
  const placeById = new Map(plan.places.map((p) => [p.id, p]));
  const assignedGuestIds = new Set(plan.assignments.map((a) => a.guestId));

  const assignedByTable = new Map<string, number>();
  const arrivedByTable = new Map<string, number>();

  for (const assignment of plan.assignments) {
    assignedByTable.set(assignment.tableId, (assignedByTable.get(assignment.tableId) ?? 0) + 1);
    const place = placeById.get(assignment.guestId);
    if (place?.isCheckedIn && !place.isDeclined) {
      arrivedByTable.set(assignment.tableId, (arrivedByTable.get(assignment.tableId) ?? 0) + 1);
    }
  }

  for (const arrival of plan.arrivalSeats ?? []) {
    assignedByTable.set(arrival.tableId, (assignedByTable.get(arrival.tableId) ?? 0) + 1);
    arrivedByTable.set(arrival.tableId, (arrivedByTable.get(arrival.tableId) ?? 0) + 1);
  }

  const byTable = new Map<string, TableLiveProgress>();
  let readyTables = 0;
  let activeTables = 0;

  for (const table of plan.tables) {
    const assigned = assignedByTable.get(table.id) ?? 0;
    const arrived = arrivedByTable.get(table.id) ?? 0;
    const rate = assigned > 0 ? Math.min(100, Math.round((arrived / assigned) * 100)) : 0;

    let status: TableLiveStatus;
    if (assigned === 0) {
      status = "unassigned";
    } else if (arrived === 0) {
      status = "empty";
    } else if (arrived >= assigned || arrived / assigned >= TABLE_READY_THRESHOLD) {
      status = "ready";
    } else {
      status = "filling";
    }

    if (assigned > 0) activeTables++;
    if (status === "ready") readyTables++;

    byTable.set(table.id, {
      tableId: table.id,
      arrived,
      assigned,
      capacity: table.capacity,
      rate,
      status,
    });
  }

  let checkedInPlaces = 0;
  let arrivedUnseated = 0;
  for (const place of plan.places) {
    if (place.isCheckedIn && !place.isDeclined) {
      checkedInPlaces++;
      if (!assignedGuestIds.has(place.id)) arrivedUnseated++;
    }
  }

  const arrivalSeatCount = plan.arrivalSeats?.length ?? 0;

  return {
    byTable,
    totalArrived: checkedInPlaces + arrivalSeatCount,
    totalAssigned: plan.assignments.length + arrivalSeatCount,
    readyTables,
    activeTables,
    arrivedUnseated,
  };
}

/** Finds checked-in places that were not present in the previous snapshot for the live ticker. */
export function diffNewlyArrivedPlaces(
  previousCheckedInIds: ReadonlySet<string>,
  plan: SeatingPlan,
): LiveArrivalItem[] {
  const guestById = new Map(plan.guests.map((g) => [g.id, g]));
  const tableById = new Map(plan.tables.map((t) => [t.id, t]));
  const tableByGuestId = new Map<string, string>();
  for (const assignment of plan.assignments) {
    const table = tableById.get(assignment.tableId);
    if (table) tableByGuestId.set(assignment.guestId, table.name);
  }

  const newly: LiveArrivalItem[] = [];
  for (const place of plan.places) {
    if (!place.isCheckedIn || place.isDeclined) continue;
    if (previousCheckedInIds.has(place.id)) continue;
    const guest = guestById.get(place.receptionInvitationId);
    const guestName = place.person?.fullName || guest?.recipientName || "";
    if (!guestName) continue;
    newly.push({
      guestId: place.id,
      guestName,
      tableName: tableByGuestId.get(place.id) ?? null,
    });
  }
  return newly;
}
