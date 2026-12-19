import type {
  PlanningImportDecision,
  PlanningImportPreview,
  PlanningImportReceptionAllocation,
} from "../api/planning.api";
import type { CoupleRow } from "./couple-import";

export type ImportMemberAllocation = { receptionId: string; memberRowNumbers: number[] };

export type ImportActions = Record<number, PlanningImportDecision["action"]>;

/** Describe each actual candidate; never infer an existing guest from the incoming row. */
export function importDuplicateContext(
  check: PlanningImportPreview["rows"][number],
  row: CoupleRow,
  targetReceptionIds: readonly string[] = [],
  singleReceptionMode = false,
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
    const existingReceptions = match.guest?.existingReceptions;
    const isInAnotherReception =
      !singleReceptionMode &&
      Boolean(match.guestId) &&
      !!existingReceptions?.length &&
      targetReceptionIds.some((id) => !existingReceptions.some((r) => r.receptionId === id));
    const isUnallocatedInTarget =
      !singleReceptionMode &&
      Boolean(match.guestId) &&
      existingReceptions != null &&
      existingReceptions.length === 0 &&
      targetReceptionIds.length > 0;
    const source = match.guestId
      ? `${match.recipientName} trong ${singleReceptionMode ? "tiệc này" : "hệ thống"}`
      : `dòng ${match.sourceRowNumber}: ${match.recipientName} trong file Excel`;
    return {
      match,
      isInAnotherReception,
      isUnallocatedInTarget,
      message: isInAnotherReception
        ? `${match.recipientName} đã có ở tiệc khác. Chọn Cùng nhóm nếu đây là cùng khách và muốn mời thêm tiệc.`
        : isUnallocatedInTarget
          ? `${match.recipientName} đã có trong hệ thống nhưng chưa được mời tiệc này. Chọn Cùng nhóm nếu đây là cùng khách và muốn mời vào tiệc.`
          : contacts.length
            ? `${contacts.join(" và ")} trùng với ${source}.${singleReceptionMode ? " Chọn Bỏ qua hoặc Vẫn tạo riêng." : ""}`
            : `Cùng tên với ${source}; cần xác minh có phải cùng khách.`,
    };
  });
  const database = check.matches.filter((match) => match.guestId);
  const ambiguous = database.length > 1 || check.matchCount > check.matches.length;
  const target =
    !ambiguous && database.length === 1 && database[0]?.guest ? database[0] : undefined;
  const isCrossReceptionInvite =
    !ambiguous &&
    candidates.length === 1 &&
    Boolean(candidates[0]?.isInAnotherReception || candidates[0]?.isUnallocatedInTarget);
  return {
    candidates,
    ambiguous,
    target,
    isCrossReceptionInvite,
    canUpdate: !!target?.differences.length,
    contactConflict: check.reasons.some(
      (reason) => reason === "SHARED_PHONE" || reason === "SHARED_EMAIL",
    ),
    label: ambiguous
      ? "Cần xác minh"
      : candidates[0]?.isUnallocatedInTarget && isCrossReceptionInvite
        ? "Chưa mời tiệc này"
        : isCrossReceptionInvite
          ? "Đã có ở tiệc khác"
          : database.length
            ? "Trùng khách đã có"
            : check.matches.length
              ? "Trùng trong Excel"
              : "Cần xác minh",
  };
}
export type ImportRowStatus =
  "VALID" | "WARNING" | "DECISION" | "ERROR" | "SKIPPED" | "UPDATE" | "PENDING";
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
  if (actions[row.line] === "UPDATE" || actions[row.line] === "ALLOCATE_EXISTING") return "UPDATE";
  if (checked.status === "NEED_DECISION" && actions[row.line] !== "CREATE_SEPARATE")
    return "DECISION";
  if (checked.status !== "NEW" || row.warnings.length) return "WARNING";
  return "VALID";
}

