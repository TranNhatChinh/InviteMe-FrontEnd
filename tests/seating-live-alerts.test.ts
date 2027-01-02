import assert from "node:assert/strict";
import test from "node:test";
import type { SeatingPlan } from "../src/features/guests/api/planning-seating.api";
import { computeOperationalSeatingAlerts } from "../src/features/guests/utils/seating-live-alerts";

function makePlan(): SeatingPlan {
  return {
    weddingId: "w1",
    version: 5,
    tables: [
      { id: "t-full", name: "Bàn 1", capacity: 10, side: "GROOM" },
      { id: "t-low-a", name: "Bàn 2", capacity: 10, side: "GROOM" },
      { id: "t-low-b", name: "Bàn 3", capacity: 10, side: "GROOM" },
      { id: "t-low-bride", name: "Bàn 4", capacity: 10, side: "BRIDE" },
      { id: "t-reserve", name: "Bàn DP 1", capacity: 10, side: "GROOM", isReserve: true, reserveOpenedAt: "2026-10-29T10:00:00Z" },
    ],
    guests: [
      {
        id: "g-vip-absent",
        version: 1,
        recipientName: "Bác Hùng",
        honorific: "Bác",
        guestCount: 2,
        side: "GROOM",
        group: { id: "VIP", name: "VIP" },
        phone: null,
        note: null,
      },
      {
        id: "g-family-arrived",
        version: 1,
        recipientName: "Cô Lan",
        honorific: "Cô",
        guestCount: 1,
        side: "GROOM",
        group: { id: "FAMILY", name: "Gia đình" },
        phone: null,
        note: null,
      },
      {
        id: "g-friends",
        version: 1,
        recipientName: "Nhóm Bạn",
        honorific: null,
        guestCount: 8,
        side: "GROOM",
        group: { id: "FRIENDS", name: "Bạn bè" },
        phone: null,
        note: null,
      },
      {
        id: "g-bride-friends",
        version: 1,
        recipientName: "Bạn Nhà Gái",
        honorific: null,
        guestCount: 4,
        side: "BRIDE",
        group: { id: "FRIENDS", name: "Bạn bè" },
        phone: null,
        note: null,
      },
    ],
    places: [
      // Table 1 (full): 2/2 arrived (100%)
      { id: "p-fam-1", receptionInvitationId: "g-family-arrived", position: 1, isCheckedIn: true, isDeclined: false, person: { id: "u1", fullName: "Cô Lan", role: "PRIMARY", attendanceStatus: "ATTENDING" } },
      { id: "p-t1-2", receptionInvitationId: "g-friends", position: 1, isCheckedIn: true, isDeclined: false, person: null },
      // Table 2 (GROOM, underfilled): 1/4 arrived (25%) — includes missing VIP Bác Hùng (2 places)
      { id: "p-vip-1", receptionInvitationId: "g-vip-absent", position: 1, isCheckedIn: false, isDeclined: false, person: { id: "u2", fullName: "Bác Hùng", role: "PRIMARY", attendanceStatus: "ATTENDING" } },
      { id: "p-vip-2", receptionInvitationId: "g-vip-absent", position: 2, isCheckedIn: false, isDeclined: false, person: { id: "u3", fullName: "Bác Gái", role: "COMPANION", attendanceStatus: "ATTENDING" } },
      { id: "p-t2-3", receptionInvitationId: "g-friends", position: 2, isCheckedIn: true, isDeclined: false, person: null },
      { id: "p-t2-4", receptionInvitationId: "g-friends", position: 3, isCheckedIn: false, isDeclined: false, person: null },
      // Table 3 (GROOM, underfilled): 1/4 arrived (25%)
      { id: "p-t3-1", receptionInvitationId: "g-friends", position: 4, isCheckedIn: true, isDeclined: false, person: null },
      { id: "p-t3-2", receptionInvitationId: "g-friends", position: 5, isCheckedIn: false, isDeclined: false, person: null },
      { id: "p-t3-3", receptionInvitationId: "g-friends", position: 6, isCheckedIn: false, isDeclined: false, person: null },
      { id: "p-t3-4", receptionInvitationId: "g-friends", position: 7, isCheckedIn: false, isDeclined: false, person: null },
      // Table 4 (BRIDE, underfilled): 1/4 arrived (25%)
      { id: "p-t4-1", receptionInvitationId: "g-bride-friends", position: 1, isCheckedIn: true, isDeclined: false, person: null },
      { id: "p-t4-2", receptionInvitationId: "g-bride-friends", position: 2, isCheckedIn: false, isDeclined: false, person: null },
      { id: "p-t4-3", receptionInvitationId: "g-bride-friends", position: 3, isCheckedIn: false, isDeclined: false, person: null },
      { id: "p-t4-4", receptionInvitationId: "g-bride-friends", position: 4, isCheckedIn: false, isDeclined: false, person: null },
      // Reserve table (should NOT appear in underfilled main tables)
      { id: "p-res-1", receptionInvitationId: "g-friends", position: 8, isCheckedIn: false, isDeclined: false, person: null },
    ],
    assignments: [
      { guestId: "p-fam-1", tableId: "t-full", seatNumber: 1 },
      { guestId: "p-t1-2", tableId: "t-full", seatNumber: 2 },
      { guestId: "p-vip-1", tableId: "t-low-a", seatNumber: 1 },
      { guestId: "p-vip-2", tableId: "t-low-a", seatNumber: 2 },
      { guestId: "p-t2-3", tableId: "t-low-a", seatNumber: 3 },
      { guestId: "p-t2-4", tableId: "t-low-a", seatNumber: 4 },
      { guestId: "p-t3-1", tableId: "t-low-b", seatNumber: 1 },
      { guestId: "p-t3-2", tableId: "t-low-b", seatNumber: 2 },
      { guestId: "p-t3-3", tableId: "t-low-b", seatNumber: 3 },
      { guestId: "p-t3-4", tableId: "t-low-b", seatNumber: 4 },
      { guestId: "p-t4-1", tableId: "t-low-bride", seatNumber: 1 },
      { guestId: "p-t4-2", tableId: "t-low-bride", seatNumber: 2 },
      { guestId: "p-t4-3", tableId: "t-low-bride", seatNumber: 3 },
      { guestId: "p-t4-4", tableId: "t-low-bride", seatNumber: 4 },
      { guestId: "p-res-1", tableId: "t-reserve", seatNumber: 1 },
    ],
    arrivalSeats: [],
  };
}

