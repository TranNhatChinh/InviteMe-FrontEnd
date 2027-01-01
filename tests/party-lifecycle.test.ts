import assert from "node:assert/strict";
import test from "node:test";
import { memberEditReason, phaseLabels } from "../src/features/guests/utils/party-lifecycle";

test("open RSVP blocks host member edits", () => {
  assert.match(memberEditReason("OPEN") ?? "", /khóa riêng nhóm/);
});
test("member edits require an invitation and remain possible after locking", () => {
  assert.ok(memberEditReason("CLOSED"));
  assert.ok(memberEditReason("NOT_INVITED"));
  assert.equal(memberEditReason("LOCKED"), null);
  assert.equal(memberEditReason("EXPIRED"), null);
});
test("unopened receptions permit planning and each lifecycle has a distinct visible label", () => {
  assert.equal(memberEditReason("NOT_OPEN"), null);
  assert.notEqual(phaseLabels.LOCKED, phaseLabels.EXPIRED);
  assert.notEqual(phaseLabels.NOT_OPEN, phaseLabels.NOT_INVITED);
});
