import assert from "node:assert/strict";
import test from "node:test";
import type { SeatingPlan } from "../src/features/guests/api/planning-seating.api";
import {
  buildUndoAction,
  createDebouncedCallback,
  searchSeatedGuests,
} from "../src/features/guests/utils/seating-search-and-undo";

function makePlan(): SeatingPlan {
  return {
    weddingId: "w1",
    version: 3,
    tables: [
      { id: "t1", name: "T01", capacity: 10, side: "GROOM" },
      { id: "t2", name: "T02", capacity: 10, side: "BRIDE" },
    ],
    guests: [
      {
        id: "g1",
        version: 1,
        recipientName: "Đặng Minh Khôi",
        honorific: "Anh",
        guestCount: 2,
        side: "GROOM",
        group: { id: "FRIENDS", name: "Bạn bè" },
        phone: "0901234567",
        note: null,
      },
      {
        id: "g2",
        version: 1,
        recipientName: "Nguyễn Lan Anh",
        honorific: "Chị",
        guestCount: 1,
        side: "BRIDE",
        group: { id: "FAMILY", name: "Gia đình" },
        phone: null,
        note: null,
      },
    ],
    places: [
      {
        id: "p1",
        receptionInvitationId: "g1",
        position: 1,
        isCheckedIn: false,
        isDeclined: false,
        person: { id: "per1", fullName: "Đặng Minh Khôi", role: "MEMBER", attendanceStatus: "ATTENDING" },
      },
      {
        id: "p2",
        receptionInvitationId: "g1",
        position: 2,
        isCheckedIn: true,
        isDeclined: false,
        person: { id: "per2", fullName: "Trần Bảo Ngọc", role: "MEMBER", attendanceStatus: "ATTENDING" },
      },
      {
        id: "p3",
        receptionInvitationId: "g2",
        position: 1,
        isCheckedIn: false,
        isDeclined: false,
        person: { id: "per3", fullName: "Nguyễn Lan Anh", role: "MEMBER", attendanceStatus: "ATTENDING" },
      },
    ],
    assignments: [
      { guestId: "p1", tableId: "t1", seatNumber: 4 },
      { guestId: "p3", tableId: "t2", seatNumber: 7 },
    ],
    arrivalSeats: [{ arrivalId: "arr-1", tableId: "t1", seatNumber: 9, guestName: "Chú Tư Vãng Lai" }],
  };
}

test("searchSeatedGuests folds Vietnamese accents and finds regular guests, phone numbers, tables, and walk-ins", () => {
  const plan = makePlan();
  const byName = searchSeatedGuests(plan, "dang minh");
  assert.equal(byName[0]?.guestId, "p1");
  assert.equal(byName[0]?.tableName, "T01");
  assert.equal(byName[0]?.seatNumber, 4);

  const byPhone = searchSeatedGuests(plan, "090123");
  assert.equal(byPhone[0]?.guestId, "p1");

  const byWalkIn = searchSeatedGuests(plan, "chu tu");
  assert.equal(byWalkIn[0]?.isWalkIn, true);
  assert.equal(byWalkIn[0]?.tableName, "T01");
  assert.equal(byWalkIn[0]?.seatNumber, 9);

  assert.deepEqual(searchSeatedGuests(plan, "   "), []);
});

test("buildUndoAction builds inverse actions for SWAP_PLACES and single-table MOVE_PLACES, and blocks unsafe undos", () => {
  const plan = makePlan();

  // Swap is its own inverse
  assert.deepEqual(buildUndoAction(plan, { action: "SWAP_PLACES", guestIds: ["p1", "p3"] }), {
    action: "SWAP_PLACES",
    guestIds: ["p1", "p3"],
  });

  // Single seated guest moved to another table -> restores exact table & seatNumber
  assert.deepEqual(
    buildUndoAction(plan, { action: "MOVE_PLACES", guestIds: ["p1"], tableId: "t2", seatNumber: 1 }),
    { action: "MOVE_PLACES", guestIds: ["p1"], tableId: "t1", seatNumber: 4 },
  );

  // Checked-in previously unassigned guest -> cannot undo to null (BE forbids unassigning checked-in guests)
  assert.equal(
    buildUndoAction(plan, { action: "MOVE_PLACES", guestIds: ["p2"], tableId: "t1" }),
    null,
  );

  // Move across two different origin tables -> no single-call undo
  assert.equal(
    buildUndoAction(plan, { action: "MOVE_PLACES", guestIds: ["p1", "p3"], tableId: null }),
    null,
  );

  // Move with releaseGuestIds -> not safely undoable in one call
  assert.equal(
    buildUndoAction(plan, {
      action: "MOVE_PLACES",
      guestIds: ["p1"],
      tableId: "t2",
      releaseGuestIds: ["p3"],
    }),
    null,
  );
});

test("createDebouncedCallback coalesces rapid bursts into a single call", async () => {
  let count = 0;
  const debounced = createDebouncedCallback(() => {
    count++;
  }, 30);
  debounced.schedule();
  debounced.schedule();
  debounced.schedule();
  await new Promise((resolve) => setTimeout(resolve, 65));
  assert.equal(count, 1);

  debounced.schedule();
  debounced.cancel();
  await new Promise((resolve) => setTimeout(resolve, 65));
  assert.equal(count, 1);
});
