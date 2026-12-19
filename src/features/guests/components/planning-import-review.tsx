"use client";

import { useState } from "react";
import { PlanningImportUpdateEditor, updateFields, updateValue } from "./planning-import-update";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  FileSpreadsheet,
  LoaderCircle,
  UserPlus,
} from "lucide-react";
import type {
  PlanningImportDecision,
  PlanningImportPreview,
  PlanningImportReceptionAllocation,
} from "../api/planning.api";
import { type Reception } from "@/shared/api/receptions";
import {
  coupleHeaders,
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
  matchesImportFilter,
  type ImportReviewFilter,
  type ImportActions,
  type ImportRowStatus,
} from "../utils/planning-import-review";
import { PlanningImportDuplicate } from "./planning-import-duplicate";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { cn } from "@/shared/lib/utils";
import { useTranslation } from "react-i18next";

const fields: Record<string, string> = {
  recipientName: "Tên",
  receptions: "Phân bổ tiệc",
  honorific: "Danh xưng",
  expectedPeople: "Số suất",
  side: "Phía",
  group: "Nhóm",
  phone: "SĐT",
  email: "Email",
  note: "Ghi chú",
};

const presentation: Record<
  ImportRowStatus,
  { label: string; tile: string; card: string; badge: string; dot: string }
> = {
  VALID: {
    label: "Hợp lệ",
    tile: "border-[#d3eed6] bg-[#edf7ee] text-[#1b873f]",
    card: "border-stone-200",
    badge: "bg-[#edf7ee] text-[#1b873f]",
    dot: "bg-[#1b873f]",
  },
  WARNING: {
    label: "Cần lưu ý",
    tile: "border-[#fde8bb] bg-[#fef9ec] text-[#b45309]",
    card: "border-[#fde8bb]",
    badge: "bg-[#fef9ec] text-[#b45309]",
    dot: "bg-[#b45309]",
  },
  DECISION: {
    label: "Cần quyết định",
    tile: "border-[#dbe4fd] bg-[#eef2fe] text-[#3f51b5]",
    card: "border-amber-300",
    badge: "bg-amber-50 text-amber-800",
    dot: "bg-amber-600",
  },
  ERROR: {
    label: "Lỗi",
    tile: "border-[#fecaca] bg-[#fef2f2] text-[#dc2626]",
    card: "border-[#f8b4b4]",
    badge: "bg-[#fef2f2] text-[#dc2626]",
    dot: "bg-[#dc2626]",
  },
  SKIPPED: {
    label: "Đã bỏ qua",
    tile: "border-stone-200 bg-[#f5f5f5] text-stone-600",
    card: "border-stone-200 bg-stone-50/70",
    badge: "bg-stone-100 text-stone-600",
    dot: "bg-stone-400",
  },
  UPDATE: {
    label: "Cập nhật",
    tile: "border-sky-200 bg-sky-50 text-sky-800",
    card: "border-sky-200",
    badge: "bg-sky-100 text-sky-800",
    dot: "bg-sky-600",
  },
  PENDING: {
    label: "Đang kiểm tra",
    tile: "border-stone-200 bg-stone-50 text-stone-500",
    card: "border-stone-200",
    badge: "bg-stone-100 text-stone-500",
    dot: "bg-stone-400",
  },
};

const filterLabels: Record<ImportReviewFilter, string> = {
  ALL: "Tất cả",
  READY: "Sẵn sàng nhập",
  NEEDS_REVIEW: "Cần xử lý",
  DECISION: "Cần quyết định",
  WARNING: "Có cảnh báo",
  ERROR: "Lỗi cần sửa",
  SKIPPED: "Đã bỏ qua",
  UPDATE: "Chọn cập nhật",
  PENDING: "Đang kiểm tra",
};
const summaryCards = [
  { filter: "ALL", label: "Nhóm trong file", total: "total", tile: "border-stone-200 bg-white" },
  { filter: "READY", label: "Sẵn sàng nhập", total: "ready", tile: presentation.VALID.tile },
  {
    filter: "DECISION",
    label: "Cần quyết định",
    total: "decision",
    tile: "border-amber-200 bg-amber-50 text-amber-800",
  },
  { filter: "ERROR", label: "Lỗi cần sửa", total: "error", tile: presentation.ERROR.tile },
] as const;

