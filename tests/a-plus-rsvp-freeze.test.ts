import assert from "node:assert/strict";
import test from "node:test";
import type { RsvpHub } from "../src/features/rsvp/api/rsvp.api";
import {
  buildInitialWizardState,
  hasReceptionRsvpChanged,
  receptionMemberIndexes,
} from "../src/features/rsvp/utils/rsvp-wizard-state";

function makeReception(
  id: string,
  receptionType: string,
  maxPeople: number,
  participants: Array<{
    id: string;
    guestId: string | null;
    fullName: string;
    role: string;
    attendanceStatus: "PENDING" | "ATTENDING" | "MAYBE" | "DECLINED";
  }>,
): RsvpHub["receptions"][number] {
  return {
    receptionInvitationId: id,
    receptionId: `rec-${id}`,
    receptionType,
    venueName: "Nhà hàng QA",
    startsAt: "2027-02-15T11:00:00Z",
    rsvp: {
      guestId: id,
      receptionId: `rec-${id}`,
      rsvpId: null,
      version: 0,
      status: "PENDING",
      phase: "OPEN",
      maxPeople,
      partySize: 0,
      maybePartySize: 0,
      overLimit: false,
      submittedAt: null,
      rsvpOpensAt: "2026-12-01T00:00:00Z",
      rsvpDeadline: "2027-02-10T00:00:00Z",
      locked: false,
      places: Array.from({ length: maxPeople }, (_, idx) => ({
        id: `${id}-slot-${idx + 1}`,
        position: idx + 1,
        status: "PENDING",
      })),
      participants,
      response: null,
      pendingRequest: null,
    },
  } as unknown as RsvpHub["receptions"][number];
}

test("S0.3 RSVP freeze: single-reception token preserves 2-step wizard roster and companion selection", () => {
  const recA = makeReception("inv-a", "Tiệc ở quê", 2, [
    {
      id: "slot-a1",
      guestId: "guest-minh",
      fullName: "Nguyễn Văn Minh",
      role: "PRIMARY",
      attendanceStatus: "PENDING",
    },
  ]);

  const initial = buildInitialWizardState([recA], "Nguyễn Văn Minh", "guest-minh", [
    { guestId: "guest-lan", fullName: "Trần Thị Lan", sourceReceptionType: "" },
  ]);

  assert.equal(initial.members.length, 2);
  assert.equal(initial.members[0]?.isPrimary, true);
  assert.equal(initial.members[0]?.isPersisted, true);
  assert.equal(initial.members[1]?.fullName, "Trần Thị Lan");
  assert.equal(initial.members[1]?.isPersisted, true);

  assert.deepEqual(initial.decisions["inv-a"], ["PENDING", "NOT_REGISTERED"]);
  assert.deepEqual(receptionMemberIndexes(initial.members, initial.decisions["inv-a"]), [0]);
  assert.deepEqual(receptionMemberIndexes(initial.members, initial.decisions["inv-a"], false), [1]);

  const nextDecisions = ["ATTENDING", "ATTENDING"] as const;
  assert.equal(
    hasReceptionRsvpChanged(
      "inv-a",
      initial.members,
      initial.decisions["inv-a"],
      initial.members,
      [...nextDecisions],
      initial.note,
      "Chúc trăm năm hạnh phúc",
      initial.dietary,
      "Không hành",
      false,
    ),
    true,
  );
});

test("S0.3 RSVP freeze: legacy multi-reception hub keeps independent decisions per reception", () => {
  const recA = makeReception("inv-a", "GROOM", 2, [
    {
      id: "slot-a1",
      guestId: "guest-minh",
      fullName: "Nguyễn Văn Minh",
      role: "PRIMARY",
      attendanceStatus: "ATTENDING",
    },
    {
      id: "slot-a2",
      guestId: "guest-lan",
      fullName: "Trần Thị Lan",
      role: "COMPANION",
      attendanceStatus: "ATTENDING",
    },
  ]);
  const recB = makeReception("inv-b", "BRIDE", 2, [
    {
      id: "slot-b1",
      guestId: "guest-minh",
      fullName: "Nguyễn Văn Minh",
      role: "PRIMARY",
      attendanceStatus: "PENDING",
    },
    {
      id: "slot-b2",
      guestId: "guest-hung",
      fullName: "Lê Văn Hùng",
      role: "COMPANION",
      attendanceStatus: "PENDING",
    },
  ]);

  const state = buildInitialWizardState([recA, recB], "Nguyễn Văn Minh", "guest-minh");
  assert.equal(state.members.length, 3);
  assert.deepEqual(state.decisions["inv-a"], ["ATTENDING", "ATTENDING", "NOT_REGISTERED"]);
  assert.deepEqual(state.decisions["inv-b"], ["PENDING", "NOT_REGISTERED", "PENDING"]);
});
