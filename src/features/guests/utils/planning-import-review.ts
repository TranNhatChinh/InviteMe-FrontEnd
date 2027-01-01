import type { PlanningImportDecision, PlanningImportPreview } from "../api/planning.api";
import type { CoupleRow } from "./couple-import";

export type ImportActions = Record<number, PlanningImportDecision["action"]>;

/** Describe each actual candidate; never infer an existing guest from the incoming row. */
export function importDuplicateContext(
  check: PlanningImportPreview["rows"][number],
  row: CoupleRow,
) {
  const candidates = check.matches.map((match) => {
    const contacts = (
      [
        ["phone", 5, "SĐT"],
        ["email", 7, "Email"],
      ] as const
    )
      .filter(
        ([field, index]) =>
          row.values[index]?.trim() && !match.differences.some((diff) => diff.field === field),
      )
      .map(([, , label]) => label);
    const source = match.guestId
      ? `${match.recipientName} trong tiệc này`
      : `dòng ${match.sourceRowNumber}: ${match.recipientName} trong file Excel`;
    return {
      match,
      message: contacts.length
        ? `${contacts.join(" và ")} trùng với ${source}. Chọn Bỏ qua hoặc Vẫn tạo riêng.`
        : `Cùng tên với ${source}, cần xác minh có phải cùng khách.`,
    };
  });
  const database = check.matches.filter((match) => match.guestId);
  const ambiguous = database.length > 1 || check.matchCount > check.matches.length;
  const target =
    !ambiguous && database.length === 1 && database[0]?.guest ? database[0] : undefined;
  return {
    candidates,
    ambiguous,
    target,
    label: ambiguous
      ? "Cần xác minh"
      : database.length
        ? "Trùng khách đã có"
        : check.matches.length
          ? "Trùng trong Excel"
          : "Cần xác minh",
  };
}
export type ImportRowStatus = "VALID" | "WARNING" | "DECISION" | "ERROR" | "SKIPPED" | "PENDING";
export function importRowStatus(
  row: CoupleRow,
  preview: PlanningImportPreview | null,
  actions: ImportActions,
  excluded: ReadonlySet<number>,
  serverErrors: Record<number, string[]> = {},
): ImportRowStatus {
  if (excluded.has(row.line) || actions[row.line] === "SKIP") return "SKIPPED";
  const checked = preview?.rows.find((item) => item.rowNumber === row.line);
  if (
    row.errors.length ||
    serverErrors[row.line]?.length ||
    preview?.errors.some((issue) => issue.rowNumber === row.line)
  )
    return "ERROR";
  if (!checked) return "PENDING";
  if (checked.status === "NEED_DECISION" && actions[row.line] !== "CREATE_SEPARATE")
    return "DECISION";
  if (checked.status !== "NEW" || row.warnings.length) return "WARNING";
  return "VALID";
}

export const importRowChip: Record<ImportRowStatus, string> = {
  VALID: "Sẽ tạo mới",
  WARNING: "Sẽ tạo mới",
  SKIPPED: "Đã bỏ qua",
  DECISION: "Cần quyết định",
  ERROR: "Lỗi cần sửa",
  PENDING: "Đang kiểm tra…",
};
export type ImportReviewFilter =
  "ALL" | "READY" | "NEEDS_REVIEW" | "DECISION" | "WARNING" | "ERROR" | "SKIPPED" | "PENDING";
export function matchesImportFilter(
  filter: ImportReviewFilter,
  status: ImportRowStatus,
  hasWarnings: boolean,
) {
  if (filter === "ALL") return true;
  if (filter === "NEEDS_REVIEW") return status === "ERROR" || status === "DECISION";
  if (filter === "READY") return status === "VALID" || status === "WARNING";
  if (filter === "WARNING") return status !== "SKIPPED" && hasWarnings;
  return status === filter;
}
export function importReviewTotals(statuses: ImportRowStatus[]) {
  return {
    total: statuses.length,
    ready: statuses.filter((status) => matchesImportFilter("READY", status, false)).length,
    decision: statuses.filter((status) => status === "DECISION").length,
    error: statuses.filter((status) => status === "ERROR").length,
    skipped: statuses.filter((status) => status === "SKIPPED").length,
    pending: statuses.filter((status) => status === "PENDING").length,
  };
}
export function importActions(preview: PlanningImportPreview): ImportActions {
  return Object.fromEntries(
    preview.rows.flatMap((row): [number, PlanningImportDecision["action"]][] => {
      if (row.status !== "NEED_DECISION") return [[row.rowNumber, "CREATE_SEPARATE"]];
      if (
        row.matches.length > 0 &&
        row.matches.every((m) => !m.guestId && m.sourceRowNumber != null)
      ) {
        return [[row.rowNumber, "SKIP"]];
      }
      return [];
    }),
  );
}
export function importSummary(
  rows: CoupleRow[],
  preview: PlanningImportPreview,
  actions: ImportActions,
) {
  const selected = rows.filter((row) => actions[row.line] === "CREATE_SEPARATE");
  const places = selected.reduce((sum, row) => sum + Math.max(1, row.people?.length ?? 1), 0);
  return {
    created: selected.length,
    skipped: rows.filter((row) => actions[row.line] === "SKIP").length,
    unresolved: preview.rows.filter((row) => !actions[row.rowNumber]).length,
    places,
    overQuota: preview.quotaRemaining !== null && places > preview.quotaRemaining,
    overCapacity: preview.capacityRemaining != null && places > preview.capacityRemaining,
  };
}
export const importReasonLabels: Record<string, string> = {
  EXACT_DUPLICATE_IN_FILE: "Trùng hệt với một dòng trong file",
  EXACT_DUPLICATE_IN_WEDDING: "Trùng hệt khách đã có trong đám cưới",
  SAME_NAME_AND_CONTACT_CHANGED: "Cùng tên và thông tin liên hệ, nhưng dữ liệu khác",
  SAME_NAME_DIFFERENT_CONTACT: "Cùng tên nhưng contact khác",
  SAME_NAME_NO_CONTACT: "Cùng tên, chưa đủ contact để xác định",
  SAME_NAME_OTHER_SIDE_GROUP: "Cùng tên nhưng khác phía hoặc nhóm khách",
  SHARED_PHONE: "Dùng chung SĐT với một khách khác",
  SHARED_EMAIL: "Dùng chung email với một khách khác",
  CONFLICTING_IMPORT_CONTACTS: "SĐT và email khớp hai người khác nhau",
  GROUP_OUT_OF_SCOPE: "Nhóm khách nằm ngoài phạm vi được phân quyền.",
  EXPECTED_PEOPLE_BELOW_MEMBERS: "Tổng số người được mời thấp hơn số thành viên có tên.",
};
