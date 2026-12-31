import { ApiError } from "@/core/api/api-error";

export function sharedGuestQuotaError(error: unknown, language: "vi" | "en" = "vi") {
  if (!(error instanceof ApiError)) return null;
  if (error.backendCode === "RECEPTION_CAPACITY_EXCEEDED") {
    const usage = error.entitlement;
    return usage && usage.limit != null
      ? `Tiệc hiện có ${usage.used}/${usage.limit} khách. Cần thêm ${usage.requested} khách, vượt ${Math.max(0, usage.used + usage.requested - usage.limit)} khách. Hãy tăng sức chứa hoặc điều chỉnh danh sách trước khi duyệt.`
      : "Không đủ sức chứa tiệc. Hãy giảm số khách hoặc tăng sức chứa tiệc.";
  }
  if (error.backendCode === "CAPACITY_BELOW_ALLOCATED")
    return "Không thể giảm sức chứa xuống dưới số khách đã thêm, người đã xác nhận hoặc đã check-in. Vui lòng điều chỉnh danh sách khách trước.";
  if (error.backendCode !== "PLAN_LIMIT_REACHED") return null;
  const usage = error.entitlement;
  if (usage?.feature === "guestPlaces" && usage.limit !== null)
    return language === "vi"
      ? `Thao tác cần thêm ${usage.requested} khách nhưng toàn đám cưới đã dùng ${usage.used}/${usage.limit} khách. Hãy giảm số khách hoặc nâng cấp gói.`
      : `This operation needs ${usage.requested} more invited places, but the whole wedding already uses ${usage.used}/${usage.limit}. Reduce the places or upgrade the plan.`;
  return language === "vi"
    ? "Thao tác vượt hạn mức khách mời của đám cưới. Hãy kiểm tra tổng số khách của các tiệc."
    : "This operation exceeds the wedding's shared invited-place quota. Check usage across all receptions.";
}
