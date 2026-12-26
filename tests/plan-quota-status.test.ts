import assert from "node:assert/strict";
import test from "node:test";
import { quotaProgressState } from "@/features/plans/lib/quota-status";

test("quotaProgressState distinguishes unlimited, normal, near-limit, and reached states", () => {
  assert.deepEqual(quotaProgressState(12, null), {
    isUnlimited: true,
    percentage: 0,
    status: "unlimited",
  });
  assert.deepEqual(quotaProgressState(0, undefined), {
    isUnlimited: true,
    percentage: 0,
    status: "unlimited",
  });

  assert.deepEqual(quotaProgressState(0, 15), {
    isUnlimited: false,
    percentage: 0,
    status: "normal",
  });
  assert.deepEqual(quotaProgressState(10, 15), {
    isUnlimited: false,
    percentage: 67,
    status: "normal",
  });
  assert.deepEqual(quotaProgressState(42, 50), {
    isUnlimited: false,
    percentage: 84,
    status: "normal",
  });

  // 85%..99% is near limit, not yet reached
  assert.deepEqual(quotaProgressState(13, 15), {
    isUnlimited: false,
    percentage: 87,
    status: "near",
  });
  assert.deepEqual(quotaProgressState(43, 50), {
    isUnlimited: false,
    percentage: 86,
    status: "near",
  });

  // At or above max (and 0/0 locked quota) is reached, never "near limit"
  assert.deepEqual(quotaProgressState(5, 5), {
    isUnlimited: false,
    percentage: 100,
    status: "reached",
  });
  assert.deepEqual(quotaProgressState(50, 50), {
    isUnlimited: false,
    percentage: 100,
    status: "reached",
  });
  assert.deepEqual(quotaProgressState(55, 50), {
    isUnlimited: false,
    percentage: 100,
    status: "reached",
  });
  assert.deepEqual(quotaProgressState(0, 0), {
    isUnlimited: false,
    percentage: 100,
    status: "reached",
  });
});
