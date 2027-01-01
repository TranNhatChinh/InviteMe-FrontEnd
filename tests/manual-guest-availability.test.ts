import assert from "node:assert/strict";
import test from "node:test";
import { planningGuestCreateSchema } from "../src/features/guests/api/planning.api";
import { manualGuestAvailability } from "../src/features/guests/utils/manual-guest-availability";

const capacity = {
  weddingRemaining: 7,
  planRemaining: 6,
  receptionRemaining: { groom: 4, bride: 3, joint: null },
};

test("manual draft reserves shared quota across receptions while showing their own capacity", () => {
  const draft = manualGuestAvailability(capacity, { groom: 4 });
  assert.equal(draft.planAfter, 2);
  assert.equal(draft.weddingAfter, 3);
  assert.deepEqual(draft.forReception("bride"), { localAfter: 3, canAdd: 2, reason: "" });
  assert.equal(draft.forReception("joint").canAdd, 2);
  assert.equal(draft.forReception("groom").canAdd, 0);
  assert.equal(manualGuestAvailability(capacity, {}).forReception("bride").canAdd, 3);
});

test("manual draft distinguishes the wedding, plan and reception constraints", () => {
  const draft = { groom: 4, bride: 3 };
  assert.match(manualGuestAvailability(capacity, draft).error, /hạn mức gói/);
  assert.match(
    manualGuestAvailability({ ...capacity, weddingRemaining: 6 }, draft).error,
    /toàn đám cưới/,
  );
  assert.match(
    manualGuestAvailability(capacity, { bride: 4 }).forReception("bride").reason,
    /sức chứa riêng/,
  );
  assert.equal(manualGuestAvailability(capacity, {}).forReception("unknown").canAdd, 0);
});

test("manual additions and the availability counter cap each reception at 12 places", () => {
  const limits = {
    weddingRemaining: null,
    planRemaining: null,
    receptionRemaining: { groom: null, bride: null },
  };
  const draft = manualGuestAvailability(limits, { groom: 12, bride: 11 });
  assert.equal(draft.forReception("groom").canAdd, 0);
  assert.equal(draft.forReception("bride").canAdd, 1);
  const input = {
    recipientName: "Leader",
    honorific: null,
    side: "UNSPECIFIED",
    groupId: null,
    phone: null,
    note: null,
    email: null,
  };
  assert.equal(planningGuestCreateSchema.safeParse(input).success, true);
  const overLimit = manualGuestAvailability(limits, { groom: 13 }).forReception("groom");
  assert.equal(overLimit.canAdd, 0);
  assert.match(overLimit.reason, /12/);
});
