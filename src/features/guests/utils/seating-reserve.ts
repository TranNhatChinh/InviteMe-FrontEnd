import type { SeatingPlan } from "../api/planning-seating.api";

export const reserveTableSizes = [8, 10, 12] as const;
export type ReserveTableSize = (typeof reserveTableSizes)[number];

export function readWholeNumber(text: string, minimum: number) {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value >= minimum ? value : null;
}

export function seatingReservePlan(
  plan: Pick<SeatingPlan, "tables" | "assignments">,
  venueCapacity: number | null,
  tableSize: ReserveTableSize,
  manualReserve: number | null,
) {
  const mainTables = plan.tables.length;
  const mainSeats = plan.tables.reduce((total, table) => total + table.capacity, 0);
  const tableIds = new Set(plan.tables.map((table) => table.id));
  const assigned = plan.assignments.filter((item) => tableIds.has(item.tableId)).length;
  const suggested = Math.ceil(mainTables / 10);
  const maximum =
    venueCapacity === null
      ? null
      : Math.max(0, Math.floor((venueCapacity - mainSeats) / tableSize));
  const recommended = maximum === null ? suggested : Math.min(suggested, maximum);
  const reserveTables = manualReserve ?? recommended;
  const reserveSeats = reserveTables * tableSize;
  return {
    mainTables,
    mainSeats,
    assigned,
    emptySeats: Math.max(0, mainSeats - assigned),
    suggested,
    maximum,
    recommended,
    reserveTables,
    reserveSeats,
    totalTables: mainTables + reserveTables,
    totalSeats: mainSeats + reserveSeats,
  };
}

export function seatingActiveCapacity(
  plan: Pick<SeatingPlan, "tables" | "assignments"> & {
    arrivalSeats?: SeatingPlan["arrivalSeats"];
  },
) {
  const occupiedByTable = new Map<string, number>();
  for (const item of plan.assignments) {
    occupiedByTable.set(item.tableId, (occupiedByTable.get(item.tableId) ?? 0) + 1);
  }
  for (const item of plan.arrivalSeats ?? []) {
    occupiedByTable.set(item.tableId, (occupiedByTable.get(item.tableId) ?? 0) + 1);
  }

  let mainTables = 0;
  let mainSeats = 0;
  let reserveTables = 0;
  let openedReserveTables = 0;
  let activeSeats = 0;
  let totalOccupied = 0;

  for (const table of plan.tables) {
    const occupied = occupiedByTable.get(table.id) ?? 0;
    totalOccupied += occupied;
    if (table.isReserve) {
      reserveTables += 1;
      if (table.reserveOpenedAt || occupied > 0) {
        openedReserveTables += 1;
        activeSeats += table.capacity;
      }
    } else {
      mainTables += 1;
      mainSeats += table.capacity;
      activeSeats += table.capacity;
    }
  }

  return {
    mainTables,
    mainSeats,
    reserveTables,
    openedReserveTables,
    activeSeats,
    totalOccupied,
    emptySeats: Math.max(0, activeSeats - totalOccupied),
  };
}