test("computeOperationalSeatingAlerts flags underfilled main tables (<50%), missing VIPs, and same-side merge opportunities", () => {
  const plan = makePlan();
  const startedAt = "2026-10-29T10:00:00Z";
  const nowMs = Date.parse("2026-10-29T10:25:00Z"); // 25 minutes after start

  const alerts = computeOperationalSeatingAlerts(plan, startedAt, nowMs, 15);
  assert.equal(alerts.minutesSinceStart, 25);
  assert.equal(alerts.lateGraceReached, true);

  // Reserve table and full table excluded; 3 underfilled main tables detected
  assert.deepEqual(
    alerts.underfilledTables.map((t) => t.tableId).sort(),
    ["t-low-a", "t-low-b", "t-low-bride"],
  );

  // Only missing VIP Bác Hùng (2 absent places on Bàn 2); Cô Lan already arrived
  assert.equal(alerts.missingVipGuests.length, 1);
  assert.equal(alerts.missingVipGuests[0]?.receptionInvitationId, "g-vip-absent");
  assert.equal(alerts.missingVipGuests[0]?.missingCount, 2);
  assert.deepEqual(alerts.missingVipGuests[0]?.tableNames, ["Bàn 2"]);

  // Merge opportunity pairs same-side GROOM tables (t-low-a + t-low-b), never mixes BRIDE with GROOM
  assert.equal(alerts.mergeOpportunities.length, 1);
  assert.deepEqual(
    [alerts.mergeOpportunities[0]?.firstTableId, alerts.mergeOpportunities[0]?.secondTableId].sort(),
    ["t-low-a", "t-low-b"],
  );
  assert.equal(alerts.mergeOpportunities[0]?.combinedArrived, 2);
  // Everyone still holding a seat has to fit, not only the two who arrived.
  assert.equal(alerts.mergeOpportunities[0]?.combinedPeople, 8);
});

const LATE = Date.parse("2026-10-29T10:25:00Z");
function mergesFor(change: (plan: SeatingPlan) => void) {
  const plan = makePlan();
  change(plan);
  return computeOperationalSeatingAlerts(plan, "2026-10-29T10:00:00Z", LATE).mergeOpportunities;
}
const table = (plan: SeatingPlan, id: string) => plan.tables.find((t) => t.id === id)!;
const place = (plan: SeatingPlan, id: string) => plan.places.find((p) => p.id === id)!;

test("a merge is only suggested when people still on the way keep a seat too", () => {
  const six = (plan: SeatingPlan) => {
    table(plan, "t-low-a").capacity = 6;
    table(plan, "t-low-b").capacity = 6;
  };
  // Two arrived, but eight people hold seats: six chairs are not enough.
  assert.deepEqual(mergesFor(six), []);
  // Two of them said no: the other six fit exactly.
  const merges = mergesFor((plan) => {
    six(plan);
    place(plan, "p-t2-4").isDeclined = true;
    place(plan, "p-t3-4").isDeclined = true;
  });
  assert.equal(merges.length, 1);
  assert.deepEqual([merges[0]?.combinedPeople, merges[0]?.targetCapacity], [6, 6]);
});

test("a merge goes into the table that has the chairs and from a table where somebody arrived", () => {
  const roomy = mergesFor((plan) => {
    table(plan, "t-low-a").capacity = 4;
  });
  assert.deepEqual([roomy[0]?.firstTableId, roomy[0]?.secondTableId], ["t-low-b", "t-low-a"]);
  assert.equal(roomy[0]?.targetCapacity, 10);

  const fromArrived = mergesFor((plan) => {
    place(plan, "p-t3-1").isCheckedIn = false;
  });
  assert.deepEqual(
    [fromArrived[0]?.firstTableId, fromArrived[0]?.secondTableId],
    ["t-low-b", "t-low-a"],
  );
  const nobody = mergesFor((plan) => {
    place(plan, "p-t2-3").isCheckedIn = false;
    place(plan, "p-t3-1").isCheckedIn = false;
  });
  assert.deepEqual(nobody, []);
});

test("computeOperationalSeatingAlerts respects grace period before reception starts or early in grace window", () => {
  const plan = makePlan();
  const startedAt = "2026-10-29T10:00:00Z";
  const earlyMs = Date.parse("2026-10-29T10:05:00Z"); // only 5 min after start

  const early = computeOperationalSeatingAlerts(plan, startedAt, earlyMs, 15);
  assert.equal(early.minutesSinceStart, 5);
  assert.equal(early.lateGraceReached, false);
  // Every table looks empty in the first minutes: no merge is suggested yet.
  assert.deepEqual(early.mergeOpportunities, []);

  const notStarted = computeOperationalSeatingAlerts(plan, null, earlyMs, 15);
  assert.equal(notStarted.minutesSinceStart, null);
  assert.equal(notStarted.lateGraceReached, false);
});
