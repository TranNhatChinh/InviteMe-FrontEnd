import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCheckInSeatingMapReceptions,
  declinedPeople,
  eligibleUncheckedPlaceIds,
  filterArrivalsByTab,
  requiresExtraConfirmation,
  undecidedPlaceIds,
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
      linkedReceptionInvitationId: null,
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
      status: "OFFICIAL",
      recordedBy: "Host",
      note: null,
      linkedReceptionInvitationId: "g2",
      officialCheckedIn: 1,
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

test("undecidedPlaceIds offers late or not coming only for absent people of a group that is here", () => {
  const seat = (placeId: string, more: Partial<SeatLookup["seats"][number]> = {}) => ({
    placeId,
    position: Number(placeId.slice(1)),
    participantId: placeId,
    personName: placeId,
    status: "USED" as const,
    table: "Bàn 01",
    seatNumber: Number(placeId.slice(1)),
    checkedInAt: null,
    checkInKind: null,
    checkInMethod: null,
    originalRsvpStatus: "ATTENDING" as const,
    ...more,
  });
  const guest = (seats: SeatLookup["seats"]): SeatLookup => ({
    guestId: "g1",
    recipientName: "Gia đình bác An",
    honorific: "Bác",
    published: true,
    rsvpCheckInPolicy: "REQUIRED",
    allowWalkIns: true,
    seats,
  });
  const four = guest([seat("p1"), seat("p2"), seat("p3"), seat("p4")]);

  assert.deepEqual(undecidedPlaceIds(four, ["p1", "p2"], true), ["p3", "p4"]);
  assert.deepEqual(undecidedPlaceIds(four, ["p1", "p2", "p3", "p4"], true), []);
  assert.deepEqual(undecidedPlaceIds(four, [], true), []);
  assert.deepEqual(undecidedPlaceIds(four, ["p1"], false), []);
  assert.deepEqual(undecidedPlaceIds(null, [], true), []);

  const partlyHere = guest([
    seat("p1", { checkedInAt: "2026-12-25T10:00:00Z" }),
    seat("p2"),
    seat("p3", { status: "UNUSED" }),
    seat("p4", { seatReleasedAt: "2026-12-25T10:05:00Z", table: null, seatNumber: null }),
  ]);
  assert.deepEqual(undecidedPlaceIds(partlyHere, [], true), ["p2"]);
});

test("declinedPeople tells one person who declined apart from a whole invitation that did", () => {
  const seat = (
    position: number,
    status: "USED" | "UNUSED",
    checkedInAt: string | null = null,
  ) => ({
    placeId: `p${position}`,
    position,
    participantId: null,
    personName: position === 3 ? null : `Người ${position}`,
    status,
    table: null,
    seatNumber: null,
    checkedInAt,
    checkInKind: null,
    checkInMethod: null,
    originalRsvpStatus: null,
  });
  assert.deepEqual(declinedPeople([seat(1, "USED"), seat(2, "USED")]), { seats: [], all: false });

  const some = declinedPeople([seat(1, "USED"), seat(2, "UNUSED"), seat(3, "UNUSED")]);
  assert.deepEqual(
    some.seats.map((item) => item.placeId),
    ["p2", "p3"],
  );
  assert.equal(some.all, false);
  assert.equal(declinedPeople([seat(1, "UNUSED"), seat(2, "UNUSED")]).all, true);
  assert.equal(declinedPeople([seat(1, "UNUSED", "2026-12-25T10:00:00Z")]).seats.length, 0);
});
