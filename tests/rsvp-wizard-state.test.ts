import assert from "node:assert/strict";
import test from "node:test";
import type { RsvpHub } from "../src/features/rsvp/api/rsvp.api";
import {
  buildInitialWizardState,
  hasReceptionRsvpChanged,
  matchingMemberIndexes,
  normalizedMemberName,
  receptionMemberIndexes,
  type WizardMember,
} from "../src/features/rsvp/utils/rsvp-wizard-state";

test("each reception shows only its selected people and retains original roster indexes", () => {
  const state = buildInitialWizardState(
    [reception("groom", [["g1", "an", "An", "PRIMARY"]])],
    "An",
    "an",
    [
      { guestId: "nhi-one", fullName: "Nhi", sourceReceptionType: "" },
      { guestId: "nhi-two", fullName: "Nhi", sourceReceptionType: "" },
      { guestId: "mai", fullName: "Mai", sourceReceptionType: "" },
    ],
  );
  const groom = ["ATTENDING", "NOT_REGISTERED", "DECLINED", "PENDING"] as const;
  const bride = ["NOT_REGISTERED", "MAYBE", "NOT_REGISTERED", "NOT_REGISTERED"] as const;
  assert.deepEqual(receptionMemberIndexes(state.members, groom), [0, 2, 3]);
  assert.deepEqual(receptionMemberIndexes(state.members, bride), [1]);
  assert.deepEqual(receptionMemberIndexes(state.members, groom, false), [1]);
  assert.equal(state.members[receptionMemberIndexes(state.members, bride)[0]!]!.guestId, "nhi-one");
});

test("removing a person from one reception preserves identity, slot binding for undo and other receptions", () => {
  const state = buildInitialWizardState(
    [
      reception("groom", [
        ["g1", "an", "An", "PRIMARY"],
        ["g2", "nhi", "Nhi", "COMPANION"],
      ]),
      reception("bride", [
        ["b1", "an", "An", "PRIMARY"],
        ["b2", "nhi", "Nhi", "COMPANION"],
      ]),
    ],
    "An",
    "an",
  );
  const rosterBefore = structuredClone(state.members);
  state.decisions.groom![1] = "NOT_REGISTERED";
  assert.deepEqual(receptionMemberIndexes(state.members, state.decisions.groom), [0]);
  assert.deepEqual(receptionMemberIndexes(state.members, state.decisions.bride), [0, 1]);
  assert.deepEqual(state.members, rosterBefore);
  state.decisions.groom![1] = "PENDING";
  assert.deepEqual(receptionMemberIndexes(state.members, state.decisions.groom), [0, 1]);
  assert.equal(state.members[1]!.participantIdByGuest.groom, "g2");
});

test("unselected roster and missing decisions never automatically add people to a reception", () => {
  const state = buildInitialWizardState([reception("groom", [])], "An", "an");
  assert.deepEqual(receptionMemberIndexes(state.members, []), []);
  assert.deepEqual(receptionMemberIndexes(state.members), []);
  assert.deepEqual(receptionMemberIndexes(state.members, [], false), [0]);
});

type Reception = RsvpHub["receptions"][number];
function reception(id: string, people: Array<[string, string | null, string, string]>): Reception {
  return {
    receptionInvitationId: id,
    rsvp: {
      maxPeople: people.length,
      status: "PENDING",
      participants: people.map(([slot, person, name, role]) => ({
        id: slot,
        guestId: person,
        fullName: name,
        role,
        attendanceStatus: "PENDING",
      })),
    },
  } as Reception;
}

test("wizard joins receptions by real identity while retaining distinct people with identical names", () => {
  const state = buildInitialWizardState(
    [
      reception("groom", [
        ["g1", "an", "An", "PRIMARY"],
        ["g2", "nhi", "Nhi", "COMPANION"],
      ]),
      reception("bride", [
        ["b1", "an", "An", "PRIMARY"],
        ["b2", "nhi", "Nhi", "COMPANION"],
        ["b3", "other", "Nhi", "COMPANION"],
      ]),
    ],
    "Gia đình An",
    "an",
  );
  assert.equal(state.members.length, 3);
  assert.equal(state.members[0]?.fullName, "An");
  assert.deepEqual(state.members[1]?.participantIdByGuest, { groom: "g2", bride: "b2" });
  assert.equal(state.decisions.groom?.[2], "NOT_REGISTERED");
  assert.equal(state.decisions.bride?.[2], "PENDING");
});

test("wizard does not infer anonymous people across receptions or invite an absent leader", () => {
  const state = buildInitialWizardState(
    [
      reception("groom", [["g1", null, "", "COMPANION"]]),
      reception("bride", [["b1", null, "", "COMPANION"]]),
    ],
    "An",
    "an",
  );
  assert.equal(state.members.length, 3);
  assert.equal(state.decisions.groom?.[0], "NOT_REGISTERED");
  assert.equal(state.decisions.bride?.[0], "NOT_REGISTERED");
  assert.equal(state.members[1]?.participantIdByGuest.groom, "g1");
  assert.equal(state.members[2]?.participantIdByGuest.bride, "b1");
  assert.equal(state.decisions.groom?.[2], "NOT_REGISTERED");
  assert.equal(state.decisions.bride?.[1], "NOT_REGISTERED");
});

