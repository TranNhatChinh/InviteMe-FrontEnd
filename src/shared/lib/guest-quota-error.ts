import { ApiError } from "@/core/api/api-error";

export function sharedGuestQuotaError(error: unknown, language: "vi" | "en" = "vi") {
  if (!(error instanceof ApiError)) return null;
  if (error.backendCode === "RECEPTION_CAPACITY_EXCEEDED") {
    const usage = error.entitlement;
    return usage && usage.limit != null
      ? `Tiệc đã phân bổ ${usage.used}/${usage.limit} suất. Cần thêm ${usage.requested} suất, vượt ${Math.max(0, usage.used + usage.requested - usage.limit)} suất. Hãy tăng sức chứa hoặc giải phóng suất trước khi duyệt.`
      : "Không đủ sức chứa tiệc. Hãy giảm số suất, giải phóng suất hoặc tăng sức chứa tiệc.";
  }
  if (error.backendCode === "CAPACITY_BELOW_ALLOCATED")
    return "Không thể giảm sức chứa xuống dưới số suất đã phân bổ, người đã xác nhận hoặc đã check-in. Vui lòng điều chỉnh danh sách khách trước.";
  if (error.backendCode !== "PLAN_LIMIT_REACHED") return null;
  const usage = error.entitlement;
  if (usage?.feature === "guestPlaces" && usage.limit !== null)
    return language === "vi"
      ? `Thao tác cần thêm ${usage.requested} suất mời nhưng toàn đám cưới đã dùng ${usage.used}/${usage.limit} suất. Hãy giảm số suất hoặc nâng cấp gói.`
      : `This operation needs ${usage.requested} more invited places, but the whole wedding already uses ${usage.used}/${usage.limit}. Reduce the places or upgrade the plan.`;
  return language === "vi"
    ? "Thao tác vượt hạn mức suất mời dùng chung của đám cưới. Hãy kiểm tra tổng số suất của các tiệc."
    : "This operation exceeds the wedding's shared invited-place quota. Check usage across all receptions.";
}
