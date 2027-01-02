import assert from "node:assert/strict";
import test from "node:test";
import {
  seatingBaselineSchema,
  seatingComparisonSchema,
  type SeatingGuestComparison,
} from "../src/features/guests/api/planning-seating.api";
import {
  comparisonChangeLabel,
  filterComparisonGuests,
  tableStatusBadge,
} from "../src/features/guests/utils/seating-comparison";

const sampleGuests: SeatingGuestComparison[] = [
  {
    guestId: "p-1",
    arrivalId: null,
    receptionInvitationId: "g-1",
    displayName: "Nguyễn Văn An",
    invitationName: "Anh Nguyễn Văn An",
    side: "GROOM",
    group: "FAMILY",
    plannedTableId: "t-1",
    plannedTableName: "T01",
    plannedSeatNumber: 1,
    officialTableId: "t-1",
    officialTableName: "T01",
    officialSeatNumber: 1,
    isCheckedIn: true,
    isWalkIn: false,
    changeKind: "UNCHANGED",
  },
  {
    guestId: "p-2",
    arrivalId: null,
    receptionInvitationId: "g-2",
    displayName: "Trần Thị Bình",
    invitationName: "Chị Trần Thị Bình",
    side: "BRIDE",
    group: "FRIENDS",
    plannedTableId: "t-2",
    plannedTableName: "G02",
    plannedSeatNumber: 3,
    officialTableId: "t-5",
    officialTableName: "G05",
    officialSeatNumber: 2,
    isCheckedIn: true,
    isWalkIn: false,
    changeKind: "MOVED_TABLE",
  },
  {
    guestId: null,
    arrivalId: "a-1",
    receptionInvitationId: null,
    displayName: "Khách Vãng Lai 1",
    invitationName: "Khách vãng lai",
    side: null,
    group: null,
    plannedTableId: null,
    plannedTableName: null,
    plannedSeatNumber: null,
    officialTableId: "t-dp1",
    officialTableName: "DP 01",
    officialSeatNumber: 1,
    isCheckedIn: true,
    isWalkIn: true,
    changeKind: "ADDED_NEW",
  },
  {
    guestId: "p-3",
    arrivalId: null,
    receptionInvitationId: "g-3",
    displayName: "Lê Minh Cúc",
    invitationName: "Chị Lê Minh Cúc",
    side: "GROOM",
    group: "COLLEAGUES",
    plannedTableId: "t-1",
    plannedTableName: "T01",
    plannedSeatNumber: 4,
    officialTableId: null,
    officialTableName: null,
    officialSeatNumber: null,
    isCheckedIn: false,
    isWalkIn: false,
    changeKind: "REMOVED_OR_RELEASED",
  },
];

test("filterComparisonGuests filters by change kind and searches across names and tables", () => {
  assert.equal(filterComparisonGuests(sampleGuests, "changes", "").length, 3);
  assert.equal(filterComparisonGuests(sampleGuests, "all", "").length, 4);
  assert.equal(filterComparisonGuests(sampleGuests, "MOVED_TABLE", "").length, 1);
  assert.equal(filterComparisonGuests(sampleGuests, "ADDED_NEW", "").length, 1);
  assert.equal(filterComparisonGuests(sampleGuests, "REMOVED_OR_RELEASED", "").length, 1);
  assert.equal(filterComparisonGuests(sampleGuests, "UNCHANGED", "").length, 1);

  const byOldTable = filterComparisonGuests(sampleGuests, "all", "G02");
  assert.deepEqual(
    byOldTable.map((g) => g.displayName),
    ["Trần Thị Bình"],
  );

  const byReserve = filterComparisonGuests(sampleGuests, "all", "dp 01");
  assert.deepEqual(
    byReserve.map((g) => g.displayName),
    ["Khách Vãng Lai 1"],
  );
});

test("comparisonChangeLabel and tableStatusBadge return Vietnamese labels for all statuses", () => {
  assert.equal(comparisonChangeLabel("MOVED_TABLE", false), "Đổi bàn thực tế");
  assert.equal(comparisonChangeLabel("ADDED_NEW", true), "Khách vãng lai");
  assert.equal(comparisonChangeLabel("ADDED_NEW", false), "Mới xếp thêm");
  assert.equal(comparisonChangeLabel("REMOVED_OR_RELEASED", false), "Rời ghế / Trả chỗ");
  assert.equal(comparisonChangeLabel("UNCHANGED", false), "Đúng dự kiến");

  assert.equal(tableStatusBadge("MERGED_EMPTY").label, "Đã gộp trống");
  assert.equal(tableStatusBadge("OPENED_RESERVE").label, "Dự phòng đã mở");
  assert.equal(tableStatusBadge("EXTRA_EMERGENCY").label, "Kê thêm khẩn cấp");
  assert.equal(tableStatusBadge("MODIFIED").label, "Có thay đổi");
  assert.equal(tableStatusBadge("UNCHANGED").label, "Giữ nguyên");
});

test("seatingBaselineSchema and seatingComparisonSchema validate BE API payloads", () => {
  const baseline = seatingBaselineSchema.parse({
    weddingId: "w-1",
    meta: {
      capturedAt: "2026-12-30T10:00:00Z",
      capturedBy: "u-1",
      trigger: "AUTO_ON_RECEPTION_START",
      sourcePlanVersion: 4,
    },
    snapshot: {
      tables: [
        {
          id: "t-1",
          name: "T01",
          capacity: 10,
          group: "FAMILY",
          side: "GROOM",
          row: 1,
          column: 1,
          isReserve: false,
        },
      ],
      assignments: [
        {
          guestId: "p-1",
          receptionInvitationId: "g-1",
          displayName: "Nguyễn Văn An",
          invitationName: "Anh Nguyễn Văn An",
          side: "GROOM",
          group: "FAMILY",
          tableId: "t-1",
          tableName: "T01",
          seatNumber: 1,
        },
      ],
      brideTablesPerRow: 2,
      groomTablesPerRow: 2,
      canvasLayout: null,
    },
  });
  assert.equal(baseline.meta.sourcePlanVersion, 4);

  const comparison = seatingComparisonSchema.parse({
    weddingId: "w-1",
    baseline: baseline.meta,
    summary: {
      hasBaseline: true,
      capturedAt: "2026-12-30T10:00:00Z",
      trigger: "AUTO_ON_RECEPTION_START",
      plannedSeatedCount: 3,
      officialSeatedCount: 3,
      actualCheckedInCount: 3,
      stayedAtPlannedTableCount: 1,
      adherenceRate: 33.3,
      movedTableCount: 1,
      newlySeatedCount: 1,
      removedOrReleasedCount: 1,
      noShowCount: 0,
      plannedActiveTables: 2,
      officialActiveTables: 3,
      openedReserveTables: 1,
      mergedEmptyTables: 1,
    },
    tables: [
      {
        tableId: "t-1",
        tableName: "T01",
        side: "GROOM",
        group: "FAMILY",
        capacity: 10,
        isReserve: false,
        isExtraEmergency: false,
        plannedCount: 2,
        officialCount: 1,
        checkedInCount: 1,
        stayedCount: 1,
        movedInCount: 0,
        movedOutCount: 1,
        newlyAddedCount: 0,
        status: "MODIFIED",
      },
    ],
    guests: sampleGuests,
  });
  assert.equal(comparison.summary.adherenceRate, 33.3);
  assert.equal(comparison.guests.length, 4);
});