test("known unallocated members remain available without consuming a reception reservation", () => {
  const state = buildInitialWizardState(
    [reception("groom", [["g1", "an", "An", "PRIMARY"]])],
    "An",
    "an",
    [{ guestId: "mai", fullName: "Mai", sourceReceptionType: "GROOM" }],
  );
  assert.equal(state.members[1]?.guestId, "mai");
  assert.equal(state.decisions.groom?.[1], "NOT_REGISTERED");
  assert.equal(state.members[1]?.isPersisted, true);
});

test("reserved anonymous capacity does not create draft Guest identities", () => {
  const rec = reception("groom", [["g1", "an", "An", "PRIMARY"]]);
  rec.rsvp.maxPeople = 4;
  const state = buildInitialWizardState([rec], "An", "an");
  assert.equal(state.members.length, 1);
  assert.equal(state.members[0]?.isPersisted, true);
  assert.equal(state.decisions.groom?.[0], "PENDING");
});

test("an explicit empty receipt reopens as no selection while keeping the entire saved roster", () => {
  const rec = reception("groom", []);
  rec.rsvp.response = { expectedVersion: 0, decision: "DECLINED", attendees: [] };
  const state = buildInitialWizardState([rec], "An", "an", [
    { guestId: "nhi", fullName: "Nhi", sourceReceptionType: "" },
  ]);
  assert.equal(state.members.length, 2);
  assert.deepEqual(state.decisions.groom, ["NOT_REGISTERED", "NOT_REGISTERED"]);
  assert.ok(state.members.every((person) => person.isPersisted));
});

test("pending extra people retain their submitted choices by Guest ID", () => {
  const rec = reception("groom", [["g1", "an", "An", "PRIMARY"]]);
  rec.rsvp.response = {
    expectedVersion: 0,
    decision: "ATTENDING",
    attendees: [{ participantId: null, guestId: "nhi", fullName: "Nhi", decision: "MAYBE" }],
  };
  const state = buildInitialWizardState([rec], "An", "an", [
    { guestId: "nhi", fullName: "Nhi", sourceReceptionType: "" },
  ]);
  assert.deepEqual(state.decisions.groom, ["NOT_REGISTERED", "MAYBE"]);
});

test("duplicate names suggest existing people without merging distinct identities or stripping accents", () => {
  const saved: WizardMember = {
    guestId: "one",
    fullName: "Nhi",
    isPrimary: false,
    isPersisted: true,
    participantIdByGuest: {},
  };
  const draft: WizardMember = {
    ...saved,
    guestId: "draft",
    isPersisted: false,
    fullName: "  NHI  ",
  };
  assert.deepEqual(matchingMemberIndexes([saved, draft], 1), [0]);
  assert.deepEqual(matchingMemberIndexes([saved, draft], 0), []);
  assert.equal(normalizedMemberName("  Nguyễn   An "), "nguyễn an");
  assert.notEqual(normalizedMemberName("Nhi"), normalizedMemberName("Nhí"));
});

test("locked or expired receptions stay untouched when the guest only edits an open reception", () => {
  const lockedBride = reception("bride", [["b1", "an", "An", "PRIMARY"]]);
  lockedBride.rsvp.response = {
    expectedVersion: 1,
    decision: "ATTENDING",
    attendees: [{ participantId: "b1", guestId: "an", fullName: "An", decision: "ATTENDING" }],
  };
  const openGroom = reception("groom", [["g1", "an", "An", "PRIMARY"]]);
  const initial = buildInitialWizardState([lockedBride, openGroom], "An", "an");

  const nextMembers: WizardMember[] = [
    ...initial.members,
    {
      guestId: "draft-lan",
      fullName: "Lan",
      isPrimary: false,
      isPersisted: false,
      participantIdByGuest: {},
    },
  ];
  const nextDecisions = {
    bride: [...initial.decisions.bride!, "NOT_REGISTERED" as const],
    groom: ["ATTENDING" as const, "ATTENDING" as const],
  };

  assert.equal(
    hasReceptionRsvpChanged(
      "bride",
      initial.members,
      initial.decisions.bride,
      nextMembers,
      nextDecisions.bride,
      initial.note,
      "Đi ô tô",
      initial.dietary,
      "",
      false,
    ),
    false,
  );
  assert.equal(
    hasReceptionRsvpChanged(
      "bride",
      initial.members,
      initial.decisions.bride,
      nextMembers,
      ["DECLINED", "NOT_REGISTERED"],
      initial.note,
      "",
      initial.dietary,
      "",
      false,
    ),
    true,
  );
  assert.equal(
    hasReceptionRsvpChanged(
      "bride",
      initial.members,
      initial.decisions.bride,
      initial.members,
      initial.decisions.bride,
      "",
      "Ăn chay",
      "",
      "",
      true,
    ),
    true,
  );
});
