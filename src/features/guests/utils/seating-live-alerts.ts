import type { SeatingPlan } from "../api/planning-seating.api";
import { computeSeatingLiveProgress } from "./seating-live-progress";

export type UnderfilledTableAlert = {
  tableId: string;
  tableName: string;
  side: "BRIDE" | "GROOM" | null;
  arrived: number;
  assigned: number;
  capacity: number;
  absentCount: number;
  rate: number;
};

export type MissingVipAlert = {
  receptionInvitationId: string;
  displayName: string;
  group: "VIP" | "FAMILY";
  missingCount: number;
  totalCount: number;
  tableNames: string[];
};

export type TableMergeOpportunity = {
  firstTableId: string;
  firstTableName: string;
  secondTableId: string;
  secondTableName: string;
  side: "BRIDE" | "GROOM" | null;
  combinedArrived: number;
  /** Everyone at both tables who has not said no, arrived or still on the way. */
  combinedPeople: number;
  targetCapacity: number;
};

export type OperationalSeatingAlerts = {
  minutesSinceStart: number | null;
  lateGraceReached: boolean;
  underfilledTables: UnderfilledTableAlert[];
  missingVipGuests: MissingVipAlert[];
  mergeOpportunities: TableMergeOpportunity[];
  totalAlerts: number;
};

const VIP_GROUPS = new Set(["VIP", "FAMILY"]);

/**
 * Analyzes live check-in state to surface actionable seating-consolidation & VIP hospitality alerts:
 *  - Main tables with <50% arrival rate (and >=2 assigned seats) that may benefit from releasing/merging seats
 *  - After the grace period, same-side pairs of underfilled tables whose guests all fit on one of them;
 *    people who confirmed and have not arrived yet keep their seat, so they count too
 *  - VIP / Family guests who have not checked in yet
 */
export function computeOperationalSeatingAlerts(
  plan: SeatingPlan,
  receptionStartedAt: string | null | undefined,
  nowMs: number,
  graceMinutes = 15,
): OperationalSeatingAlerts {
  const startMs = receptionStartedAt ? Date.parse(receptionStartedAt) : Number.NaN;
  const minutesSinceStart =
    Number.isFinite(startMs) && nowMs >= startMs
      ? Math.floor((nowMs - startMs) / 60_000)
      : null;
  const lateGraceReached = minutesSinceStart !== null && minutesSinceStart >= graceMinutes;

  const progress = computeSeatingLiveProgress(plan);
  const tableById = new Map(plan.tables.map((t) => [t.id, t]));
  const tableByGuestId = new Map<string, string>();
  for (const assignment of plan.assignments) {
    const table = tableById.get(assignment.tableId);
    if (table) tableByGuestId.set(assignment.guestId, table.name);
  }

  const underfilledTables: UnderfilledTableAlert[] = [];
  for (const table of plan.tables) {
    if (table.isReserve) continue;
    const live = progress.byTable.get(table.id);
    if (!live || live.assigned < 2) continue;
    if (live.arrived / live.assigned < 0.5) {
      underfilledTables.push({
        tableId: table.id,
        tableName: table.name,
        side: table.side ?? null,
        arrived: live.arrived,
        assigned: live.assigned,
        capacity: table.capacity,
        absentCount: Math.max(0, live.assigned - live.arrived),
        rate: live.rate,
      });
    }
  }

  underfilledTables.sort((a, b) => {
    if (a.rate !== b.rate) return a.rate - b.rate;
    if (b.absentCount !== a.absentCount) return b.absentCount - a.absentCount;
    return a.tableName.localeCompare(b.tableName, "vi");
  });

  const keepingSeat = new Map<string, number>();
  const declinedIds = new Set(
    plan.places.filter((p) => p.isDeclined && !p.isCheckedIn).map((p) => p.id),
  );
  for (const { tableId } of [
    ...plan.assignments.filter((a) => !declinedIds.has(a.guestId)),
    ...(plan.arrivalSeats ?? []),
  ]) {
    keepingSeat.set(tableId, (keepingSeat.get(tableId) ?? 0) + 1);
  }

  // Suggest concrete same-side merge pairs: `first` is the table everybody moves to.
  const mergeOpportunities: TableMergeOpportunity[] = [];
  const pairedIds = new Set<string>();
  for (let i = 0; lateGraceReached && i < underfilledTables.length; i++) {
    const first = underfilledTables[i];
    if (!first || pairedIds.has(first.tableId)) continue;
    for (let j = i + 1; j < underfilledTables.length; j++) {
      const second = underfilledTables[j];
      if (!second || pairedIds.has(second.tableId)) continue;
      if (first.side !== second.side) continue;
      const combinedPeople =
        (keepingSeat.get(first.tableId) ?? 0) + (keepingSeat.get(second.tableId) ?? 0);
      const pair = [
        { target: first, source: second },
        { target: second, source: first },
      ].find(({ target, source }) => source.arrived > 0 && combinedPeople <= target.capacity);
      if (pair) {
        const { target, source } = pair;
        pairedIds.add(first.tableId);
        pairedIds.add(second.tableId);
        mergeOpportunities.push({
          firstTableId: target.tableId,
          firstTableName: target.tableName,
          secondTableId: source.tableId,
          secondTableName: source.tableName,
          side: first.side,
          combinedArrived: first.arrived + second.arrived,
          combinedPeople,
          targetCapacity: target.capacity,
        });
        break;
      }
    }
  }

  const placesByGuest = new Map<string, SeatingPlan["places"]>();
  for (const place of plan.places) {
    if (place.isDeclined) continue;
    const list = placesByGuest.get(place.receptionInvitationId) ?? [];
    list.push(place);
    placesByGuest.set(place.receptionInvitationId, list);
  }

  const missingVipGuests: MissingVipAlert[] = [];
  for (const guest of plan.guests) {
    const groupId = guest.group?.id;
    if (!groupId || !VIP_GROUPS.has(groupId)) continue;
    const places = placesByGuest.get(guest.id) ?? [];
    if (places.length === 0) continue;
    const missing = places.filter((p) => !p.isCheckedIn);
    if (missing.length === 0) continue;
    const tableNames = [
      ...new Set(
        places
          .map((p) => tableByGuestId.get(p.id))
          .filter((name): name is string => Boolean(name)),
      ),
    ];
    const displayName = guest.honorific
      ? `${guest.honorific.trim()} ${guest.recipientName}`
      : guest.recipientName;
    missingVipGuests.push({
      receptionInvitationId: guest.id,
      displayName,
      group: groupId as "VIP" | "FAMILY",
      missingCount: missing.length,
      totalCount: places.length,
      tableNames,
    });
  }

  missingVipGuests.sort((a, b) => {
    if (a.group !== b.group) return a.group === "VIP" ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, "vi");
  });

  return {
    minutesSinceStart,
    lateGraceReached,
    underfilledTables,
    missingVipGuests,
    mergeOpportunities,
    totalAlerts: underfilledTables.length + missingVipGuests.length,
  };
}
