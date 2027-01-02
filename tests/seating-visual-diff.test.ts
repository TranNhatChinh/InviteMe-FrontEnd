import assert from "node:assert/strict";
import test from "node:test";
import type {
  SeatingBaseline,
  SeatingComparison,
  SeatingPlan,
} from "../src/features/guests/api/planning-seating.api";
import {
  buildComparisonVisualModel,
  computeUnifiedBounds,
} from "../src/features/guests/utils/seating-visual-diff";

function makeOfficialPlan(): SeatingPlan {
  return {
    weddingId: "w-1",
    version: 5,
    brideTablesPerRow: 2,
    groomTablesPerRow: 2,
    canvasLayout: {
      receptionMode: "JOINT",
      splitZones: true,
      tables: {
        "t-1": { x: 40, y: 210, side: "BRIDE", shape: "round" },
        "t-2": { x: 310, y: 210, side: "BRIDE", shape: "twoSided" },
        "t-res": { x: 740, y: 210, side: "GROOM", shape: "round" },
      },
      zones: {},
      stage: { x: 320, y: 40, width: 250, height: 112 },
      objects: [],
    },
    tables: [
      { id: "t-1", name: "G01", capacity: 10, side: "BRIDE", row: 1, column: 1 },
      { id: "t-2", name: "G02", capacity: 10, side: "BRIDE", row: 1, column: 2 },
      {
        id: "t-res",
        name: "DP01",
        capacity: 10,
        side: "GROOM",
        row: 1,
        column: 1,
        isReserve: true,
      },
    ],
    guests: [],
    places: [],
    assignments: [],
  };
}

function makeBaseline(): SeatingBaseline {
  return {
    weddingId: "w-1",
    meta: {
      capturedAt: "2026-12-30T10:00:00Z",
      trigger: "AUTO_ON_RECEPTION_START",
      sourcePlanVersion: 2,
    },
    snapshot: {
      brideTablesPerRow: 2,
      groomTablesPerRow: 2,
      canvasLayout: {
        receptionMode: "JOINT",
        splitZones: true,
        tables: {
          "t-1": { x: 40, y: 210, side: "BRIDE", shape: "round" },
          "t-2": { x: 310, y: 210, side: "BRIDE", shape: "twoSided" },
          "t-old": { x: 40, y: 490, side: "BRIDE", shape: "round" },
        },
        zones: {},
        stage: { x: 320, y: 40, width: 250, height: 112 },
        objects: [],
      },
      tables: [
        { id: "t-1", name: "G01", capacity: 10, side: "BRIDE", row: 1, column: 1 },
        { id: "t-2", name: "G02", capacity: 10, side: "BRIDE", row: 1, column: 2 },
        { id: "t-old", name: "G03", capacity: 10, side: "BRIDE", row: 2, column: 1 },
      ],
      assignments: [
        {
          guestId: "p-1",
          receptionInvitationId: "g-1",
          displayName: "Nguyễn Văn An",
          invitationName: "Anh An",
          side: "BRIDE",
          tableId: "t-1",
          tableName: "G01",
          seatNumber: 1,
        },
        {
          guestId: "p-2",
          receptionInvitationId: "g-2",
          displayName: "Trần Thị Bình",
          invitationName: "Chị Bình",
          side: "BRIDE",
          tableId: "t-2",
          tableName: "G02",
          seatNumber: 3,
        },
        {
          guestId: "p-3",
          receptionInvitationId: "g-2",
          displayName: "Trần Minh Quân",
          invitationName: "Chị Bình",
          side: "BRIDE",
          tableId: "t-2",
          tableName: "G02",
          seatNumber: 4,
        },
        {
          guestId: "p-4",
          receptionInvitationId: "g-3",
          displayName: "Lê Hoàng Nam",
          invitationName: "Anh Nam",
          side: "BRIDE",
          tableId: "t-old",
          tableName: "G03",
          seatNumber: 2,
        },
      ],
    },
  };
}

