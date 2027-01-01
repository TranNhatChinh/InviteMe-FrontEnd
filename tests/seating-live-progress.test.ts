import assert from "node:assert/strict";
import test from "node:test";
import type { SeatingPlan } from "../src/features/guests/api/planning-seating.api";
import {
  computeSeatingLiveProgress,
  diffNewlyArrivedPlaces,
} from "../src/features/guests/utils/seating-live-progress";

function makePlan(): SeatingPlan {
  return {
    weddingId: "w1",
    version: 3,
    tables: [
      { id: "t-ready", name: "Bàn 1", capacity: 10, side: "GROOM" },
      { id: "t-filling", name: "Bàn 2", capacity: 10, side: "BRIDE" },
      { id: "t-empty", name: "Bàn 3", capacity: 10, side: "GROOM" },
      { id: "t-unassigned", name: "Bàn 4", capacity: 10, side: "BRIDE" },
    ],
    guests: [
      {
        id: "g1",
        version: 1,
        recipientName: "Nguyễn Văn An",
        honorific: "Anh",
        guestCount: 5,
        side: "GROOM",
        group: { id: "FRIENDS", name: "Bạn bè" },
        phone: null,
        note: null,
      },
      {
        id: "g2",
        version: 1,
        recipientName: "Trần Thị Bình",
        honorific: "Chị",
        guestCount: 3,
        side: "BRIDE",
        group: { id: "COLLEAGUES", name: "Đồng nghiệp" },
        phone: null,
        note: null,
      },
    ],
    places: [
      // Table 1: 4 of 5 arrived -> 80% -> READY!
      { id: "p1", receptionInvitationId: "g1", position: 1, isCheckedIn: true, isDeclined: false, person: { id: "u1", fullName: "Nguyễn Văn An", role: "PRIMARY", attendanceStatus: "ATTENDING" } },
      { id: "p2", receptionInvitationId: "g1", position: 2, isCheckedIn: true, isDeclined: false, person: null },
      { id: "p3", receptionInvitationId: "g1", position: 3, isCheckedIn: true, isDeclined: false, person: null },
      { id: "p4", receptionInvitationId: "g1", position: 4, isCheckedIn: true, isDeclined: false, person: null },
      { id: "p5", receptionInvitationId: "g1", position: 5, isCheckedIn: false, isDeclined: false, person: null },
      // Table 2: 1 of 2 arrived -> 50% -> FILLING
      { id: "p6", receptionInvitationId: "g2", position: 1, isCheckedIn: true, isDeclined: false, person: { id: "u6", fullName: "Trần Thị Bình", role: "PRIMARY", attendanceStatus: "ATTENDING" } },
      { id: "p7", receptionInvitationId: "g2", position: 2, isCheckedIn: false, isDeclined: false, person: null },
      // Table 3: 0 of 1 arrived -> EMPTY
      { id: "p8", receptionInvitationId: "g2", position: 3, isCheckedIn: false, isDeclined: false, person: null },
      // Checked in but no seat -> arrivedUnseated = 1
      { id: "p9", receptionInvitationId: "g2", position: 4, isCheckedIn: true, isDeclined: false, person: { id: "u9", fullName: "Lê Minh", role: "COMPANION", attendanceStatus: "ATTENDING" } },
    ],
    assignments: [
      { guestId: "p1", tableId: "t-ready", seatNumber: 1 },
      { guestId: "p2", tableId: "t-ready", seatNumber: 2 },
      { guestId: "p3", tableId: "t-ready", seatNumber: 3 },
      { guestId: "p4", tableId: "t-ready", seatNumber: 4 },
      { guestId: "p5", tableId: "t-ready", seatNumber: 5 },
      { guestId: "p6", tableId: "t-filling", seatNumber: 1 },
      { guestId: "p7", tableId: "t-filling", seatNumber: 2 },
      { guestId: "p8", tableId: "t-empty", seatNumber: 1 },
    ],
    arrivalSeats: [
      // Walk-in seated on t-unassigned counts as both assigned & arrived (1/1 = 100% ready!)
      { arrivalId: "a1", tableId: "t-unassigned", seatNumber: 1, guestName: "Khách vãng lai" },
    ],
  };
}

test("computeSeatingLiveProgress classifies ready, filling, empty and unassigned tables accurately", () => {
  const plan = makePlan();
  const summary = computeSeatingLiveProgress(plan);

  assert.equal(summary.byTable.get("t-ready")?.status, "ready");
  assert.equal(summary.byTable.get("t-ready")?.rate, 80);
  assert.equal(summary.byTable.get("t-ready")?.arrived, 4);
  assert.equal(summary.byTable.get("t-ready")?.assigned, 5);

  assert.equal(summary.byTable.get("t-filling")?.status, "filling");
  assert.equal(summary.byTable.get("t-filling")?.rate, 50);

  assert.equal(summary.byTable.get("t-empty")?.status, "empty");
  assert.equal(summary.byTable.get("t-empty")?.arrived, 0);

  // arrivalSeat on t-unassigned makes it 1/1 ready
  assert.equal(summary.byTable.get("t-unassigned")?.status, "ready");
  assert.equal(summary.byTable.get("t-unassigned")?.arrived, 1);

  assert.equal(summary.readyTables, 2);
  assert.equal(summary.activeTables, 4);
  assert.equal(summary.arrivedUnseated, 1);
  assert.equal(summary.totalArrived, 7);
});

test("computeSeatingLiveProgress marks truly empty table with zero assignments as unassigned", () => {
  const plan = makePlan();
  plan.arrivalSeats = [];
  const summary = computeSeatingLiveProgress(plan);
  assert.equal(summary.byTable.get("t-unassigned")?.status, "unassigned");
  assert.equal(summary.readyTables, 1);
  assert.equal(summary.activeTables, 3);
});

test("diffNewlyArrivedPlaces reports only newly checked-in guests with their table names", () => {
  const plan = makePlan();
  const prev = new Set(["p1", "p2", "p3", "p4"]);
  const newly = diffNewlyArrivedPlaces(prev, plan);

  assert.deepEqual(
    newly.map((x) => ({ guestId: x.guestId, guestName: x.guestName, tableName: x.tableName })),
    [
      { guestId: "p6", guestName: "Trần Thị Bình", tableName: "Bàn 2" },
      { guestId: "p9", guestName: "Lê Minh", tableName: null },
    ],
  );
});
