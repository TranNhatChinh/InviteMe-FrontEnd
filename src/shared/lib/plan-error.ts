import { ApiError, type ApiEntitlement } from "@/core/api/api-error";

const labels = {
  guestPlaces: ["khách mời", "guests"],
  receptions: ["buổi tiệc", "receptions"],
  seatingTables: ["bàn tiệc", "tables"],
  emailInvites: ["email mời", "email invitations"],
  smsInvites: ["tin nhắn SMS", "SMS invitations"],
  reminderRounds: ["đợt nhắc RSVP", "RSVP reminder rounds"],
  mediaImages: ["ảnh", "images"],
  coHosts: ["người đồng quản lý", "co-hosts"],
  aiThankYouRuns: ["lượt tạo thư cảm ơn bằng AI", "AI thank-you generations"],
  checkin: ["check-in", "check-in"],
  giftQr: ["nhận quà mừng qua QR", "gift QR codes"],
  giftExport: ["xuất sổ mừng", "gift exports"],
  customSlug: ["đổi đường dẫn riêng", "custom links"],
  publicSeatLookup: ["tra cứu chỗ ngồi công khai", "public seat lookup"],
} as const;

type Language = "vi" | "en";

export function planLimitMessage(usage: ApiEntitlement | undefined, language: Language = "vi") {
  const vi = language === "vi";
  if (!usage || !Object.hasOwn(labels, usage.feature))
    return vi
      ? "Thao tác này vượt quyền lợi của gói hiện tại. Hãy kiểm tra gói dịch vụ."
      : "This action exceeds your current plan. Check your plan details.";
  const { feature, limit, used, requested, requiredPlan } = usage;
  const label = labels[feature as keyof typeof labels][vi ? 0 : 1];
  const next =
    requiredPlan === "BASIC"
      ? vi
        ? "Cơ bản"
        : "Basic"
      : requiredPlan === "PREMIUM"
        ? vi
          ? "Cao cấp"
          : "Premium"
        : null;
  const hint = next
    ? vi
      ? ` Gói ${next} đáp ứng yêu cầu này.`
      : ` The ${next} plan supports this action.`
    : "";
  if (limit === null || limit === 0)
    return (
      (vi ? `Gói hiện tại chưa bao gồm ${label}.` : `Your plan does not include ${label}.`) + hint
    );
  if (feature === "guestPlaces")
    return (
      (vi
        ? `Thao tác cần thêm ${requested} khách nhưng toàn đám cưới đã dùng ${used}/${limit} khách. Hãy giảm số khách hoặc kiểm tra gói dịch vụ.`
        : `This action adds ${requested} guests. The wedding already uses ${used}/${limit} guests. Reduce the number or check your plan.`) +
      hint
    );
  return (
    (vi
      ? `Đã dùng ${used}/${limit} ${label} trên toàn đám cưới. Không đủ hạn mức để thêm ${requested} ${label}.`
      : `This wedding has used ${used}/${limit} ${label}. There is not enough allowance for ${requested} more.`) +
    hint
  );
}

export const MAX_WEDDING_GUESTS = 5000;

export function systemGuestLimitMessage(language: Language) {
  return language === "vi"
    ? "Mỗi đám cưới có tối đa 5.000 khách trên mọi gói. Hãy giảm số khách cần thêm."
    : "All plans have a system limit of 5,000 guests per wedding. Reduce the number of guests to add.";
}

export function planErrorMessage(error: unknown, language: Language = "vi") {
  if (!(error instanceof ApiError)) return null;
  if (error.backendCode === "SYSTEM_GUEST_LIMIT_REACHED") return systemGuestLimitMessage(language);
  if (error.backendCode !== "PLAN_LIMIT_REACHED") return null;
  return planLimitMessage(error.entitlement, language);
}
