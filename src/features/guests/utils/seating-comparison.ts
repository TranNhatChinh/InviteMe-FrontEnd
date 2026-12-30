import type { SeatingGuestComparison, SeatingTableComparison } from "../api/planning-seating.api";

export type ComparisonGuestFilter =
  "changes" | "all" | "MOVED_TABLE" | "ADDED_NEW" | "REMOVED_OR_RELEASED" | "UNCHANGED";

export function filterComparisonGuests(
  guests: readonly SeatingGuestComparison[],
  filter: ComparisonGuestFilter,
  query: string,
): SeatingGuestComparison[] {
  const normalized = query.trim().toLocaleLowerCase("vi");
  return guests.filter((g) => {
    if (filter === "changes" && g.changeKind === "UNCHANGED") return false;
    if (filter !== "all" && filter !== "changes" && g.changeKind !== filter) {
      return false;
    }
    if (!normalized) return true;
    const haystack = [
      g.displayName,
      g.invitationName,
      g.plannedTableName ?? "",
      g.officialTableName ?? "",
    ]
      .join(" ")
      .toLocaleLowerCase("vi");
    return haystack.includes(normalized);
  });
}

export function comparisonChangeLabel(
  kind: SeatingGuestComparison["changeKind"],
  isWalkIn: boolean,
): string {
  switch (kind) {
    case "MOVED_TABLE":
      return "Đổi bàn thực tế";
    case "ADDED_NEW":
      return isWalkIn ? "Khách vãng lai" : "Mới xếp thêm";
    case "REMOVED_OR_RELEASED":
      return "Rời ghế / Trả chỗ";
    default:
      return "Đúng dự kiến";
  }
}

export function tableStatusBadge(status: SeatingTableComparison["status"]): {
  label: string;
  className: string;
} {
  switch (status) {
    case "MODIFIED":
      return {
        label: "Có thay đổi",
        className: "border-sky-200 bg-sky-50 text-sky-800",
      };
    case "MERGED_EMPTY":
      return {
        label: "Đã gộp trống",
        className: "border-stone-200 bg-stone-100 text-stone-600",
      };
    case "OPENED_RESERVE":
      return {
        label: "Dự phòng đã mở",
        className: "border-violet-200 bg-violet-50 text-violet-800",
      };
    case "EXTRA_EMERGENCY":
      return {
        label: "Kê thêm khẩn cấp",
        className: "border-amber-200 bg-amber-50 text-amber-900",
      };
    default:
      return {
        label: "Giữ nguyên",
        className: "border-emerald-200 bg-emerald-50 text-emerald-800",
      };
  }
}
