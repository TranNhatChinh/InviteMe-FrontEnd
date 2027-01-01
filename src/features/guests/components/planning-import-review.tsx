"use client";

import { useState } from "react";
import { PlanningImportUpdateEditor, updateFields, updateValue } from "./planning-import-update";
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  ArrowLeft,
  FileSpreadsheet,
  LoaderCircle,
  User,
  Users,
} from "lucide-react";
import type {
  PlanningImportDecision,
  PlanningImportPreview,
  PlanningImportReceptionAllocation,
} from "../api/planning.api";
import { type Reception } from "@/shared/api/receptions";
import {
  coupleHeaders,
  previousGuestHeaders,
  validateCoupleRows,
  type CoupleRow,
  type ImportPerson,
} from "../utils/couple-import";
import { defaultGroups, findGroup } from "../utils/group-catalog";
import {
  importReasonLabels,
  importRowStatus,
  importDuplicateContext,
  type ImportMemberAllocation,
  importSummary,
  importRowChip,
  importReviewTotals,
  type ImportReviewFilter,
  type ImportActions,
  type ImportRowStatus,
} from "../utils/planning-import-review";
import { PlanningImportDuplicate } from "./planning-import-duplicate";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { Modal } from "@/shared/ui/modal";

const fields: Record<string, string> = {
  recipientName: "Tên",
  receptions: "Phân bổ tiệc",
  honorific: "Danh xưng",
  expectedPeople: "Tổng số người được mời",
  side: "Phía",
  group: "Mối quan hệ",
  phone: "SĐT",
  email: "Email",
  note: "Ghi chú",
};

const presentation: Record<ImportRowStatus, { label: string; badge: string; dot: string }> = {
  VALID: {
    label: "Hợp lệ",
    badge: "bg-[#edf7ee] text-[#1b873f]",
    dot: "bg-[#1b873f]",
  },
  WARNING: {
    label: "Cần lưu ý",
    badge: "bg-[#fef9ec] text-[#b45309]",
    dot: "bg-[#b45309]",
  },
  DECISION: {
    label: "Cần quyết định",
    badge: "bg-amber-50 text-amber-800",
    dot: "bg-amber-600",
  },
  ERROR: {
    label: "Lỗi",
    badge: "bg-[#fef2f2] text-[#dc2626]",
    dot: "bg-[#dc2626]",
  },
  SKIPPED: {
    label: "Đã bỏ qua",
    badge: "bg-stone-100 text-stone-600",
    dot: "bg-stone-400",
  },
  UPDATE: {
    label: "Cập nhật",
    badge: "bg-sky-100 text-sky-800",
    dot: "bg-sky-600",
  },
  PENDING: {
    label: "Đang kiểm tra",
    badge: "bg-stone-100 text-stone-500",
    dot: "bg-stone-400",
  },
};

const filterLabels: Record<ImportReviewFilter, string> = {
  ALL: "Tất cả",
  READY: "Hợp lệ",
  NEEDS_REVIEW: "Cần xử lý",
  DECISION: "Cần quyết định",
  WARNING: "Cần lưu ý",
  ERROR: "Lỗi cần sửa",
  SKIPPED: "Đã bỏ qua",
  UPDATE: "Chọn cập nhật",
  PENDING: "Đang kiểm tra",
};

const reasonTitles: Record<string, string> = {
  EXACT_DUPLICATE_IN_FILE: "Trùng hệt với một dòng trong file",
  EXACT_DUPLICATE_IN_WEDDING: "Trùng hệt khách đã có trong đám cưới",
  SAME_NAME_AND_CONTACT_CHANGED: "Cùng tên và thông tin liên hệ, nhưng dữ liệu khác",
  SHARED_PHONE: "Dùng chung SĐT với một khách khác",
  SHARED_EMAIL: "Dùng chung email với một khách khác",
  CONFLICTING_IMPORT_CONTACTS: "SĐT và email khớp hai người khác nhau",
  MATCHES_EXISTING_COMPANION: "Tên trùng với người đi cùng của một khách khác trong đám cưới",
  SAME_NAME_DIFFERENT_CONTACT: "Cùng tên nhưng thông tin liên hệ khác",
  SAME_NAME_NO_CONTACT: "Có khách trùng tên. Kiểm tra lại trước khi nhập.",
  SAME_NAME_OTHER_SIDE_GROUP: "Cùng tên nhưng khác phía hoặc nhóm khách",
};

