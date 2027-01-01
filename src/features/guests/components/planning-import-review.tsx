"use client";

import { useState } from "react";
import {
  Ban,
  CheckCircle2,
  ArrowLeft,
  FileSpreadsheet,
  LoaderCircle,
  User,
  Users,
} from "lucide-react";
import type { PlanningImportDecision, PlanningImportPreview } from "../api/planning.api";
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
  guestCount: "Số khách có tên",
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

function ImportRowEditor({
  row,
  initialErrors = [],
  onSave,
  onClose,
}: {
  row: CoupleRow;
  initialErrors?: string[];
  onSave: (values: string[]) => void;
  onClose: () => void;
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
  receptionId,
  onEditGroup,
  onRepairGroupCode,
  targetReceptionName,
  upgradeHref,
}: {
  rows: CoupleRow[];
  filename: string;
  preview: PlanningImportPreview | null;
  actions: ImportActions;
  updates: Record<number, PlanningImportDecision>;
  onUpdate: (decision: PlanningImportDecision) => Promise<string[]>;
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
  receptionId: string;
  onEditGroup?: (line: number, people: ImportPerson[]) => void;
  onRepairGroupCode?: (line: number, code?: number) => void;
  targetReceptionName?: string;
  upgradeHref?: string;
}) {
  const [filter, setFilter] = useState<ImportReviewFilter>("ALL");
  const [resolving, setResolving] = useState<number | null>(null);
  const [allocationError, setAllocationError] = useState<{ row: number; message: string } | null>(
    null,
  );
  const [resolvingDecision, setResolvingDecision] = useState(false);
  async function resolveDecision(decision: PlanningImportDecision) {
    setResolvingDecision(true);
    setAllocationError(null);
    try {
      const errors = await onUpdate(decision);
      if (errors.length) setAllocationError({ row: decision.rowNumber, message: errors.join(" ") });
      else setResolving((line) => (line === decision.rowNumber ? null : line));
    } catch (error) {
      setAllocationError({
        row: decision.rowNumber,
        message: error instanceof Error ? error.message : "Không thể kiểm tra lựa chọn của nhóm.",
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

  const states = new Map(
    rows.map((row) => [row.line, importRowStatus(row, preview, actions, excluded, serverErrors)]),
  );
  const active = rows.filter((row) => !excluded.has(row.line));
  const summary = preview ? importSummary(active, preview, actions) : null;
  const count = (status: ImportRowStatus) =>
    [...states.values()].filter((value) => value === status).length;

  const totals = importReviewTotals([...states.values()]);
  const pending = totals.pending;
  const problems = count("ERROR") + count("DECISION");
  const hasGroupProblems = rows.some((row) => {
    const st = states.get(row.line);
    return (st === "ERROR" || st === "DECISION") && (row.people?.length ?? 0) > 1;
  });
  const places = summary?.places ?? 0;
  const quota = preview?.quotaRemaining;
  const overQuota =
    quota !== null && quota !== undefined ? places > quota : (summary?.overQuota ?? false);
  const receptionOverflows = receptions
    .map((rec) => {
      const cap = preview?.receptionCapacities?.[rec.id];
      if (cap === null || cap === undefined) return null;
      if (rec.id !== receptionId) return null;
      const needed = places;
      return needed > cap
        ? { id: rec.id, name: rec.name, needed, remaining: cap, excess: needed - cap }
        : null;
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
  const reviewSummary = [
    summary?.created
      ? places > 0 && summary.created !== places
        ? `${places} khách mới (${summary.created} thiệp/nhóm)`
        : `${places} khách mới`
      : places > 0
        ? `Mời ${places} khách`
        : "",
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
            {targetReceptionName && (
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
                Vượt sức chứa tiệc <strong>{ov.name}</strong>: cần <strong>{ov.needed}</strong> chỗ,
                hiện còn <strong>{ov.remaining}</strong> chỗ (vượt <strong>{ov.excess}</strong>{" "}
                khách). Hãy bỏ qua ít nhất {ov.excess} khách hoặc tăng sức chứa tiệc.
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

          for (const row of active) {
            const check = previewMap.get(row.line);

            if (
              !check ||
              states.get(row.line) !== "DECISION" ||
              check.reasons.includes("EXACT_DUPLICATE_IN_WEDDING")
            )
              continue;
            const ctx = importDuplicateContext(check, row, [receptionId], true);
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
              alreadyInvitedRows.push(row);
            }
          }

          if (!alreadyInvitedRows.length) return null;

          const pendingAlreadyInvited = alreadyInvitedRows.filter(
            (row) => actions[row.line] !== "SKIP",
          );
          const formatNames = (items: CoupleRow[]) => {
            const names = items.map((r) => r.values[0]?.trim() || `Dòng ${r.line}`);
            if (names.length <= 3) return names.join(", ");
            return `${names.slice(0, 3).join(", ")} và ${names.length - 3} nhóm khác`;
          };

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
          const chipLabel = importRowChip[status];
          const style = presentation[status];
          const checked = checks.get(row.line);
          const skipped = status === "SKIPPED";
          const duplicate = checked?.status === "NEED_DECISION";
          const skippedInFile =
            skipped &&
            duplicate &&
            !!checked.matches.length &&
            checked.matches.every((m) => !m.guestId && m.sourceRowNumber != null);
          const context = checked
            ? importDuplicateContext(checked, row, [receptionId], true)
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
          const displayCount = Math.max(1, members.length);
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
                      {!skipped && !hasCountIssue && (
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
                  </div>

                  {/* Action buttons: same height (h-8), same font size (text-xs), Bỏ qua = ghost */}
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {duplicate && !skipped && status !== "ERROR" && (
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
                          Xử lý trùng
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
                      receptionId={receptionId}
                      targetReceptionName={targetReceptionName}
                      onEdit={onEdit}
                      onEditGroup={onEditGroup}
                      allocationError={
                        allocationError?.row === row.line ? allocationError.message : undefined
                      }
                      busy={resolvingDecision}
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
        />
      )}
    </section>
  );
}
