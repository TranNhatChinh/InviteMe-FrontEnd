import assert from "node:assert/strict";
import test from "node:test";
import type { AdminPlan } from "@/features/admin/api/admin.api";
import {
  planDraft,
  planDraftErrors,
  planLimitChanges,
  planUpdate,
} from "@/features/admin/lib/plan-limits";
import { planLimitsSchema } from "@/features/plans/api/plans.api";
import { COMPARISON_ROWS, durationCell } from "@/features/plans/lib/plan-comparison";

const plan: AdminPlan = {
  code: "BASIC",
  name: "Cơ bản",
  price: 299000,
  currency: "VND",
  status: "ACTIVE",
  activeWeddings: 3,
  limits: {
    receptions: 2,
    guestPlaces: 300,
    mediaImages: 60,
    emailInvites: 600,
    smsInvites: 0,
    reminderRounds: 2,
    coHosts: 2,
    seatingTables: null,
    checkin: true,
    giftQr: true,
    giftExport: true,
    aiThankYouRuns: 1,
    premiumTemplates: true,
    brandingBadge: false,
    customSlug: true,
    publicLinkDaysAfterWedding: 183,
    publicSeatLookup: true,
    retentionDaysAfterWedding: 365,
  },
};

test("an untouched plan draft saves exactly the stored plan", () => {
  const body = planUpdate(plan, planDraft(plan));
  assert.deepEqual(body, {
    name: plan.name,
    price: plan.price,
    status: plan.status,
    limits: plan.limits,
  });
  assert.deepEqual(planLimitChanges(plan.limits, body.limits), []);
});

test("zero and unlimited stay different, and changes know which way they go", () => {
  const draft = planDraft(plan);
  assert.deepEqual(draft.quotas.smsInvites, { unlimited: false, value: "0" });
  assert.equal(draft.quotas.seatingTables.unlimited, true);
  draft.quotas.smsInvites = { unlimited: true, value: "0" };
  draft.quotas.seatingTables = { unlimited: false, value: "0" };
  draft.quotas.guestPlaces.value = "200";
  draft.features.brandingBadge = true;
  const { limits } = planUpdate(plan, draft);
  assert.equal(limits.smsInvites, null);
  assert.equal(limits.seatingTables, 0);
  assert.deepEqual(
    Object.fromEntries(planLimitChanges(plan.limits, limits).map((c) => [c.key, c.tighter])),
    { smsInvites: false, seatingTables: true, guestPlaces: true, brandingBadge: true },
  );
});

test("plan drafts are checked before saving", () => {
  const draft = planDraft(plan);
  draft.name = " ";
  draft.price = "299.000";
  draft.quotas.receptions.value = "0";
  draft.quotas.guestPlaces.value = "";
  draft.quotas.mediaImages.value = "-1";
  assert.deepEqual(planDraftErrors(draft, "BASIC"), {
    name: "required",
    price: "wholeNumber",
    receptions: "atLeastOne",
    guestPlaces: "required",
    mediaImages: "wholeNumber",
  });
  const free = { ...planDraft(plan), price: "0" };
  assert.deepEqual(planDraftErrors(free, "FREE"), {});
  assert.equal(planDraftErrors(free, "BASIC").price, "paidPrice");
});

test("the public comparison follows the plan's own limits", () => {
  const limits = planLimitsSchema.parse(plan.limits);
  const cell = (name: string) =>
    COMPARISON_ROWS.flatMap((group) => group.items)
      .find((row) => row.name === name)
      ?.cell(limits);
  assert.deepEqual(cell("guestPlaces"), { key: "guests", count: 300 });
  assert.deepEqual(cell("smsInvites"), { key: "none" });
  assert.deepEqual(cell("seating"), { key: "unlimited" });
  assert.deepEqual(cell("retention"), { key: "months", count: 6 });
  assert.equal(cell("removeBranding"), true);
  assert.deepEqual(durationCell(7), { key: "days", count: 7 });
  assert.deepEqual(durationCell(730), { key: "years", count: 2 });
  assert.deepEqual(durationCell(0), { key: "days", count: 0 });
  assert.deepEqual(durationCell(null), { key: "unlimited" });
});
