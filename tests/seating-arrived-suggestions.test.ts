import assert from "node:assert/strict";
import test from "node:test";
import type { SeatingPlan } from "../src/features/guests/api/planning-seating.api";
import {
  getArrivedUnseatedGuestIds,
  suggestTablesForArrivedPlaces,
} from "../src/features/guests/utils/seating-arrived-suggestions";

function makePlan(overrides: Partial<SeatingPlan> = {}): SeatingPlan {
  return {
    weddingId: "w1",
    version: 1,
    tables: [
      { id: "t-groom-friends", name: "Bàn 1", capacity: 10, side: "GROOM", groupId: "FRIENDS" },
      { id: "t-groom-other", name: "Bàn 2", capacity: 10, side: "GROOM", groupId: "COLLEAGUES" },
      { id: "t-bride-friends", name: "Bàn 3", capacity: 10, side: "BRIDE", groupId: "FRIENDS" },
      {
        id: "t-reserve-open",
        name: "Bàn dự phòng 1",
        capacity: 10,
        isReserve: true,
        reserveOpenedAt: "2026-10-29T10:00:00Z",
      },
      {
        id: "t-reserve-closed",
        name: "Bàn dự phòng 2",
        capacity: 10,
        isReserve: true,
        reserveOpenedAt: null,
      },
    ],
    guests: [
      {
        id: "g1",
        version: 1,
        recipientName: "Nguyễn Văn An",
        honorific: "Anh",
        guestCount: 2,
        side: "GROOM",
        group: { id: "FRIENDS", name: "Bạn bè" },
        phone: null,
        note: null,
      },
    ],
    places: [
      {
        id: "p1",
        receptionInvitationId: "g1",
        position: 1,
        isCheckedIn: true,
        isDeclined: false,
        person: { id: "per1", fullName: "Nguyễn Văn An", role: "PRIMARY", attendanceStatus: "ATTENDING" },
      },
      {
        id: "p2",
        receptionInvitationId: "g1",
        position: 2,
        isCheckedIn: true,
        isDeclined: false,
        person: { id: "per2", fullName: "Trần Thị B", role: "COMPANION", attendanceStatus: "ATTENDING" },
      },
    ],
    assignments: [],
    arrivalSeats: [],
    ...overrides,
  };
}

test("getArrivedUnseatedGuestIds returns only checked-in, non-declined, unassigned places", () => {
  const plan = makePlan({
    places: [
      { id: "p-arrived-unseated", receptionInvitationId: "g1", position: 1, isCheckedIn: true, isDeclined: false, person: null },
      { id: "p-arrived-seated", receptionInvitationId: "g1", position: 2, isCheckedIn: true, isDeclined: false, person: null },
      { id: "p-not-arrived", receptionInvitationId: "g1", position: 3, isCheckedIn: false, isDeclined: false, person: null },
      { id: "p-declined", receptionInvitationId: "g1", position: 4, isCheckedIn: true, isDeclined: true, person: null },
    ],
    assignments: [{ guestId: "p-arrived-seated", tableId: "t-groom-friends", seatNumber: 1 }],
  });

  assert.deepEqual(getArrivedUnseatedGuestIds(plan), ["p-arrived-unseated"]);
});

test("suggestTablesForArrivedPlaces ranks same-party table first, then side+group, then open reserve, never closed reserve", () => {
  const plan = makePlan({
    assignments: [{ guestId: "p1", tableId: "t-bride-friends", seatNumber: 1 }],
  });

  // p2 belongs to g1 whose companion p1 is already on t-bride-friends
  const suggestions = suggestTablesForArrivedPlaces(plan, ["p2"], 5);
  assert.equal(suggestions[0]?.table.id, "t-bride-friends");
  assert.equal(suggestions[0]?.reason, "sameParty");
  assert.equal(suggestions[1]?.table.id, "t-groom-friends");
  assert.equal(suggestions[1]?.reason, "sideAndGroup");
  assert.ok(suggestions.some((s) => s.table.id === "t-reserve-open" && s.reason === "openReserve"));
  assert.ok(!suggestions.some((s) => s.table.id === "t-reserve-closed"));
});

