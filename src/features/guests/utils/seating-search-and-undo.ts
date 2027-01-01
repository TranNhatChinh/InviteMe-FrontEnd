import type { SeatingChange, SeatingPlan } from "../api/planning-seating.api";
import { queuePlaceName } from "../components/seating-queue";

export type SeatedSearchHit = {
  key: string;
  guestId: string | null;
  guestName: string;
  invitationName: string;
  tableId: string;
  tableName: string;
  seatNumber: number;
  isWalkIn: boolean;
  isCheckedIn: boolean;
};

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/Đ/g, "D")
    .replace(/đ/g, "d")
    .toLowerCase()
    .trim();
}

/**
 * Searches all currently seated guests (both regular assignments and walk-in arrivalSeats)
 * by guest name, invitation recipient name, phone number, or table name with Vietnamese
 * diacritic folding.
 */
export function searchSeatedGuests(
  plan: SeatingPlan,
  query: string,
  limit = 10,
): SeatedSearchHit[] {
  const needle = normalizeSearchText(query);
  if (!needle || limit <= 0) return [];

  const placesById = new Map(plan.places.map((p) => [p.id, p]));
  const guestsById = new Map(plan.guests.map((g) => [g.id, g]));
  const tablesById = new Map(plan.tables.map((t) => [t.id, t]));

  const scored: Array<{ score: number; hit: SeatedSearchHit }> = [];

  for (const assignment of plan.assignments) {
    const table = tablesById.get(assignment.tableId);
    if (!table) continue;
    const place = placesById.get(assignment.guestId);
    const guest = place ? guestsById.get(place.receptionInvitationId) : undefined;
    const guestName =
      place && guest ? queuePlaceName(place, guest) : place?.person?.fullName || "";
    const invitationName = guest
      ? `${guest.honorific ? `${guest.honorific.trim()} ` : ""}${guest.recipientName}`
      : "";

    const normName = normalizeSearchText(guestName);
    const normInv = normalizeSearchText(invitationName);
    const normTable = normalizeSearchText(table.name);
    const normPhone = normalizeSearchText(guest?.phone ?? "");

    let score = 99;
    if (normName.startsWith(needle)) score = 0;
    else if (normName.includes(needle)) score = 1;
    else if (normInv.includes(needle)) score = 2;
    else if (normTable.includes(needle)) score = 3;
    else if (normPhone && normPhone.includes(needle)) score = 4;
    else continue;

    scored.push({
      score,
      hit: {
        key: `place:${assignment.guestId}`,
        guestId: assignment.guestId,
        guestName: guestName || invitationName || "Chưa có tên",
        invitationName,
        tableId: table.id,
        tableName: table.name,
        seatNumber: assignment.seatNumber,
        isWalkIn: false,
        isCheckedIn: Boolean(place?.isCheckedIn),
      },
    });
  }

  for (const arrival of plan.arrivalSeats ?? []) {
    const table = tablesById.get(arrival.tableId);
    if (!table) continue;
    const normName = normalizeSearchText(arrival.guestName);
    const normTable = normalizeSearchText(table.name);

    let score = 99;
    if (normName.startsWith(needle)) score = 0;
    else if (normName.includes(needle)) score = 1;
    else if (normTable.includes(needle)) score = 3;
    else continue;

    scored.push({
      score,
      hit: {
        key: `arrival:${arrival.arrivalId}:${arrival.seatNumber}`,
        guestId: null,
        guestName: arrival.guestName,
        invitationName: "",
        tableId: table.id,
        tableName: table.name,
        seatNumber: arrival.seatNumber,
        isWalkIn: true,
        isCheckedIn: true,
      },
    });
  }

  scored.sort(
    (a, b) =>
      a.score - b.score ||
      a.hit.guestName.localeCompare(b.hit.guestName, "vi") ||
      a.hit.tableName.localeCompare(b.hit.tableName, "vi", { numeric: true }) ||
      a.hit.seatNumber - b.hit.seatNumber,
  );

  return scored.slice(0, limit).map((item) => item.hit);
}

/**
 * Computes a safe 1-step atomic undo SeatingChange for MOVE_PLACES and SWAP_PLACES.
 * Returns null when the previous state cannot be cleanly restored in one atomic call
 * (e.g., guests originated from multiple different tables, declined seats were released,
 * or undoing would unassign a checked-in guest).
 */
export function buildUndoAction(
  planBefore: SeatingPlan,
  applied: SeatingChange,
): SeatingChange | null {
  if (applied.action === "SWAP_PLACES") {
    return { action: "SWAP_PLACES", guestIds: [applied.guestIds[0], applied.guestIds[1]] };
  }
  if (applied.action !== "MOVE_PLACES") return null;
  if (applied.releaseGuestIds?.length || applied.guestIds.length === 0) return null;

  const assignmentsByPlace = new Map(planBefore.assignments.map((a) => [a.guestId, a]));
  const placesById = new Map(planBefore.places.map((p) => [p.id, p]));

  const previous = applied.guestIds.map((id) => assignmentsByPlace.get(id) ?? null);
  const allUnassignedBefore = previous.every((a) => a === null);
  if (allUnassignedBefore) {
    // BE rejects unassigning checked-in guests; don't offer an undo that would fail.
    if (applied.guestIds.some((id) => placesById.get(id)?.isCheckedIn)) return null;
    if (applied.tableId === null) return null;
    return { action: "MOVE_PLACES", guestIds: [...applied.guestIds], tableId: null };
  }

  const settled = previous.filter((a): a is NonNullable<typeof a> => a !== null);
  if (settled.length !== previous.length) return null;
  const first = settled[0];
  if (!first) return null;
  const distinctTables = new Set(settled.map((a) => a.tableId));
  if (distinctTables.size !== 1) return null;

  const prevTableId = first.tableId;
  if (applied.guestIds.length === 1) {
    return {
      action: "MOVE_PLACES",
      guestIds: [...applied.guestIds],
      tableId: prevTableId,
      seatNumber: first.seatNumber,
    };
  }
  return {
    action: "MOVE_PLACES",
    guestIds: [...applied.guestIds],
    tableId: prevTableId,
  };
}

/** Coalesces rapid bursts (e.g., multiple SignalR check-ins) into a single callback invocation. */
export function createDebouncedCallback(fn: () => void, delayMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    schedule() {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn();
      }, delayMs);
    },
    cancel() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