function makeComparison(): SeatingComparison {
  return {
    weddingId: "w-1",
    baseline: {
      capturedAt: "2026-12-30T10:00:00Z",
      trigger: "AUTO_ON_RECEPTION_START",
      sourcePlanVersion: 2,
    },
    summary: {
      hasBaseline: true,
      capturedAt: "2026-12-30T10:00:00Z",
      trigger: "AUTO_ON_RECEPTION_START",
      plannedSeatedCount: 4,
      officialSeatedCount: 4,
      actualCheckedInCount: 3,
      stayedAtPlannedTableCount: 1,
      adherenceRate: 25,
      movedTableCount: 2,
      newlySeatedCount: 1,
      removedOrReleasedCount: 1,
      noShowCount: 1,
      plannedActiveTables: 3,
      officialActiveTables: 2,
      openedReserveTables: 1,
      mergedEmptyTables: 1,
    },
    tables: [
      {
        tableId: "t-1",
        tableName: "G01",
        side: "BRIDE",
        capacity: 10,
        isReserve: false,
        isExtraEmergency: false,
        plannedCount: 1,
        officialCount: 1,
        checkedInCount: 1,
        stayedCount: 1,
        movedInCount: 0,
        movedOutCount: 0,
        newlyAddedCount: 0,
        status: "UNCHANGED",
      },
      {
        tableId: "t-2",
        tableName: "G02",
        side: "BRIDE",
        capacity: 10,
        isReserve: false,
        isExtraEmergency: false,
        plannedCount: 2,
        officialCount: 0,
        checkedInCount: 0,
        stayedCount: 0,
        movedInCount: 0,
        movedOutCount: 2,
        newlyAddedCount: 0,
        status: "MERGED_EMPTY",
      },
      {
        tableId: "t-res",
        tableName: "DP01",
        side: "GROOM",
        capacity: 10,
        isReserve: true,
        isExtraEmergency: false,
        plannedCount: 0,
        officialCount: 3,
        checkedInCount: 2,
        stayedCount: 0,
        movedInCount: 2,
        movedOutCount: 0,
        newlyAddedCount: 1,
        status: "OPENED_RESERVE",
      },
    ],
    guests: [
      {
        guestId: "p-1",
        displayName: "Nguyễn Văn An",
        invitationName: "Anh An",
        plannedTableId: "t-1",
        plannedTableName: "G01",
        plannedSeatNumber: 1,
        officialTableId: "t-1",
        officialTableName: "G01",
        officialSeatNumber: 1,
        isCheckedIn: true,
        isWalkIn: false,
        changeKind: "UNCHANGED",
      },
      {
        guestId: "p-2",
        displayName: "Trần Thị Bình",
        invitationName: "Chị Bình",
        plannedTableId: "t-2",
        plannedTableName: "G02",
        plannedSeatNumber: 3,
        officialTableId: "t-res",
        officialTableName: "DP01",
        officialSeatNumber: 1,
        isCheckedIn: true,
        isWalkIn: false,
        changeKind: "MOVED_TABLE",
      },
      {
        guestId: "p-3",
        displayName: "Trần Minh Quân",
        invitationName: "Chị Bình",
        plannedTableId: "t-2",
        plannedTableName: "G02",
        plannedSeatNumber: 4,
        officialTableId: "t-res",
        officialTableName: "DP01",
        officialSeatNumber: 2,
        isCheckedIn: true,
        isWalkIn: false,
        changeKind: "MOVED_TABLE",
      },
      {
        guestId: "p-4",
        displayName: "Lê Hoàng Nam",
        invitationName: "Anh Nam",
        plannedTableId: "t-old",
        plannedTableName: "G03",
        plannedSeatNumber: 2,
        officialTableId: null,
        officialTableName: null,
        officialSeatNumber: null,
        isCheckedIn: false,
        isWalkIn: false,
        changeKind: "REMOVED_OR_RELEASED",
      },
      {
        arrivalId: "a-walkin",
        displayName: "Khách vãng lai #1",
        invitationName: "Vãng lai",
        plannedTableId: null,
        plannedTableName: null,
        plannedSeatNumber: null,
        officialTableId: "t-res",
        officialTableName: "DP01",
        officialSeatNumber: 3,
        isCheckedIn: true,
        isWalkIn: true,
        changeKind: "ADDED_NEW",
      },
    ],
  };
}

test("buildComparisonVisualModel preserves baseline-only ghost tables, groups flow arcs, and classifies seats", () => {
  const model = buildComparisonVisualModel(makeBaseline(), makeOfficialPlan(), makeComparison());

  assert.ok(model.baselineScene, "baselineScene should be computed");
  assert.equal(model.baselineScene.tables.length, 3);
  assert.equal(model.officialScene.tables.length, 3);
  // overlayScene merges official (3) + baseline-only deleted table t-old (1) = 4
  assert.equal(model.overlayScene.tables.length, 4);
  assert.equal(model.tableDiffById["t-old"]?.isRemovedInOfficial, true);
  assert.equal(model.tableDiffById["t-old"]?.status, "MERGED_EMPTY");

  // Flow arcs aggregate p-2 and p-3 moving together from t-2 -> t-res
  assert.equal(model.flowArcs.length, 1);
  assert.equal(model.flowArcs[0]?.fromTableId, "t-2");
  assert.equal(model.flowArcs[0]?.toTableId, "t-res");
  assert.equal(model.flowArcs[0]?.count, 2);

  // Seat classification
  const t2Planned = model.tableDiffById["t-2"]?.plannedSeats ?? [];
  assert.equal(t2Planned.length, 2);
  assert.equal(t2Planned[0]?.kind, "MOVED_OUT");
  assert.equal(t2Planned[0]?.counterpartTableId, "t-res");

  const tResOfficial = model.tableDiffById["t-res"]?.officialSeats ?? [];
  assert.equal(tResOfficial.length, 3);
  assert.equal(tResOfficial[0]?.kind, "MOVED_IN");
  assert.equal(tResOfficial[2]?.kind, "ADDED_NEW");
  assert.equal(tResOfficial[2]?.isWalkIn, true);

  // Unified bounds enclose both baseline and official tables
  const bounds = computeUnifiedBounds(model.baselineScene, model.officialScene);
  assert.ok(bounds.width >= model.officialScene.bounds.width);
  assert.ok(bounds.height >= model.baselineScene.bounds.height);
});

test("buildComparisonVisualModel handles null canvasLayout cleanly with row/col fallback", () => {
  const official = makeOfficialPlan();
  official.canvasLayout = null;
  const baseline = makeBaseline();
  baseline.snapshot.canvasLayout = null;

  const model = buildComparisonVisualModel(baseline, official, null);
  assert.ok(model.baselineScene);
  assert.equal(model.baselineScene.tables.length, 3);
  assert.equal(model.officialScene.tables.length, 3);
  assert.equal(model.flowArcs.length, 0);
  assert.ok(Number.isFinite(model.unifiedBounds.width));
  assert.ok(model.unifiedBounds.width >= 480);
});
