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
  const assigned = plan.assignments.length;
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
    emptySeats: mainSeats - assigned,
    suggested,
    maximum,
    recommended,
    reserveTables,
    reserveSeats,
    totalTables: mainTables + reserveTables,
    totalSeats: mainSeats + reserveSeats,
  };
}
