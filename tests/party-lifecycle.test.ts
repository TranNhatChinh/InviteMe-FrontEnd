import assert from "node:assert/strict";
import test from "node:test";
import {
  allocationEditReason,
  memberEditReason,
  phaseLabels,
} from "../src/features/guests/utils/party-lifecycle";

test("open RSVP blocks host member edits and withdrawal but permits additional slots", () => {
  assert.match(memberEditReason("OPEN") ?? "", /khóa riêng nhóm/);
  assert.ok(allocationEditReason("OPEN", 4, 3));
  assert.equal(allocationEditReason("OPEN", 4, 5), null);
});
test("allocation rules allow invitations to a new reception and local changes after locking", () => {
  assert.equal(memberEditReason("LOCKED"), null);
  assert.equal(memberEditReason("EXPIRED"), null);
  assert.equal(allocationEditReason("NOT_INVITED", 0, 2), null);
  assert.equal(allocationEditReason("LOCKED", 3, 0), null);
  assert.equal(allocationEditReason("LOCKED", 0, 1), null);
  assert.ok(allocationEditReason("CLOSED", 0, 1));
});
test("unopened receptions permit planning and each lifecycle has a distinct visible label", () => {
  assert.equal(memberEditReason("NOT_OPEN"), null);
  assert.notEqual(phaseLabels.LOCKED, phaseLabels.EXPIRED);
  assert.notEqual(phaseLabels.NOT_OPEN, phaseLabels.NOT_INVITED);
});
