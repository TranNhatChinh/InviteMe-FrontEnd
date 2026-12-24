import type { AdminPlan, PlanLimits } from "../api/admin.api";

export type QuotaKey =
  | "receptions"
  | "guestPlaces"
  | "seatingTables"
  | "coHosts"
  | "mediaImages"
  | "publicLinkDaysAfterWedding"
  | "emailInvites"
  | "smsInvites"
  | "reminderRounds"
  | "aiThankYouRuns";
export type FeatureKey =
  "checkin" | "publicSeatLookup" | "giftQr" | "giftExport" | "customSlug" | "brandingBadge";

export type PlanLimitRow =
  { kind: "quota"; key: QuotaKey; min: number } | { kind: "feature"; key: FeatureKey };

const quota = (key: QuotaKey, min = 0): PlanLimitRow => ({ kind: "quota", key, min });
const feature = (key: FeatureKey): PlanLimitRow => ({ kind: "feature", key });

/**
 * Every limit the backend really enforces, in the order admins read them. premiumTemplates (always open) and
 * retentionDaysAfterWedding (no clean-up job reads it) are left out: they are sent back unchanged on save.
 */
export const PLAN_LIMIT_GROUPS: { id: string; rows: PlanLimitRow[] }[] = [
  {
    id: "scale",
    rows: [
      quota("receptions", 1),
      quota("guestPlaces"),
      quota("seatingTables"),
      quota("coHosts"),
      quota("mediaImages"),
    ],
  },
  {
    id: "sending",
    rows: [
      quota("emailInvites"),
      quota("smsInvites"),
      quota("reminderRounds"),
      quota("aiThankYouRuns"),
    ],
  },
  {
    id: "website",
    rows: [
      quota("publicLinkDaysAfterWedding"),
      feature("customSlug"),
      feature("publicSeatLookup"),
      feature("brandingBadge"),
    ],
  },
  { id: "reception", rows: [feature("checkin"), feature("giftQr"), feature("giftExport")] },
];
const ROWS = PLAN_LIMIT_GROUPS.flatMap((group) => group.rows);

export const MAX_QUOTA = 1_000_000;
export const MAX_PRICE = 100_000_000;

/** Null = unlimited. A field the plan does not have yet reads like the backend reads it: closed, or one reception. */
export function quotaValue(limits: PlanLimits, key: QuotaKey): number | null {
  const value = limits[key];
  return value === undefined ? (key === "receptions" ? 1 : 0) : value;
}
export function featureValue(limits: PlanLimits, key: FeatureKey): boolean {
  return limits[key] ?? key === "brandingBadge";
}

export type PlanDraft = {
  name: string;
  price: string;
  status: string;
  quotas: Record<QuotaKey, { unlimited: boolean; value: string }>;
  features: Record<FeatureKey, boolean>;
};

export function planDraft(plan: AdminPlan): PlanDraft {
  const quotas = {} as PlanDraft["quotas"];
  const features = {} as PlanDraft["features"];
  for (const row of ROWS) {
    if (row.kind === "feature") features[row.key] = featureValue(plan.limits, row.key);
    else {
      const value = quotaValue(plan.limits, row.key);
      quotas[row.key] = { unlimited: value === null, value: value === null ? "" : String(value) };
    }
  }
  return { name: plan.name, price: String(plan.price), status: plan.status, quotas, features };
}

export type PlanDraftError = "required" | "wholeNumber" | "atLeastOne" | "tooLarge" | "paidPrice";
export type PlanDraftErrors = Partial<Record<"name" | "price" | QuotaKey, PlanDraftError>>;

function numberError(value: string, min: number, max: number): PlanDraftError | null {
  const text = value.trim();
  if (!text) return "required";
  if (!/^\d+$/.test(text)) return "wholeNumber";
  if (Number(text) < min) return "atLeastOne";
  return Number(text) > max ? "tooLarge" : null;
}

export function planDraftErrors(draft: PlanDraft, code: string): PlanDraftErrors {
  const errors: PlanDraftErrors = {};
  if (!draft.name.trim()) errors.name = "required";
  const price = numberError(draft.price, 0, MAX_PRICE);
  if (price) errors.price = price;
  // A transfer order needs an amount, so a paid plan at 0 could never be bought.
  else if (code !== "FREE" && Number(draft.price) === 0) errors.price = "paidPrice";
  for (const row of ROWS) {
    if (row.kind !== "quota" || draft.quotas[row.key].unlimited) continue;
    const error = numberError(draft.quotas[row.key].value, row.min, MAX_QUOTA);
    if (error) errors[row.key] = error;
  }
  return errors;
}

/** The body to save; limits that are not on the form keep their stored value. */
export function planUpdate(plan: AdminPlan, draft: PlanDraft) {
  const limits: PlanLimits = { ...plan.limits };
  for (const row of ROWS) {
    if (row.kind === "feature") limits[row.key] = draft.features[row.key];
    else {
      const { unlimited, value } = draft.quotas[row.key];
      limits[row.key] = unlimited ? null : Number(value);
    }
  }
  return {
    name: draft.name.trim(),
    price: Number(draft.price),
    status: draft.status,
    limits,
  };
}

export type PlanChange = { key: QuotaKey | FeatureKey; tighter: boolean };

/** What a save would change; tighter = weddings on this plan get less than today. */
export function planLimitChanges(before: PlanLimits, after: PlanLimits): PlanChange[] {
  return ROWS.flatMap((row): PlanChange[] => {
    if (row.kind === "feature") {
      const from = featureValue(before, row.key);
      const to = featureValue(after, row.key);
      // The badge is a restriction: showing it is the smaller plan.
      return from === to ? [] : [{ key: row.key, tighter: row.key === "brandingBadge" ? to : !to }];
    }
    const from = quotaValue(before, row.key);
    const to = quotaValue(after, row.key);
    return from === to ? [] : [{ key: row.key, tighter: (to ?? Infinity) < (from ?? Infinity) }];
  });
}
