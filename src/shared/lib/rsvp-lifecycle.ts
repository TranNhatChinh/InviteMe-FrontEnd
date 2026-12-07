export type InvitationPhase = "NOT_INVITED" | "NOT_OPEN" | "OPEN" | "LOCKED" | "EXPIRED" | "CLOSED";
export const phaseLabels: Record<InvitationPhase, string> = {
  NOT_INVITED: "Chưa mời",
  NOT_OPEN: "Chưa mở RSVP",
  OPEN: "Đang nhận RSVP",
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
  "Nhóm đã có tiệc mở nhận RSVP hoặc đã có phản hồi. Không thể đổi người đại diện hoặc xóa thành viên. Vẫn có thể mời nhóm sang tiệc mới. Việc gỡ lời mời phụ thuộc trạng thái RSVP của từng tiệc.";
export function memberEditReason(phase: InvitationPhase): string | null {
  if (phase === "OPEN")
    return "Khách đang tự cập nhật phản hồi. Hãy khóa riêng nhóm hoặc khóa toàn tiệc trước khi chỉnh thay khách. Các tiệc khác vẫn giữ trạng thái hiện tại.";
  if (phase === "CLOSED")
    return "Tiệc đã kết thúc hoặc đang được xóa. Không thể chỉnh phân bổ tại tiệc này.";
  if (phase === "NOT_INVITED")
    return "Hãy cấp suất mời cho nhóm ở tiệc này trước khi chọn thành viên.";
  return null;
}
export function allocationEditReason(
  phase: InvitationPhase,
  previous: number,
  next: number,
): string | null {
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