export const importRowChip: Record<ImportRowStatus, string> = {
  VALID: "Sẽ tạo mới",
  WARNING: "Sẽ tạo mới",
  UPDATE: "Sẽ cập nhật khách cũ",
  SKIPPED: "Đã bỏ qua",
  DECISION: "Cần quyết định",
  ERROR: "Lỗi cần sửa",
  PENDING: "Đang kiểm tra…",
};
export type ImportReviewFilter =
  | "ALL"
  | "READY"
  | "NEEDS_REVIEW"
  | "DECISION"
  | "WARNING"
  | "ERROR"
  | "SKIPPED"
  | "UPDATE"
  | "PENDING";
export function matchesImportFilter(
  filter: ImportReviewFilter,
  status: ImportRowStatus,
  action: ImportActions[number] | undefined,
  hasWarnings: boolean,
) {
  if (filter === "ALL") return true;
  if (filter === "NEEDS_REVIEW") return status === "ERROR" || status === "DECISION";
  if (filter === "READY") return status === "VALID" || status === "WARNING" || status === "UPDATE";
  if (filter === "UPDATE")
    return status !== "SKIPPED" && (action === "UPDATE" || action === "ALLOCATE_EXISTING");
  if (filter === "WARNING") return status !== "SKIPPED" && hasWarnings;
  return status === filter;
}
export function importReviewTotals(statuses: ImportRowStatus[]) {
  return {
    total: statuses.length,
    ready: statuses.filter((status) => matchesImportFilter("READY", status, undefined, false))
      .length,
    decision: statuses.filter((status) => status === "DECISION").length,
    error: statuses.filter((status) => status === "ERROR").length,
    skipped: statuses.filter((status) => status === "SKIPPED").length,
    pending: statuses.filter((status) => status === "PENDING").length,
  };
}
export function importActions(
  preview: PlanningImportPreview,
  options?: { singleReceptionMode?: boolean },
): ImportActions {
  return Object.fromEntries(
    preview.rows.flatMap((row): [number, PlanningImportDecision["action"]][] => {
      if (row.status !== "NEED_DECISION") return [[row.rowNumber, "CREATE_SEPARATE"]];
      if (
        options?.singleReceptionMode &&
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
  allocations?: Record<number, PlanningImportReceptionAllocation[]>,
) {
  const selected = rows.filter((row) => actions[row.line] === "CREATE_SEPARATE");
  const reused = rows.filter(
    (row) => actions[row.line] === "UPDATE" || actions[row.line] === "ALLOCATE_EXISTING",
  );
  const unchanged = new Set(
    (preview.updates ?? []).filter((plan) => plan.noChange).map((plan) => plan.rowNumber),
  );
  const places =
    selected.reduce(
      (sum, row) =>
        sum +
        (allocations?.[row.line]?.reduce(
          (total, allocation) => total + allocation.expectedPeople,
          0,
        ) ??
          row.expected ??
          1),
      0,
    ) +
    (preview.updates ?? [])
      .filter(
        (x) => actions[x.rowNumber] === "UPDATE" || actions[x.rowNumber] === "ALLOCATE_EXISTING",
      )
      .reduce((sum, x) => sum + x.placeDelta, 0);
  return {
    created: selected.length,
    updated: reused.filter((row) => !unchanged.has(row.line)).length,
    unchanged: reused.filter((row) => unchanged.has(row.line)).length,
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
  DEFAULTED_SIDE: "Chưa chọn phía: dùng Chưa xác định.",
  DEFAULTED_GROUP: "Chưa chọn nhóm: dùng Khác.",
  DEFAULTED_COUNT: "Chưa nhập số suất: dùng mặc định của tiệc.",
  GROUP_OUT_OF_SCOPE: "Nhóm khách nằm ngoài phạm vi được phân quyền.",
  EXPECTED_PEOPLE_BELOW_MEMBERS: "Số suất mời thấp hơn số thành viên có tên.",
};
