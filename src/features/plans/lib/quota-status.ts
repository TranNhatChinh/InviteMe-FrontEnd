export type QuotaProgressStatus = "unlimited" | "normal" | "near" | "reached";

export interface QuotaProgressState {
  isUnlimited: boolean;
  percentage: number;
  status: QuotaProgressStatus;
}

export function quotaProgressState(
  used: number,
  max: number | null | undefined,
): QuotaProgressState {
  if (max === null || max === undefined) {
    return { isUnlimited: true, percentage: 0, status: "unlimited" };
  }
  if (max <= 0 || used >= max) {
    return { isUnlimited: false, percentage: 100, status: "reached" };
  }
  const percentage = Math.min(100, Math.round((used / max) * 100));
  return {
    isUnlimited: false,
    percentage,
    status: percentage >= 85 ? "near" : "normal",
  };
}
