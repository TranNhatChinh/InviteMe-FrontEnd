import assert from "node:assert/strict";
import test from "node:test";
import {
  allocationEditReason,
  memberEditReason,
  phaseLabels,
} from "../src/features/guests/utils/party-lifecycle";

test("open RSVP blocks host member edits and withdrawal but permits additional slots", () => {
  assert.match(memberEditReason("OPEN") ?? "", /khóa RSVP/);
  assert.ok(allocationEditReason(true, "OPEN", 4, 3));
  assert.equal(allocationEditReason(true, "OPEN", 4, 5), null);
});
test("locking one reception permits local changes while global invitation membership stays protected", () => {
  assert.equal(memberEditReason("LOCKED"), null);
  assert.equal(memberEditReason("EXPIRED"), null);
  assert.ok(allocationEditReason(true, "NOT_INVITED", 0, 2));
  assert.equal(allocationEditReason(true, "LOCKED", 3, 0), null);
  assert.equal(allocationEditReason(true, "LOCKED", 0, 1), null);
  assert.ok(memberEditReason("CLOSED"));
});
test("unpublished invitations permit planning and each lifecycle has a distinct visible label", () => {
  assert.equal(memberEditReason("UNPUBLISHED"), null);
  assert.equal(allocationEditReason(false, "NOT_INVITED", 0, 2), null);
  assert.notEqual(phaseLabels.LOCKED, phaseLabels.EXPIRED);
  assert.notEqual(phaseLabels.UNPUBLISHED, phaseLabels.NOT_INVITED);
});
