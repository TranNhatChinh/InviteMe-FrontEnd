import assert from "node:assert/strict";
import test from "node:test";
import type { SeatingPlan } from "../src/features/guests/api/planning-seating.api";
import {
  buildAlphabeticalSeatingDirectory,
  buildPrintableSeatingHtml,
  buildSeatingTableGroups,
} from "../src/features/guests/utils/seating-export";

function makePlan(): SeatingPlan {
  return {
    weddingId: "w1",
    version: 5,
    tables: [
      {
        id: "t-reserve",
        name: "DP 01",
        capacity: 10,
        side: "GROOM",
        row: 2,
        column: 1,
        isReserve: true,
        reserveOpenedAt: "2026-12-27T10:00:00Z",
      },
      { id: "t-main", name: "T01", capacity: 10, side: "GROOM", row: 1, column: 1 },
    ],
    guests: [
      {
        id: "g1",
        version: 1,
        recipientName: "Đặng Minh Khôi",
        honorific: "Anh",
        expectedPeople: 2,
        side: "GROOM",
        group: { id: "FRIENDS", name: "Bạn bè" },
        phone: "0901234567",
        note: null,
      },
      {
        id: "g2",
        version: 1,
        recipientName: "Bùi <script>alert(1)</script> Lan",
        honorific: "Chị",
        expectedPeople: 1,
        side: "BRIDE",
        group: { id: "FAMILY", name: "Gia đình" },
        phone: null,
        note: null,
      },
    ],
    places: [
      {
        id: "p1",
        guestId: "g1",
        position: 1,
        isCheckedIn: true,
        isDeclined: false,
        person: { id: "per1", fullName: "Đặng Minh Khôi", role: "MEMBER", attendanceStatus: "ATTENDING" },
      },
      {
        id: "p2",
        guestId: "g1",
        position: 2,
        isCheckedIn: false,
        isDeclined: true,
        person: { id: "per2", fullName: "Người Từ Chối", role: "MEMBER", attendanceStatus: "DECLINED" },
      },
      {
        id: "p3",
        guestId: "g2",
        position: 1,
        isCheckedIn: false,
        isDeclined: false,
        person: {
          id: "per3",
          fullName: "Bùi <script>alert(1)</script> Lan",
          role: "MEMBER",
          attendanceStatus: "ATTENDING",
        },
      },
    ],
    assignments: [
      { placeId: "p1", tableId: "t-main", seatNumber: 1 },
      { placeId: "p2", tableId: "t-main", seatNumber: 2 },
      { placeId: "p3", tableId: "t-main", seatNumber: 3 },
    ],
    arrivalSeats: [{ arrivalId: "a1", tableId: "t-reserve", seatNumber: 1, guestName: "An Vãng Lai" }],
  };
}

test("buildSeatingTableGroups orders main tables before reserve, filters declined by default, and includes walk-ins", () => {
  const plan = makePlan();
  const defaultGroups = buildSeatingTableGroups(plan);
  assert.equal(defaultGroups.length, 2);
  assert.equal(defaultGroups[0]?.table.name, "T01");
  assert.deepEqual(
    defaultGroups[0]?.seats.map((s) => s.seatNumber),
    [1, 3],
  );
  assert.equal(defaultGroups[1]?.table.name, "DP 01");
  assert.equal(defaultGroups[1]?.seats[0]?.guestName, "An Vãng Lai");
  assert.equal(defaultGroups[1]?.seats[0]?.isWalkIn, true);

  const withoutReserveWithDeclined = buildSeatingTableGroups(plan, {
    includeDeclined: true,
    includeReserve: false,
  });
  assert.equal(withoutReserveWithDeclined.length, 1);
  assert.equal(withoutReserveWithDeclined[0]?.seats.length, 3);
});

test("buildAlphabeticalSeatingDirectory buckets Vietnamese Đ under D and sorts A-Z", () => {
  const buckets = buildAlphabeticalSeatingDirectory(makePlan());
  assert.deepEqual(
    buckets.map((b) => b.letter),
    ["A", "B", "D"],
  );
  assert.equal(buckets[0]?.entries[0]?.guestName, "An Vãng Lai");
  assert.equal(buckets[0]?.entries[0]?.tableName, "DP 01");
  assert.equal(buckets[2]?.entries[0]?.guestName, "Đặng Minh Khôi");
});

test("buildPrintableSeatingHtml escapes HTML/XSS safely and renders both by-table and alphabetical modes", () => {
  const plan = makePlan();
  const byTable = buildPrintableSeatingHtml(plan, {
    title: "Tiệc <script>x</script>",
    mode: "by-table",
    showCheckInBox: true,
    language: "vi",
  });
  assert.ok(!byTable.includes("<script>"));
  assert.ok(byTable.includes("&lt;script&gt;"));
  assert.ok(byTable.includes("T01"));
  assert.ok(byTable.includes("☑"));
  assert.ok(byTable.includes("☐"));

  const alpha = buildPrintableSeatingHtml(plan, {
    title: "Reception",
    mode: "alphabetical",
    language: "en",
  });
  assert.ok(alpha.includes("Alphabetical Guest Directory"));
  assert.ok(alpha.includes("T01 · Seat 1"));
});