test("suggestTablesForArrivedPlaces caps at 3 suggestions by default and respects free seats including arrivalSeats", () => {
  const plan = makePlan({
    tables: [
      { id: "t-full", name: "Bàn đầy", capacity: 2, side: "GROOM", groupId: "FRIENDS" },
      { id: "t-tight", name: "Bàn vừa", capacity: 4, side: "GROOM", groupId: "FRIENDS" },
      { id: "t-wide", name: "Bàn rộng", capacity: 10, side: "GROOM", groupId: "FRIENDS" },
      { id: "t-other", name: "Bàn khác", capacity: 10, side: "BRIDE", groupId: "OTHER" },
      { id: "t-extra", name: "Bàn phụ", capacity: 10, side: "BRIDE", groupId: "OTHER" },
    ],
    assignments: [{ guestId: "other-p", tableId: "t-full", seatNumber: 1 }],
    arrivalSeats: [{ arrivalId: "a1", tableId: "t-full", seatNumber: 2, guestName: "Walk-in" }],
  });

  const suggestions = suggestTablesForArrivedPlaces(plan, ["p1", "p2"]);
  assert.equal(suggestions.length, 3);
  assert.ok(!suggestions.some((s) => s.table.id === "t-full"));
  // Tighter fit among equal-tier matches comes first
  assert.equal(suggestions[0]?.table.id, "t-tight");
  assert.equal(suggestions[0]?.freeSeats, 4);
});

test("suggestTablesForArrivedPlaces returns empty array when no table can fit the party or guestIds is empty", () => {
  const plan = makePlan({
    tables: [{ id: "t-small", name: "Bàn nhỏ", capacity: 1, side: "GROOM", groupId: "FRIENDS" }],
  });

  assert.deepEqual(suggestTablesForArrivedPlaces(plan, ["p1", "p2"]), []);
  assert.deepEqual(suggestTablesForArrivedPlaces(plan, []), []);
});

test("suggestTablesForArrivedPlaces suggests replacing non-checked-in declined seats on same-party table before moving elsewhere", () => {
  const plan = makePlan({
    tables: [
      { id: "t-party", name: "Bàn 1", capacity: 2, side: "GROOM", groupId: "FRIENDS" },
      { id: "t-other", name: "Bàn 2", capacity: 10, side: "GROOM", groupId: "FRIENDS" },
    ],
    places: [
      {
        id: "p1",
        receptionInvitationId: "g1",
        position: 1,
        isCheckedIn: true,
        isDeclined: false,
        person: { id: "per1", fullName: "Nguyễn Văn An", role: "PRIMARY", attendanceStatus: "ATTENDING" },
      },
      {
        id: "p-declined",
        receptionInvitationId: "g1",
        position: 2,
        isCheckedIn: false,
        isDeclined: true,
        person: { id: "per-dec", fullName: "Khách từ chối", role: "COMPANION", attendanceStatus: "DECLINED" },
      },
      {
        id: "p2",
        receptionInvitationId: "g1",
        position: 3,
        isCheckedIn: true,
        isDeclined: false,
        person: { id: "per2", fullName: "Người đi cùng mới", role: "COMPANION", attendanceStatus: "ATTENDING" },
      },
    ],
    assignments: [
      { guestId: "p1", tableId: "t-party", seatNumber: 1 },
      { guestId: "p-declined", tableId: "t-party", seatNumber: 2 },
    ],
  });

  const suggestions = suggestTablesForArrivedPlaces(plan, ["p2"], 3);
  assert.equal(suggestions[0]?.table.id, "t-party");
  assert.equal(suggestions[0]?.reason, "sameParty");
  assert.deepEqual(suggestions[0]?.releaseDeclinedGuestIds, ["p-declined"]);
  assert.equal(suggestions[1]?.table.id, "t-other");
  assert.equal(suggestions[1]?.releaseDeclinedGuestIds, undefined);
});

test("suggestTablesForArrivedPlaces never replaces a declined guest who has already checked in", () => {
  const plan = makePlan({
    tables: [{ id: "t-full", name: "Bàn 1", capacity: 1, side: "GROOM", groupId: "FRIENDS" }],
    places: [
      {
        id: "p-declined-arrived",
        receptionInvitationId: "g1",
        position: 1,
        isCheckedIn: true,
        isDeclined: true,
        person: { id: "per1", fullName: "Vẫn đến", role: "PRIMARY", attendanceStatus: "DECLINED" },
      },
      {
        id: "p2",
        receptionInvitationId: "g1",
        position: 2,
        isCheckedIn: true,
        isDeclined: false,
        person: { id: "per2", fullName: "Người mới", role: "COMPANION", attendanceStatus: "ATTENDING" },
      },
    ],
    assignments: [{ guestId: "p-declined-arrived", tableId: "t-full", seatNumber: 1 }],
  });

  assert.deepEqual(suggestTablesForArrivedPlaces(plan, ["p2"]), []);
});
