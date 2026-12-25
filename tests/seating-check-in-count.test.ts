import { test } from "node:test";
import assert from "node:assert/strict";
import {
  changesSeatingCheckIn,
  seatingCheckedInCount,
} from "../src/features/guests/utils/seating-check-in";

const startedAt = "2026-12-25T10:00:00Z";

test("counts people, not invitations, and includes checked-in people without a seat", () => {
  assert.equal(
    seatingCheckedInCount(
      [{ isCheckedIn: true }, { isCheckedIn: true }, { isCheckedIn: false }, {}],
      startedAt,
    ),
    2,
  );
});

test("shows zero before anyone arrives", () => {
  assert.equal(seatingCheckedInCount([], startedAt), 0);
  assert.equal(seatingCheckedInCount([{ isCheckedIn: false }, {}], startedAt), 0);
});

test("refreshes the seating plan on check-in, undo and walk-in, not on unrelated changes", () => {
  for (const type of ["GuestCheckedIn", "GuestCheckInVoided", "PlanningWalkInAdded"] as const)
    assert.equal(changesSeatingCheckIn(type), true);
  assert.equal(changesSeatingCheckIn("PlanningSeatingPublished"), false);
  assert.equal(changesSeatingCheckIn("GiftReceived"), false);
});

test("has no count until the couple starts receiving guests, even after an early check-in", () => {
  assert.equal(seatingCheckedInCount([{ isCheckedIn: true }], null), null);
  assert.equal(seatingCheckedInCount([{ isCheckedIn: true }], undefined), null);
});
