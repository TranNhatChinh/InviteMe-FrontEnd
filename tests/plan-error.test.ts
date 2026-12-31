import test from "node:test";
import assert from "node:assert/strict";
import { normalizeHttpError } from "../src/core/api/api-error";
import { planErrorMessage } from "../src/shared/lib/plan-error";
import { sharedGuestQuotaError } from "../src/shared/lib/guest-quota-error";
import { arrivalErrorText } from "../src/features/guests/utils/walk-in";

const failure = (
  feature: string,
  limit: number | null,
  used = 0,
  requiredPlan: unknown = "BASIC",
) =>
  normalizeHttpError(403, {
    code: "PLAN_LIMIT_REACHED",
    feature,
    limit,
    used,
    requested: 2,
    requiredPlan,
    detail: "internal trace",
  });

test("quota errors include validated usage and plan, never a permission error", () => {
  for (const feature of [
    "receptions",
    "guestPlaces",
    "seatingTables",
    "mediaImages",
    "coHosts",
    "emailInvites",
    "smsInvites",
    "reminderRounds",
    "aiThankYouRuns",
  ]) {
    const error = failure(feature, 5, 4);
    const message = planErrorMessage(error)!;
    assert.match(message, /4\/5/);
    assert.match(message, /Cơ bản/);
    assert.doesNotMatch(message, /internal trace|không có quyền|undefined/);
    assert.match(planErrorMessage(error, "en")!, /Basic/);
  }
});

test("feature gates and zero quotas distinguish excluded features from depleted allowances", () => {
  for (const feature of [
    "publicSeatLookup",
    "giftQr",
    "giftExport",
    "customSlug",
    "checkin",
    "smsInvites",
  ]) {
    const error = failure(feature, feature === "smsInvites" ? 0 : null);
    assert.match(planErrorMessage(error)!, /chưa bao gồm/);
    assert.doesNotMatch(planErrorMessage(error)!, /0\/0|0\/null/);
  }
  assert.match(arrivalErrorText(failure("checkin", null), true), /check-in.*không cần nhập lại/);
});

test("system cap never prompts an upgrade and unrelated permission errors remain distinct", () => {
  const cap = normalizeHttpError(422, { code: "SYSTEM_GUEST_LIMIT_REACHED" });
  assert.match(sharedGuestQuotaError(cap)!, /5\.000/);
  assert.doesNotMatch(arrivalErrorText(cap, false), /nâng cấp|quyền/i);
  assert.equal(planErrorMessage(normalizeHttpError(403, { code: "WEDDING_ACCESS_DENIED" })), null);
  assert.match(
    planErrorMessage(normalizeHttpError(422, { code: "PLAN_LIMIT_REACHED" }))!,
    /gói hiện tại/,
  );
});

test("unknown or malformed plan fields are never displayed", () => {
  const error = failure("__proto__", 0, 0, "<bad>");
  assert.equal(error.entitlement?.requiredPlan, undefined);
  assert.doesNotMatch(planErrorMessage(error)!, /__proto__|<bad>|internal trace/);
  assert.match(planErrorMessage(failure("smsInvites", 100, 99, "PREMIUM"))!, /Cao cấp/);
  assert.doesNotMatch(
    planErrorMessage(failure("mediaImages", 250, 250, null))!,
    /nâng cấp|Cao cấp/,
  );
});