function ReceptionAllocationEditor({
  receptions,
  allocations,
  defaultExpected,
  line,
  onChange,
  onClose,
}: {
  receptions: Reception[];
  allocations: PlanningImportReceptionAllocation[];
  defaultExpected: number;
  line: number;
  onChange: (receptionId: string, expectedPeople: number | null) => void;
  onClose?: () => void;
}) {
  const totalRowPeople = allocations.reduce((sum, a) => sum + a.expectedPeople, 0);
  return (
    <div className="max-w-md rounded-xl border border-stone-200 bg-white p-3.5 shadow-sm">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-xs font-semibold text-stone-900">Khách được mời dự tiệc nào?</h3>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded px-1.5 py-0.5 text-xs font-medium text-[#a62b4c] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a62b4c]"
          >
            Xong
          </button>
        )}
      </div>
      <div className="space-y-2">
        {receptions.map((rec) => {
          const alloc = allocations.find((a) => a.receptionId === rec.id);
          const checkedRec = !!alloc;
          const label = rec.name;
          return (
            <div key={rec.id} className="flex items-center justify-between gap-3 py-0.5 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-stone-800">
                <input
                  type="checkbox"
                  checked={checkedRec}
                  onChange={(e) => onChange(rec.id, e.target.checked ? defaultExpected : null)}
                  className="size-4 rounded border-stone-300 accent-[#a62b4c]"
                />
                <span>{label}</span>
              </label>
              {checkedRec ? (
                <div className="inline-flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={12}
                    aria-label={`Số khách ${label} dòng ${line}`}
                    value={alloc.expectedPeople}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isInteger(val) && val >= 1 && val <= 12) onChange(rec.id, val);
                    }}
                    className="w-12 rounded-md border border-stone-300 bg-white px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a62b4c]"
                  />
                  <span className="text-stone-500">người</span>
                </div>
              ) : (
                <span className="text-stone-400">Không mời</span>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2.5 border-t border-stone-100 pt-2 text-xs text-stone-500">
        {totalRowPeople > 0
          ? `Đã mời ${allocations.length} tiệc · Tổng ${totalRowPeople} người`
          : "Chưa mời tiệc nào"}
      </div>
    </div>
  );
}

function ImportRowEditor({
  row,
  initialErrors = [],
  onSave,
  onClose,
  receptions = [],
  allocations = [],
  onChangeAllocation,
}: {
  row: CoupleRow;
  initialErrors?: string[];
  onSave: (values: string[]) => void;
  onClose: () => void;
  receptions?: Reception[];
  allocations?: PlanningImportReceptionAllocation[];
  onChangeAllocation?: (receptionId: string, expectedPeople: number | null) => void;
}) {
  const [values, setValues] = useState([...row.values]);
  const [errors, setErrors] = useState<string[]>(() => {
    const checked = validateCoupleRows([{ line: row.line, values: [...row.values] }])[0];
    return [...new Set([...initialErrors, ...(checked?.errors ?? [])])];
  });

  function change(index: number, value: string) {
    setValues((old) => old.map((text, i) => (i === index ? value : text)));
    setErrors([]);
  }

  function save() {
    const updated = [...values];
    const checked = validateCoupleRows([{ line: row.line, values: updated }])[0];
    if (!checked || checked.errors.length) {
      setErrors(checked?.errors ?? ["Không đọc được dữ liệu dòng."]);
      return;
    }
    onSave(checked.values);
    onClose();
  }

  const fieldErrors = (index: number) =>
    errors.filter((msg) => {
      if (index === 0) return msg.includes("tên") || msg.includes("Tên");
      if (index === 1) return msg.includes("Danh xưng") || msg.includes("danh xưng");
      if (index === 2) return msg.includes("người") || msg.includes("khách");
      if (index === 3) return msg.includes("Phía") || msg.includes("phía");
      if (index === 4) return msg.includes("Nhóm") || msg.includes("Mối quan hệ");
      if (index === 5) return msg.includes("SĐT");
      if (index === 6) return msg.includes("Ghi chú");
      if (index === 7) return msg.includes("Email") || msg.includes("email");
      return false;
    });

  const orderedFieldIndexes = row.namedOnly ? [0, 1, 5, 7, 3, 4, 6] : [0, 1, 5, 7, 3, 4, 2, 6];

  return (
    <Modal
      open
      title={`Sửa dữ liệu — dòng ${row.line}`}
      description="Thay đổi chỉ áp dụng cho dữ liệu đang nhập."
      onClose={onClose}
    >
      <div className="space-y-5 font-sans">
        {!!errors.length && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {orderedFieldIndexes.map((index) => {
            const header = coupleHeaders[index] ?? "";
            const name =
              index === 0
                ? "Họ và tên"
                : index === 2 || index === 4
                  ? previousGuestHeaders[index]
                  : header;
            const options =
              index === 3 ? ["Nhà gái", "Nhà trai", "Chung"] : index === 4 ? defaultGroups : null;
            const ownErrors = fieldErrors(index);
            const invalid = ownErrors.length > 0;
            return (
              <label
                key={name}
                className={cn("space-y-1.5 text-sm", index === 6 && "sm:col-span-2")}
              >
                <span className="block font-medium">{name}</span>
                {options ? (
                  <select
                    aria-label={`${name} dòng ${row.line}`}
                    aria-invalid={invalid || undefined}
                    className={cn(
                      "w-full rounded-lg border bg-background px-3 py-2.5 text-sm",
                      invalid && "border-red-500 ring-1 ring-red-200",
                    )}
                    value={values[index] ?? ""}
                    onChange={(event) => change(index, event.target.value)}
                  >
                    <option value="">{index === 3 ? "Chưa xác định" : "Khác (mặc định)"}</option>
                    {values[index] && !options.includes(values[index]) && (
                      <option value={values[index]}>{values[index]} — không hợp lệ</option>
                    )}
                    {options.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                ) : index === 6 ? (
                  <textarea
                    aria-label={`${name} dòng ${row.line}`}
                    aria-invalid={invalid || undefined}
                    rows={3}
                    className={cn(
                      "w-full rounded-lg border bg-background px-3 py-2.5 text-sm",
                      invalid && "border-red-500 ring-1 ring-red-200",
                    )}
                    value={values[index] ?? ""}
                    onChange={(event) => change(index, event.target.value)}
                  />
                ) : (
                  <input
                    autoFocus={index === 0}
                    aria-label={`${name} dòng ${row.line}`}
                    aria-invalid={invalid || undefined}
                    className={cn(
                      "w-full rounded-lg border bg-background px-3 py-2.5 text-sm",
                      invalid && "border-red-500 ring-1 ring-red-200",
                    )}
                    inputMode={index === 2 ? "numeric" : index === 5 ? "tel" : undefined}
                    value={values[index] ?? ""}
                    onChange={(event) => change(index, event.target.value)}
                  />
                )}
                {ownErrors.map((err) => (
                  <p key={err} className="text-xs text-red-700">
                    {err}
                  </p>
                ))}
              </label>
            );
          })}
        </div>
        {receptions.length > 0 && onChangeAllocation && (
          <ReceptionAllocationEditor
            receptions={receptions}
            allocations={allocations}
            defaultExpected={
              Number(values[2]) >= 1 && Number(values[2]) <= 12 ? Number(values[2]) : 1
            }
            line={row.line}
            onChange={onChangeAllocation}
          />
        )}
        <div className="flex justify-end gap-2 border-t pt-4">
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button onClick={save}>Lưu thay đổi</Button>
        </div>
      </div>
    </Modal>
  );
}

export function PlanningImportReview({
  rows,
  filename,
  preview,
  actions,
  updates,
  onUpdate,
  onUpdateBatch,
  excluded,
  serverErrors,
  checking,
  failedCheck,
  saving,
  error,

  isMock = false,
  onEdit,
  onSkip,
  onRestore,
  onSkipExact,
  onAcceptNameMatches,
  onRestart,
  onClose,
  onSubmit,
  onRetry,
  receptions = [],
  rowAllocations = {},
  onChangeRowAllocation,
  onChangeMembers,
  onEditGroup,
  onRepairGroupCode,
  singleReceptionMode = false,
  targetReceptionName,
  upgradeHref,
}: {
  rows: CoupleRow[];
  filename: string;
  preview: PlanningImportPreview | null;
  actions: ImportActions;
  updates: Record<number, PlanningImportDecision>;
  onUpdate: (
    decision: PlanningImportDecision,
    memberAllocation?: ImportMemberAllocation,
  ) => Promise<string[]>;
  onUpdateBatch?: (decisions: PlanningImportDecision[]) => Promise<string[]>;
  excluded: ReadonlySet<number>;
  serverErrors: Record<number, string[]>;
  checking: boolean;
  failedCheck: boolean;
  saving: boolean;
  error: string;
  weddingTitle?: string;
  isMock?: boolean;
  onEdit: (line: number, values: string[]) => void;
  onSkip: (row: CoupleRow) => void;
  onRestore: (row: CoupleRow) => void;
  onSkipExact: () => void;
  onAcceptNameMatches?: (lines: number[]) => void;
  onRestart: () => void;
  onClose?: () => void;
  onSubmit: () => void;
  onRetry: () => void;
  receptions?: Reception[];
  rowAllocations?: Record<number, PlanningImportReceptionAllocation[]>;
  defaultReceptionIds?: string[];
  onChangeRowAllocation?: (
    line: number,
    receptionId: string,
    expectedPeople: number | null,
  ) => void;
  onApplyDefaultReceptions?: (receptionIds: string[]) => void;
  onChangeMembers?: (line: number, receptionId: string, members: number[]) => void;
  onEditGroup?: (line: number, people: ImportPerson[]) => void;
  onRepairGroupCode?: (line: number, code?: number) => void;
  singleReceptionMode?: boolean;
  targetReceptionName?: string;
  upgradeHref?: string;
}) {
  const [filter, setFilter] = useState<ImportReviewFilter>("ALL");
  const [updating, setUpdating] = useState<CoupleRow | null>(null);
  const [resolving, setResolving] = useState<number | null>(null);
  const [allocationError, setAllocationError] = useState<{ row: number; message: string } | null>(
    null,
  );
  const [resolvingDecision, setResolvingDecision] = useState(false);
  async function resolveDecision(
    decision: PlanningImportDecision,
    memberAllocation?: ImportMemberAllocation,
  ) {
    setResolvingDecision(true);
    setAllocationError(null);
    try {
      const errors = await onUpdate(decision, memberAllocation);
      if (errors.length) setAllocationError({ row: decision.rowNumber, message: errors.join(" ") });
      else setResolving((line) => (line === decision.rowNumber ? null : line));
    } catch (error) {
      setAllocationError({
        row: decision.rowNumber,
        message:
          decision.action === "ALLOCATE_EXISTING" &&
          receptions.length > 0 &&
          (rowAllocations[decision.rowNumber] ?? []).length === 0
            ? "Chưa có tiệc nào được chọn cho lần nhập này. Hãy quay lại bước chọn tiệc trước khi tiếp tục."
            : error instanceof Error
              ? error.message
              : "Không thể kiểm tra lựa chọn của nhóm.",
      });
    } finally {
      setResolvingDecision(false);
    }
  }
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState<CoupleRow | null>(null);
  const [editingMember, setEditingMember] = useState<{ line: number; person: ImportPerson } | null>(
    null,
  );
  const [editingReceptionsForRow, setEditingReceptionsForRow] = useState<number | null>(null);

  const states = new Map(
    rows.map((row) => [row.line, importRowStatus(row, preview, actions, excluded, serverErrors)]),
  );
  const active = rows.filter((row) => !excluded.has(row.line));
  const summary = preview
    ? importSummary(active, preview, actions, receptions.length ? rowAllocations : undefined)
    : null;
  const count = (status: ImportRowStatus) =>
    [...states.values()].filter((value) => value === status).length;

  const totals = importReviewTotals([...states.values()]);
  const pending = totals.pending;
  const problems = count("ERROR") + count("DECISION");
  const hasGroupProblems = rows.some((row) => {
    const st = states.get(row.line);
    return (st === "ERROR" || st === "DECISION") && (row.people?.length ?? 0) > 1;
  });
  const namedCountForRow = (row: CoupleRow) => Math.max(1, row.people?.length ?? 1);
  const allocatedPlaces = receptions.length
    ? active.reduce((sum, row) => {
        if (actions[row.line] !== "CREATE_SEPARATE") return sum;
        const allocs = rowAllocations[row.line] ?? [];
        const named = namedCountForRow(row);
        return sum + allocs.reduce((s, a) => s + (a.memberRowNumbers?.length ?? named), 0);
      }, 0) +
      (preview?.updates?.reduce(
        (sum, u) =>
          actions[u.rowNumber] === "UPDATE" || actions[u.rowNumber] === "ALLOCATE_EXISTING"
            ? sum + u.guestCountDelta
            : sum,
        0,
      ) ?? 0)
    : active.reduce(
        (sum, row) => (actions[row.line] === "CREATE_SEPARATE" ? sum + namedCountForRow(row) : sum),
        0,
      );
  const unnamedAllowanceTotal = receptions.length
    ? active.reduce((sum, row) => {
        if (actions[row.line] !== "CREATE_SEPARATE") return sum;
        const allocs = rowAllocations[row.line] ?? [];
        const named = namedCountForRow(row);
        return (
          sum + allocs.reduce((s, a) => s + Math.max(0, a.expectedPeople - (a.memberRowNumbers?.length ?? named)), 0)
        );
      }, 0)
    : active.reduce((sum, row) => {
        if (actions[row.line] !== "CREATE_SEPARATE") return sum;
        const expected = row.expected ?? namedCountForRow(row);
        return sum + Math.max(0, expected - namedCountForRow(row));
      }, 0);
  const places = allocatedPlaces;
  const quota = preview?.quotaRemaining;
  const overQuota =
    quota !== null && quota !== undefined ? places > quota : (summary?.overQuota ?? false);
  const receptionOverflows = receptions
    .map((rec) => {
      const cap = preview?.receptionCapacities?.[rec.id];
      if (cap === null || cap === undefined) return null;
      const usedForRec = active.reduce((sum, row) => {
        if (actions[row.line] !== "CREATE_SEPARATE") return sum;
        const found = (rowAllocations[row.line] ?? []).find((a) => a.receptionId === rec.id);
        if (!found) return sum;
        return sum + (found.memberRowNumbers?.length ?? namedCountForRow(row));
      }, 0);
      const updated =
        preview?.updates?.reduce(
          (sum, update) =>
            actions[update.rowNumber] === "ALLOCATE_EXISTING" ||
            actions[update.rowNumber] === "UPDATE"
              ? sum + (update.receptionDeltas?.[rec.id] ?? 0)
              : sum,
          0,
        ) ?? 0;
      const needed = usedForRec + updated;
      return needed > cap ? { id: rec.id, name: rec.name, needed, remaining: cap, excess: needed - cap } : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
  const overCapacity = receptionOverflows.length > 0 || (summary?.overCapacity ?? false);

  const exact =
    preview?.rows.filter(
      (row) =>
        actions[row.rowNumber] !== "SKIP" &&
        row.reasons.some((reason) => reason.startsWith("EXACT_DUPLICATE")),
    ).length ?? 0;
  const nameOnlyAllowedReasons = new Set([
    "SAME_NAME_NO_CONTACT",
    "SAME_NAME_DIFFERENT_CONTACT",
    "SAME_NAME_OTHER_SIDE_GROUP",
  ]);
  const nameOnly =
    preview?.rows
      .filter(
        (row) =>
          row.status === "NEED_DECISION" &&
          !actions[row.rowNumber] &&
          row.reasons.length > 0 &&
          row.reasons.every((reason) => nameOnlyAllowedReasons.has(reason)),
      )
      .map((row) => row.rowNumber) ?? [];

  const disabled =
    saving ||
    checking ||
    !!pending ||
    !!problems ||
    !preview?.previewToken ||
    !!preview.errors.length ||
    overQuota ||
    overCapacity ||
    !active.length;

  // Count each group once, even if a warning still permits import.
  const matches = (key: ImportReviewFilter, row: CoupleRow) => {
    const status = states.get(row.line);
    if (key === "ALL") return true;
    if (key === "READY") return status === "VALID" || status === "UPDATE";
    return status === key;
  };
  const filters = (["ALL", "ERROR", "DECISION", "WARNING", "READY", "SKIPPED"] as const)
    .map((key) => ({ key, count: rows.filter((row) => matches(key, row)).length }))
    .filter((item) => item.count > 0);
  const activeFilter = filters.some((item) => item.key === filter) ? filter : "ALL";
  const visible = rows.filter((row) => matches(activeFilter, row));
  const allSkipped = totals.skipped === rows.length && !!onClose;
  const inProgress = checking || !!pending || (!preview && active.length > 0 && !problems);
  const skippedRowsList = rows.filter((row) => states.get(row.line) === "SKIPPED");
  const skippedPeopleCount = skippedRowsList.reduce(
    (sum, row) => sum + Math.max(1, row.people?.length ?? 1),
    0,
  );
  const skippedLabel =
    totals.skipped > 0
      ? skippedPeopleCount > totals.skipped
        ? `Bỏ qua ${totals.skipped} nhóm (${skippedPeopleCount} khách)`
        : `Bỏ qua ${skippedPeopleCount} khách`
      : "";
  const allowanceSuffix =
    unnamedAllowanceTotal > 0 ? ` (+${unnamedAllowanceTotal} hạn mức đi cùng)` : "";
  const reviewSummary = [
    summary?.created
      ? places > 0 && summary.created !== places
        ? `${places} khách mới (${summary.created} thiệp/nhóm)${allowanceSuffix}`
        : `${places} khách mới${allowanceSuffix}`
      : places > 0
        ? singleReceptionMode
          ? `Mời ${places} khách${allowanceSuffix}`
          : `Thêm ${places} khách${allowanceSuffix}`
        : "",
    summary?.updated ? `${summary.updated} cập nhật` : "",
    summary?.unchanged ? `${summary.unchanged} giữ nguyên` : "",
    skippedLabel,
  ]
    .filter(Boolean)
    .join(" · ");
  const breakdownItems = [
    totals.error ? `${totals.error} lỗi` : "",
    totals.decision ? `${totals.decision} nghi trùng` : "",
    rows.filter((row) => states.get(row.line) === "WARNING").length
      ? `${rows.filter((row) => states.get(row.line) === "WARNING").length} cần lưu ý`
      : "",
    skippedLabel,
  ].filter(Boolean);
  const problemRows = rows.filter((row) => {
    const st = states.get(row.line);
    return st === "ERROR" || st === "DECISION" || st === "SKIPPED";
  });
  function exportProblemRowsCsv() {
    const csvCell = (val: string) => {
      const safe = /^[=+\-@\t\r]/.test(val) && !/^\+?[0-9][0-9 ().-]*$/.test(val) ? `'${val}` : val;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const header = [
      "Dòng",
      "Họ và tên",
      "Danh xưng",
      "SĐT",
      "Email",
      "Mã nhóm nhận chung thiệp",
      "Phía khách mời",
      "Mối quan hệ",
      "Ghi chú",
      "Trạng thái",
      "Lý do",
    ];
    const lines = [header.map(csvCell).join(",")];
    for (const row of problemRows) {
      const st = states.get(row.line) ?? "PENDING";
      const chk = checks.get(row.line);
      const groupReasons = [
        ...(chk?.reasons.map((r) => reasonTitles[r] ?? importReasonLabels[r] ?? r) ?? []),
        ...(st === "SKIPPED" && !row.errors.length && !chk?.reasons.length
          ? ["Đã bỏ qua thủ công"]
          : []),
      ];
      const people =
        row.people && row.people.length > 0
          ? row.people
          : [{ line: row.line, values: row.values, namedOnly: row.namedOnly }];
      const errorLinesInGroup = people
        .filter((person) => {
          const prefix = `Dòng ${person.line}:`;
          return (
            row.errors.some((e) => e.startsWith(prefix)) ||
            (serverErrors[person.line]?.length ?? 0) > 0 ||
            (preview?.errors.some((i) => i.rowNumber === person.line) ?? false) ||
            (person.line === row.line && row.errors.some((e) => !/^Dòng \d+:/.test(e)))
          );
        })
        .map((p) => p.line);

      for (const person of people) {
        const prefix = `Dòng ${person.line}:`;
        const ownClientErrors = row.errors.filter((e) =>
          e.startsWith(prefix) ? true : person.line === row.line && !/^Dòng \d+:/.test(e),
        );
        const ownServerErrors = [
          ...(serverErrors[person.line] ?? []),
          ...(preview?.errors
            .filter((issue) => issue.rowNumber === person.line)
            .map((issue) => issue.message || issue.field) ?? []),
        ];
        const ownReasons = [...ownClientErrors, ...ownServerErrors, ...groupReasons];
        if (st === "ERROR" && ownReasons.length === 0 && errorLinesInGroup.length > 0) {
          ownReasons.push(`Cùng nhóm với dòng bị lỗi (${errorLinesInGroup.join(", ")})`);
        }
        lines.push(
          [
            String(person.line),
            person.values[0] ?? "",
            person.values[1] ?? "",
            person.values[5] ?? "",
            person.values[7] ?? "",
            row.groupCode != null ? String(row.groupCode) : "",
            person.values[3] ?? "",
            person.values[4] ?? "",
            person.values[6] ?? "",
            presentation[st].label,
            ownReasons.join(" | "),
          ]
            .map(csvCell)
            .join(","),
        );
      }
    }
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(filename || "khach-moi").replace(/\.[^.]+$/, "")}-dong-bo-qua.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  const checks = new Map(preview?.rows.map((row) => [row.rowNumber, row]));
  const updatingCheck = updating ? checks.get(updating.line) : undefined;

  return (
    <section
      aria-label="Kiểm tra file khách mời"
      style={{ fontFamily: '"Be Vietnam Pro", system-ui, sans-serif' }}
      className="mx-auto min-w-0 max-w-5xl space-y-5 pb-28 font-sans text-stone-900"
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-sans text-xl font-semibold tracking-tight text-stone-900 sm:text-2xl">
            Xem trước danh sách
            {singleReceptionMode && targetReceptionName && (
              <span className="hidden font-normal text-stone-500 sm:inline">
                {" "}
                · {targetReceptionName}
              </span>
            )}
          </h1>
          <p className="mt-2 flex min-w-0 flex-wrap items-center gap-2 text-sm text-stone-600">
            <FileSpreadsheet className="size-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="truncate" title={filename}>
              {filename || "khach-moi.xlsx"}
            </span>
            {reviewSummary && !inProgress && !problems && (
              <span className="inline-flex shrink-0 items-center rounded-full bg-[#f9e6eb] px-2.5 py-0.5 text-xs font-medium text-[#932442]">
                {reviewSummary}
              </span>
            )}
            {isMock && <span className="shrink-0">Dữ liệu mẫu</span>}
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={saving} onClick={onRestart}>
          <ArrowLeft className="size-4" />
          Đổi file
        </Button>
      </header>
      {overCapacity && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {receptionOverflows.length > 0 ? (
            receptionOverflows.map((ov) => (
              <p key={ov.id}>
                Vượt sức chứa tiệc <strong>{ov.name}</strong>: cần{" "}
                <strong>{ov.needed}</strong> chỗ, hiện còn <strong>{ov.remaining}</strong> chỗ (vượt{" "}
                <strong>{ov.excess}</strong> khách). Hãy bỏ qua ít nhất {ov.excess} khách hoặc tăng
                sức chứa tiệc.
              </p>
            ))
          ) : (
            <p>Vượt sức chứa của tiệc. Hãy giảm số khách hoặc bỏ qua một số nhóm.</p>
          )}
        </div>
      )}
      {overQuota && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <span>
            {quota == null
              ? `Số khách cần thêm (${places}) vượt hạn mức gói.`
              : `Gói hiện tại còn thêm được ${quota} khách (file đang chọn ${places} khách, vượt ${Math.max(1, places - quota)} khách).`}{" "}
            Hãy bỏ qua bớt khách hoặc nâng cấp gói.
          </span>
          {upgradeHref && (
            <a
              href={upgradeHref}
              className="inline-flex shrink-0 items-center rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
            >
              Nâng cấp gói
            </a>
          )}
        </div>
      )}
      {(exact > 0 || (nameOnly.length > 0 && onAcceptNameMatches)) && (
        <div className="flex flex-wrap gap-2">
          {exact > 0 && (
            <Button variant="outline" size="sm" disabled={checking || saving} onClick={onSkipExact}>
              Bỏ qua {exact} nhóm trùng hệt
            </Button>
          )}
          {nameOnly.length > 0 && onAcceptNameMatches && (
            <Button
              variant="outline"
              size="sm"
              disabled={checking || saving}
              onClick={() => onAcceptNameMatches(nameOnly)}
            >
              Xác nhận {nameOnly.length} nhóm trùng tên là khách khác
            </Button>
          )}
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-xs text-red-800"
        >
          {error}
        </p>
      )}

      {failedCheck && (
        <Button variant="outline" onClick={onRetry} className="rounded-xl">
          Thử kiểm tra lại
        </Button>
      )}

      {preview &&
        (() => {
          const previewMap = new Map(preview.rows.map((item) => [item.rowNumber, item]));
          const alreadyInvitedRows: CoupleRow[] = [];
          const crossReceptionRows: Array<{
            row: CoupleRow;
            targetGuestId: string;
            targetMemberId?: string;
          }> = [];

          for (const row of active) {
            const check = previewMap.get(row.line);

            if (
              !check ||
              states.get(row.line) !== "DECISION" ||
              (singleReceptionMode && check.reasons.includes("EXACT_DUPLICATE_IN_WEDDING"))
            )
              continue;
            const targetIds = (rowAllocations[row.line] ?? []).map((a) => a.receptionId);
            const ctx = importDuplicateContext(check, row, targetIds, singleReceptionMode);
            const singleCandidate =
              ctx.candidates.length === 1 ? ctx.candidates[0]?.match : undefined;
            const isConfident =
              check.status === "NEED_DECISION" &&
              !check.reasons.includes("CONFLICTING_IMPORT_CONTACTS") &&
              Boolean(singleCandidate?.guestId) &&
              !ctx.ambiguous &&
              (check.reasons.includes("EXACT_DUPLICATE_IN_WEDDING") ||
                check.reasons.includes("SAME_NAME_AND_CONTACT_CHANGED") ||
                (ctx.isCrossReceptionInvite && ctx.contactConflict));

            if (isConfident && singleCandidate?.guestId) {
              if (ctx.isCrossReceptionInvite) {
                crossReceptionRows.push({
                  row,
                  targetGuestId: singleCandidate.guestId,
                  targetMemberId: singleCandidate.matchedMemberId ?? undefined,
                });
              } else {
                alreadyInvitedRows.push(row);
              }
            }
          }

          if (!alreadyInvitedRows.length && !crossReceptionRows.length) return null;

          const pendingAlreadyInvited = alreadyInvitedRows.filter(
            (row) => actions[row.line] !== "SKIP" && actions[row.line] !== "ALLOCATE_EXISTING",
          );
          const pendingCrossReception = crossReceptionRows.filter(
            (item) =>
              actions[item.row.line] !== "ALLOCATE_EXISTING" && actions[item.row.line] !== "SKIP",
          );
          const canBatchAllocate =
            pendingCrossReception.length > 0 &&
            (!receptions.length ||
              pendingCrossReception.every(
                (item) => (rowAllocations[item.row.line] ?? []).length > 0,
              ));

          const formatNames = (items: CoupleRow[]) => {
            const names = items.map((r) => r.values[0]?.trim() || `Dòng ${r.line}`);
            if (names.length <= 3) return names.join(", ");
            return `${names.slice(0, 3).join(", ")} và ${names.length - 3} nhóm khác`;
          };

          async function confirmAllCrossReception() {
            if (!pendingCrossReception.length) return;
            const decisions: PlanningImportDecision[] = pendingCrossReception.map((item) => ({
              rowNumber: item.row.line,
              action: "ALLOCATE_EXISTING",
              targetGuestId: item.targetGuestId,
              targetMemberId: item.targetMemberId,
              addMissingMembers: false,
            }));
            setResolvingDecision(true);
            setAllocationError(null);
            try {
              const errs = onUpdateBatch
                ? await onUpdateBatch(decisions)
                : (await Promise.all(decisions.map((d) => onUpdate(d)))).flat();
              const firstPending = pendingCrossReception[0];
              const firstErr = errs[0];
              if (firstPending && firstErr) {
                setAllocationError({
                  row: firstPending.row.line,
                  message: firstErr,
                });
              }
            } finally {
              setResolvingDecision(false);
            }
          }

          return (
            <section
              aria-label="Kết quả kiểm tra danh sách"
              className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] sm:p-5"
            >
              <h2 className="text-sm font-semibold text-stone-900">Kết quả kiểm tra danh sách</h2>
              <div className="space-y-2">
                {alreadyInvitedRows.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/50 px-4 py-3">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2
                        className="mt-0.5 size-4 shrink-0 text-stone-500"
                        aria-hidden="true"
                      />
                      <div className="text-xs">
                        <p className="font-semibold text-stone-900">
                          {alreadyInvitedRows.length} nhóm trùng với dữ liệu hiện có (đã được mời)
                        </p>
                        <p className="mt-0.5 text-stone-600">
                          {formatNames(alreadyInvitedRows)} —{" "}
                          {pendingAlreadyInvited.length === 0
                            ? "Đã xử lý"
                            : "Khách đã có lời mời ở tiệc đang chọn"}
                        </p>
                      </div>
                    </div>
                    {pendingAlreadyInvited.length > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={resolvingDecision || checking || saving}
                        onClick={() => pendingAlreadyInvited.forEach((row) => onSkip(row))}
                      >
                        {pendingAlreadyInvited.length === 1
                          ? "Bỏ qua"
                          : `Bỏ qua tất cả (${pendingAlreadyInvited.length})`}
                      </Button>
                    )}
                  </div>
                )}

                {crossReceptionRows.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/50 px-4 py-3">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2
                        className="mt-0.5 size-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <div className="text-xs">
                        <p className="font-semibold text-stone-900">
                          {crossReceptionRows.length} nhóm đã có ở tiệc khác (chưa mời tiệc này)
                        </p>
                        <p className="mt-0.5 text-stone-600">
                          {formatNames(crossReceptionRows.map((x) => x.row))} —{" "}
                          {pendingCrossReception.length === 0
                            ? "Đã xử lý"
                            : "Có thể dùng nhóm hiện có để mời thêm"}
                        </p>
                      </div>
                    </div>
                    {pendingCrossReception.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={resolvingDecision || checking || saving}
                          onClick={() => pendingCrossReception.forEach((item) => onSkip(item.row))}
                        >
                          Bỏ qua
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!canBatchAllocate || resolvingDecision || checking || saving}
                          onClick={() => void confirmAllCrossReception()}
                        >
                          {pendingCrossReception.length === 1
                            ? "Dùng nhóm hiện có để mời thêm"
                            : `Dùng cả ${pendingCrossReception.length} nhóm hiện có để mời thêm`}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          );
        })()}

      {filters.length > 2 && !pending && (
        <div className="space-y-2">
          <div role="group" aria-label="Lọc danh sách khách" className="flex flex-wrap gap-2">
            {filters.map(({ key, count }) => (
              <button
                type="button"
                key={key}
                aria-pressed={activeFilter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  "rounded-full border px-3.5 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-rose-700",
                  activeFilter === key
                    ? "border-[#a62b4c] bg-rose-50 text-[#932442]"
                    : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50",
                )}
              >
                {filterLabels[key]} ({count})
              </button>
            ))}
          </div>
          <p className="text-xs text-stone-600">
            {breakdownItems.length > 0
              ? breakdownItems.join(" · ")
              : "Tất cả các dòng đều hợp lệ — sẵn sàng nhập."}
          </p>
        </div>
      )}
      <div className="space-y-3">
        {visible.map((row) => {
          const status = states.get(row.line) ?? "PENDING";
          const reusePlan =
            actions[row.line] === "ALLOCATE_EXISTING"
              ? preview?.updates?.find((plan) => plan.rowNumber === row.line)
              : undefined;
          const chipLabel = reusePlan
            ? reusePlan.noChange
              ? "Đã mời · Giữ nguyên"
              : "Dùng nhóm đã có"
            : importRowChip[status];
          const style = presentation[status];
          const checked = checks.get(row.line);
          const skipped = status === "SKIPPED";
          const duplicate = checked?.status === "NEED_DECISION";
          const skippedInFile =
            singleReceptionMode &&
            skipped &&
            duplicate &&
            !!checked.matches.length &&
            checked.matches.every((m) => !m.guestId && m.sourceRowNumber != null);
          const targetIds = (rowAllocations[row.line] ?? []).map((a) => a.receptionId);
          const context = checked
            ? importDuplicateContext(checked, row, targetIds, singleReceptionMode)
            : null;

          const errors = [
            ...row.errors,
            ...(serverErrors[row.line] ?? []),
            ...(preview?.errors
              .filter((issue) => issue.rowNumber === row.line)
              .map(
                (issue) =>
                  issue.message ||
                  `Kiểm tra lại ${fields[issue.field] ?? issue.field} của dòng này.`,
              ) ?? []),
          ];

          const warningMessages = checked?.reasons.length
            ? [
                ...checked.reasons.map((reason) => {
                  const base = reasonTitles[reason] ?? importReasonLabels[reason] ?? "Cần lưu ý";
                  if (
                    (reason === "SHARED_PHONE" || reason === "SHARED_EMAIL") &&
                    checked.matches.length > 0
                  ) {
                    const ownerNames = [
                      ...new Set(
                        checked.matches
                          .map((m) =>
                            m.recipientName
                              ? m.sourceRowNumber != null
                                ? `${m.recipientName} (dòng ${m.sourceRowNumber})`
                                : m.recipientName
                              : null,
                          )
                          .filter(Boolean),
                      ),
                    ];
                    if (ownerNames.length > 0) return `${base}: ${ownerNames.join(", ")}`;
                  }
                  return base;
                }),
                ...row.warnings,
              ]
            : row.warnings;

          const isGroupInvalid = row.values[4] && !findGroup(row.values[4], defaultGroups);
          const hasCountIssue =
            !!row.values[2] &&
            (!Number.isInteger(Number(row.values[2])) ||
              Number(row.values[2]) < 1 ||
              Number(row.values[2]) > 12);
          const rowAllocs = rowAllocations[row.line] ?? [];
          const members = row.people ?? [];
          const displayName = row.values[0]
            ? row.values[1]
              ? `${row.values[1]} ${row.values[0]}`
              : row.values[0]
            : "Chưa có tên người nhận";
          const sideLabel =
            row.values[3] === "Nhà trai"
              ? "Khách nhà trai"
              : row.values[3] === "Nhà gái"
                ? "Khách nhà gái"
                : row.values[3] === "Chung"
                  ? "Khách chung"
                  : "";
          const groupLabel = row.values[4];
          const recipientLine = row.line;
          const displayCount =
            row.values[2] || rowAllocs[0]?.expectedPeople || Math.max(1, members.length);
          const rowDetails = [sideLabel, groupLabel].filter(Boolean).join(" · ");

          const isGroupCard = Boolean(row.namedOnly && row.people && row.people.length > 0);
          return (
            <article
              key={row.line}
              aria-label={`Dòng ${recipientLine}: ${chipLabel}`}
              className={cn(
                "overflow-hidden rounded-2xl bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] ring-1 ring-black/[0.04]",
                status === "ERROR" && "bg-red-50/30 ring-red-200/80",
                skipped && "bg-stone-50/90 text-stone-500",
              )}
            >
              <div className="min-w-0">
                <div
                  className={cn(
                    "flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-5",
                    isGroupCard &&
                      "border-b border-stone-100/80 bg-[#fdf4f6]/80 py-3 sm:items-center",
                    isGroupCard && skipped && "bg-stone-100/80",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      {isGroupCard ? (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "h-4 w-[3px] shrink-0 rounded-full bg-[#a62b4c]",
                            skipped && "bg-stone-300",
                          )}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "mr-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-[#faeef1] text-[#b85a73]",
                            skipped && "bg-stone-200 text-stone-400",
                          )}
                        >
                          <User className="size-4" strokeWidth={1.75} />
                        </span>
                      )}
                      <h2 className="min-w-0 break-words text-base font-semibold [overflow-wrap:anywhere]">
                        {row.namedOnly && row.people
                          ? row.partyName?.trim() ||
                            (row.people.length === 2
                              ? `${row.people[0]?.values[0] ?? ""} & ${row.people[1]?.values[0] ?? ""}`
                              : row.people.length > 2
                                ? `${row.people[0]?.values[0] ?? ""}, ${row.people[1]?.values[0] ?? ""} +${row.people.length - 2}`
                                : displayName)
                          : displayName}
                      </h2>
                      {row.namedOnly && row.people && row.groupCode != null && (
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                          Mã nhóm #{row.groupCode}
                        </span>
                      )}
                      {!skipped &&
                        !hasCountIssue &&
                        (singleReceptionMode || !receptions.length) && (
                          <span className="rounded-full bg-[#f9e6eb] px-2.5 py-0.5 text-xs font-medium tabular-nums text-[#932442]">
                            {displayCount} khách
                          </span>
                        )}
                      {status !== "VALID" && status !== "PENDING" && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
                            style.badge,
                          )}
                        >
                          <span
                            className={cn("size-1.5 rounded-full", style.dot)}
                            aria-hidden="true"
                          />
                          {status === "WARNING" ? "Cần lưu ý" : chipLabel}
                        </span>
                      )}
                      {(status === "ERROR" || duplicate || status === "WARNING") && (
                        <span className="text-xs text-stone-500">Dòng {recipientLine}</span>
                      )}
                    </div>
                    {!row.people && (rowDetails || row.values[5] || row.values[7]) && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-11 text-sm text-stone-600">
                        {rowDetails && (
                          <span
                            className={cn(
                              "break-words",
                              isGroupInvalid && "font-medium text-red-700",
                            )}
                          >
                            {rowDetails}
                          </span>
                        )}
                        {(!row.namedOnly || !row.people) && row.values[5] && (
                          <span>{row.values[5]}</span>
                        )}
                        {(!row.namedOnly || !row.people) && row.values[7] && (
                          <span className="break-all">{row.values[7]}</span>
                        )}
                      </div>
                    )}
                    {!row.people && row.values[6] && (
                      <p className="mt-1 break-words pl-11 text-xs text-stone-500">
                        Ghi chú: {row.values[6]}
                      </p>
                    )}
                    {/* Flat Mời dự row (no outer box-in-box) */}
                    {!singleReceptionMode &&
                      receptions.length > 0 &&
                      !skipped &&
                      actions[row.line] !== "UPDATE" &&
                      onChangeRowAllocation &&
                      (() => {
                        const isEditingRecs = editingReceptionsForRow === row.line;
                        return (
                          <div className="mt-2.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-medium text-stone-500">Mời dự:</span>
                              {rowAllocs.length > 0 ? (
                                receptions
                                  .map((rec) => {
                                    const alloc = rowAllocs.find((a) => a.receptionId === rec.id);
                                    if (!alloc) return null;
                                    const label = rec.name;
                                    return (
                                      <span
                                        key={rec.id}
                                        className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700"
                                      >
                                        {label} · {alloc.expectedPeople} khách
                                        {alloc.memberRowNumbers
                                          ? ` · ${alloc.memberRowNumbers.length} có tên`
                                          : ""}
                                      </span>
                                    );
                                  })
                                  .filter(Boolean)
                              ) : (
                                <span className="text-stone-400">Chưa mời tiệc nào</span>
                              )}
                            </div>

                            {isEditingRecs && (
                              <div className="mt-2">
                                <ReceptionAllocationEditor
                                  receptions={receptions}
                                  allocations={rowAllocs}
                                  defaultExpected={row.expected ?? 1}
                                  line={row.line}
                                  onChange={(receptionId, expectedPeople) =>
                                    onChangeRowAllocation(row.line, receptionId, expectedPeople)
                                  }
                                  onClose={() => setEditingReceptionsForRow(null)}
                                />
                                {row.people &&
                                  onChangeMembers &&
                                  rowAllocs.map((allocation) => {
                                    const reception = receptions.find(
                                      (item) => item.id === allocation.receptionId,
                                    );
                                    const selected = allocation.memberRowNumbers ?? [];
                                    if (!reception) return null;
                                    const overLimit = selected.length > allocation.expectedPeople;
                                    const excess = selected.length - allocation.expectedPeople;
                                    return (
                                      <fieldset
                                        key={allocation.receptionId}
                                        className="mt-2.5 max-w-md space-y-3 rounded-xl border border-stone-200 bg-white p-3.5 text-xs shadow-sm"
                                      >
                                        <div className="flex items-start justify-between gap-3">
                                          <div>
                                            <p className="font-semibold text-stone-900">
                                              Nhóm {row.values[0] || "khách"}
                                            </p>
                                            <p className="mt-0.5 text-[11px] text-stone-500">
                                              {members.length} thành viên có tên
                                            </p>
                                          </div>
                                          <div className="text-right">
                                            <span className="block text-[11px] text-stone-500">
                                              Tổng số người được mời
                                            </span>
                                            <div className="mt-1 inline-flex items-center gap-2">
                                              <button
                                                type="button"
                                                aria-label={`Giảm số khách ${reception.name}`}
                                                disabled={allocation.expectedPeople <= 1}
                                                onClick={() =>
                                                  onChangeRowAllocation(
                                                    row.line,
                                                    allocation.receptionId,
                                                    Math.max(1, allocation.expectedPeople - 1),
                                                  )
                                                }
                                                className="flex size-6 items-center justify-center rounded-full border border-stone-300 text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                                              >
                                                −
                                              </button>
                                              <strong className="w-5 text-center text-sm font-semibold tabular-nums text-stone-900">
                                                {allocation.expectedPeople}
                                              </strong>
                                              <button
                                                type="button"
                                                aria-label={`Tăng số khách ${reception.name}`}
                                                disabled={allocation.expectedPeople >= 12}
                                                onClick={() =>
                                                  onChangeRowAllocation(
                                                    row.line,
                                                    allocation.receptionId,
                                                    Math.min(12, allocation.expectedPeople + 1),
                                                  )
                                                }
                                                className="flex size-6 items-center justify-center rounded-full border border-stone-300 text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                                              >
                                                +
                                              </button>
                                            </div>
                                          </div>
                                        </div>

                                        <div className="overflow-hidden rounded-xl border border-stone-200">
                                          <div className="flex items-center justify-between bg-rose-50/70 px-3 py-2 font-medium text-stone-800">
                                            <span>Thành viên</span>
                                            <span>{reception.name}</span>
                                          </div>
                                          <div className="divide-y divide-stone-100">
                                            {members.map((person) => {
                                              const isChecked = selected.includes(person.line);
                                              return (
                                                <label
                                                  key={person.line}
                                                  className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 hover:bg-stone-50/70"
                                                >
                                                  <div>
                                                    <span className="block font-medium text-stone-900">
                                                      {person.values[0] || `Dòng ${person.line}`}
                                                    </span>
                                                  </div>
                                                  <input
                                                    type="checkbox"
                                                    className="sr-only"
                                                    checked={isChecked}
                                                    onChange={(event) =>
                                                      onChangeMembers(
                                                        row.line,
                                                        allocation.receptionId,
                                                        event.target.checked
                                                          ? [...selected, person.line]
                                                          : selected.filter(
                                                              (line) => line !== person.line,
                                                            ),
                                                      )
                                                    }
                                                  />
                                                  <span
                                                    aria-hidden="true"
                                                    className={cn(
                                                      "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                                                      isChecked
                                                        ? "border-stone-900 bg-stone-900 text-white"
                                                        : "border-stone-300 bg-white",
                                                    )}
                                                  >
                                                    {isChecked && (
                                                      <Check className="size-3 stroke-[3]" />
                                                    )}
                                                  </span>
                                                </label>
                                              );
                                            })}
                                          </div>
                                        </div>

                                        <div className="flex items-center justify-between text-xs">
                                          <span className="text-stone-600">
                                            Thành viên được phân bổ
                                          </span>
                                          <strong
                                            className={cn(
                                              "tabular-nums",
                                              overLimit ? "text-red-600" : "text-stone-900",
                                            )}
                                          >
                                            {selected.length}/{allocation.expectedPeople} khách
                                          </strong>
                                        </div>

                                        {overLimit && (
                                          <p
                                            role="alert"
                                            className="flex items-center gap-1.5 text-xs font-medium text-red-600"
                                          >
                                            <AlertCircle
                                              className="size-3.5 shrink-0"
                                              aria-hidden="true"
                                            />
                                            <span>
                                              Vượt {excess} người. Tăng tổng số người được mời hoặc
                                              bỏ chọn thành viên.
                                            </span>
                                          </p>
                                        )}

                                        <Button
                                          type="button"
                                          size="sm"
                                          disabled={overLimit}
                                          onClick={() => setEditingReceptionsForRow(null)}
                                          className="w-full"
                                        >
                                          Xác nhận phân bổ
                                        </Button>
                                      </fieldset>
                                    );
                                  })}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                  </div>

                  {/* Action buttons: same height (h-8), same font size (text-xs), Bỏ qua = ghost */}
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {singleReceptionMode && duplicate && !skipped && status !== "ERROR" && (
                      <Button
                        size="sm"
                        variant={actions[row.line] === "CREATE_SEPARATE" ? "default" : "outline"}
                        disabled={resolvingDecision || checking || saving}
                        onClick={() =>
                          void resolveDecision({
                            rowNumber: row.line,
                            action: "CREATE_SEPARATE",
                            allowSharedContact: true,
                          })
                        }
                        className="h-8 rounded-lg px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-[#a62b4c]"
                      >
                        Vẫn tạo riêng<span className="sr-only"> dòng {row.line}</span>
                      </Button>
                    )}
                    {!skipped &&
                      (duplicate && status !== "ERROR" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          aria-expanded={resolving === row.line}
                          onClick={() => setResolving(resolving === row.line ? null : row.line)}
                          className="h-8 rounded-lg px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-[#a62b4c]"
                        >
                          {!singleReceptionMode && context?.isCrossReceptionInvite
                            ? "Mời thêm tiệc này"
                            : "Xử lý trùng"}
                          <span className="sr-only"> dòng {row.line}</span>
                        </Button>
                      ) : row.people ? null : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditing(row)}
                          className="h-8 rounded-lg px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-[#a62b4c]"
                        >
                          Sửa dữ liệu
                          <span className="sr-only"> dòng {row.line}</span>
                        </Button>
                      ))}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={resolvingDecision || saving}
                      onClick={() => {
                        if (!skipped) onSkip(row);
                        else if (skippedInFile) {
                          void resolveDecision({
                            rowNumber: row.line,
                            action: "CREATE_SEPARATE",
                            allowSharedContact: true,
                          });
                        } else onRestore(row);
                      }}
                      className="h-8 rounded-lg px-3 text-xs font-medium text-stone-600 hover:bg-white/80 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-[#a62b4c]"
                    >
                      {!skipped && isGroupCard && (
                        <Ban className="mr-1 size-3.5 text-stone-500" aria-hidden="true" />
                      )}
                      {skipped
                        ? skippedInFile
                          ? "Vẫn tạo riêng"
                          : "Khôi phục"
                        : isGroupCard
                          ? "Bỏ qua nhóm"
                          : "Bỏ qua"}
                      <span className="sr-only"> dòng {row.line}</span>
                    </Button>
                  </div>
                </div>

                {row.namedOnly && row.people && (
                  <div className="divide-y divide-stone-100 text-sm">
                    {row.people.map((p) => (
                      <div
                        key={p.line}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex size-8 shrink-0 items-center justify-center rounded-full bg-[#faeef1] text-[#b85a73]",
                              skipped && "bg-stone-200 text-stone-400",
                            )}
                          >
                            <User className="size-4" strokeWidth={1.75} />
                          </span>
                          <div className="min-w-0">
                            <strong className="block font-medium text-stone-900">
                              {[p.values[1], p.values[0]].filter(Boolean).join(" ") ||
                                "Chưa nhập tên"}
                            </strong>
                            <div className="break-all text-xs text-stone-500">
                              {[p.values[3], p.values[4], p.values[5], p.values[7]]
                                .filter(Boolean)
                                .join(" · ")}
                              {p.values[6] && (
                                <div className="mt-0.5 break-words text-stone-400">
                                  Ghi chú: {p.values[6]}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            className="rounded px-1.5 py-1 text-xs font-medium text-[#932442] hover:bg-rose-50 disabled:opacity-40"
                            disabled={saving || skipped}
                            onClick={() => setEditingMember({ line: row.line, person: p })}
                          >
                            Sửa<span className="sr-only"> {p.values[0]}</span>
                          </button>
                          {members.length > 1 && (
                            <>
                              <span aria-hidden="true" className="h-3 w-px bg-stone-200" />
                              <button
                                type="button"
                                className="rounded px-1.5 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-40"
                                disabled={saving || skipped}
                                onClick={() => {
                                  const remaining = members
                                    .filter((m) => m !== p)
                                    .map((m) => ({ ...m, values: [...m.values] }));
                                  onEditGroup?.(row.line, remaining);
                                }}
                              >
                                Bỏ qua<span className="sr-only"> {p.values[0]}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {actions[row.line] === "UPDATE" &&
                  checked &&
                  (() => {
                    const decision = updates[row.line];
                    const target = checked?.matches.find(
                      (x) => x.guestId === decision?.targetGuestId,
                    );
                    const plan = preview?.updates?.find((x) => x.rowNumber === row.line);
                    return (
                      <div className="mt-3 space-y-2 rounded-xl bg-sky-50 p-3 text-sm">
                        <p className="font-semibold">
                          Sẽ cập nhật: {target?.recipientName} ·{" "}
                          {updateValue("side", target?.guest?.side)} ·{" "}
                          {updateValue("group", target?.guest?.group)} ·{" "}
                          {target?.guest?.phone || target?.guest?.email || "Không có contact"}
                        </p>
                        <p className="text-xs text-sky-800">
                          Chưa lưu — sẽ áp dụng khi xác nhận import.
                        </p>
                        <p>
                          Thông tin được cập nhật:{" "}
                          {decision?.selectedFields
                            ?.map((field) => updateFields.find((x) => x[0] === field)?.[1] ?? field)
                            .join(", ")}
                        </p>
                        {updateFields
                          .filter(([field]) => plan?.fields.includes(field))
                          .map(([field, label]) => (
                            <p key={field}>
                              {label}: <s>{updateValue(field, target?.guest?.[field])}</s> →{" "}
                              <strong>
                                {updateValue(
                                  field,
                                  decision?.updateValues?.[field] ??
                                    target?.differences.find((diff) => diff.field === field)
                                      ?.incoming,
                                )}
                              </strong>
                            </p>
                          ))}
                        {plan?.noChange && <p>Không có thay đổi thông tin khách.</p>}
                        {plan?.warnings.map((warning) => (
                          <p className="text-amber-900" key={warning.code}>
                            {warning.message} Việc cần xử lý sẽ được lưu sau import.
                          </p>
                        ))}
                      </div>
                    );
                  })()}
                {!skipped &&
                  actions[row.line] === "ALLOCATE_EXISTING" &&
                  (() => {
                    const decision = updates[row.line];
                    const plan = preview?.updates?.find((item) => item.rowNumber === row.line);
                    const matched = checked?.matches.find(
                      (item) =>
                        item.guestId === decision?.targetGuestId &&
                        (item.matchedMemberId ?? undefined) === decision?.targetMemberId,
                    );
                    if (!plan) return null;
                    return (
                      <div className="mt-3 space-y-1 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
                        <p className="font-semibold">
                          Dùng nhóm đã có{" "}
                          {matched?.recipientName ? `· ${matched.recipientName}` : ""}
                        </p>
                        {receptions
                          .filter((reception) => (plan.receptionDeltas?.[reception.id] ?? 0) > 0)
                          .map((reception) => (
                            <p key={reception.id}>
                              {reception.name} · Thêm {plan.receptionDeltas?.[reception.id]} khách
                            </p>
                          ))}
                        {plan.warnings.map((warning, index) => (
                          <p key={`${warning.code}-${index}`}>{warning.message}</p>
                        ))}
                        {decision?.targetMemberId && (
                          <p>Giữ thông tin chung và thêm khách vào lời mời.</p>
                        )}
                      </div>
                    );
                  })()}
                {/* Callout Boxes (chỉ hiện khi có cảnh báo hoặc lỗi) */}
                {!skipped && status === "ERROR" && (
                  <div className="mt-2 space-y-1 text-sm text-red-800">
                    {errors.map((message) => (
                      <div key={message} className="break-words">
                        {message}
                      </div>
                    ))}
                    {row.sourcePerson &&
                      row.sourceErrors?.some(
                        (message) =>
                          message.includes("Mã nhóm nhận chung thiệp") ||
                          message.includes("Người nhận thiệp"),
                      ) && (
                        <form
                          className="flex flex-wrap items-end gap-2"
                          onSubmit={(event) => {
                            event.preventDefault();
                            const value = String(
                              new FormData(event.currentTarget).get("groupCode") ?? "",
                            ).trim();
                            if (
                              !value ||
                              (/^\d+$/.test(value) &&
                                Number.isSafeInteger(Number(value)) &&
                                Number(value) > 0)
                            )
                              onRepairGroupCode?.(row.line, value ? Number(value) : undefined);
                          }}
                        >
                          <label className="grid gap-1">
                            Mã nhóm nhận chung thiệp mới (trống nếu mời riêng)
                            <input
                              name="groupCode"
                              type="number"
                              min={1}
                              max={Number.MAX_SAFE_INTEGER}
                              step={1}
                              className="rounded-md border bg-white p-2"
                            />
                          </label>
                          <Button type="submit" size="sm" variant="outline">
                            Áp dụng mã nhóm
                          </Button>
                        </form>
                      )}
                  </div>
                )}

                {!skipped &&
                  duplicate &&
                  status !== "ERROR" &&
                  checked &&
                  (resolving === row.line ? (
                    <PlanningImportDuplicate
                      key={`${row.line}-${actions[row.line] ?? ""}-${JSON.stringify(updates[row.line] ?? null)}`}
                      row={row}
                      check={checked}
                      currentAction={skipped ? "SKIP" : actions[row.line]}
                      currentDecision={updates[row.line]}
                      onUpdate={() => setUpdating(row)}
                      receptions={receptions}
                      allocations={rowAllocs}
                      onChangeRowAllocation={onChangeRowAllocation}
                      onChangeMembers={onChangeMembers}
                      onEdit={onEdit}
                      onEditGroup={onEditGroup}
                      hasReceptions={!receptions.length || rowAllocs.length > 0}
                      allocationError={
                        allocationError?.row === row.line ? allocationError.message : undefined
                      }
                      busy={resolvingDecision}
                      singleReceptionMode={singleReceptionMode}
                      onAllocate={
                        singleReceptionMode
                          ? undefined
                          : (
                              targetId,
                              addMissingMembers,
                              targetMemberId,
                              addMissingMemberRowNumbers,
                              includeExistingMemberIds,
                              selectedFields,
                              updateValues,
                              memberUpdates,
                              memberAllocation,
                            ) =>
                              void resolveDecision(
                                {
                                  rowNumber: row.line,
                                  action: "ALLOCATE_EXISTING",
                                  targetGuestId: targetId,
                                  addMissingMembers,
                                  addMissingMemberRowNumbers,
                                  includeExistingMemberIds,
                                  selectedFields,
                                  updateValues,
                                  memberUpdates,
                                  targetMemberId,
                                },
                                memberAllocation,
                              )
                      }
                      onCreate={() =>
                        void resolveDecision({
                          rowNumber: row.line,
                          action: "CREATE_SEPARATE",
                          allowSharedContact: true,
                        })
                      }
                      onSkip={() => {
                        onSkip(row);
                        setResolving(null);
                      }}
                    />
                  ) : (
                    status === "DECISION" && (
                      <div className="mt-3.5 space-y-1 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                        {context?.candidates.map(({ match, message }) => (
                          <p key={match.guestId ?? match.sourceRowNumber}>{message}</p>
                        ))}
                        {!context?.candidates.length && (
                          <p>Hãy kiểm tra lại tên và thông tin liên hệ.</p>
                        )}
                        {context?.ambiguous && (
                          <p className="font-semibold">
                            Thông tin trùng với nhiều khách. Hãy kiểm tra từng người trước khi chọn.
                          </p>
                        )}
                      </div>
                    )
                  ))}

                {skippedInFile && checked?.matches[0]?.sourceRowNumber != null && (
                  <p className="mt-2 text-sm text-stone-600">
                    Thông tin trùng với dòng {checked.matches[0].sourceRowNumber} trong file.
                  </p>
                )}
                {!skipped && status === "WARNING" && warningMessages.length > 0 && (
                  <div className="mt-2 space-y-1 text-sm text-amber-800">
                    {[...new Set(warningMessages)].map((message) => (
                      <div key={message} className="break-words">
                        {message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <footer className="sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 shadow-md sm:px-5">
        <div role="status" className="min-w-0 text-sm font-medium text-stone-800">
          {failedCheck ? (
            "Chưa kiểm tra được danh sách"
          ) : problems ? (
            `Còn ${problems} ${hasGroupProblems ? "nhóm" : "mục"} cần xử lý`
          ) : allSkipped ? (
            "Đã bỏ qua tất cả các dòng"
          ) : inProgress ? (
            <span className="inline-flex items-center gap-2">
              <LoaderCircle className="size-4 animate-spin" />
              Đang kiểm tra danh sách…
            </span>
          ) : (
            reviewSummary
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {problemRows.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={exportProblemRowsCsv}
            >
              Tải CSV bỏ qua/lỗi ({problemRows.length})
            </Button>
          )}
          <Button
            disabled={allSkipped ? saving : disabled}
            onClick={() => (allSkipped ? onClose?.() : setConfirming(true))}
            className="rounded-xl bg-[#a62b4c] px-5 text-white hover:bg-[#8f2441]"
          >
            {saving ? "Đang lưu…" : allSkipped ? "Về danh sách khách" : "Tiếp tục"}
          </Button>
        </div>
      </footer>
      {confirming && (
        <Modal
          open
          size="small"
          className="max-w-md font-sans"
          title="Xác nhận nhập khách"
          onClose={() => setConfirming(false)}
        >
          <div className="space-y-5 font-sans text-sm">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#faeef1] text-[#8f2441]"
              >
                <Users className="size-5" strokeWidth={1.75} />
              </span>
              <div className="min-w-0 space-y-1">
                <p className="text-base font-semibold text-stone-900">{reviewSummary}</p>
                <p className="text-sm text-stone-500">
                  Bạn có muốn thêm những khách này vào danh sách?
                </p>
                {!singleReceptionMode && (
                  <p className="pt-1 text-xs text-stone-500">
                    Chỉ cập nhật các trường đã chọn. Tổng số người mới thay thế số cũ, không cộng
                    thêm vào lời mời cũ.
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-stone-100 pt-4">
              {problemRows.length > 0 && (
                <Button
                  variant="outline"
                  className="mr-auto rounded-full px-4"
                  onClick={exportProblemRowsCsv}
                >
                  Tải CSV bỏ qua ({problemRows.length})
                </Button>
              )}
              <Button
                variant="outline"
                className="rounded-full border-stone-200 px-6 text-stone-700 hover:bg-stone-50"
                onClick={() => setConfirming(false)}
              >
                Hủy
              </Button>
              <Button
                disabled={disabled}
                className="rounded-full bg-[#7f223d] px-6 text-white hover:bg-[#6b1c33]"
                onClick={() => {
                  setConfirming(false);
                  onSubmit();
                }}
              >
                Xác nhận nhập khách
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {updating && updatingCheck && (
        <PlanningImportUpdateEditor
          key={updating.line}
          row={updating}
          check={updatingCheck}
          current={updates[updating.line]}
          onApply={onUpdate}
          onClose={() => {
            setUpdating(null);
            setResolving(null);
          }}
        />
      )}
      {editingMember && (
        <ImportRowEditor
          key={`${editingMember.line}-${editingMember.person.line}`}
          row={{
            namedOnly: true,
            line: editingMember.person.line,
            values: editingMember.person.values,
            expected: null,
            defaulted: true,
            errors: [],
            warnings: [],
          }}
          initialErrors={[
            ...(serverErrors[editingMember.person.line] ?? []),
            ...(preview?.errors
              .filter((issue) => issue.rowNumber === editingMember.person.line)
              .map((issue) => issue.message || issue.field) ?? []),
          ]}
          onClose={() => setEditingMember(null)}
          onSave={(values) => {
            const group = rows.find((row) => row.line === editingMember.line);
            if (group?.people)
              onEditGroup?.(
                group.line,
                group.people.map((person) =>
                  person.line === editingMember.person.line ? { ...person, values } : person,
                ),
              );
          }}
        />
      )}
      {editing && (
        <ImportRowEditor
          key={editing.line}
          row={editing}
          initialErrors={[
            ...editing.errors,
            ...(serverErrors[editing.line] ?? []),
            ...(preview?.errors
              .filter((issue) => issue.rowNumber === editing.line)
              .map((issue) => issue.message || issue.field) ?? []),
          ]}
          onClose={() => setEditing(null)}
          onSave={(values) => onEdit(editing.line, values)}
          receptions={singleReceptionMode ? [] : receptions}
          allocations={rowAllocations[editing.line] ?? []}
          onChangeAllocation={
            !singleReceptionMode && onChangeRowAllocation
              ? (receptionId, expectedPeople) =>
                  onChangeRowAllocation(editing.line, receptionId, expectedPeople)
              : undefined
          }
        />
      )}
    </section>
  );
}
