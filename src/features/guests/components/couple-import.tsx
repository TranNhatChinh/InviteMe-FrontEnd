"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatNumber } from "@/i18n/format";
import { useLanguage } from "@/i18n/language-context";
import {
  ArrowLeft,
  CalendarHeart,
  Check,
  Download,
  FileSpreadsheet,
  Upload,
  Armchair,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/shared/ui/button";
import {
  coupleHeaders,
  groupImportRow,
  validateCoupleRows,
  type CoupleRow,
  type ImportPerson,
} from "../utils/couple-import";
import { CoupleSeatingPreview } from "./couple-seating-preview";
import { defaultGroups, findGroup } from "../utils/group-catalog";
import { readCoupleFile } from "../utils/read-couple-file";
import { ApiError } from "@/core/api/api-error";
import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import {
  importBody,
  type PlanningImportCommit,
  type PlanningImportDecision,
  type PlanningImportPreview,
  type PlanningImportReceptionAllocation,
  type PlanningImportResult,
} from "../api/planning.api";
import { type Reception } from "@/shared/api/receptions";
import { importActions, importSummary, type ImportActions } from "../utils/planning-import-review";
import { PlanningImportReview } from "./planning-import-review";

const rowMessageKeys: Record<string, string> = {
  "SĐT cần 7–15 chữ số; chỉ dùng dấu + ở đầu, khoảng trắng, dấu chấm, gạch nối hoặc ngoặc.":
    "phone",
  "Email không đúng định dạng hoặc vượt quá 254 ký tự.": "email",
  "Thiếu tên người nhận.": "name",
  "Tổng người dự kiến phải là số nguyên từ 1 trở lên.": "expected",
  "Phía khách mời chọn Nhà gái, Nhà trai hoặc Chung.": "side",
  "Chưa xác định phía khách mời; không mặc định là Chung.": "sideMissing",
  "Dùng văn bản hoặc số, không dùng công thức trong các ô.": "formula",
  "Tên hoặc SĐT trùng dòng trước. Kiểm tra lại; các dòng vẫn được giữ riêng.": "duplicate",
  "Dòng cần đủ 8 ô, kể cả ô để trống.": "rowCells",
};
const importGuide = [
  [
    "Họ và tên",
    "Bắt buộc cho mọi dòng. Mỗi dòng là một người; điền cùng Mã nhóm nếu họ nhận chung một lời mời.",
    "Nguyễn Văn An",
  ],
  [
    "Danh xưng",
    "Chỉ áp dụng cho người đại diện / khách riêng lẻ (tối đa 50 ký tự). Thành viên đi cùng bỏ trống.",
    "Bác, Cô, Anh, Chị",
  ],
  [
    "Số suất mời",
    "Chỉ áp dụng cho người đại diện / khách riêng lẻ (từ 1 đến 12). Thành viên đi cùng bỏ trống; nếu nhập sẽ bị bỏ qua.",
    "Gia đình 4 người nhập 4",
  ],
  [
    "Phía khách mời",
    "Chỉ áp dụng cho người đại diện / khách riêng lẻ: Nhà gái, Nhà trai hoặc Chung. Thành viên đi cùng bỏ trống.",
    "Nhà gái",
  ],
  [
    "Nhóm khách",
    "Chỉ áp dụng cho người đại diện / khách riêng lẻ: Gia đình, VIP, Họ hàng, Bạn bè, Đồng nghiệp, Đối tác, Hàng xóm hoặc Khác.",
    "Họ hàng",
  ],
  [
    "SĐT",
    "Không bắt buộc (áp dụng cho cả người đại diện và thành viên đi cùng). Có 7–15 chữ số; nên để ô dạng văn bản để giữ số 0 đầu.",
    "0912 345 678 hoặc +84912345678",
  ],
  [
    "Email",
    "Không bắt buộc (áp dụng cho cả người đại diện và thành viên đi cùng); đúng định dạng, tối đa 254 ký tự.",
    "an@example.com",
  ],
  [
    "Ghi chú",
    "Chỉ áp dụng cho người đại diện / khách riêng lẻ (tối đa 2.000 ký tự). Thành viên đi cùng bỏ trống.",
    "Gia đình có trẻ nhỏ",
  ],
  [
    "Mã nhóm",
    "Để trống nếu là khách riêng lẻ. Điền cùng số nguyên dương (1, 2...) để gom thành một nhóm; nhóm chỉ có 1 người mặc định là người đại diện.",
    "1",
  ],
  [
    "Người đại diện",
    'Nhóm nhiều người: điền "Có" ở 1 người đại diện, để trống ở thành viên đi cùng (chỉ dùng Họ và tên, SĐT, Email, Mã nhóm).',
    "Có (hoặc để trống)",
  ],
];

export function CoupleImport({
  receptions = [],
  initialReceptionId,
  fixedReceptionId,
  onClose,
  onImport,
  onCheck,
  weddingTitle,
  isMock,
  initialRows,
  initialFilename,
}: {
  receptions?: Reception[];
  initialReceptionId?: string;
  fixedReceptionId?: string;
  onClose: () => void;
  onImport?: (input: PlanningImportCommit) => Promise<PlanningImportResult>;
  onCheck?: (
    rows: CoupleRow[],
    decisions?: PlanningImportDecision[],
    rowAllocations?: Record<number, PlanningImportReceptionAllocation[]>,
    defaultReceptionIds?: string[],
  ) => Promise<PlanningImportPreview>;
  weddingTitle?: string;
  isMock?: boolean;
  initialRows?: CoupleRow[];
  initialFilename?: string;
}) {
  const { t } = useTranslation("guestPlanning", { keyPrefix: "importPage" });
  const { language } = useLanguage();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const [rows, setRows] = useState<CoupleRow[] | null>(initialRows ?? null);
  const [filename, setFilename] = useState(initialFilename ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [seating, setSeating] = useState(false);
  const catalog = defaultGroups;
  const [saving, setSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<number, string[]>>({});
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [checked, setChecked] = useState<{
    signature: string;
    value: PlanningImportPreview;
  } | null>(null);
  const previousCheck = useRef<{
    rowValues: Record<number, string>;
    value: PlanningImportPreview;
  } | null>(null);
  const [checking, setChecking] = useState(false);
  const [failedCheck, setFailedCheck] = useState<string | null>(null);
  const [actions, setActions] = useState<ImportActions>({});
  const [updates, setUpdates] = useState<Record<number, PlanningImportDecision>>({});
  const singleReceptionMode = Boolean(fixedReceptionId);
  const initialTarget =
    receptions.find((reception) => reception.id === (fixedReceptionId ?? initialReceptionId)) ??
    (receptions.length === 1 ? receptions[0] : undefined);
  const [defaultReceptionIds, setDefaultReceptionIds] = useState<string[]>(() =>
    fixedReceptionId ? [fixedReceptionId] : initialTarget ? [initialTarget.id] : [],
  );
  const lockedReception = fixedReceptionId
    ? receptions.find((reception) => reception.id === fixedReceptionId)
    : undefined;
  const needsReception =
    !fixedReceptionId && receptions.length > 0 && defaultReceptionIds.length === 0;
  const buildRowAllocations = (sourceRows: CoupleRow[], defaults: string[]) => {
    const next: Record<number, PlanningImportReceptionAllocation[]> = {};
    for (const row of sourceRows) {
      const list: PlanningImportReceptionAllocation[] = [];
      for (const rec of receptions) {
        const legacyOverrideKey =
          rec.name === "Tiệc nhà trai"
            ? "GROOM"
            : rec.name === "Tiệc nhà gái"
              ? "BRIDE"
              : rec.name === "Tiệc chung"
                ? "JOINT"
                : undefined;
        const override = legacyOverrideKey ? row.receptionPeople?.[legacyOverrideKey] : undefined;
        if (override !== undefined) {
          if (override !== null && override > 0)
            list.push({ receptionId: rec.id, expectedPeople: override });
        } else if (defaults.includes(rec.id)) {
          list.push({
            receptionId: rec.id,
            expectedPeople: row.defaulted
              ? Math.max(rec.defaultPartySlots ?? 1, row.people?.length ?? 1)
              : Number(row.values[2]) || 1,
            ...(row.people ? { memberRowNumbers: row.people.map((person) => person.line) } : {}),
          });
        }
      }
      next[row.line] = list;
    }
    return next;
  };
  const [rowAllocations, setRowAllocations] = useState<
    Record<number, PlanningImportReceptionAllocation[]>
  >(() => (initialRows ? buildRowAllocations(initialRows, defaultReceptionIds) : {}));
  const [completed, setCompleted] = useState<PlanningImportResult | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const submitted = useRef<PlanningImportCommit | null>(null);
  const activeRows = (rows?.filter((row) => !excluded.has(row.line)) ?? []).map((row) => {
    const overflow = rowAllocations[row.line]?.some(
      (allocation) => (allocation.memberRowNumbers?.length ?? 0) > allocation.expectedPeople,
    );
    return overflow
      ? {
          ...row,
          errors: [...row.errors, "Số người đã chọn vượt số suất. Sửa phân bổ tiệc để tiếp tục."],
        }
      : row;
  });
  const reviewRows =
    rows?.map((row) => activeRows.find((current) => current.line === row.line) ?? row) ?? [];
  const checkRows = activeRows.filter((row) => !row.errors.length);
  const signatureFor = (
    nextActions: typeof actions,
    nextUpdates: typeof updates,
    allocations = rowAllocations,
  ) =>
    JSON.stringify({
      rows: activeRows.map((row) => ({ line: row.line, values: row.values, people: row.people })),
      allocations,
      defaultReceptionIds,
      decisions: activeRows.map((row) =>
        nextUpdates[row.line]?.action === nextActions[row.line]
          ? nextUpdates[row.line]
          : nextActions[row.line],
      ),
    });
  const signature = signatureFor(actions, updates);
  const latestSignature = useRef(signature);
  useEffect(() => {
    latestSignature.current = signature;
  }, [signature]);
  const preview = checked?.signature === signature ? checked.value : null;
  const summary = preview
    ? importSummary(activeRows, preview, actions, receptions.length ? rowAllocations : undefined)
    : null;
  const canCheck = checkRows.length > 0;
  const hasLocalErrors = activeRows.some((row) => row.errors.length > 0);
  function rowStatus(row: CoupleRow) {
    if (excluded.has(row.line)) return "Đã loại";
    if (
      row.errors.length ||
      preview?.errors.some((issue) => issue.rowNumber === row.line) ||
      serverErrors[row.line]?.length
    )
      return "Lỗi";
    if (!preview) return canCheck ? "Đang kiểm tra" : "Chờ sửa dữ liệu";
    if (actions[row.line] === "SKIP") return "Bỏ qua";
    const check = preview.rows.find((item) => item.rowNumber === row.line);
    if (check?.status === "NEED_DECISION")
      return actions[row.line] ? "Đã chọn tạo riêng" : "Cần quyết định";
    return check?.status === "WARNING" || row.warnings.length ? "Cảnh báo" : "Khách mới";
  }
  async function check() {
    if (!onCheck || !canCheck || checking) return;
    const source = signature;
    setChecking(true);
    setFailedCheck(null);
    setError("");
    try {
      const value = await onCheck(
        checkRows,
        checkRows.flatMap((row): PlanningImportDecision[] => {
          const action = actions[row.line];
          const decision = updates[row.line];
          if (decision?.action === action && decision) return [decision];
          return action ? [{ rowNumber: row.line, action }] : [];
        }),
        rowAllocations,
        defaultReceptionIds,
      );
      if (latestSignature.current !== source) return;
      const next = importActions(value, { singleReceptionMode });
      // Preserve decisions only for rows whose candidates/diffs have not changed.
      const rowValues = Object.fromEntries(
        checkRows.map((row) => [row.line, JSON.stringify([row.values, row.people])]),
      );
      if (previousCheck.current)
        for (const row of value.rows) {
          const action = actions[row.rowNumber];
          if (
            previousCheck.current.rowValues[row.rowNumber] === rowValues[row.rowNumber] &&
            JSON.stringify(row) ===
              JSON.stringify(
                previousCheck.current.value.rows.find((old) => old.rowNumber === row.rowNumber),
              ) &&
            action
          )
            next[row.rowNumber] = action;
        }
      previousCheck.current = { rowValues, value };
      setActions(next);
      setChecked({ signature: source, value });
      setServerErrors({});
      if (value.errors.length)
        setError("Có dòng bị máy chủ từ chối. Sửa hoặc loại dòng đó rồi kiểm tra lại.");
    } catch {
      if (latestSignature.current !== source) return;
      setFailedCheck(source);
      setError("Không kiểm tra được danh sách. File và lựa chọn vẫn được giữ; hãy thử lại.");
    } finally {
      setChecking(false);
    }
  }
  const autoCheck = useEffectEvent(() => {
    void check();
  });
  const hasCheck = !!onCheck;
  useEffect(() => {
    if (
      !hasCheck ||
      !canCheck ||
      busy ||
      saving ||
      checking ||
      completed ||
      uncertain ||
      preview ||
      failedCheck === signature
    )
      return;
    const timer = window.setTimeout(() => autoCheck(), 600);
    return () => window.clearTimeout(timer);
  }, [
    hasCheck,
    canCheck,
    busy,
    saving,
    checking,
    completed,
    uncertain,
    preview,
    failedCheck,
    signature,
  ]);
  async function submit() {
    if (!onImport || saving) return;
    if (!uncertain) {
      if (
        !preview?.previewToken ||
        !summary ||
        summary.unresolved ||
        summary.overQuota ||
        !canCheck ||
        hasLocalErrors ||
        preview.errors.length
      )
        return;
      submitted.current = {
        ...importBody(activeRows, rowAllocations, defaultReceptionIds),
        previewToken: preview.previewToken,
        decisions: activeRows.flatMap((row) => {
          const action = actions[row.line];
          const decision = updates[row.line];
          if (decision?.action === action && decision) return [decision];
          return action ? [{ rowNumber: row.line, action }] : [];
        }),
      };
    }
    if (!submitted.current) return;
    setSaving(true);
    setError("");
    setServerErrors({});
    try {
      const importResult = await onImport(submitted.current);
      setUncertain(false);
      if (singleReceptionMode) {
        setCompleted(importResult);
      } else {
        onClose();
      }
    } catch (e) {
      const issues: Record<number, string[]> = {};
      if (e instanceof ApiError)
        for (const key of Object.keys(e.fieldErrors)) {
          const match = /^rows\.(\d+)\.(\w+)$/.exec(key);
          if (match)
            (issues[Number(match[1])] ??= []).push(
              t("errors.rowField", {
                field: t(`fields.${match[2] ?? "rows"}`, { defaultValue: match[2] }),
              }),
            );
        }
      setServerErrors(issues);
      if (
        !(e instanceof ApiError) ||
        e.status === 0 ||
        e.status >= 500 ||
        e.code === "invalid-response"
      )
        setUncertain(true);
      else {
        setUncertain(false);
        if (e.status === 409) setChecked(null);
      }
      setError(
        sharedGuestQuotaError(e, language) ??
          (Object.keys(issues).length
            ? t("errors.savedNone")
            : e instanceof ApiError && e.status === 409
              ? "Danh sách hoặc quota đã đổi. Kiểm tra lại ngay bên dưới; file và lựa chọn vẫn được giữ."
              : e instanceof ApiError && e.status === 403
                ? "Bạn không còn đủ quyền hoặc quota để import. Kiểm tra quyền và kiểm tra lại danh sách."
                : t("errors.retry")),
      );
    } finally {
      setSaving(false);
    }
  }
  async function choose(file?: File) {
    if (!file) return;
    if (needsReception) {
      setError("Vui lòng chọn tiệc mời khách trước khi import.");
      return;
    }
    setFailedCheck(null);
    setExcluded(new Set());
    setChecked(null);
    setActions({});
    setServerErrors({});
    const id = ++request.current;
    setError("");
    setRows(null);
    setSeating(false);
    setFilename(file.name);
    if (!/\.(csv|xlsx)$/i.test(file.name)) {
      setBusy(false);
      setError(t("errors.fileType"));
      return;
    }
    if (!file.size || file.size > 5 * 1024 * 1024) {
      setBusy(false);
      setError(t("errors.fileSize"));
      return;
    }
    setBusy(true);
    try {
      const data = await readCoupleFile(file, { singleReceptionOnly: singleReceptionMode });
      if (id !== request.current) return;
      setRows(data);
      setRowAllocations(buildRowAllocations(data, defaultReceptionIds));
    } catch (readError) {
      if (id === request.current)
        setError(
          readError instanceof Error && readError.message
            ? readError.message
            : t("errors.readFile"),
        );
    } finally {
      if (id === request.current) setBusy(false);
    }
  }
  const valid = rows?.filter((row) => !row.errors.length) ?? [];
  const total = valid.reduce((sum, row) => sum + (row.expected ?? 0), 0);
  function setSide(line: number, side: string) {
    if (rows)
      setRows(
        validateCoupleRows(
          rows.map((row) => {
            if (row.line !== line) return row;
            const values = [...row.values];
            values[3] = side;
            return { ...row, values };
          }),
        ),
      );
  }
  const normalizedRows = rows?.map((row) => {
    const values = [...row.values];
    values[4] = findGroup(values[4] ?? "", catalog) ?? values[4] ?? "";
    return { ...row, values };
  });
  const localizeRowMessage = (message: string) => {
    const key = rowMessageKeys[message];
    return key ? t(`validation.${key}`) : message;
  };
  const headerLabels: Record<string, string> = {
    "Tên người nhận": t("fields.recipientName"),
    "Danh xưng": t("fields.honorific"),
    "Tổng người dự kiến": t("fields.expectedPeople"),
    "Phía khách mời": t("fields.side"),
    "Nhóm khách": t("fields.group"),
    SĐT: t("fields.phone"),
    "Ghi chú": t("fields.note"),
    Email: t("fields.email"),
  };
  const translatedSide = (value: string) =>
    ({ "Nhà gái": t("enums.bride"), "Nhà trai": t("enums.groom"), Chung: t("enums.shared") })[
      value
    ] ?? value;
  if (completed)
    return (
      <section
        data-guest-import
        aria-label="Kết quả import"
        className="space-y-4 rounded-xl border p-6"
      >
        <h2 className="text-xl font-semibold">
          {lockedReception ? `Import hoàn tất · ${lockedReception.name}` : "Import hoàn tất"}
        </h2>
        <p>
          {singleReceptionMode
            ? `Đã tạo ${completed.createdGuestCount} nhóm khách (${completed.createdPlaceCount} suất); bỏ qua ${completed.skippedCount + excluded.size} nhóm.`
            : `Đã tạo ${completed.createdGuestCount} lời mời / ${completed.createdPlaceCount} suất; bỏ qua ${completed.skippedCount + excluded.size} dòng; cập nhật ${completed.updatedGuestCount ?? 0} khách; không thay đổi ${completed.noChangeCount ?? 0} dòng; ${(completed.tasks ?? []).length} việc cần xử lý.`}
        </p>
        <ul>
          {completed.items.map((item) => (
            <li key={item.rowNumber}>
              Dòng {item.rowNumber}: đã tạo lời mời — {item.expectedPeople} suất
            </li>
          ))}
          {(completed.updated ?? []).map((item) => (
            <li key={item.rowNumber}>
              Dòng {item.rowNumber}: đã cập nhật khách — {item.expectedPeople} suất
            </li>
          ))}
          {(completed.noChange ?? []).map((item) => (
            <li key={item.rowNumber}>Dòng {item.rowNumber}: không thay đổi</li>
          ))}
          {completed.skipped.map((item) => (
            <li key={item.rowNumber}>Dòng {item.rowNumber}: đã bỏ qua, guest cũ không đổi</li>
          ))}
          {[...excluded].map((line) => (
            <li key={line}>Dòng {line}: đã bỏ qua</li>
          ))}
        </ul>
        {(completed.tasks ?? []).length > 0 && (
          <div className="space-y-2">
            <h3 className="font-semibold">Việc cần xử lý sau Import</h3>
            {completed.tasks.map((task) => (
              <div key={task.id} className="rounded border p-3">
                <strong>{task.recipientName}</strong>
                <p>{task.reason}</p>
                <a className="underline" href={task.path}>
                  Mở{" "}
                  {task.kind === "SEATING"
                    ? "xếp bàn"
                    : task.kind === "RSVP"
                      ? "RSVP"
                      : "gửi thiệp"}
                </a>
              </div>
            ))}
          </div>
        )}
        <Button onClick={onClose}>Đóng và xem danh sách khách</Button>
      </section>
    );
  if (uncertain)
    return (
      <section
        data-guest-import
        aria-label="Chưa rõ kết quả import"
        className="space-y-4 rounded-xl border p-6"
      >
        <p>
          Chưa xác nhận được kết quả lần gửi. File và lựa chọn vẫn được giữ. Bấm thử lại để nhận kết
          quả của đúng lần gửi đó.
        </p>
        <Button disabled={saving} onClick={() => void submit()}>
          {saving ? "Đang kiểm tra kết quả…" : "Thử lại lần gửi trước"}
        </Button>
      </section>
    );
  if (onImport && rows)
    return (
      <fieldset data-guest-import disabled={saving} className="min-w-0">
        <PlanningImportReview
          rows={reviewRows}
          filename={filename}
          preview={preview}
          actions={actions}
          updates={updates}
          receptions={receptions}
          rowAllocations={rowAllocations}
          defaultReceptionIds={defaultReceptionIds}
          onChangeRowAllocation={(line, receptionId, expectedPeople) => {
            setRowAllocations((prev) => {
              const current = prev[line] ?? [];
              const filtered = current.filter((a) => a.receptionId !== receptionId);
              if (expectedPeople !== null && expectedPeople >= 1) {
                const people = rows.find((row) => row.line === line)?.people;
                const members =
                  current.find((allocation) => allocation.receptionId === receptionId)
                    ?.memberRowNumbers ?? people?.map((person) => person.line);
                filtered.push({
                  receptionId,
                  expectedPeople: Math.min(12, expectedPeople),
                  ...(members ? { memberRowNumbers: members } : {}),
                });
              }
              return { ...prev, [line]: filtered };
            });
          }}
          onChangeMembers={(line, receptionId, memberRowNumbers) =>
            setRowAllocations((current) => ({
              ...current,
              [line]: (current[line] ?? []).map((allocation) =>
                allocation.receptionId === receptionId
                  ? { ...allocation, memberRowNumbers }
                  : allocation,
              ),
            }))
          }
          onEditGroup={(line, people: ImportPerson[]) => {
            const current = rows.find((row) => row.line === line);
            if (!current) return;
            const sourceErrors = current.sourceErrors?.filter(
              (message) =>
                !message.includes("Người đại diện") &&
                people.some((person) => message.startsWith(`Dòng ${person.line}:`)),
            );
            const revised = groupImportRow(line, current.groupCode, people, sourceErrors);
            setRows(rows.map((row) => (row.line === line ? revised : row)));
            const validLines = new Set(people.map((person) => person.line));
            setRowAllocations((previous) => ({
              ...previous,
              [line]: (previous[line] ?? []).map((allocation) => ({
                ...allocation,
                memberRowNumbers: allocation.memberRowNumbers?.filter((memberLine) =>
                  validLines.has(memberLine),
                ),
              })),
            }));
            setActions((previous) => {
              const next = { ...previous };
              delete next[line];
              return next;
            });
            setUpdates((previous) => {
              const next = { ...previous };
              delete next[line];
              return next;
            });
            setServerErrors((previous) => ({ ...previous, [line]: [] }));
          }}
          onRepairGroupCode={(line, code) => {
            const row = rows.find((item) => item.line === line);
            if (!row?.sourcePerson) return;
            const target =
              code === undefined ? undefined : rows.find((item) => item.groupCode === code);
            const person = { ...row.sourcePerson, values: row.values };
            const members = [...(target?.people ?? []), person];
            const remaining = [
              ...(target?.sourceErrors ?? []),
              ...(row.sourceErrors ?? []).filter(
                (issue) => !issue.includes("Mã nhóm") && !issue.includes("Người đại diện"),
              ),
            ];
            const revised = groupImportRow(target?.line ?? line, code, members, remaining);
            const changed = rows.flatMap((item) =>
              item.line === revised.line ? [revised] : item.line === line ? [] : [item],
            );
            setRows(changed);
            setRowAllocations((previous) => {
              const old = previous[revised.line] ?? [];
              const current = old.length
                ? old.map((allocation) => ({
                    ...allocation,
                    memberRowNumbers:
                      code === undefined
                        ? undefined
                        : [...(allocation.memberRowNumbers ?? []), person.line],
                  }))
                : (buildRowAllocations([revised], defaultReceptionIds)[revised.line] ?? []);
              return { ...previous, [revised.line]: current };
            });
            setActions((previous) => {
              const next = { ...previous };
              delete next[line];
              delete next[revised.line];
              return next;
            });
            setUpdates((previous) => {
              const next = { ...previous };
              delete next[line];
              delete next[revised.line];
              return next;
            });
            setServerErrors((previous) => ({ ...previous, [line]: [], [revised.line]: [] }));
          }}
          onApplyDefaultReceptions={(nextDefaults) => {
            setDefaultReceptionIds(nextDefaults);
            if (rows) setRowAllocations(buildRowAllocations(rows, nextDefaults));
          }}
          onUpdate={async (decision, memberAllocation) => {
            if (!onCheck) return ["Không thể kiểm tra thay đổi lúc này."];
            const allocations = memberAllocation
              ? {
                  ...rowAllocations,
                  [decision.rowNumber]: (rowAllocations[decision.rowNumber] ?? []).map(
                    (allocation) =>
                      allocation.receptionId === memberAllocation.receptionId
                        ? { ...allocation, memberRowNumbers: memberAllocation.memberRowNumbers }
                        : allocation,
                  ),
                }
              : rowAllocations;
            const nextUpdates = { ...updates, [decision.rowNumber]: decision };
            const nextActions = { ...actions, [decision.rowNumber]: decision.action };
            const decisions = checkRows.flatMap((row): PlanningImportDecision[] => {
              const action = nextActions[row.line];
              const update = nextUpdates[row.line];
              if (update?.action === action && update) return [update];
              return action ? [{ rowNumber: row.line, action }] : [];
            });
            const value = await onCheck(checkRows, decisions, allocations, defaultReceptionIds);
            if (latestSignature.current !== signature)
              return ["Danh sách đã thay đổi. Vui lòng thử lại."];
            const errors = value.errors
              .filter((issue) => issue.rowNumber === decision.rowNumber || issue.rowNumber === 0)
              .map((issue) => issue.message);
            if (errors.length) return [...new Set(errors)];
            if (!value.previewToken) return ["Không thể kiểm tra thay đổi. Vui lòng thử lại."];
            // Store the same allocation and decision that the server used to sign the preview.
            if (memberAllocation) setRowAllocations(allocations);
            setUpdates(nextUpdates);
            setActions(nextActions);
            setChecked({ signature: signatureFor(nextActions, nextUpdates, allocations), value });
            setServerErrors({});
            setFailedCheck(null);
            setError("");
            return [];
          }}
          onUpdateBatch={async (batch) => {
            if (!onCheck || !batch.length) return [];
            const nextUpdates = { ...updates };
            const nextActions = { ...actions };
            for (const decision of batch) {
              nextUpdates[decision.rowNumber] = decision;
              nextActions[decision.rowNumber] = decision.action;
            }
            const decisions = checkRows.flatMap((row): PlanningImportDecision[] => {
              const action = nextActions[row.line];
              const update = nextUpdates[row.line];
              if (update?.action === action && update) return [update];
              return action ? [{ rowNumber: row.line, action }] : [];
            });
            const value = await onCheck(checkRows, decisions, rowAllocations, defaultReceptionIds);
            if (latestSignature.current !== signature)
              return ["Danh sách đã thay đổi. Vui lòng thử lại."];
            const rowSet = new Set(batch.map((d) => d.rowNumber));
            const errors = value.errors
              .filter((issue) => rowSet.has(issue.rowNumber) || issue.rowNumber === 0)
              .map((issue) => issue.message);
            if (errors.length) return [...new Set(errors)];
            if (!value.previewToken) return ["Không thể kiểm tra thay đổi. Vui lòng thử lại."];
            setUpdates(nextUpdates);
            setActions(nextActions);
            setChecked({ signature: signatureFor(nextActions, nextUpdates), value });
            setServerErrors({});
            setFailedCheck(null);
            setError("");
            return [];
          }}
          excluded={excluded}
          serverErrors={serverErrors}
          checking={checking}
          failedCheck={failedCheck === signature}
          saving={saving}
          error={error}
          weddingTitle={weddingTitle}
          isMock={isMock}
          singleReceptionMode={singleReceptionMode}
          targetReceptionName={lockedReception?.name}
          onEdit={(line, values) => {
            const old = rows.find((row) => row.line === line);
            if (old && JSON.stringify(old.values) === JSON.stringify(values)) return;
            setRows(
              rows.map((row) => {
                if (row.line !== line) return row;
                if (row.people)
                  return groupImportRow(
                    line,
                    row.groupCode,
                    row.people.map((person) =>
                      person.representative ? { ...person, values } : person,
                    ),
                    row.sourceErrors,
                  );
                return { ...row, ...validateCoupleRows([{ line, values }])[0] };
              }),
            );
            setExcluded((previous) => {
              const next = new Set(previous);
              next.delete(line);
              return next;
            });
            setActions((previous) => {
              const next = { ...previous };
              delete next[line];
              return next;
            });
            setServerErrors((previous) => ({ ...previous, [line]: [] }));
            setFailedCheck(null);
          }}
          onSkip={(row) => {
            if (
              row.errors.length ||
              serverErrors[row.line]?.length ||
              preview?.errors.some((issue) => issue.rowNumber === row.line) ||
              !preview?.rows.some((item) => item.rowNumber === row.line)
            )
              setExcluded((previous) => new Set([...previous, row.line]));
            else setActions((previous) => ({ ...previous, [row.line]: "SKIP" }));
          }}
          onRestore={(row) => {
            if (excluded.has(row.line))
              setExcluded((previous) => {
                const next = new Set(previous);
                next.delete(row.line);
                return next;
              });
            else
              setActions((previous) => {
                const next = { ...previous };
                if (
                  preview?.rows.find((item) => item.rowNumber === row.line)?.status ===
                  "NEED_DECISION"
                )
                  delete next[row.line];
                else next[row.line] = "CREATE_SEPARATE";
                return next;
              });
          }}
          onSkipExact={() =>
            setActions((previous) => ({
              ...previous,
              ...Object.fromEntries(
                preview?.rows
                  .filter((row) =>
                    row.reasons.some((reason) => reason.startsWith("EXACT_DUPLICATE")),
                  )
                  .map((row) => [row.rowNumber, "SKIP"]) ?? [],
              ),
            }))
          }
          onAcceptNameMatches={(lines) =>
            setActions((previous) => ({
              ...previous,
              ...Object.fromEntries(lines.map((line) => [line, "CREATE_SEPARATE" as const])),
            }))
          }
          onRestart={() => {
            request.current++;
            setRows(null);
            setFilename("");
            setChecked(null);
            setExcluded(new Set());
            setActions({});
            setUpdates({});
            setServerErrors({});
            setFailedCheck(null);
            setError("");
            previousCheck.current = null;
            submitted.current = null;
          }}
          onClose={onClose}
          onSubmit={() => void submit()}
          onRetry={() => void check()}
        />
      </fieldset>
    );
  if (seating && normalizedRows)
    return <CoupleSeatingPreview rows={normalizedRows} onBack={() => setSeating(false)} />;
  return (
    <fieldset
      data-guest-import={onImport ? "" : undefined}
      disabled={saving}
      className="min-w-0 space-y-6"
    >
      <Button variant="ghost" onClick={onClose}>
        <ArrowLeft /> {t("headerBack")}
      </Button>
      <header className="space-y-3">
        <h1 className="font-serif text-3xl sm:text-4xl">
          {lockedReception ? `Nhập khách mời · ${lockedReception.name}` : "Nhập khách mời"}
        </h1>
        {lockedReception && (
          <p className="inline-flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2 text-sm font-medium text-primary">
            <CalendarHeart className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Tiệc đích: <strong>{lockedReception.name}</strong> (mặc định{" "}
              {lockedReception.defaultPartySlots ?? 1} suất/nhóm khi để trống)
            </span>
          </p>
        )}
      </header>
      {!singleReceptionMode && receptions.length > 0 && (
        <section
          className={`space-y-3 rounded-2xl border p-5 sm:p-6 ${
            needsReception && error ? "border-red-300 bg-red-50/40" : "bg-card"
          }`}
        >
          <div>
            <h2 className="text-base font-semibold text-foreground">Chọn tiệc mời khách</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Chọn một tiệc để phân bổ khách từ file Excel.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {receptions.map((rec) => {
              const checked = defaultReceptionIds[0] === rec.id;
              const label = rec.name;
              return (
                <label
                  key={rec.id}
                  className={`inline-flex cursor-pointer items-center gap-2.5 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors ${
                    checked
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-foreground hover:border-primary/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="import-target-reception"
                    className="sr-only"
                    disabled={busy}
                    checked={checked}
                    onChange={() => {
                      setDefaultReceptionIds([rec.id]);
                      setError("");
                    }}
                  />
                  <CalendarHeart
                    className={`size-4 shrink-0 ${checked ? "text-primary" : "text-muted-foreground"}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                  <span
                    aria-hidden="true"
                    className={`ml-1 flex size-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                      checked ? "bg-primary text-white" : "bg-muted-foreground/25"
                    }`}
                  >
                    {checked && <Check className="size-3 stroke-[3]" />}
                  </span>
                </label>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            {(() => {
              const selectedRec = receptions.find((r) => r.id === defaultReceptionIds[0]);
              if (!selectedRec) return "Chưa chọn tiệc · Cần chọn 1 tiệc để tiếp tục.";
              const selectedLabel = selectedRec.name;
              return `Đã chọn ${selectedLabel} · Có thể đổi lại trước khi nhập.`;
            })()}
          </p>
        </section>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <section
          className="space-y-5 rounded-2xl border bg-card p-6 sm:p-8"
          aria-labelledby="sample-title"
        >
          <FileSpreadsheet className="size-8 text-primary" />
          <h2 id="sample-title" className="font-serif text-2xl">
            Mẫu danh sách khách
          </h2>
          <Button asChild>
            <a href="/templates/khach-moi.xlsx" download>
              <Download /> Tải mẫu Excel
            </a>
          </Button>
        </section>
        <section
          aria-labelledby="upload-title"
          className={`flex flex-col justify-center rounded-2xl border-2 border-dashed p-6 text-center sm:p-8 ${dragging ? "border-primary bg-primary/5" : "border-border bg-card"}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null))
              setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer.files.length !== 1) setError(t("errors.oneFile"));
            else void choose(event.dataTransfer.files[0]);
          }}
        >
          <Upload className="mx-auto mb-4 size-8 text-primary" />
          <h2 id="upload-title" className="font-serif text-2xl">
            {t("previewTitle")}
          </h2>
          <p className="mb-5 mt-2 text-sm text-muted-foreground">
            {t("dropFile")}
            <br />
            {t("fileLimits")}
          </p>
          <Button
            variant="outline"
            className="mx-auto"
            disabled={busy}
            onClick={() => {
              if (needsReception) {
                setError("Vui lòng chọn tiệc mời khách trước khi import.");
                return;
              }
              input.current?.click();
            }}
          >
            {busy ? t("readingFile") : t("chooseFile")}
          </Button>
          <input
            ref={input}
            type="file"
            disabled={busy}
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            aria-label={t("chooseFileAria")}
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </section>
      </div>
      <details className="group rounded-xl border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-medium">
          Hướng dẫn điền file
          <ChevronDown
            aria-hidden="true"
            className="size-4 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="space-y-4 border-t p-4">
          <p className="text-sm text-muted-foreground">
            Giữ nguyên tên và thứ tự 10 cột trong mẫu. Chỉ cần họ và tên. File CSV/XLSX tối đa 5 MB
            và 500 dòng khách.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr>
                  <th className="p-2">Cột</th>
                  <th className="p-2">Cách điền</th>
                  <th className="p-2">Ví dụ</th>
                </tr>
              </thead>
              <tbody>
                {importGuide.map(([name, description, example]) => (
                  <tr key={name} className="border-t align-top">
                    <th scope="row" className="p-2 font-medium">
                      {name}
                    </th>
                    <td className="p-2">{description}</td>
                    <td className="p-2">{example}</td>
                  </tr>
                ))}
                <tr className="border-t align-top">
                  <th scope="row" className="p-2 font-medium">
                    Mã nhóm
                  </th>
                  <td className="p-2">
                    Số nguyên dương. Người cùng mã nhận chung một lời mời. Để trống nếu mời riêng.
                  </td>
                  <td className="p-2">1</td>
                </tr>
                <tr className="border-t align-top">
                  <th scope="row" className="p-2 font-medium">
                    Người đại diện
                  </th>
                  <td className="p-2">Chọn Có ở đúng một người của mỗi nhóm có mã.</td>
                  <td className="p-2">Có</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted-foreground">
            Sau khi chọn file, hệ thống tự kiểm tra và hiển thị dòng lỗi hoặc nghi trùng. Bạn có thể
            sửa, loại dòng, chọn bỏ qua hoặc tạo lời mời riêng. Chỉ khi bấm Xác nhận import thì dữ
            liệu mới được lưu; khách đã có không bị sửa.
          </p>
        </div>
      </details>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-card p-4 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {rows && (
        <section
          className="space-y-4 rounded-2xl border bg-card p-5"
          aria-label={t("previewResult")}
        >
          <h2 className="break-all font-serif text-2xl">
            {t("previewResult")} · {filename}
          </h2>
          <p role="status" className="text-sm">
            {t("validRows", { count: formatNumber(valid.length, language) })} ·{" "}
            {t("expectedTotal", { count: formatNumber(total, language) })} ·{" "}
            {t("invalidRows", { count: formatNumber(rows.length - valid.length, language) })} ·{" "}
            {t("invalidRowsNote")}
          </p>
          <div className="max-h-96 overflow-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="sticky top-0 bg-muted">
                <tr>
                  {[
                    t("columnRow"),
                    ...coupleHeaders.map((header) => headerLabels[header] ?? header),
                    t("checkColumn"),
                  ].map((h) => (
                    <th key={h} scope="col" className="p-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr className="border-t align-top" key={row.line}>
                    <td className="p-3">
                      {formatNumber(row.line, language)}
                      {onImport && (
                        <label className="mt-2 block text-xs">
                          <input
                            type="checkbox"
                            aria-label={`Loại dòng ${row.line}`}
                            checked={excluded.has(row.line)}
                            onChange={(event) => {
                              const next = new Set(excluded);
                              if (event.target.checked) next.add(row.line);
                              else next.delete(row.line);
                              setExcluded(next);
                            }}
                          />{" "}
                          Loại dòng
                        </label>
                      )}
                    </td>
                    {coupleHeaders.map((h, i) => (
                      <td key={h} className="max-w-64 break-words p-3">
                        {i === 3 ? (
                          <select
                            className="h-9 rounded-lg border bg-background px-2 text-xs"
                            aria-label={`${t("fields.side")} ${formatNumber(row.line, language)}`}
                            value={row.values[3] ?? ""}
                            onChange={(e) => setSide(row.line, e.target.value)}
                          >
                            <option value="">{t("unknownSide")}</option>
                            {row.values[3] &&
                              !["Nhà gái", "Nhà trai", "Chung"].includes(row.values[3]) && (
                                <option value={row.values[3]}>
                                  {translatedSide(row.values[3])} {t("invalidValue")}
                                </option>
                              )}
                            {["Nhà gái", "Nhà trai", "Chung"].map((label) => (
                              <option key={label} value={label}>
                                {translatedSide(label)}
                              </option>
                            ))}
                          </select>
                        ) : onImport && i === 4 ? (
                          <select
                            aria-label={`${headerLabels[h] ?? h} ${formatNumber(row.line, language)}`}
                            className="w-36 rounded border bg-background p-2"
                            value={row.values[i] ?? ""}
                            onChange={(event) =>
                              setRows(
                                validateCoupleRows(
                                  rows.map((r) =>
                                    r.line === row.line
                                      ? {
                                          ...r,
                                          values: r.values.map((value, index) =>
                                            index === 4 ? event.target.value : value,
                                          ),
                                        }
                                      : r,
                                  ),
                                ),
                              )
                            }
                          >
                            <option value="">Khác (mặc định)</option>
                            {row.values[4] && !findGroup(row.values[4], catalog) && (
                              <option value={row.values[4]}>{row.values[4]} — không hợp lệ</option>
                            )}
                            {catalog.map((label) => (
                              <option key={label} value={label}>
                                {label}
                              </option>
                            ))}
                          </select>
                        ) : onImport ? (
                          <input
                            aria-label={`${headerLabels[h] ?? h} ${formatNumber(row.line, language)}`}
                            className="w-36 rounded border bg-background p-2"
                            value={row.values[i] ?? ""}
                            onChange={(e) => {
                              setRows(
                                validateCoupleRows(
                                  rows.map((r) =>
                                    r.line === row.line
                                      ? {
                                          ...r,
                                          values: r.values.map((v, index) =>
                                            index === i ? e.target.value : v,
                                          ),
                                        }
                                      : r,
                                  ),
                                ),
                              );
                              setServerErrors((current) => ({ ...current, [row.line]: [] }));
                            }}
                          />
                        ) : i === 2 && row.defaulted ? (
                          t("defaultValue")
                        ) : (
                          row.values[i] || "—"
                        )}
                      </td>
                    ))}
                    <td className="min-w-52 p-3">
                      {onImport && (
                        <span className="mb-2 inline-block rounded bg-muted px-2 py-1 text-xs font-semibold">
                          {rowStatus(row)}
                        </span>
                      )}
                      {excluded.has(row.line) && <p>Đã loại khỏi lần import này.</p>}
                      {preview?.errors
                        .filter((issue) => issue.rowNumber === row.line)
                        .map((issue) => (
                          <p key={`${issue.field}-${issue.code}`} className="text-destructive">
                            Máy chủ từ chối {headerLabels[issue.field] ?? issue.field}; sửa hoặc
                            loại dòng.
                          </p>
                        ))}
                      {serverErrors[row.line]?.map((message) => (
                        <p key={message} className="text-destructive">
                          {localizeRowMessage(message)}
                        </p>
                      ))}
                      {row.errors.map((message) => (
                        <p key={message} className="text-destructive">
                          {localizeRowMessage(message)}
                        </p>
                      ))}
                      {row.warnings.map((message) => (
                        <p key={message} className="text-amber-800">
                          {localizeRowMessage(message)}
                        </p>
                      ))}
                      {row.values[4] && !findGroup(row.values[4], catalog) && (
                        <p className="text-amber-800">{t("unknownGroup")}</p>
                      )}
                      {!onImport &&
                        !row.errors.length &&
                        !serverErrors[row.line]?.length &&
                        !row.warnings.length &&
                        (!row.values[4] || !!findGroup(row.values[4], catalog)) && (
                          <span className="text-emerald-700">{t("valid")}</span>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="max-w-xl text-sm text-muted-foreground">
              {onImport ? t("importReview") : t("demoReview")}
            </p>
            <Button
              aria-label={onImport ? "Xác nhận import" : undefined}
              disabled={
                saving ||
                busy ||
                (onImport
                  ? !canCheck ||
                    !preview?.previewToken ||
                    !!preview.errors.length ||
                    !summary ||
                    !!summary.unresolved ||
                    summary.overQuota
                  : !valid.length || total > 500)
              }
              onClick={() => (onImport ? void submit() : setSeating(true))}
            >
              {onImport ? (
                saving ? (
                  t("importing")
                ) : !canCheck ? (
                  "Sửa hoặc loại dòng lỗi"
                ) : !preview ? (
                  "Đang kiểm tra danh sách…"
                ) : summary?.unresolved ? (
                  "Chọn cách xử lý dòng trùng"
                ) : !summary?.created ? (
                  `Xác nhận bỏ qua ${summary?.skipped ?? 0} dòng`
                ) : (
                  t("importButton", {
                    recipients: formatNumber(summary?.created ?? 0, language),
                    guests: formatNumber(summary?.places ?? 0, language),
                  })
                )
              ) : (
                <>
                  <Armchair /> {t("trySeating")}
                </>
              )}
            </Button>
          </div>
          {!onImport && total > 500 && (
            <p className="text-xs text-muted-foreground">{t("demoLimit")}</p>
          )}
        </section>
      )}
    </fieldset>
  );
}