const reasonTitles: Record<string, string> = {
  EXACT_DUPLICATE_IN_FILE: "Trùng hệt với một dòng trong file",
  EXACT_DUPLICATE_IN_WEDDING: "Trùng hệt khách đã có trong đám cưới",
  SAME_NAME_AND_CONTACT_CHANGED: "Cùng tên và thông tin liên hệ, nhưng dữ liệu khác",
  SHARED_PHONE: "Dùng chung SĐT với một khách khác",
  SHARED_EMAIL: "Dùng chung email với một khách khác",
  CONFLICTING_IMPORT_CONTACTS: "SĐT và email khớp hai người khác nhau",
  MATCHES_EXISTING_COMPANION: "Tên trùng với người đi cùng của một khách khác trong đám cưới",
  SAME_NAME_DIFFERENT_CONTACT: "Cùng tên nhưng contact khác",
  SAME_NAME_NO_CONTACT: "Cùng tên, chưa đủ contact để xác định",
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
                    max={10}
                    aria-label={`Số suất ${label} dòng ${line}`}
                    value={alloc.expectedPeople}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isInteger(val) && val >= 1 && val <= 10) onChange(rec.id, val);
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
  onSave,
  onClose,
  receptions = [],
  allocations = [],
  onChangeAllocation,
}: {
  row: CoupleRow;
  onSave: (values: string[]) => void;
  onClose: () => void;
  receptions?: Reception[];
  allocations?: PlanningImportReceptionAllocation[];
  onChangeAllocation?: (receptionId: string, expectedPeople: number | null) => void;
}) {
  const [values, setValues] = useState([...row.values]);
  const [errors, setErrors] = useState<string[]>([]);

  function change(index: number, value: string) {
    setValues((old) => old.map((text, i) => (i === index ? value : text)));
    setErrors([]);
  }

  function save() {
    const checked = validateCoupleRows([{ line: row.line, values }])[0];
    if (!checked || checked.errors.length) {
      setErrors(checked?.errors ?? ["Không đọc được dữ liệu dòng."]);
      return;
    }
    onSave(checked.values);
    onClose();
  }

  return (
    <Modal
      open
      title={`Sửa dữ liệu — dòng ${row.line}`}
      description="Thay đổi chỉ áp dụng cho dữ liệu đang nhập."
      onClose={onClose}
    >
      <div className="space-y-5 font-sans">
        <div className="grid gap-4 sm:grid-cols-2">
          {coupleHeaders.map((name, index) => {
            const options =
              index === 3 ? ["Nhà gái", "Nhà trai", "Chung"] : index === 4 ? defaultGroups : null;
            return (
              <label
                key={name}
                className={cn("space-y-1.5 text-sm", index === 6 && "sm:col-span-2")}
              >
                <span className="block font-medium">{name}</span>
                {options ? (
                  <select
                    aria-label={`${name} dòng ${row.line}`}
                    className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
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
                    rows={3}
                    className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
                    value={values[index] ?? ""}
                    onChange={(event) => change(index, event.target.value)}
                  />
                ) : (
                  <input
                    aria-label={`${name} dòng ${row.line}`}
                    className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm"
                    inputMode={index === 2 ? "numeric" : index === 5 ? "tel" : undefined}
                    value={values[index] ?? ""}
                    onChange={(event) => change(index, event.target.value)}
                  />
                )}
              </label>
            );
          })}
        </div>
        {receptions.length > 0 && onChangeAllocation && (
          <ReceptionAllocationEditor
            receptions={receptions}
            allocations={allocations}
            defaultExpected={
              Number(values[2]) >= 1 && Number(values[2]) <= 10 ? Number(values[2]) : 1
            }
            line={row.line}
            onChange={onChangeAllocation}
          />
        )}
        {!!errors.length && (
          <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
            {errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
          </div>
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
  weddingTitle,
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
  const createdWithWarnings = active.filter(
    (row) => actions[row.line] === "CREATE_SEPARATE" && states.get(row.line) === "WARNING",
  ).length;
  const count = (status: ImportRowStatus) =>
    [...states.values()].filter((value) => value === status).length;

  const totals = importReviewTotals([...states.values()]);
  const pending = totals.pending;
  const problems = count("ERROR") + count("DECISION");
  const allocatedPlaces = receptions.length
    ? active.reduce((sum, row) => {
        if (actions[row.line] !== "CREATE_SEPARATE") return sum;
        const allocs = rowAllocations[row.line] ?? [];
        return sum + allocs.reduce((s, a) => s + a.expectedPeople, 0);
      }, 0) +
      (preview?.updates?.reduce(
        (sum, u) =>
          actions[u.rowNumber] === "UPDATE" || actions[u.rowNumber] === "ALLOCATE_EXISTING"
            ? sum + u.placeDelta
            : sum,
        0,
      ) ?? 0)
    : (summary?.places ?? 0);
  const places = allocatedPlaces;
  const quota = preview?.quotaRemaining;
  const overQuota =
    quota !== null && quota !== undefined ? places > quota : (summary?.overQuota ?? false);
  const overReceptionCapacity = receptions.some((rec) => {
    const cap = preview?.receptionCapacities?.[rec.id];
    if (cap === null || cap === undefined) return false;
    const usedForRec = active.reduce((sum, row) => {
      if (actions[row.line] !== "CREATE_SEPARATE") return sum;
      const found = (rowAllocations[row.line] ?? []).find((a) => a.receptionId === rec.id);
      return sum + (found?.expectedPeople ?? 0);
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
    return usedForRec + updated > cap;
  });
  const overCapacity = overReceptionCapacity || (summary?.overCapacity ?? false);

  const exact =
    preview?.rows.filter(
      (row) =>
        actions[row.rowNumber] !== "SKIP" &&
        row.reasons.some((reason) => reason.startsWith("EXACT_DUPLICATE")),
    ).length ?? 0;
  const nameOnly =
    preview?.rows
      .filter(
        (row) =>
          row.status === "NEED_DECISION" &&
          !actions[row.rowNumber] &&
          !row.reasons.some((reason) =>
            ["SHARED_PHONE", "SHARED_EMAIL", "CONFLICTING_IMPORT_CONTACTS"].includes(reason),
          ),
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

  const hasWarnings = (row: CoupleRow) =>
    !!row.warnings.length ||
    states.get(row.line) === "WARNING" ||
    !!preview?.rows
      .find((check) => check.rowNumber === row.line)
      ?.reasons.some((reason) => reason.startsWith("DEFAULTED_"));
  const matching = (row: CoupleRow, key: ImportReviewFilter) =>
    matchesImportFilter(
      key,
      states.get(row.line) ?? "PENDING",
      actions[row.line],
      hasWarnings(row),
    );
  const { t } = useTranslation("guestPlanning");
  const visible = rows.filter((row) => matching(row, filter));
  const checks = new Map(preview?.rows.map((row) => [row.rowNumber, row]));
  const updatingCheck = updating ? checks.get(updating.line) : undefined;

  return (
    <section aria-label="Kiểm tra file khách mời" className="space-y-6 font-sans text-stone-900">
      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-stone-500">
        {weddingTitle && <span>{weddingTitle}</span>}
        {weddingTitle && <span className="text-stone-300">/</span>}
        <span>{t("title")}</span>
        <span className="text-stone-300">/</span>
        <span className="font-semibold text-stone-900">{t("importBreadcrumb")}</span>
      </nav>

      {overCapacity && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50/90 p-4 text-red-900"
        >
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden="true" />
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-red-900">
              Vượt sức chứa tiệc {places - (preview?.capacityRemaining ?? 0)} suất
            </p>
            <p className="text-xs text-red-800/90">
              Danh sách khách sau khi nhập vượt quá sức chứa đã thiết lập của tiệc. Hãy bỏ qua bớt
              dòng, giảm số người dự kiến hoặc tăng sức chứa tiệc trước khi xác nhận.
            </p>
          </div>
        </div>
      )}
      {/* Header & Stepper */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
            {singleReceptionMode && targetReceptionName
              ? `Kiểm tra file khách mời · ${targetReceptionName}`
              : "Kiểm tra file khách mời"}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-500">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-stone-700">
              <FileSpreadsheet className="size-4 shrink-0 text-emerald-600" />
              <span className="break-all">{filename || "khach-moi.xlsx"}</span>
            </span>
            <span>·</span>
            <span>
              {rows.length} nhóm · {rows.reduce((sum, row) => sum + (row.people?.length ?? 1), 0)}{" "}
              khách có tên
            </span>
            {(isMock || filename.includes("mock") || filename.includes("demo")) && (
              <>
                <span>·</span>
                <span>Dữ liệu mô phỏng</span>
              </>
            )}
            {(checking || pending > 0) && !failedCheck && (
              <span role="status" className="inline-flex items-center gap-1.5 text-stone-500">
                <LoaderCircle className="size-3.5 animate-spin text-stone-600" />
                Đang kiểm tra…
              </span>
            )}
          </div>
        </div>

        {/* Stepper */}
        <ol aria-label="Tiến trình import" className="flex items-center gap-2 text-xs shrink-0">
          <li className="inline-flex items-center rounded-full bg-[#e6f4ea] px-3.5 py-1.5 font-medium text-[#137333]">
            1 · Chọn file
          </li>
          <li
            aria-current="step"
            className="inline-flex items-center rounded-full bg-[#a62b4c] px-3.5 py-1.5 font-semibold text-white shadow-xs"
          >
            2 · Kiểm tra
          </li>
          <li className="inline-flex items-center rounded-full bg-[#f1f3f4] px-3.5 py-1.5 font-medium text-[#5f6368]">
            3 · Xác nhận
          </li>
        </ol>
      </header>

      <div
        role="group"
        aria-label="Tổng quan import"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {summaryCards.map((card) => (
          <button
            type="button"
            key={card.filter}
            aria-pressed={filter === card.filter}
            onClick={() => setFilter(card.filter)}
            className={cn(
              "rounded-2xl border p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-400",
              card.tile,
              filter === card.filter && "ring-2 ring-stone-900/30",
            )}
          >
            <span className="block text-xs font-semibold">{card.label}</span>
            <strong className="mt-2 block text-3xl leading-none tabular-nums">
              {totals[card.total]}
            </strong>
          </button>
        ))}
      </div>
      <p className="text-xs text-stone-500">
        Đã bỏ qua: {totals.skipped} dòng{pending > 0 ? ` · Đang kiểm tra: ${pending} dòng` : ""}.{" "}
        {singleReceptionMode
          ? "Sẵn sàng nhập gồm các nhóm mới sẽ được tạo cho buổi tiệc đang chọn."
          : "Sẵn sàng nhập gồm tạo mới và cập nhật đã qua kiểm tra."}
      </p>

      {/* Quota Progress & Skip-All-Exact Button */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-4 rounded-2xl border border-stone-200 bg-white px-5 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <span className="text-xs font-medium text-stone-600 shrink-0">
            Suất import / quota còn
          </span>
          <div
            role="progressbar"
            aria-label="Suất import so với quota còn"
            aria-valuemin={0}
            aria-valuemax={quota ?? undefined}
            aria-valuenow={Math.max(0, Math.min(places, quota ?? places))}
            aria-valuetext={`${places} suất / ${quota === null ? "không giới hạn" : (quota ?? "đang kiểm tra")}`}
            className="h-2 min-w-20 flex-1 overflow-hidden rounded-full bg-[#fce8ed]"
          >
            <div
              className={cn(
                "h-full rounded-full transition-all",
                overQuota ? "bg-red-600" : "bg-[#a62b4c]",
              )}
              style={{
                width: `${quota === undefined ? 0 : quota === null ? (places > 0 ? 100 : 0) : Math.max(0, Math.min(100, (places / Math.max(1, quota)) * 100))}%`,
              }}
            />
          </div>
          <strong
            className={cn(
              "text-sm font-semibold tabular-nums shrink-0",
              overQuota ? "text-red-700" : "text-stone-800",
            )}
          >
            {places} / {quota === null ? "∞" : (quota ?? "—")}
          </strong>
        </div>

        <Button
          variant="outline"
          disabled={!exact || checking || saving}
          onClick={onSkipExact}
          className="rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 px-5 py-3 text-xs font-medium shadow-[0_1px_2px_rgba(0,0,0,0.02)] shrink-0 disabled:opacity-50"
        >
          Bỏ qua tất cả dòng trùng hệt ({exact})
        </Button>
        {nameOnly.length > 0 && onAcceptNameMatches && (
          <Button
            variant="outline"
            disabled={checking || saving}
            onClick={() => onAcceptNameMatches(nameOnly)}
          >
            Xác nhận khác người ({nameOnly.length} nhóm trùng tên)
          </Button>
        )}
      </div>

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
          const needsConfirmRows: CoupleRow[] = [];
          const newPartyRows: CoupleRow[] = [];

          for (const row of active) {
            const check = previewMap.get(row.line);
            const status = states.get(row.line) ?? "PENDING";
            if (!check) continue;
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
            } else if (status === "DECISION") {
              needsConfirmRows.push(row);
            } else if (check.status === "NEW" && (status === "VALID" || status === "WARNING")) {
              newPartyRows.push(row);
            }
          }

          if (
            !alreadyInvitedRows.length &&
            !crossReceptionRows.length &&
            !needsConfirmRows.length &&
            !newPartyRows.length
          )
            return null;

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

                {needsConfirmRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFilter("NEEDS_REVIEW")}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/50 px-4 py-3 text-left transition-colors hover:border-amber-300"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle
                        className="mt-0.5 size-4 shrink-0 text-amber-600"
                        aria-hidden="true"
                      />
                      <div className="text-xs">
                        <p className="font-semibold text-stone-900">
                          {needsConfirmRows.length} Cần xác nhận
                        </p>
                        <p className="mt-0.5 text-stone-600">
                          {formatNames(needsConfirmRows)} — Chưa đủ thông tin xác định
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-stone-400" aria-hidden="true" />
                  </button>
                )}

                {newPartyRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFilter("READY")}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/50 px-4 py-3 text-left transition-colors hover:border-stone-300"
                  >
                    <div className="flex items-start gap-2.5">
                      <UserPlus
                        className="mt-0.5 size-4 shrink-0 text-stone-600"
                        aria-hidden="true"
                      />
                      <div className="text-xs">
                        <p className="font-semibold text-stone-900">
                          {newPartyRows.length} Nhóm mới
                        </p>
                        <p className="mt-0.5 text-stone-600">
                          {formatNames(newPartyRows)} — Chưa phát hiện trùng
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-stone-400" aria-hidden="true" />
                  </button>
                )}
              </div>
            </section>
          );
        })()}

      <div className="space-y-3">
        <h2 className="text-base font-semibold">Danh sách khách nhập</h2>
        <div role="group" aria-label="Bộ lọc danh sách khách nhập" className="flex flex-wrap gap-2">
          {(["ALL", "NEEDS_REVIEW", "READY"] as const).map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a62b4c]",
                filter === key
                  ? "border-[#a62b4c] bg-rose-50 font-semibold text-[#a62b4c]"
                  : "border-stone-200 bg-white text-stone-600",
              )}
            >
              {key === "READY" ? "Hợp lệ" : filterLabels[key]} (
              {rows.filter((row) => matching(row, key)).length})
            </button>
          ))}
        </div>
        <p className="text-xs text-stone-500">
          Đang lọc <strong>{filterLabels[filter]}</strong> · {visible.length} nhóm
        </p>
      </div>

      {/* Row List */}
      <div className="space-y-3.5" aria-live="polite">
        {!visible.length && (
          <p className="rounded-2xl border border-dashed border-stone-200 bg-stone-50/50 p-12 text-center text-sm text-stone-500">
            Không có dòng nào trong trạng thái này.
          </p>
        )}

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
            ? checked.reasons.map(
                (reason) => reasonTitles[reason] ?? importReasonLabels[reason] ?? "Cần lưu ý",
              )
            : row.warnings;

          const isGroupInvalid = row.values[4] && !findGroup(row.values[4], defaultGroups);
          const hasCountIssue = row.expected === null || row.expected < 1 || row.expected > 10;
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
                  : "Chưa rõ phía";
          const groupLabel = row.values[4] || "Khác";

          return (
            <article
              key={row.line}
              aria-label={`Dòng ${row.line}: ${chipLabel}`}
              className={cn(
                "rounded-2xl border bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] transition-shadow",
                style.card,
                skipped && "opacity-75 bg-stone-50/60",
              )}
            >
              <div className="min-w-0">
                {/* Row Header: Line label, Name, Status Badge, and Action Buttons */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="block text-[11px] font-medium text-stone-400">
                      Dòng {row.line}
                    </span>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h2 className="break-words text-base font-bold text-stone-900">
                        {displayName}
                      </h2>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                          status === "WARNING" ? presentation.VALID.badge : style.badge,
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            status === "WARNING" ? presentation.VALID.dot : style.dot,
                          )}
                          aria-hidden="true"
                        />
                        {chipLabel}
                      </span>
                    </div>

                    {/* Contextual Subtitle (replaces fragmented pills) */}
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
                      <span>{sideLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className={cn(isGroupInvalid && "font-semibold text-[#dc2626]")}>
                        Nhóm {groupLabel}
                      </span>
                      {(receptions.length === 0 || hasCountIssue) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={cn(hasCountIssue && "font-semibold text-[#dc2626]")}>
                            {row.values[2] || "1"} suất
                          </span>
                        </>
                      )}
                    </p>

                    {/* Details line: Phone, Email, Note */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
                      {row.values[5] ? (
                        <span>
                          SĐT <span className="text-stone-700">{row.values[5]}</span>
                        </span>
                      ) : (
                        <span className="text-stone-400">Chưa có SĐT</span>
                      )}
                      {row.values[7] && (
                        <span className="break-all">
                          Email <span className="text-stone-700">{row.values[7]}</span>
                        </span>
                      )}
                      {row.values[6] && (
                        <span className="break-words">
                          Ghi chú <span className="text-stone-700">{row.values[6]}</span>
                        </span>
                      )}
                      {row.people && (
                        <details className="mt-2 text-xs">
                          <summary className="font-medium">
                            Mã nhóm {row.groupCode} · {row.people.length} khách có tên
                          </summary>
                          <div className="mt-2 space-y-1">
                            {row.people.map((person) => (
                              <div
                                key={person.line}
                                className="flex flex-wrap items-center gap-2 py-1"
                              >
                                <label className="flex items-center gap-2">
                                  <input
                                    type="radio"
                                    name={`import-leader-${row.line}`}
                                    checked={
                                      person.representative &&
                                      members.filter((member) => member.representative).length === 1
                                    }
                                    onChange={() =>
                                      onEditGroup?.(
                                        row.line,
                                        members.map((member) => ({
                                          ...member,
                                          representative: member.line === person.line,
                                        })),
                                      )
                                    }
                                  />
                                  {person.values[0] || `Dòng ${person.line} chưa có họ tên`}
                                  {person.representative && (
                                    <span className="text-muted-foreground">· Người đại diện</span>
                                  )}
                                </label>
                                <button
                                  type="button"
                                  className="underline"
                                  onClick={() => setEditingMember({ line: row.line, person })}
                                >
                                  Sửa dòng {person.line}
                                </button>
                                {members.length > 1 && (
                                  <button
                                    type="button"
                                    className="underline"
                                    onClick={() =>
                                      onEditGroup?.(
                                        row.line,
                                        members.filter((member) => member.line !== person.line),
                                      )
                                    }
                                  >
                                    Bỏ dòng {person.line}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>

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
                                        {label} · {alloc.expectedPeople} suất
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
                                              Số suất mời
                                            </span>
                                            <div className="mt-1 inline-flex items-center gap-2">
                                              <button
                                                type="button"
                                                aria-label={`Giảm số suất ${reception.name}`}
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
                                                aria-label={`Tăng số suất ${reception.name}`}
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
                                                    {person.representative && (
                                                      <span className="block text-[11px] text-stone-500">
                                                        Đại diện
                                                      </span>
                                                    )}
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
                                            {selected.length}/{allocation.expectedPeople} suất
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
                                              Vượt {excess} suất. Tăng số suất mời hoặc bỏ chọn
                                              thành viên.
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
                    {singleReceptionMode && duplicate && status !== "ERROR" && (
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
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditing(row)}
                          className="h-8 rounded-lg px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-[#a62b4c]"
                        >
                          Sửa dữ liệu<span className="sr-only"> dòng {row.line}</span>
                        </Button>
                      ))}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => (skipped ? onRestore(row) : onSkip(row))}
                      className="h-8 rounded-lg px-3 text-xs font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-[#a62b4c]"
                    >
                      {skipped ? "Dùng lại" : "Bỏ qua"}
                      <span className="sr-only"> dòng {row.line}</span>
                    </Button>
                  </div>
                </div>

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
                              {reception.name} · Thêm {plan.receptionDeltas?.[reception.id]} suất
                            </p>
                          ))}
                        {plan.warnings.map((warning, index) => (
                          <p key={`${warning.code}-${index}`}>{warning.message}</p>
                        ))}
                        {decision?.targetMemberId && (
                          <p>
                            Giữ người đại diện của nhóm. Phân bổ người đang nhập vào lời mời mới.
                          </p>
                        )}
                      </div>
                    );
                  })()}
                {/* Callout Boxes (chỉ hiện khi có cảnh báo hoặc lỗi) */}
                {!skipped && status === "ERROR" && (
                  <div className="mt-3.5 space-y-2 rounded-xl bg-[#fef2f2] p-3 text-xs">
                    {errors.map((message) => (
                      <div
                        key={message}
                        className="rounded-md border border-[#f8b4b4] bg-[#fff5f5] px-3 py-1.5 font-medium text-[#dc2626]"
                      >
                        {message}
                      </div>
                    ))}
                    {row.sourcePerson &&
                      row.sourceErrors?.some(
                        (message) =>
                          message.includes("Mã nhóm") || message.includes("Người đại diện"),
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
                            Mã nhóm mới (trống nếu mời riêng)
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
                          <p>Chưa xác định được khách trùng. Cần xác minh dữ liệu.</p>
                        )}
                        {context?.ambiguous && (
                          <p className="font-semibold">
                            Thông tin khớp nhiều khách khác nhau; cần xác minh trước khi cập nhật.
                          </p>
                        )}
                      </div>
                    )
                  ))}

                {!skipped && status === "WARNING" && warningMessages.length > 0 && (
                  <div className="mt-3.5 space-y-2 rounded-xl bg-[#fef9ec] p-3.5 text-xs text-[#92400e]">
                    {[...new Set(warningMessages)].map((message) => (
                      <div
                        key={message}
                        className="rounded-md border border-[#fde8bb] bg-[#fffdf5] px-3 py-1.5 font-semibold text-[#92400e]"
                      >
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

      {/* Sticky Bottom Bar */}
      <footer className="sticky bottom-4 z-10 mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white/95 p-5 shadow-lg backdrop-blur">
        <div className="text-xs">
          <p className="text-base font-bold text-stone-900">
            {problems
              ? `Còn ${problems} dòng cần xử lý`
              : failedCheck
                ? "Cần kiểm tra lại danh sách"
                : pending || checking || (!preview && active.length > 0)
                  ? "Đang kiểm tra danh sách…"
                  : totals.ready === 0 && totals.skipped === rows.length
                    ? "Không có khách nào được tạo"
                    : singleReceptionMode
                      ? `Sẵn sàng tạo ${summary?.created ?? 0} nhóm mới${createdWithWarnings ? `, gồm ${createdWithWarnings} dòng cần lưu ý` : ""} · ${places} suất`
                      : `Sẵn sàng tạo ${summary?.created ?? 0} lời mời${createdWithWarnings ? `, gồm ${createdWithWarnings} dòng cần lưu ý` : ""} · cập nhật ${summary?.updated ?? 0} khách · thay đổi ${places} suất`}
          </p>
          <p className={cn("mt-0.5 text-xs", overQuota ? "text-red-700" : "text-stone-500")}>
            {overQuota
              ? "Số suất import vượt quota còn lại. Bỏ qua một số dòng trước khi xác nhận."
              : singleReceptionMode
                ? `Tạo mới ${summary?.created ?? 0} nhóm (${places} suất) · Bỏ qua ${count("SKIPPED")} nhóm. Chưa lưu thay đổi.`
                : `Tạo mới ${summary?.created ?? 0} · Cập nhật ${summary?.updated ?? 0} · Giữ nguyên ${summary?.unchanged ?? 0} · Bỏ qua ${count("SKIPPED")}. Chưa lưu thay đổi.`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <Button
            variant="outline"
            onClick={onRestart}
            disabled={saving}
            className="rounded-xl border-stone-200 bg-white hover:bg-stone-50 text-stone-700 px-5 py-2.5 text-xs font-medium shadow-none"
          >
            Làm lại từ đầu
          </Button>
          <Button
            aria-label={
              totals.ready === 0 && totals.skipped === rows.length && onClose
                ? "Xác nhận và quay lại"
                : "Xác nhận import"
            }
            disabled={disabled}
            onClick={() => {
              if (totals.ready === 0 && totals.skipped === rows.length && onClose) {
                onClose();
                return;
              }
              setConfirming(true);
            }}
            className={cn(
              "rounded-xl px-5 py-2.5 text-xs font-medium transition-colors shadow-none",
              disabled
                ? "bg-[#e5dce0] text-[#9b8d94] hover:bg-[#e5dce0] cursor-not-allowed"
                : "bg-[#a62b4c] text-white hover:bg-[#8f2441] shadow-xs",
            )}
          >
            {saving
              ? "Đang import…"
              : totals.ready === 0 && totals.skipped === rows.length && onClose
                ? "Xác nhận & quay lại"
                : "Xác nhận import"}
          </Button>
        </div>
      </footer>

      {confirming && (
        <Modal
          open
          title="Xác nhận kết quả import"
          description="Kiểm tra kết quả trước khi lưu thay đổi vào hệ thống."
          onClose={() => setConfirming(false)}
        >
          <div className="space-y-4 text-sm">
            {singleReceptionMode ? (
              <>
                <p>
                  Tạo mới <strong>{summary?.created ?? 0}</strong> nhóm khách (
                  <strong>{places}</strong> suất) · Bỏ qua <strong>{count("SKIPPED")}</strong> nhóm.
                </p>
                <p>
                  Mọi hồ sơ khách đã có trong tiệc được giữ nguyên, không bị ghi đè hay gộp tự động.
                </p>
              </>
            ) : (
              <>
                <p>
                  Tạo mới <strong>{summary?.created ?? 0}</strong> lời mời · Cập nhật{" "}
                  <strong>{summary?.updated ?? 0}</strong> khách · Bỏ qua{" "}
                  <strong>{count("SKIPPED")}</strong> dòng.
                </p>
                <p>
                  Chỉ cập nhật các trường đã chọn. Số suất được thay thế bằng tổng mới, không cộng
                  thêm vào lời mời cũ.
                </p>
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirming(false)}>
                Quay lại kiểm tra
              </Button>
              <Button
                disabled={disabled}
                onClick={() => {
                  setConfirming(false);
                  onSubmit();
                }}
              >
                Xác nhận và import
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
          key={`member-${editingMember.person.line}`}
          row={{
            line: editingMember.person.line,
            values: editingMember.person.values,
            expected: null,
            defaulted: true,
            errors: [],
            warnings: [],
          }}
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
