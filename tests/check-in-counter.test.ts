import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCheckInSeatingMapReceptions,
  eligibleUncheckedPlaceIds,
  filterArrivalsByTab,
  requiresExtraConfirmation,
} from "../src/features/guests/utils/check-in-counter";
import type { SeatLookup } from "../src/features/guests/api/seat-lookup.api";
import type { Arrival } from "../src/features/guests/api/reception-arrivals.api";
import type { SeatingPlan } from "../src/features/guests/api/planning-seating.api";

test("eligibleUncheckedPlaceIds respects RSVP policy and skips checked-in or declined places", () => {
  const baseGuest: SeatLookup = {
    guestId: "g1",
    recipientName: "Gia đình anh Minh",
    honorific: "Anh",
    published: true,
    rsvpCheckInPolicy: "REQUIRED",
    allowWalkIns: true,
    seats: [
      {
        placeId: "p1",
        position: 1,
        participantId: "part-1",
        personName: "Anh Minh",
        status: "USED",
        table: "Bàn 01",
        seatNumber: 1,
        checkedInAt: null,
        checkInKind: null,
        checkInMethod: null,
        originalRsvpStatus: "ATTENDING",
      },
      {
        placeId: "p2",
        position: 2,
        participantId: "part-2",
        personName: "Chị Lan",
        status: "USED",
        table: "Bàn 01",
        seatNumber: 2,
        checkedInAt: "2026-12-24T11:00:00Z",
        checkInKind: "INVITED",
        checkInMethod: "NORMAL",
        originalRsvpStatus: "ATTENDING",
      },
      {
        placeId: "p3",
        position: 3,
        participantId: null,
        personName: "Bé An",
        status: "PENDING",
        table: "Bàn 01",
        seatNumber: 3,
        checkedInAt: null,
        checkInKind: null,
        checkInMethod: null,
        originalRsvpStatus: "NOT_RESPONDED",
      },
      {
        placeId: "p4",
        position: 4,
        participantId: null,
        personName: "Khách từ chối",
        status: "UNUSED",
        table: null,
        seatNumber: null,
        checkedInAt: null,
        checkInKind: null,
        checkInMethod: null,
        originalRsvpStatus: "DECLINED",
      },
    ],
  };

  assert.deepEqual(eligibleUncheckedPlaceIds(baseGuest), ["p1"]);
  assert.deepEqual(eligibleUncheckedPlaceIds({ ...baseGuest, rsvpCheckInPolicy: "OPTIONAL" }), [
    "p1",
    "p3",
  ]);
  assert.equal(
    requiresExtraConfirmation({ selectedPending: false, capacityOverride: false }),
    false,
  );
  assert.equal(requiresExtraConfirmation({ selectedPending: true, capacityOverride: false }), true);
  assert.equal(requiresExtraConfirmation({ selectedPending: false, capacityOverride: true }), true);
});

test("filterArrivalsByTab filters waiting and admitted arrivals accurately", () => {
  const arrivals: Arrival[] = [
    {
      id: "a1",
      guestName: "Khách chờ",
      peopleCount: 2,
      arrivedAt: "2026-12-24T10:00:00Z",
      status: "WAITING",
      recordedBy: "Host",
      note: null,
      linkedGuestId: null,
      officialCheckedIn: 0,
      version: 1,
      decidedBy: null,
      decidedAt: null,
    },
    {
      id: "a2",
      guestName: "Khách đã vào",
      peopleCount: 1,
      arrivedAt: "2026-12-24T10:05:00Z",
      status: "WALK_IN_ADMITTED",
      recordedBy: "Host",
      note: null,
      linkedGuestId: null,
      officialCheckedIn: 0,
      version: 1,
      decidedBy: "Host",
      decidedAt: "2026-12-24T10:06:00Z",
    },
  ];
  assert.equal(filterArrivalsByTab(arrivals, "ALL").length, 2);
  assert.equal(filterArrivalsByTab(arrivals, "WAITING").length, 1);
  assert.equal(filterArrivalsByTab(arrivals, "ADMITTED").length, 1);
});

test("buildCheckInSeatingMapReceptions highlights checked-in guest table for floor wayfinding", () => {
  const plan: SeatingPlan = {
    weddingId: "w1",
    version: 1,
    tables: [
      { id: "t1", name: "Bàn 05", capacity: 10, side: "GROOM", row: 1, column: 1 },
      { id: "t2", name: "Bàn Dự Phòng", capacity: 10, isReserve: true, reserveOpenedAt: null },
    ],
    guests: [],
    places: [],
    assignments: [],
  };
  const receptions = buildCheckInSeatingMapReceptions({
    plan,
    recipientName: "Anh Minh",
    receptionId: "r1",
    receptionName: "Tiệc nhà trai",
    places: [
      {
        placeId: "p1",
        position: 1,
        personName: "Anh Minh",
        status: "USED",
        table: "Bàn 05",
        seatNumber: 3,
        checkedInAt: "2026-12-24T11:00:00Z",
        result: "CHECKED_IN",
        kind: "INVITED",
        checkInMethod: "NORMAL",
        originalRsvpStatus: "ATTENDING",
      },
    ],
  });

  assert.equal(receptions.length, 1);
  const rec = receptions[0];
  assert.ok(rec);
  assert.equal(rec.tables.length, 1); // Reserve unopened table excluded
  assert.equal(rec.tables[0]?.isMyTable, true);
  assert.deepEqual(rec.tables[0]?.mySeatNumbers, [3]);
});
