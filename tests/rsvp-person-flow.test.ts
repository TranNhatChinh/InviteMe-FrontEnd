import assert from "node:assert/strict";
import test from "node:test";
import {
  draftInput,
  draftCounts,
  responsePeople,
} from "../src/features/rsvp/utils/guest-rsvp-draft";
import { guestRsvpInputSchema, type Rsvp } from "../src/features/rsvp/api/rsvp.api";

const a = "c0861487-8158-443b-b6e8-9f70a7809951";
test("an empty attendee selection can be submitted without inventing a declined person", () => {
  const input = guestRsvpInputSchema.parse({
    expectedVersion: 1,
    decision: "DECLINED",
    attendees: [],
  });
  assert.deepEqual(input.attendees, []);
  assert.equal(input.partySize, undefined);
});
test("mixed answers derive one summary without losing independent choices or optional names", () => {
  const people = [
    { participantId: a, fullName: " An ", decision: "ATTENDING" as const },
    { participantId: null, fullName: "", decision: "MAYBE" as const },
    { participantId: null, fullName: "Chi", decision: "DECLINED" as const },
  ];
  assert.deepEqual(draftCounts(people), { attending: 1, maybe: 1, declined: 1 });
  const input = guestRsvpInputSchema.parse(draftInput(7, people, " Ghi chú ", ""));
  assert.equal(input.decision, "ATTENDING");
  assert.equal(input.partySize, 1);
  assert.equal(input.expectedVersion, 7);
  assert.equal(input.attendees?.[0]?.fullName, "An");
  assert.equal(input.attendees?.[1]?.fullName, null);
  assert.equal(input.attendees?.[0]?.participantId, a);
  assert.equal(input.people, undefined);
});

test("reopening shows the submitted receipt including extras, rather than approved headcount", () => {
  const response = {
    attendees: [
      { participantId: a, fullName: "An", decision: "ATTENDING" },
      { participantId: null, fullName: null, decision: "MAYBE" },
      { participantId: null, fullName: "Bình", decision: "ATTENDING" },
    ],
  };
  const people = responsePeople({ response, partySize: 1, maxPeople: 2 } as Rsvp);
  assert.equal(people.length, 3);
  assert.equal(people[1]?.decision, "MAYBE");
  assert.equal(people[1]?.fullName, "");
  assert.equal(people[2]?.fullName, "Bình");
});

test("all declined and all maybe responses derive their counts correctly", () => {
  const people = [{ participantId: a, fullName: "An", decision: "DECLINED" as const }];
  assert.equal(draftInput(1, people, "", "").partySize, null);
  const maybe = draftInput(1, [{ ...people[0]!, decision: "MAYBE" }], "", "");
  assert.equal(maybe.decision, "MAYBE");
  assert.equal(maybe.partySize, 1);
});

test("response identities follow slot IDs rather than array position or matching names", () => {
  const people = responsePeople({
    participants: [
      { id: "slot-a", fullName: "Nhi", memberIdentityId: "person-a" },
      { id: "slot-b", fullName: "Nhi", memberIdentityId: "person-b" },
    ],
    response: {
      attendees: [
        { participantId: "slot-b", fullName: "Nhi", decision: "ATTENDING" },
        { participantId: null, fullName: null, decision: "MAYBE" },
      ],
    },
  } as Rsvp);
  assert.equal(people[0]?.memberIdentityId, "person-b");
  assert.equal(people[1]?.memberIdentityId, null);
});

test("an empty saved receipt stays empty when reopening instead of generating estimated people", () => {
  assert.deepEqual(
    responsePeople({ response: { attendees: [] }, maxPeople: 4, partySize: 0 } as unknown as Rsvp),
    [],
  );
});
