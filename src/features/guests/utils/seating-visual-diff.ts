import {
  computeGuestFloorScene,
  type GuestFloorScene,
  type GuestMapLayout,
  type GuestMapReception,
  type GuestMapTable,
  type PositionedGuestTable,
} from "@/shared/lib/guest-seating-map";
import type {
  CanvasLayout,
  SeatingBaseline,
  SeatingComparison,
  SeatingGuestComparison,
  SeatingPlan,
  SeatingTableComparison,
} from "../api/planning-seating.api";

export type SeatVisualKind =
  "UNCHANGED" | "MOVED_IN" | "MOVED_OUT" | "ADDED_NEW" | "REMOVED" | "BASELINE_ONLY";

export type SeatVisualItem = {
  seatNumber: number;
  guestId: string | null;
  displayName: string;
  invitationName: string;
  kind: SeatVisualKind;
  isCheckedIn: boolean;
  isWalkIn: boolean;
  counterpartTableId: string | null;
  counterpartTableName: string | null;
  counterpartSeatNumber: number | null;
};

export type TableVisualDiff = {
  tableId: string;
  tableName: string;
  capacity: number;
  status: SeatingTableComparison["status"];
  plannedCount: number;
  officialCount: number;
  checkedInCount: number;
  stayedCount: number;
  movedInCount: number;
  movedOutCount: number;
  newlyAddedCount: number;
  isReserve: boolean;
  isExtraEmergency: boolean;
  isRemovedInOfficial: boolean;
  plannedSeats: SeatVisualItem[];
  officialSeats: SeatVisualItem[];
  departedGuests: SeatingGuestComparison[];
  arrivedFromOtherTables: SeatingGuestComparison[];
  newlyAddedGuests: SeatingGuestComparison[];
  stayedGuests: SeatingGuestComparison[];
};

export type TableFlowArc = {
  id: string;
  fromTableId: string;
  toTableId: string;
  fromTableName: string;
  toTableName: string;
  count: number;
  guests: SeatingGuestComparison[];
};

export type FloorBounds = {
  minX: number;
  minY: number;
  width: number;
  height: number;
};

export type ComparisonVisualModel = {
  baselineScene: GuestFloorScene | null;
  officialScene: GuestFloorScene;
  overlayScene: GuestFloorScene;
  unifiedBounds: FloorBounds;
  tableDiffById: Record<string, TableVisualDiff>;
  baselineSeatsByTable: Record<string, SeatVisualItem[]>;
  officialSeatsByTable: Record<string, SeatVisualItem[]>;
  flowArcs: TableFlowArc[];
};

function toGuestMapLayout(
  canvasLayout: CanvasLayout | null | undefined,
  brideTablesPerRow: number | undefined,
  groomTablesPerRow: number | undefined,
): GuestMapLayout {
  const zones: GuestMapLayout["zones"] = {};
  if (canvasLayout?.zones?.BRIDE) {
    zones.BRIDE = canvasLayout.zones.BRIDE;
  }
  if (canvasLayout?.zones?.GROOM) {
    zones.GROOM = canvasLayout.zones.GROOM;
  }
  return {
    splitZones: canvasLayout?.splitZones ?? true,
    brideTablesPerRow: Math.max(1, brideTablesPerRow ?? 2),
    groomTablesPerRow: Math.max(1, groomTablesPerRow ?? 2),
    stage: canvasLayout?.stage ?? null,
    zones,
    objects: (canvasLayout?.objects ?? []).map((obj) => ({
      id: obj.id,
      type: obj.type,
      x: obj.x,
      y: obj.y,
      width: obj.width ?? null,
      height: obj.height ?? null,
    })),
    receptionMode: canvasLayout?.receptionMode ?? null,
  };
}

