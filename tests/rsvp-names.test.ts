import assert from "node:assert/strict";
import test from "node:test";
import { guestRsvpInputSchema } from "../src/features/rsvp/api/rsvp.api";

test("an empty attendee selection can be submitted without inventing a declined person", () => {
  const input = guestRsvpInputSchema.parse({
    expectedVersion: 1,
    decision: "DECLINED",
    attendees: [],
  });
  assert.deepEqual(input.attendees, []);
  assert.equal(input.partySize, undefined);
});

test("RSVP preserves named attendee IDs and trims names", () => {
  const input = guestRsvpInputSchema.parse({
    expectedVersion: 1,
    decision: "ATTENDING",
    partySize: 2,
    people: [
      { participantId: "c0861487-8158-443b-b6e8-9f70a7809951", fullName: " Nguyễn Văn An " },
      { participantId: null, fullName: "Trần Thị Bình" },
    ],
  });
  assert.equal(input.people?.[0]?.fullName, "Nguyễn Văn An");
  assert.equal(input.people?.[0]?.participantId, "c0861487-8158-443b-b6e8-9f70a7809951");
  assert.equal(input.people?.[1]?.fullName, "Trần Thị Bình");
});

test("RSVP rejects blank and too long names, while legacy clients remain supported", () => {
  const base = { expectedVersion: 0, decision: "ATTENDING", partySize: 1 };
  assert.equal(guestRsvpInputSchema.safeParse(base).success, true);
  for (const fullName of ["   ", "a".repeat(151)]) {
    assert.equal(
      guestRsvpInputSchema.safeParse({ ...base, people: [{ participantId: null, fullName }] })
        .success,
      false,
    );
  }
});
