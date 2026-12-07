"use client";

import { useState } from "react";
import { AlertCircle, Check, ChevronDown, ChevronUp, User, UserPlus } from "lucide-react";
import type {
  PlanningImportDecision,
  PlanningImportPreview,
  PlanningImportReceptionAllocation,
} from "../api/planning.api";
import type { CoupleRow } from "../utils/couple-import";
import { importDuplicateContext } from "../utils/planning-import-review";
import { updateFields, updateValue } from "./planning-import-update";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { receptionLabels, type Reception } from "@/shared/api/receptions";

function normalizeName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function receptionTypeLabel(type: string) {
  return receptionLabels[type as keyof typeof receptionLabels] ?? "Tiệc mặc định";
}

export function PlanningImportDuplicate({
  row,
  check,
  currentAction,
  currentDecision,
  receptions = [],
  allocations = [],
  onUpdate,
  onAllocate,
  hasReceptions = true,
  allocationError,
  onCreate,
  onSkip,
  busy = false,
}: {
  row: CoupleRow;
  check: PlanningImportPreview["rows"][number];
  currentAction?: string;
  currentDecision?: PlanningImportDecision;
  receptions?: Reception[];
  allocations?: PlanningImportReceptionAllocation[];
  onUpdate: () => void;
  onAllocate?: (
    targetId: string,
    addMissingMembers: boolean,
    memberId?: string,
    addMissingMemberRowNumbers?: number[],
  ) => void;
  hasReceptions?: boolean;
  allocationError?: string;
  onCreate: () => void;
  onSkip: () => void;
  busy?: boolean;
}) {
  const conflictingContacts = check.reasons.includes("CONFLICTING_IMPORT_CONTACTS");
  const context = importDuplicateContext(check, row);
  const guest = context.target?.guest;

  const allocateCandidates =
    onAllocate && !conflictingContacts
      ? context.candidates.filter(({ match }) => Boolean(match.guestId))
      : [];

  const options = [
    ...allocateCandidates.map(({ match }) => ({
      value: `allocate:${match.guestId}:${match.matchedMemberId ?? ""}`,
      kind: "allocate" as const,
      targetId: match.guestId!,
      memberId: match.matchedMemberId ?? undefined,
      title: allocateCandidates.length > 1 ? `Cùng nhóm ${match.recipientName}` : "Cùng nhóm khách",
      description: `Sử dụng nhóm ${match.recipientName}${match.guest?.phone ? ` (${match.guest.phone})` : ""} đã có.`,
      disabled: false,
    })),
    {
      value: "create",
      kind: "create" as const,
      title: "Nhóm khách khác",
      description: "Tạo nhóm mới, dù có thông tin trùng.",
      disabled: conflictingContacts,
    },
    {
      value: "skip",
      kind: "skip" as const,
      title: "Bỏ qua",
      description: "Không nhập nhóm này.",
      disabled: false,
    },
  ];

  // Existing & incoming member comparison
  const existingNames = guest?.memberNames?.length
    ? guest.memberNames
    : guest
      ? [guest.recipientName]
      : [];
  const existingNameKeys = new Set(existingNames.map(normalizeName));

  const representativeLine =
    row.people?.find((p) => p.representative)?.line ?? row.line;
  const payloadLine = (line: number) =>
    line === representativeLine ? row.line : line === row.line ? representativeLine : line;

  const incomingPeople = row.people?.length
    ? row.people.map((p) => ({
        line: p.line,
        payloadRow: payloadLine(p.line),
        name: p.values[0]?.trim() || "—",
        isRepresentative: Boolean(p.representative),
        isMatched: existingNameKeys.has(normalizeName(p.values[0] ?? "")),
      }))
    : [];

  const matchedIncoming = incomingPeople.filter((p) => p.isMatched);
  const missingIncoming = incomingPeople.filter((p) => !p.isMatched && !p.isRepresentative);

  const initialChoice = (() => {
    if (currentAction === "ALLOCATE_EXISTING" && currentDecision?.targetGuestId) {
      const targetVal = `allocate:${currentDecision.targetGuestId}:${currentDecision.targetMemberId ?? ""}`;
      if (options.some((o) => o.value === targetVal)) return targetVal;
      const byGuest = options.find(
        (o) => o.kind === "allocate" && o.targetId === currentDecision.targetGuestId,
      );
      if (byGuest) return byGuest.value;
    }
    if (currentAction === "CREATE_SEPARATE") return "create";
    if (currentAction === "SKIP") return "skip";
    return null;
  })();

  const initialSelectedNewLines = (() => {
    if (currentAction !== "ALLOCATE_EXISTING") return [];
    if (currentDecision?.addMissingMemberRowNumbers?.length) {
      return currentDecision.addMissingMemberRowNumbers;
    }
    if (currentDecision?.addMissingMembers) {
      return missingIncoming.map((m) => m.payloadRow);
    }
    return [];
  })();

  const [choice, setChoice] = useState<string | null>(initialChoice);
  const [showDetails, setShowDetails] = useState(false);
  const [selectedNewLines, setSelectedNewLines] = useState<number[]>(initialSelectedNewLines);

  const selectedOption = options.find((o) => o.value === choice);
  const missingReceptionsForAllocate = selectedOption?.kind === "allocate" && !hasReceptions;

  // Compute line range for header
  const allLines = row.people?.length ? row.people.map((p) => p.line) : [row.line];
  const minLine = Math.min(...allLines);
  const maxLine = Math.max(...allLines);
  const lineBadge = minLine === maxLine ? `Dòng ${minLine}` : `Dòng ${minLine}–${maxLine}`;

  // Reception summaries for the 2 compact cards
  const existingReceptions = guest?.existingReceptions ?? [];
  const existingRecText = existingReceptions.length
    ? existingReceptions
        .map((r) => `${receptionTypeLabel(r.receptionType)} - ${r.expectedPeople} suất`)
        .join(", ")
    : guest
      ? `${guest.expectedPeople} suất`
      : "—";

  const receptionById = new Map(receptions.map((r) => [r.id, r]));
  const incomingRecText = allocations.length
    ? allocations
        .map((a) => {
          const rec = receptionById.get(a.receptionId);
          return `${rec ? receptionTypeLabel(rec.type) : "Tiệc"} - ${a.expectedPeople} suất`;
        })
        .join(", ")
    : "Chưa chọn tiệc";

  const existingMemberCount = existingNames.length;
  const excelMemberCount = incomingPeople.length || 1;
  const incomingGroupLabel = updateValue("group", row.values[4] || "");
  const existingGroupLabel = guest ? updateValue("group", guest.group) : "—";

  // Live preview calculations when "Cùng nhóm khách" is selected
  const addedCount = selectedNewLines.length;
  const totalMembersAfter = existingMemberCount + addedCount;
  const selectedRecIds = new Set(allocations.map((a) => a.receptionId));
  const unchangedExistingRecs = existingReceptions.filter((r) => !selectedRecIds.has(r.receptionId));
  const existingRecMap = new Map(existingReceptions.map((r) => [r.receptionId, r]));

  const toggleNewMember = (payloadRow: number) => {
    setSelectedNewLines((prev) =>
      prev.includes(payloadRow) ? prev.filter((x) => x !== payloadRow) : [...prev, payloadRow],
    );
  };

  const allNewSelected =
    missingIncoming.length > 0 &&
    missingIncoming.every((m) => selectedNewLines.includes(m.payloadRow));

  return (
    <div className="mt-3.5 space-y-4 rounded-2xl border border-amber-200/80 bg-white p-4 text-xs text-foreground shadow-xs sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-foreground">
              {row.values[0] || guest?.recipientName || "Khách mời"}
            </p>
            <p className="mt-0.5 text-xs text-amber-800">
              {context.candidates[0]?.message ||
                "Có nhóm khách trùng tên trong hệ thống."}
            </p>
          </div>
        </div>
        <span className="text-xs font-medium text-muted-foreground">{lineBadge}</span>
      </div>

      {conflictingContacts && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-medium text-red-700">
          SĐT và email khớp hai người khác nhau. Hãy chỉnh dữ liệu trong Preview hoặc bỏ qua dòng này.
        </p>
      )}

      {/* 2 compact summary cards */}
      {guest && (
        <div className="space-y-2.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground">Nhóm đã có</p>
              <p className="mt-1 text-sm font-semibold text-foreground">{guest.recipientName}</p>
              <p className="mt-1 font-medium text-foreground">{existingMemberCount} thành viên</p>
              <p className="mt-0.5 text-muted-foreground">{existingRecText}</p>
              <p className="mt-0.5 text-muted-foreground">Nhóm {existingGroupLabel}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground">Nhóm trong Excel</p>
              <p className="mt-1 text-sm font-semibold text-foreground">
                {row.values[0] || guest.recipientName}
              </p>
              <p className="mt-1 font-medium text-foreground">{excelMemberCount} thành viên</p>
              <p className="mt-0.5 text-muted-foreground">{incomingRecText}</p>
              <p className="mt-0.5 text-muted-foreground">Nhóm {incomingGroupLabel}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            <span>Xem chi tiết thông tin khác nhau</span>
            {showDetails ? (
              <ChevronUp className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-3.5" aria-hidden="true" />
            )}
          </button>

          {showDetails && (
            <div className="overflow-x-auto rounded-xl border border-border bg-white">
              <table className="w-full text-left text-xs">
                <thead className="bg-rose-50/70">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Thông tin
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Khách đã có
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Dữ liệu Excel
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {updateFields
                    .filter(
                      ([field]) =>
                        ["recipientName", "phone", "email", "expectedPeople"].includes(field) ||
                        context.target?.differences.some((diff) => diff.field === field),
                    )
                    .map(([field, label, index]) => {
                      const diff = context.target?.differences.find((item) => item.field === field);
                      return (
                        <tr key={field} className="border-t border-border">
                          <th scope="row" className="px-3 py-2 font-medium text-muted-foreground">
                            {label}
                          </th>
                          <td className="max-w-64 break-words px-3 py-2">
                            {updateValue(field, guest[field])}
                          </td>
                          <td
                            className={cn(
                              "max-w-64 break-words px-3 py-2",
                              diff && "bg-rose-50/70 font-semibold text-primary",
                            )}
                          >
                            {diff ? updateValue(field, diff.incoming) : row.values[index] || "—"}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Decision radio cards */}
      <fieldset className="space-y-2 border-t border-border pt-3.5">
        <legend className="mb-2 text-xs font-semibold text-foreground">
          Đây có phải cùng một nhóm khách không?
        </legend>
        <div className="space-y-2">
          {options.map((option) => {
            const checked = choice === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors",
                  checked
                    ? "border-primary bg-primary/5"
                    : "border-border bg-card hover:border-primary/40",
                  option.disabled && "cursor-not-allowed opacity-55",
                )}
              >
                <input
                  type="radio"
                  name={`duplicate-${row.line}`}
                  value={option.value}
                  disabled={option.disabled}
                  checked={checked}
                  onChange={() => setChoice(option.value)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-full border",
                    checked
                      ? "border-primary bg-primary text-white"
                      : "border-muted-foreground/35 bg-muted-foreground/15",
                  )}
                >
                  {checked && <Check className="size-2.5 stroke-[3]" />}
                </span>
                <span>
                  <span className="block font-semibold text-foreground">{option.title}</span>
                  <span className="mt-0.5 block text-muted-foreground">{option.description}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Member check + Live preview when "Cùng nhóm khách" is selected */}
      {selectedOption?.kind === "allocate" && (
        <div className="space-y-4 border-t border-border pt-4">
          {incomingPeople.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-foreground">Kiểm tra thành viên</h4>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {matchedIncoming.length} thành viên đã được đối chiếu
                    {missingIncoming.length > 0
                      ? ` · ${missingIncoming.length} thành viên chưa có trong nhóm`
                      : ""}
                  </p>
                </div>
                {missingIncoming.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant={allNewSelected ? "default" : "outline"}
                    onClick={() =>
                      setSelectedNewLines(
                        allNewSelected ? [] : missingIncoming.map((m) => m.payloadRow),
                      )
                    }
                  >
                    {allNewSelected
                      ? `Bỏ chọn tất cả (${missingIncoming.length})`
                      : `Thêm tất cả (${missingIncoming.length})`}
                  </Button>
                )}
              </div>

              <div className="divide-y divide-border rounded-xl border border-border bg-card">
                {matchedIncoming.map((m) => (
                  <div
                    key={m.line}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <User className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <div>
                        <p className="font-medium text-foreground">{m.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {m.isRepresentative ? "Người đại diện" : "Thành viên đã có"}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <Check className="size-3.5" aria-hidden="true" />
                      Đã có
                    </span>
                  </div>
                ))}

                {missingIncoming.map((m) => {
                  const willAdd = selectedNewLines.includes(m.payloadRow);
                  return (
                    <div
                      key={m.line}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <UserPlus
                          className="size-4 shrink-0 text-amber-600"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-medium text-foreground">{m.name}</p>
                          <p className="text-[11px] text-muted-foreground">Chưa có trong nhóm</p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={willAdd ? "default" : "outline"}
                        onClick={() => toggleNewMember(m.payloadRow)}
                      >
                        {willAdd ? (
                          <>
                            <Check className="mr-1 size-3.5" aria-hidden="true" />
                            Sẽ thêm
                          </>
                        ) : (
                          "+ Thêm vào nhóm"
                        )}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Post-import preview */}
          <div className="space-y-2.5 rounded-xl bg-muted/40 p-3.5">
            <h4 className="text-xs font-semibold text-foreground">Kết quả sau khi nhập</h4>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Thành viên trong nhóm</span>
              <span className="font-semibold text-foreground">{totalMembersAfter} người</span>
            </div>

            {allocations.map((alloc) => {
              const rec = receptionById.get(alloc.receptionId);
              const recName = rec ? receptionTypeLabel(rec.type) : "Tiệc đã chọn";
              const existingRec = existingRecMap.get(alloc.receptionId);
              const totalSlots = existingRec ? existingRec.expectedPeople : alloc.expectedPeople;
              const selectedNamedPool =
                incomingPeople.length > 0
                  ? matchedIncoming.length + addedCount
                  : existingMemberCount;
              const namedSlots = Math.min(totalSlots, selectedNamedPool);
              const unnamedSlots = Math.max(0, totalSlots - namedSlots);
              const pct = totalSlots > 0 ? Math.round((namedSlots / totalSlots) * 100) : 0;
              return (
                <div key={alloc.receptionId} className="space-y-1.5 border-t border-border pt-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">
                      {existingRec ? `Giữ lời mời tại ${recName}` : `Suất mời mới tại ${recName}`}
                    </span>
                    <span className="font-semibold text-foreground">{totalSlots} suất</span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Suất có tên</span>
                    <span className="font-semibold text-emerald-700">{namedSlots}</span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Suất chưa có tên</span>
                    <span className="font-medium text-foreground">{unnamedSlots}</span>
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full bg-rose-100"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}

            {unchangedExistingRecs.length > 0 && (
              <p className="border-t border-border pt-2 text-[11px] text-muted-foreground">
                Không thay đổi dữ liệu tại{" "}
                {unchangedExistingRecs.map((r) => receptionTypeLabel(r.receptionType)).join(", ")}.
              </p>
            )}
          </div>

          {missingReceptionsForAllocate && (
            <p
              role="alert"
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950"
            >
              Chưa chọn tiệc nào cho dòng này. Hãy bấm <strong>Đổi tiệc</strong> ở trên để chọn ít nhất 1 tiệc trước khi tiếp tục.
            </p>
          )}
        </div>
      )}

      {allocationError && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
          {allocationError}
        </p>
      )}

      <div className="flex justify-end">
        <Button
          size="sm"
          disabled={
            busy ||
            !selectedOption ||
            missingReceptionsForAllocate ||
            (selectedOption.kind === "create" && conflictingContacts)
          }
          onClick={() => {
            if (!selectedOption) return;
            if (selectedOption.kind === "allocate" && onAllocate) {
              onAllocate(
                selectedOption.targetId,
                selectedNewLines.length > 0,
                selectedOption.memberId,
                selectedNewLines.length > 0 ? selectedNewLines : undefined,
              );
            } else if (selectedOption.kind === "create") {
              onCreate();
            } else if (selectedOption.kind === "skip") {
              onSkip();
            } else if (choice === "update") {
              onUpdate();
            }
          }}
        >
          Tiếp tục<span className="sr-only"> xử lý dòng {row.line}</span>
        </Button>
      </div>
    </div>
  );
}