export function buildBaselineFloorScene(baseline: SeatingBaseline): GuestFloorScene {
  const layout = baseline.snapshot.canvasLayout;
  const tables: GuestMapTable[] = baseline.snapshot.tables.map((t) => {
    const point = layout?.tables?.[t.id];
    return {
      id: t.id,
      name: t.name,
      capacity: t.capacity,
      side: point?.side ?? t.side ?? null,
      row: t.row ?? null,
      column: t.column ?? null,
      shape: point?.shape ?? "round",
      x: point?.x ?? null,
      y: point?.y ?? null,
      isMyTable: false,
      mySeatNumbers: [],
      isReserve: Boolean(t.isReserve),
    };
  });

  const reception: GuestMapReception = {
    receptionId: null,
    receptionName: "Dự kiến",
    venueName: null,
    startsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    seats: [],
    tables,
    layout: toGuestMapLayout(
      layout,
      baseline.snapshot.brideTablesPerRow,
      baseline.snapshot.groomTablesPerRow,
    ),
  };

  return computeGuestFloorScene(reception);
}

export function buildOfficialFloorScene(plan: SeatingPlan): GuestFloorScene {
  const layout = plan.canvasLayout;
  const tables: GuestMapTable[] = plan.tables.map((t) => {
    const point = layout?.tables?.[t.id];
    return {
      id: t.id,
      name: t.name,
      capacity: t.capacity,
      side: point?.side ?? t.side ?? null,
      row: t.row ?? null,
      column: t.column ?? null,
      shape: point?.shape ?? "round",
      x: point?.x ?? null,
      y: point?.y ?? null,
      isMyTable: false,
      mySeatNumbers: [],
      isReserve: Boolean(t.isReserve),
    };
  });

  const reception: GuestMapReception = {
    receptionId: null,
    receptionName: "Chính thức",
    venueName: null,
    startsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    seats: [],
    tables,
    layout: toGuestMapLayout(layout, plan.brideTablesPerRow, plan.groomTablesPerRow),
  };

  return computeGuestFloorScene(reception);
}

export function computeUnifiedBounds(a: GuestFloorScene | null, b: GuestFloorScene): FloorBounds {
  if (!a) return b.bounds;
  const minX = Math.min(a.bounds.minX, b.bounds.minX);
  const minY = Math.min(a.bounds.minY, b.bounds.minY);
  const maxX = Math.max(a.bounds.minX + a.bounds.width, b.bounds.minX + b.bounds.width);
  const maxY = Math.max(a.bounds.minY + a.bounds.height, b.bounds.minY + b.bounds.height);
  return {
    minX,
    minY,
    width: Math.max(480, maxX - minX),
    height: Math.max(380, maxY - minY),
  };
}

function buildOfficialPlanSeatIndex(plan: SeatingPlan): Record<string, SeatVisualItem[]> {
  const guestsById = new Map(plan.guests.map((g) => [g.id, g]));
  const placesById = new Map(plan.places.map((p) => [p.id, p]));
  const result: Record<string, SeatVisualItem[]> = {};

  for (const a of plan.assignments) {
    const place = placesById.get(a.guestId);
    const guest = place ? guestsById.get(place.receptionInvitationId) : undefined;
    const displayName =
      place?.person?.fullName?.trim() || guest?.recipientName?.trim() || `Khách #${a.seatNumber}`;
    const invitationName = guest?.recipientName?.trim() || displayName;
    const list = result[a.tableId] ?? [];
    list.push({
      seatNumber: a.seatNumber,
      guestId: a.guestId,
      displayName,
      invitationName,
      kind: "UNCHANGED",
      isCheckedIn: Boolean(place?.isCheckedIn),
      isWalkIn: false,
      counterpartTableId: null,
      counterpartTableName: null,
      counterpartSeatNumber: null,
    });
    result[a.tableId] = list;
  }

  for (const list of Object.values(result)) {
    list.sort((x, y) => x.seatNumber - y.seatNumber);
  }
  return result;
}

