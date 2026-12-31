import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import { ApiError } from "@/core/api/api-error";
import type { Arrival } from "../api/reception-arrivals.api";
import type { WalkInFilterTab } from "./check-in-counter";

const arrivalErrors: Record<string, string> = {
  TABLE_FULL: "Bàn vừa được xếp thêm khách và không còn đủ chỗ. Chọn bàn khác.",
  TABLE_NOT_FOUND: "Không tìm thấy bàn đã chọn. Hãy tải lại và chọn bàn khác.",
  RESERVE_TABLE_CLOSED: "Bàn dự phòng chưa mở. Hãy chọn bàn đã mở.",
  ARRIVAL_CONCURRENCY_CONFLICT:
    "Bản ghi vừa thay đổi. Đóng và mở lại thao tác để dùng dữ liệu mới.",
  ARRIVAL_NOT_WAITING: "Bản ghi vừa được xử lý tại quầy khác.",
  ARRIVAL_NOT_ADMITTED: "Nhóm này không còn khách vãng lai nào đang check-in để xếp bàn.",
  CAPACITY_EXCEEDED: "Tiệc đã đủ người theo sức chứa nên không cho thêm khách vãng lai vào được.",
  RECEPTION_NOT_RECEIVING: "Tiệc chưa bắt đầu đón khách.",
  WALK_INS_DISABLED: "Tiệc chưa nhận khách vãng lai.",
  RECEPTION_FINALIZED: "Tiệc đã kết thúc. Danh sách chỉ còn để xem.",
};

/** `saved`: the group reached the list before the failure, so entering it again would record it twice. */
export function arrivalErrorText(cause: unknown, saved: boolean) {
  const text =
    cause instanceof ApiError
      ? (sharedGuestQuotaError(cause) ??
        arrivalErrors[cause.backendCode ?? ""] ??
        "Chưa thực hiện được. Kiểm tra quyền và thử lại.")
      : "Chưa kết nối được. Vui lòng thử lại.";
  return saved ? `${text} Nhóm đã có trong danh sách, không cần nhập lại.` : text;
}

export function emptyWalkInText(tab: WalkInFilterTab) {
  if (tab === "WAITING") return "Không có nhóm nào đang chờ.";
  if (tab === "ADMITTED") return "Chưa có nhóm nào vào tiệc.";
  return "Chưa có khách vãng lai nào.";
}

/** Names the server gave to people who were not asked ("Cô Tư - người 2") say nothing the head count does not. */
export function companionNames(row: Arrival): string[] {
  return (row.memberNames ?? []).filter(
    (name) => name.trim() && name !== row.guestName && !/ - người \d+$/.test(name),
  );
}

/** People of the group who need a chair: those still checked in once the group is official. */
export function seatedCount(row: Arrival): number {
  return row.status === "OFFICIAL" ? row.officialCheckedIn : row.peopleCount;
}

export function arrivalStatusText(row: Arrival, tables: readonly { id: string; name: string }[]) {
  if (row.status === "WAITING") return "Đang chờ cho vào";
  if (row.status === "NOT_ADMITTED") return row.note || "Không cho vào";
  if (row.status === "EXCEPTION_ENTRY") return "Ngoại lệ đã vào";
  if (row.status === "OFFICIAL" && row.officialCheckedIn === 0) return "Đã hủy check-in";
  const inside =
    row.officialCheckedIn < row.peopleCount
      ? `Đã check-in ${row.officialCheckedIn}/${row.peopleCount} người`
      : "Đã check-in";
  const table = tables.find((item) => item.id === row.tableId);
  const place = table
    ? `${table.name} · Ghế ${row.seatNumbers?.join(", ")}`
    : row.tableId || row.seatNumbers?.length
      ? "Đã xếp bàn trên sơ đồ"
      : "Chưa có bàn";
  return `${inside} · ${place}`;
}
