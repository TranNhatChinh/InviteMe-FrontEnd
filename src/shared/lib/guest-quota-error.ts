import { planErrorMessage } from "@/shared/lib/plan-error";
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
  return planErrorMessage(error, language);
}