export function buildComparisonVisualModel(
  baseline: SeatingBaseline | null | undefined,
  officialPlan: SeatingPlan,
  comparison: SeatingComparison | null | undefined,
): ComparisonVisualModel {
  const baselineScene = baseline ? buildBaselineFloorScene(baseline) : null;
  const officialScene = buildOfficialFloorScene(officialPlan);

  // Merge baseline-only tables (deleted or emptied since baseline) into overlayScene so they appear as ghost tables.
  const officialTableIds = new Set(officialScene.tables.map((t) => t.id));
  const baselineOnlyPositioned: PositionedGuestTable[] = baselineScene
    ? baselineScene.tables.filter((t) => !officialTableIds.has(t.id))
    : [];

  const unifiedBounds = computeUnifiedBounds(baselineScene, officialScene);
  const overlayScene: GuestFloorScene = {
    ...officialScene,
    tables: [...officialScene.tables, ...baselineOnlyPositioned],
    bounds: unifiedBounds,
  };

  // Baseline seats (from baseline snapshot, annotated with comparison changeKind when available)
  const guestByGuestId = new Map<string, SeatingGuestComparison>();
  for (const g of comparison?.guests ?? []) {
    if (g.guestId) guestByGuestId.set(g.guestId, g);
  }

  const baselineSeatsByTable: Record<string, SeatVisualItem[]> = {};
  for (const a of baseline?.snapshot.assignments ?? []) {
    const compGuest = guestByGuestId.get(a.guestId);
    let kind: SeatVisualKind = "BASELINE_ONLY";
    if (compGuest) {
      if (compGuest.changeKind === "UNCHANGED") kind = "UNCHANGED";
      else if (compGuest.changeKind === "MOVED_TABLE") kind = "MOVED_OUT";
      else if (compGuest.changeKind === "REMOVED_OR_RELEASED") kind = "REMOVED";
    }
    const list = baselineSeatsByTable[a.tableId] ?? [];
    list.push({
      seatNumber: a.seatNumber,
      guestId: a.guestId,
      displayName: a.displayName,
      invitationName: a.invitationName,
      kind,
      isCheckedIn: compGuest?.isCheckedIn ?? false,
      isWalkIn: compGuest?.isWalkIn ?? false,
      counterpartTableId: compGuest?.officialTableId ?? null,
      counterpartTableName: compGuest?.officialTableName ?? null,
      counterpartSeatNumber: compGuest?.officialSeatNumber ?? null,
    });
    baselineSeatsByTable[a.tableId] = list;
  }
  for (const list of Object.values(baselineSeatsByTable)) {
    list.sort((x, y) => x.seatNumber - y.seatNumber);
  }

  // Official seats (annotated with comparison changeKind when available)
  const officialSeatsByTable: Record<string, SeatVisualItem[]> = {};
  if (comparison && comparison.guests.length > 0) {
    for (const g of comparison.guests) {
      if (!g.officialTableId || g.officialSeatNumber == null) continue;
      let kind: SeatVisualKind = "UNCHANGED";
      if (g.changeKind === "MOVED_TABLE") kind = "MOVED_IN";
      else if (g.changeKind === "ADDED_NEW") kind = "ADDED_NEW";

      const list = officialSeatsByTable[g.officialTableId] ?? [];
      list.push({
        seatNumber: g.officialSeatNumber,
        guestId: g.guestId ?? null,
        displayName: g.displayName,
        invitationName: g.invitationName,
        kind,
        isCheckedIn: g.isCheckedIn,
        isWalkIn: g.isWalkIn,
        counterpartTableId: g.plannedTableId ?? null,
        counterpartTableName: g.plannedTableName ?? null,
        counterpartSeatNumber: g.plannedSeatNumber ?? null,
      });
      officialSeatsByTable[g.officialTableId] = list;
    }
    for (const list of Object.values(officialSeatsByTable)) {
      list.sort((x, y) => x.seatNumber - y.seatNumber);
    }
  } else {
    Object.assign(officialSeatsByTable, buildOfficialPlanSeatIndex(officialPlan));
  }

  // Build per-table visual diff metadata
  const tableDiffById: Record<string, TableVisualDiff> = {};
  const comparisonTableMap = new Map((comparison?.tables ?? []).map((t) => [t.tableId, t]));

  const allTableIds = new Set<string>([
    ...officialScene.tables.map((t) => t.id),
    ...(baselineScene?.tables.map((t) => t.id) ?? []),
    ...(comparison?.tables.map((t) => t.tableId) ?? []),
  ]);

  for (const id of allTableIds) {
    const compTable = comparisonTableMap.get(id);
    const officialT = officialPlan.tables.find((t) => t.id === id);
    const baselineT = baseline?.snapshot.tables.find((t) => t.id === id);

    const plannedSeats = baselineSeatsByTable[id] ?? [];
    const officialSeats = officialSeatsByTable[id] ?? [];

    const departedGuests = (comparison?.guests ?? []).filter(
      (g) =>
        g.plannedTableId === id &&
        (g.changeKind === "MOVED_TABLE" || g.changeKind === "REMOVED_OR_RELEASED"),
    );
    const arrivedFromOtherTables = (comparison?.guests ?? []).filter(
      (g) => g.officialTableId === id && g.changeKind === "MOVED_TABLE",
    );
    const newlyAddedGuests = (comparison?.guests ?? []).filter(
      (g) => g.officialTableId === id && g.changeKind === "ADDED_NEW",
    );
    const stayedGuests = (comparison?.guests ?? []).filter(
      (g) => g.officialTableId === id && g.changeKind === "UNCHANGED",
    );

    const isRemovedInOfficial = !officialTableIds.has(id);
    tableDiffById[id] = {
      tableId: id,
      tableName: compTable?.tableName ?? officialT?.name ?? baselineT?.name ?? id,
      capacity: compTable?.capacity ?? officialT?.capacity ?? baselineT?.capacity ?? 10,
      status:
        compTable?.status ??
        (isRemovedInOfficial
          ? "MERGED_EMPTY"
          : officialT?.isExtraEmergency
            ? "EXTRA_EMERGENCY"
            : "UNCHANGED"),
      plannedCount: compTable?.plannedCount ?? plannedSeats.length,
      officialCount: compTable?.officialCount ?? officialSeats.length,
      checkedInCount:
        compTable?.checkedInCount ?? officialSeats.filter((s) => s.isCheckedIn).length,
      stayedCount: compTable?.stayedCount ?? stayedGuests.length,
      movedInCount: compTable?.movedInCount ?? arrivedFromOtherTables.length,
      movedOutCount: compTable?.movedOutCount ?? departedGuests.length,
      newlyAddedCount: compTable?.newlyAddedCount ?? newlyAddedGuests.length,
      isReserve: compTable?.isReserve ?? Boolean(officialT?.isReserve ?? baselineT?.isReserve),
      isExtraEmergency:
        compTable?.isExtraEmergency ??
        Boolean(officialT?.isExtraEmergency ?? baselineT?.isExtraEmergency),
      isRemovedInOfficial,
      plannedSeats,
      officialSeats,
      departedGuests,
      arrivedFromOtherTables,
      newlyAddedGuests,
      stayedGuests,
    };
  }

  // Group MOVED_TABLE guests into directed flow arcs (fromTableId -> toTableId)
  const arcMap = new Map<string, TableFlowArc>();
  for (const g of comparison?.guests ?? []) {
    if (
      g.changeKind !== "MOVED_TABLE" ||
      !g.plannedTableId ||
      !g.officialTableId ||
      g.plannedTableId === g.officialTableId
    ) {
      continue;
    }
    const key = `${g.plannedTableId}->${g.officialTableId}`;
    const existing = arcMap.get(key);
    if (existing) {
      existing.count += 1;
      existing.guests.push(g);
    } else {
      arcMap.set(key, {
        id: key,
        fromTableId: g.plannedTableId,
        toTableId: g.officialTableId,
        fromTableName: g.plannedTableName ?? tableDiffById[g.plannedTableId]?.tableName ?? "",
        toTableName: g.officialTableName ?? tableDiffById[g.officialTableId]?.tableName ?? "",
        count: 1,
        guests: [g],
      });
    }
  }

  const flowArcs = Array.from(arcMap.values()).sort((a, b) => b.count - a.count);

  return {
    baselineScene,
    officialScene,
    overlayScene,
    unifiedBounds,
    tableDiffById,
    baselineSeatsByTable,
    officialSeatsByTable,
    flowArcs,
  };
}
