import { ApiError } from "@/core/api/api-error";

export function sharedGuestQuotaError(error: unknown, language: "vi" | "en" = "vi") {
  if (!(error instanceof ApiError) || error.backendCode !== "PLAN_LIMIT_REACHED") return null;
  const usage = error.entitlement;
  if (usage?.feature === "guestPlaces" && usage.limit !== null)
    return language === "vi"
      ? `Thao tác cần thêm ${usage.requested} suất mời nhưng toàn đám cưới đã dùng ${usage.used}/${usage.limit} suất. Hãy giảm số suất hoặc nâng cấp gói.`
      : `This operation needs ${usage.requested} more invited places, but the whole wedding already uses ${usage.used}/${usage.limit}. Reduce the places or upgrade the plan.`;
  return language === "vi"
    ? "Thao tác vượt hạn mức suất mời dùng chung của đám cưới. Hãy kiểm tra tổng số suất của các tiệc."
    : "This operation exceeds the wedding's shared invited-place quota. Check usage across all receptions.";
}
