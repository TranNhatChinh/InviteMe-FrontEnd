import type { WeddingGuestRow } from "../api/planning.api";
export type InvitationPhase = WeddingGuestRow["receptions"][number]["phase"];
export const phaseLabels: Record<InvitationPhase, string> = {
  NOT_INVITED: "Chưa mời",
  UNPUBLISHED: "Chưa phát hành",
  OPEN: "RSVP đang mở",
  LOCKED: "RSVP đã khóa",
  EXPIRED: "Đã hết hạn RSVP",
  CLOSED: "Tiệc đã kết thúc",
};
export const attendanceLabels: Record<string, string> = {
  ATTENDING: "Sẽ đi",
  DECLINED: "Không đi",
  MAYBE: "Phân vân",
  PENDING: "Chưa phản hồi",
  NOT_SELECTED: "Không chọn",
};
export const identityLockReason =
  "Nhóm đã phát hành lời mời. Không thể đổi người đại diện, xóa thành viên hoặc thay đổi các tiệc được mời. Khóa RSVP một tiệc không mở quyền sửa danh tính chung.";
export function memberEditReason(phase: InvitationPhase): string | null {
  if (phase === "OPEN")
    return "Khách đang tự cập nhật phản hồi. Hãy khóa RSVP của tiệc này trước khi chỉnh thay khách. Các tiệc khác vẫn giữ trạng thái hiện tại.";
  if (phase === "CLOSED")
    return "Tiệc đã kết thúc hoặc đang được xóa. Không thể chỉnh phân bổ tại tiệc này.";
  if (phase === "NOT_INVITED")
    return "Hãy cấp suất mời cho nhóm ở tiệc này trước khi chọn thành viên.";
  return null;
}
export function allocationEditReason(
  published: boolean,
  phase: InvitationPhase,
  previous: number,
  next: number,
): string | null {
  if (published && phase === "NOT_INVITED" && next > 0) return identityLockReason;
  if (phase === "CLOSED") return memberEditReason(phase);
  return next < previous ? memberEditReason(phase) : null;
}
export function phaseTone(phase: InvitationPhase) {
  return phase === "OPEN"
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : phase === "LOCKED" || phase === "EXPIRED"
      ? "border-amber-200 bg-amber-50 text-amber-900"
      : "border-stone-200 bg-stone-50 text-stone-600";
}
