"use client";

import { useState } from "react";
import { AlertCircle, Check, ChevronDown, ChevronUp, Lock, Pencil } from "lucide-react";
import {
  importBody,
  sideLabels,
  type PlanningImportDecision,
  type PlanningImportPreview,
  type PlanningImportReceptionAllocation,
} from "../api/planning.api";
import { validateCoupleRows, type CoupleRow, type ImportPerson } from "../utils/couple-import";
import {
  importDuplicateContext,
  type ImportMemberAllocation,
} from "../utils/planning-import-review";
import { updateValue } from "./planning-import-update";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { receptionLabels, type Reception } from "@/shared/api/receptions";
import { groupLabels } from "@/shared/lib/planning-groups";

function normalizeName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function receptionTypeLabel(type: string) {
  return receptionLabels[type as keyof typeof receptionLabels] ?? "Tiệc mặc định";
}

const partyFields = [
  ["recipientName", "Tên người nhận", 0],
  ["honorific", "Danh xưng", 1],
  ["side", "Phía khách mời", 3],
  ["group", "Nhóm khách", 4],
  ["phone", "SĐT", 5],
  ["email", "Email", 7],
  ["note", "Ghi chú", 6],
] as const;

type PartyFieldKey = (typeof partyFields)[number][0];

type MemberUpdateDraft = {
  selectedFields: string[];
  fullName: string;
  phone: string;
  email: string;
};

export function PlanningImportDuplicate({
  row,
  check,
  currentAction,
  currentDecision,
  receptions = [],
  allocations = [],
  onChangeRowAllocation,
  onChangeMembers,
  onEdit,
  onEditGroup,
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
  onChangeRowAllocation?: (
    line: number,
    receptionId: string,
    expectedPeople: number | null,
  ) => void;
  onChangeMembers?: (line: number, receptionId: string, members: number[]) => void;
  onEdit?: (line: number, values: string[]) => void;
  onEditGroup?: (line: number, people: ImportPerson[]) => void;
  onUpdate: () => void;
  onAllocate?: (
    targetId: string,
    addMissingMembers: boolean,
    memberId?: string,
    addMissingMemberRowNumbers?: number[],
    includeExistingMemberIds?: string[],
    selectedFields?: string[],
    updateValues?: ReturnType<typeof importBody>["rows"][number],
    memberUpdates?: NonNullable<PlanningImportDecision["memberUpdates"]>,
    memberAllocation?: ImportMemberAllocation,
  ) => void;
  hasReceptions?: boolean;
  allocationError?: string;
  onCreate: () => void;
  onSkip: () => void;
  busy?: boolean;
}) {
  const conflictingContacts = check.reasons.includes("CONFLICTING_IMPORT_CONTACTS");
  const context = importDuplicateContext(
    check,
    row,
    allocations.map((a) => a.receptionId),
  );
  const guest = context.target?.guest;

  const sameLeaderConflict = (() => {
    const incomingName = normalizeName(row.values[0] ?? "");
    const incomingPhone = (row.values[5] ?? "").replace(/\D/g, "");
    const incomingEmail = (row.values[7] ?? "").trim().toLowerCase();
    for (const { match } of context.candidates) {
      const existing = match.guest;
      if (!existing) continue;
      const sameName =
        incomingName.length > 0 && normalizeName(existing.recipientName) === incomingName;
      const existingPhone = (existing.phone ?? "").replace(/\D/g, "");
      const existingEmail = (existing.email ?? "").trim().toLowerCase();
      const samePhone = incomingPhone.length > 0 && incomingPhone === existingPhone;
      const sameEmail = incomingEmail.length > 0 && incomingEmail === existingEmail;
      if (sameName && (samePhone || sameEmail)) {
        const contacts: string[] = [];
        if (samePhone && existing.phone) contacts.push(`SĐT ${existing.phone}`);
        if (sameEmail && existing.email) contacts.push(`Email ${existing.email}`);
        return { name: existing.recipientName, contacts };
      }
    }
    return null;
  })();

  const allocateCandidates =
    onAllocate && !conflictingContacts
      ? context.candidates.flatMap(({ match }) =>
          match.guestId ? [{ match, targetId: match.guestId }] : [],
        )
      : [];

  const options = [
    ...allocateCandidates.map(({ match, targetId }) => ({
      value: `allocate:${targetId}:${match.matchedMemberId ?? ""}`,
      kind: "allocate" as const,
      targetId,
      memberId: match.matchedMemberId ?? undefined,
      title: allocateCandidates.length > 1 ? `Cùng nhóm ${match.recipientName}` : "Cùng nhóm",
      disabled: false,
    })),
    {
      value: "create",
      kind: "create" as const,
      title: "Nhóm khác",
      disabled: conflictingContacts || Boolean(sameLeaderConflict),
    },
    {
      value: "skip",
      kind: "skip" as const,
      title: "Bỏ qua",
      disabled: false,
    },
  ];

  // Existing & incoming member comparison
  const existingMemberDetails = guest?.memberDetails?.length
    ? guest.memberDetails
    : guest
      ? [
          {
            id: guest.id ?? "leader",
            fullName: guest.recipientName,
            isLeader: true,
            invitedReceptionIds: (guest.existingReceptions ?? []).map((r) => r.receptionId),
            phone: guest.phone ?? null,
            email: guest.email ?? null,
          },
        ]
      : [];

  const existingNameKeys = new Set(existingMemberDetails.map((m) => normalizeName(m.fullName)));
  const representativeLine = row.people?.find((p) => p.representative)?.line ?? row.line;
  const payloadLine = (line: number) =>
    line === representativeLine ? row.line : line === row.line ? representativeLine : line;

  const incomingPeople = row.people?.length
    ? row.people.map((p) => ({
        line: p.line,
        payloadRow: payloadLine(p.line),
        name: p.values[0]?.trim() || "—",
        phone: p.values[5]?.trim() || "",
        email: p.values[7]?.trim() || "",
        isRepresentative: Boolean(p.representative),
        isMatched: existingNameKeys.has(normalizeName(p.values[0] ?? "")),
      }))
    : [];

  const incomingByName = new Map(incomingPeople.map((p) => [normalizeName(p.name), p]));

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
    if (currentAction === "CREATE_SEPARATE" && !sameLeaderConflict) return "create";
    if (currentAction === "SKIP") return "skip";
    return allocateCandidates.length === 1 ? (options[0]?.value ?? null) : null;
  })();

  const initialSelectedNewLines = (() => {
    if (currentAction === "ALLOCATE_EXISTING") {
      if (currentDecision?.addMissingMemberRowNumbers?.length) {
        return currentDecision.addMissingMemberRowNumbers;
      }
      if (currentDecision?.addMissingMembers) {
        return missingIncoming.map((m) => m.payloadRow);
      }
      return [];
    }
    return missingIncoming.map((m) => m.payloadRow);
  })();

  const initialIncludeExistingIds = (() => {
    if (
      currentAction === "ALLOCATE_EXISTING" &&
      currentDecision?.includeExistingMemberIds?.length
    ) {
      return currentDecision.includeExistingMemberIds;
    }
    return existingMemberDetails
      .filter((m) => {
        if (m.isLeader) return true;
        return incomingPeople.some((p) => normalizeName(p.name) === normalizeName(m.fullName));
      })
      .map((m) => m.id);
  })();

  const initialMemberUpdates = (() => {
    const map: Record<string, MemberUpdateDraft> = {};
    for (const m of existingMemberDetails) {
      const saved = currentDecision?.memberUpdates?.find((u) => u.guestId === m.id);
      const matchedExcel = incomingByName.get(normalizeName(m.fullName));
      map[m.id] = {
        selectedFields: saved?.selectedFields ?? [],
        fullName: saved?.fullName ?? matchedExcel?.name ?? m.fullName,
        phone: saved?.phone ?? matchedExcel?.phone ?? m.phone ?? "",
        email: saved?.email ?? matchedExcel?.email ?? m.email ?? "",
      };
    }
    return map;
  })();

  const [choice, setChoice] = useState<string | null>(initialChoice);
  const [showAllFields, setShowAllFields] = useState(false);
  const [selectedFields, setSelectedFields] = useState<string[]>(
    currentDecision?.selectedFields ?? [],
  );
  const [draftValues, setDraftValues] = useState<string[]>(() => [...row.values]);
  const [selectedNewLines, setSelectedNewLines] = useState<number[]>(initialSelectedNewLines);
  const [discardedNewLines, setDiscardedNewLines] = useState<number[]>([]);
  const [selectedExistingIds, setSelectedExistingIds] =
    useState<string[]>(initialIncludeExistingIds);
  const [memberUpdates, setMemberUpdates] =
    useState<Record<string, MemberUpdateDraft>>(initialMemberUpdates);

  // Active sub-editors for Case 1 (new member) & Case 2 (matched existing member)
  const [editingNewLine, setEditingNewLine] = useState<number | null>(null);
  const [newMemberDraft, setNewMemberDraft] = useState<{
    fullName: string;
    phone: string;
    email: string;
    error: string;
  } | null>(null);
  const [comparingExistingId, setComparingExistingId] = useState<string | null>(null);
  const [editingNewParty, setEditingNewParty] = useState(false);
  const [createPartyError, setCreatePartyError] = useState("");

  const selectedOption = options.find((o) => o.value === choice);
  const missingReceptionsForAllocate = selectedOption?.kind === "allocate" && !hasReceptions;

  const allLines = row.people?.length ? row.people.map((p) => p.line) : [row.line];
  const minLine = Math.min(...allLines);
  const maxLine = Math.max(...allLines);
  const lineBadge = minLine === maxLine ? `Dòng ${minLine}` : `Dòng ${minLine}–${maxLine}`;

  const diffFieldSet = new Set(context.target?.differences.map((d) => d.field) ?? []);
  const visiblePartyFields = showAllFields
    ? partyFields
    : partyFields.filter(([field]) => diffFieldSet.has(field));
  const displayPartyFields = visiblePartyFields.length > 0 ? visiblePartyFields : partyFields;

  const differingEditableFields = partyFields
    .filter(([field]) => diffFieldSet.has(field))
    .map(([field]) => field);

  const allExcelSelected =
    differingEditableFields.length > 0 &&
    differingEditableFields.every((f) => selectedFields.includes(f));

  const toggleField = (field: PartyFieldKey) => {
    setSelectedFields((prev) =>
      prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field],
    );
  };

  // Receptions context
  const targetAllocation = allocations[0];
  const targetReception = targetAllocation
    ? receptions.find((r) => r.id === targetAllocation.receptionId)
    : undefined;
  const targetReceptionName = targetReception
    ? receptionTypeLabel(targetReception.type)
    : "Tiệc đang nhập";

  const existingReceptions = guest?.existingReceptions ?? [];
  const selectedRecIds = new Set(allocations.map((a) => a.receptionId));
  const unchangedExistingRecs = existingReceptions.filter(
    (r) => !selectedRecIds.has(r.receptionId),
  );

  const activeNewMembers = missingIncoming.filter((m) => !discardedNewLines.includes(m.payloadRow));
  const allocatedNewMembers = activeNewMembers.filter((m) =>
    selectedNewLines.includes(m.payloadRow),
  );
  const totalMembersAfter = existingMemberDetails.length + activeNewMembers.length;
  const totalNamedSelected = selectedExistingIds.length + allocatedNewMembers.length;
  const targetSlots = targetAllocation?.expectedPeople ?? 0;
  const newGroupAllocatedLines =
    targetAllocation?.memberRowNumbers ?? incomingPeople.map((p) => p.line);
  const newGroupNamedCount = incomingPeople.length ? newGroupAllocatedLines.length : 1;
  const overLimit =
    selectedOption?.kind === "create"
      ? Boolean(targetAllocation) && newGroupNamedCount > targetSlots
      : Boolean(targetAllocation) && totalNamedSelected > targetSlots;
  const unnamedSlots = Math.max(0, targetSlots - totalNamedSelected);

  const allMembersSelected =
    existingMemberDetails.every((m) => selectedExistingIds.includes(m.id)) &&
    activeNewMembers.every((m) => selectedNewLines.includes(m.payloadRow));

  const toggleAllMembers = () => {
    if (allMembersSelected) {
      setSelectedExistingIds([]);
      setSelectedNewLines([]);
    } else {
      setSelectedExistingIds(existingMemberDetails.map((m) => m.id));
      setSelectedNewLines(activeNewMembers.map((m) => m.payloadRow));
    }
  };

  const openNewMemberEditor = (m: (typeof missingIncoming)[number]) => {
    setComparingExistingId(null);
    setEditingNewLine(m.line);
    setNewMemberDraft({
      fullName: m.name === "—" ? "" : m.name,
      phone: m.phone,
      email: m.email,
      error: "",
    });
  };

  const saveNewMemberEditor = () => {
    if (editingNewLine === null || !newMemberDraft || !row.people || !onEditGroup) return;
    const [checked] = validateCoupleRows([
      {
        line: editingNewLine,
        values: [
          newMemberDraft.fullName,
          "",
          "",
          "",
          "",
          newMemberDraft.phone,
          "",
          newMemberDraft.email,
        ],
      },
    ]);
    if (!checked || checked.errors.length > 0) {
      setNewMemberDraft({
        ...newMemberDraft,
        error: checked?.errors[0] ?? "Kiểm tra lại thông tin thành viên.",
      });
      return;
    }
    const editedPerson = row.people.find((p) => p.line === editingNewLine);
    const updatedPeople = row.people.map((p) =>
      p.line === editingNewLine
        ? {
            ...p,
            values: [
              checked.values[0] ?? "",
              p.values[1] ?? "",
              p.values[2] ?? "",
              p.values[3] ?? "",
              p.values[4] ?? "",
              checked.values[5] ?? "",
              p.values[6] ?? "",
              checked.values[7] ?? "",
            ],
          }
        : p,
    );
    setEditingNewLine(null);
    setNewMemberDraft(null);
    onEditGroup(row.line, updatedPeople);
    if (editedPerson && (editedPerson.representative || editedPerson.line === row.line)) {
      const nextRowValues = [...row.values];
      nextRowValues[0] = checked.values[0] ?? "";
      nextRowValues[5] = checked.values[5] ?? "";
      nextRowValues[7] = checked.values[7] ?? "";
      setDraftValues(nextRowValues);
      onEdit?.(row.line, nextRowValues);
    }
  };

  const toggleDiscardNewMember = (payloadRow: number) => {
    setDiscardedNewLines((prev) => {
      if (prev.includes(payloadRow)) {
        return prev.filter((x) => x !== payloadRow);
      }
      setSelectedNewLines((sel) => sel.filter((x) => x !== payloadRow));
      return [...prev, payloadRow];
    });
  };

  const memberUpdatedFieldsCount = Object.values(memberUpdates).reduce(
    (sum, u) => sum + u.selectedFields.length,
    0,
  );

  return (
    <div className="mt-3.5 space-y-4 border-t border-stone-200 pt-3.5 text-xs text-stone-900">
      {/* Header + compact horizontal radio row */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-stone-900">
              {row.values[0] || guest?.recipientName || "Khách mời"}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-amber-800">
              <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{context.candidates[0]?.message || "Có nhóm khách trùng tên"}</span>
            </p>
          </div>
          <span className="text-xs font-medium text-stone-600">{lineBadge}</span>
        </div>

        <div className="flex flex-wrap items-center gap-5 border-b border-stone-200 pb-2.5">
          {options.map((option) => {
            const checked = choice === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-2 text-xs font-medium",
                  checked ? "font-semibold text-stone-950" : "text-stone-600 hover:text-stone-900",
                  option.disabled && "cursor-not-allowed opacity-50",
                )}
              >
                <input
                  type="radio"
                  name={`duplicate-${row.line}`}
                  value={option.value}
                  disabled={option.disabled}
                  checked={checked}
                  onChange={() => setChoice(option.value)}
                  className="size-4 accent-[#a62b4c]"
                />
                <span>{option.title}</span>
              </label>
            );
          })}
        </div>
        {sameLeaderConflict && (
          <p className="text-xs font-medium text-amber-800">
            Cùng leader đã tồn tại trong hệ thống — <strong>{sameLeaderConflict.name}</strong> với{" "}
            {sameLeaderConflict.contacts.join(", ")}. Không thể tạo nhóm độc lập; hãy chọn{" "}
            <strong>Cùng nhóm</strong> hoặc <strong>Bỏ qua</strong>.
          </p>
        )}
      </div>

      {conflictingContacts && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-medium text-red-700">
          SĐT và email khớp hai người khác nhau. Hãy chỉnh dữ liệu trong Preview hoặc bỏ qua dòng
          này.
        </p>
      )}

      {/* Detailed section when "Cùng nhóm" is selected */}
      {selectedOption?.kind === "allocate" && guest && (
        <div className="space-y-4">
          {/* 1. Đối chiếu thông tin khách (Party) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-stone-900">Đối chiếu thông tin khách</h4>
              {differingEditableFields.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedFields(allExcelSelected ? [] : differingEditableFields)}
                  className="text-xs font-semibold text-[#8f1d3d] hover:underline"
                >
                  {allExcelSelected ? "Bỏ chọn thông tin Excel" : "Dùng thông tin Excel"}
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#fdf4f6] text-stone-800">
                  <tr>
                    <th scope="col" className="px-2.5 py-2 font-semibold">
                      Thông tin
                    </th>
                    <th scope="col" className="px-2.5 py-2 font-semibold">
                      Hiện tại
                    </th>
                    <th scope="col" className="px-2.5 py-2 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Excel <Pencil className="size-3 text-stone-600" aria-hidden="true" />
                      </span>
                    </th>
                    <th
                      scope="col"
                      className="w-8 px-1 py-2 text-center"
                      aria-label="Chọn cập nhật"
                    />
                    <th scope="col" className="px-2.5 py-2 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Sau khi nhập <Lock className="size-3 text-stone-600" aria-hidden="true" />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {displayPartyFields.map(([field, label, index]) => {
                    const currentDisplay = updateValue(field, guest[field]);
                    const isChecked = selectedFields.includes(field);
                    const draftVal = draftValues[index] ?? "";
                    const afterDisplay = isChecked ? updateValue(field, draftVal) : currentDisplay;
                    return (
                      <tr key={field}>
                        <th scope="row" className="px-2.5 py-1.5 font-medium text-stone-900">
                          {label}
                        </th>
                        <td className="px-2.5 py-1.5 text-stone-600">{currentDisplay}</td>
                        <td className="px-2.5 py-1.5">
                          {field === "group" ? (
                            <select
                              value={draftVal}
                              onChange={(e) =>
                                setDraftValues((prev) =>
                                  prev.map((v, i) => (i === index ? e.target.value : v)),
                                )
                              }
                              className="w-full min-w-28 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs text-stone-900"
                            >
                              {Object.values(groupLabels).map((gl) => (
                                <option key={gl} value={gl}>
                                  {gl}
                                </option>
                              ))}
                            </select>
                          ) : field === "side" ? (
                            <select
                              value={draftVal}
                              onChange={(e) =>
                                setDraftValues((prev) =>
                                  prev.map((v, i) => (i === index ? e.target.value : v)),
                                )
                              }
                              className="w-full min-w-28 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs text-stone-900"
                            >
                              {Object.values(sideLabels).map((sl) => (
                                <option key={sl} value={sl}>
                                  {sl}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={draftVal}
                              onChange={(e) =>
                                setDraftValues((prev) =>
                                  prev.map((v, i) => (i === index ? e.target.value : v)),
                                )
                              }
                              className="w-full min-w-32 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs text-stone-900"
                            />
                          )}
                        </td>
                        <td className="px-1 py-1.5 text-center">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isChecked}
                            aria-label={`Chọn ${label} từ Excel`}
                            onClick={() => toggleField(field)}
                            className={cn(
                              "inline-flex size-4 items-center justify-center rounded-full border transition-colors",
                              isChecked
                                ? "border-[#a62b4c] bg-[#a62b4c] text-white"
                                : "border-stone-400 bg-white hover:border-stone-700",
                            )}
                          >
                            {isChecked && <Check className="size-2.5 stroke-[3]" />}
                          </button>
                        </td>
                        <td
                          className={cn(
                            "px-2.5 py-1.5",
                            isChecked ? "font-semibold text-emerald-800" : "text-stone-700",
                          )}
                        >
                          {afterDisplay}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setShowAllFields((v) => !v)}
                className="inline-flex items-center gap-1 font-semibold text-stone-800 hover:underline"
              >
                <span>{showAllFields ? "Thu gọn" : "Xem tất cả thông tin"}</span>
                {showAllFields ? (
                  <ChevronUp className="size-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                )}
              </button>
              <span className="text-stone-600">
                {selectedFields.length > 0
                  ? `Cập nhật ${selectedFields.length} trường từ Excel`
                  : "Giữ nguyên thông tin hiện tại"}
              </span>
            </div>
          </div>

          {/* 2. Phân bổ thành viên (Case 1, Case 2, Case 3) */}
          <div className="space-y-2 border-t border-stone-200 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h4 className="text-xs font-semibold text-stone-900">Phân bổ thành viên</h4>
                <span className="text-[11px] text-stone-600">
                  · {totalMembersAfter} thành viên sau khi nhập
                </span>
              </div>
              <button
                type="button"
                onClick={toggleAllMembers}
                className="text-xs font-semibold text-[#8f1d3d] hover:underline"
              >
                {allMembersSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#fdf4f6]">
                  <tr>
                    <th scope="col" className="px-2.5 py-2 font-semibold text-stone-800">
                      Thành viên
                    </th>
                    {unchangedExistingRecs.map((rec) => (
                      <th
                        key={rec.receptionId}
                        scope="col"
                        className="w-28 px-2 py-2 text-center font-semibold text-stone-800"
                      >
                        {receptionTypeLabel(rec.receptionType)}
                        <span className="block text-[10px] font-normal text-stone-600">
                          Hiện tại
                        </span>
                      </th>
                    ))}
                    {targetAllocation && (
                      <th
                        scope="col"
                        className="w-28 px-2 py-2 text-center font-semibold text-[#8f1d3d]"
                      >
                        {targetReceptionName}
                        <span className="block text-[10px] font-normal text-stone-600">
                          Đang nhập
                        </span>
                      </th>
                    )}
                    <th scope="col" className="w-10 px-2 py-2" aria-label="Thao tác" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {existingMemberDetails.map((m) => {
                    const isSelected = selectedExistingIds.includes(m.id);
                    const matchedExcel = incomingByName.get(normalizeName(m.fullName));
                    const isComparing = comparingExistingId === m.id;
                    const mUpdate = memberUpdates[m.id];
                    const pendingMemberFieldCount = mUpdate?.selectedFields.length ?? 0;
                    const hasPendingMemberEdit = pendingMemberFieldCount > 0;
                    return (
                      <tr key={m.id}>
                        <td className="px-2.5 py-2">
                          <span className="block font-medium text-stone-900">{m.fullName}</span>
                          <span className="block text-[11px] text-stone-600">
                            {m.isLeader
                              ? "Người đại diện"
                              : matchedExcel
                                ? "Đã đối chiếu với Excel"
                                : "Không có trong Excel"}
                            {hasPendingMemberEdit &&
                              ` · Cập nhật ${pendingMemberFieldCount} trường`}
                          </span>
                        </td>
                        {unchangedExistingRecs.map((rec) => (
                          <td key={rec.receptionId} className="w-28 px-2 py-2 text-center">
                            {m.invitedReceptionIds.includes(rec.receptionId) ? (
                              <Check
                                className="mx-auto size-4 text-emerald-700"
                                aria-label="Đã mời"
                              />
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </td>
                        ))}
                        {targetAllocation && (
                          <td className="w-28 px-2 py-2 text-center">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={isSelected}
                              aria-label={`Chọn ${m.fullName} vào ${targetReceptionName}`}
                              onClick={() =>
                                setSelectedExistingIds((prev) =>
                                  prev.includes(m.id)
                                    ? prev.filter((id) => id !== m.id)
                                    : [...prev, m.id],
                                )
                              }
                              className={cn(
                                "mx-auto inline-flex size-5 items-center justify-center rounded-full border transition-colors",
                                isSelected
                                  ? "border-[#a62b4c] bg-[#a62b4c] text-white"
                                  : "border-stone-400 bg-white hover:border-stone-700",
                              )}
                            >
                              {isSelected && <Check className="size-3 stroke-[3]" />}
                            </button>
                          </td>
                        )}
                        <td className="px-2 py-2 text-right">
                          {matchedExcel && !m.isLeader && (
                            <button
                              type="button"
                              aria-label={`Đối chiếu thông tin ${m.fullName}`}
                              onClick={() => {
                                setEditingNewLine(null);
                                setComparingExistingId(isComparing ? null : m.id);
                              }}
                              className={cn(
                                "rounded-md p-1 text-stone-600 hover:bg-stone-100 hover:text-stone-900",
                                isComparing && "bg-rose-50 text-[#8f1d3d]",
                              )}
                            >
                              <Pencil className="size-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {missingIncoming.map((m) => {
                    const isDiscarded = discardedNewLines.includes(m.payloadRow);
                    const isSelected = !isDiscarded && selectedNewLines.includes(m.payloadRow);
                    const isEditingThis = editingNewLine === m.line;
                    return (
                      <tr key={m.line} className={cn(isDiscarded && "bg-stone-50/70 opacity-65")}>
                        <td className="px-2.5 py-2">
                          <span
                            className={cn(
                              "block font-medium text-stone-900",
                              isDiscarded && "line-through",
                            )}
                          >
                            {m.name}
                          </span>
                          <span
                            className={cn(
                              "block text-[11px]",
                              isDiscarded ? "text-stone-500" : "font-medium text-emerald-700",
                            )}
                          >
                            {isDiscarded ? "Đã bỏ khỏi lần nhập" : "Thành viên mới"}
                          </span>
                        </td>
                        {unchangedExistingRecs.map((rec) => (
                          <td
                            key={rec.receptionId}
                            className="w-28 px-2 py-2 text-center text-stone-400"
                          >
                            —
                          </td>
                        ))}
                        {targetAllocation && (
                          <td className="w-28 px-2 py-2 text-center">
                            <button
                              type="button"
                              role="checkbox"
                              disabled={isDiscarded}
                              aria-checked={isSelected}
                              aria-label={`Thêm ${m.name} vào ${targetReceptionName}`}
                              onClick={() =>
                                setSelectedNewLines((prev) =>
                                  prev.includes(m.payloadRow)
                                    ? prev.filter((x) => x !== m.payloadRow)
                                    : [...prev, m.payloadRow],
                                )
                              }
                              className={cn(
                                "mx-auto inline-flex size-5 items-center justify-center rounded-full border transition-colors disabled:opacity-40",
                                isSelected
                                  ? "border-[#a62b4c] bg-[#a62b4c] text-white"
                                  : "border-stone-400 bg-white hover:border-stone-700",
                              )}
                            >
                              {isSelected && <Check className="size-3 stroke-[3]" />}
                            </button>
                          </td>
                        )}
                        <td className="px-2 py-2 text-right">
                          {isDiscarded ? (
                            <button
                              type="button"
                              onClick={() => toggleDiscardNewMember(m.payloadRow)}
                              className="text-[11px] font-semibold text-[#8f1d3d] hover:underline"
                            >
                              Khôi phục
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Chỉnh sửa thành viên mới ${m.name}`}
                              onClick={() =>
                                isEditingThis ? setEditingNewLine(null) : openNewMemberEditor(m)
                              }
                              className={cn(
                                "rounded-md p-1 text-stone-600 hover:bg-stone-100 hover:text-stone-900",
                                isEditingThis && "bg-rose-50 text-[#8f1d3d]",
                              )}
                            >
                              <Pencil className="size-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Case 1 inline editor: New member (Linh) - flat divider style */}
            {editingNewLine !== null && newMemberDraft && (
              <div className="space-y-2.5 border-t border-stone-200 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-stone-900">Chỉnh sửa thành viên mới</p>
                    <p className="text-[11px] text-stone-600">
                      Nhóm {guest.recipientName} · Chưa lưu vào hệ thống
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const target = missingIncoming.find((x) => x.line === editingNewLine);
                      if (target) toggleDiscardNewMember(target.payloadRow);
                      setEditingNewLine(null);
                      setNewMemberDraft(null);
                    }}
                    className="text-xs font-semibold text-red-700 hover:underline"
                  >
                    Bỏ khỏi lần nhập
                  </button>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <label className="space-y-1">
                    <span className="block font-medium text-stone-800">Họ và tên *</span>
                    <input
                      type="text"
                      value={newMemberDraft.fullName}
                      onChange={(e) =>
                        setNewMemberDraft({
                          ...newMemberDraft,
                          fullName: e.target.value,
                          error: "",
                        })
                      }
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-medium text-stone-800">Số điện thoại</span>
                    <input
                      type="text"
                      value={newMemberDraft.phone}
                      onChange={(e) =>
                        setNewMemberDraft({ ...newMemberDraft, phone: e.target.value, error: "" })
                      }
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-medium text-stone-800">Email</span>
                    <input
                      type="email"
                      value={newMemberDraft.email}
                      onChange={(e) =>
                        setNewMemberDraft({ ...newMemberDraft, email: e.target.value, error: "" })
                      }
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                    />
                  </label>
                </div>
                {newMemberDraft.error && (
                  <p role="alert" className="text-xs font-medium text-red-600">
                    {newMemberDraft.error}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingNewLine(null);
                      setNewMemberDraft(null);
                    }}
                  >
                    Hủy
                  </Button>
                  <Button type="button" size="sm" onClick={saveNewMemberEditor}>
                    Lưu & kiểm tra trùng
                  </Button>
                </div>
              </div>
            )}

            {/* Case 2 inline comparison: Matched existing member (Nhi) - flat layout */}
            {comparingExistingId &&
              (() => {
                const targetMember = existingMemberDetails.find(
                  (m) => m.id === comparingExistingId,
                );
                const mDraft = memberUpdates[comparingExistingId];
                if (!targetMember || !mDraft) return null;
                const rowsCfg = [
                  ["fullName", "Họ tên", targetMember.fullName, mDraft.fullName] as const,
                  ["phone", "SĐT", targetMember.phone ?? "", mDraft.phone] as const,
                  ["email", "Email", targetMember.email ?? "", mDraft.email] as const,
                ];
                return (
                  <div className="space-y-2 border-t border-stone-200 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-stone-900">
                          Đối chiếu thông tin {targetMember.fullName}
                        </p>
                        <p className="text-[11px] text-stone-600">
                          Thành viên đã tồn tại trong nhóm {guest.recipientName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setComparingExistingId(null)}
                        className="text-xs font-semibold text-stone-800 hover:underline"
                      >
                        Đóng
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#fdf4f6] text-stone-800">
                          <tr>
                            <th className="px-2.5 py-1.5 font-semibold">Thông tin</th>
                            <th className="px-2.5 py-1.5 font-semibold">Hiện tại</th>
                            <th className="px-2.5 py-1.5 font-semibold">Excel</th>
                            <th className="w-8 px-1 py-1.5 text-center" aria-label="Chọn" />
                            <th className="px-2.5 py-1.5 font-semibold">Sau khi nhập</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 bg-white">
                          {rowsCfg.map(([key, label, currentVal, draftVal]) => {
                            const checked = mDraft.selectedFields.includes(key);
                            return (
                              <tr key={key}>
                                <th className="px-2.5 py-1.5 font-medium text-stone-900">
                                  {label}
                                </th>
                                <td className="px-2.5 py-1.5 text-stone-600">
                                  {currentVal || "—"}
                                </td>
                                <td className="px-2.5 py-1.5">
                                  <input
                                    type="text"
                                    value={draftVal}
                                    onChange={(e) =>
                                      setMemberUpdates((prev) => ({
                                        ...prev,
                                        [targetMember.id]: {
                                          ...mDraft,
                                          [key]: e.target.value,
                                        },
                                      }))
                                    }
                                    className="w-full min-w-28 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs text-stone-900"
                                  />
                                </td>
                                <td className="px-1 py-1.5 text-center">
                                  <button
                                    type="button"
                                    role="checkbox"
                                    aria-checked={checked}
                                    onClick={() =>
                                      setMemberUpdates((prev) => ({
                                        ...prev,
                                        [targetMember.id]: {
                                          ...mDraft,
                                          selectedFields: checked
                                            ? mDraft.selectedFields.filter((f) => f !== key)
                                            : [...mDraft.selectedFields, key],
                                        },
                                      }))
                                    }
                                    className={cn(
                                      "inline-flex size-4 items-center justify-center rounded-full border transition-colors",
                                      checked
                                        ? "border-[#a62b4c] bg-[#a62b4c] text-white"
                                        : "border-stone-400 bg-white hover:border-stone-700",
                                    )}
                                  >
                                    {checked && <Check className="size-2.5 stroke-[3]" />}
                                  </button>
                                </td>
                                <td
                                  className={cn(
                                    "px-2.5 py-1.5",
                                    checked ? "font-semibold text-emerald-800" : "text-stone-700",
                                  )}
                                >
                                  {(checked ? draftVal : currentVal) || "—"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-[11px] text-amber-800">
                      Thay đổi thông tin cá nhân sẽ áp dụng cho tất cả tiệc của{" "}
                      {targetMember.fullName}.
                    </p>
                  </div>
                );
              })()}
          </div>

          {/* 3. Số suất mời & Summary footer (only light bg on slot summary) */}
          {targetAllocation && (
            <div className="space-y-2.5 border-t border-stone-200 pt-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-stone-900">
                  Số suất mời tại {targetReceptionName}
                </span>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Giảm số suất mời"
                    disabled={targetSlots <= 1 || !onChangeRowAllocation}
                    onClick={() =>
                      onChangeRowAllocation?.(
                        row.line,
                        targetAllocation.receptionId,
                        Math.max(1, targetSlots - 1),
                      )
                    }
                    className="flex size-6 items-center justify-center rounded-full border border-stone-300 text-stone-800 hover:bg-stone-100 disabled:opacity-40"
                  >
                    −
                  </button>
                  <strong className="w-5 text-center text-sm font-semibold tabular-nums text-stone-900">
                    {targetSlots}
                  </strong>
                  <button
                    type="button"
                    aria-label="Tăng số suất mời"
                    disabled={targetSlots >= 10 || !onChangeRowAllocation}
                    onClick={() =>
                      onChangeRowAllocation?.(
                        row.line,
                        targetAllocation.receptionId,
                        Math.min(10, targetSlots + 1),
                      )
                    }
                    className="flex size-6 items-center justify-center rounded-full border border-stone-300 text-stone-800 hover:bg-stone-100 disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[#fdf4f6] p-3 text-center">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <p className="text-base font-bold tabular-nums text-stone-900">{targetSlots}</p>
                    <p className="text-[11px] text-stone-600">Tổng suất</p>
                  </div>
                  <div>
                    <p
                      className={cn(
                        "text-base font-bold tabular-nums",
                        overLimit ? "text-red-600" : "text-stone-900",
                      )}
                    >
                      {totalNamedSelected}
                    </p>
                    <p className="text-[11px] text-stone-600">Có tên</p>
                  </div>
                  <div>
                    <p className="text-base font-bold tabular-nums text-stone-900">
                      {unnamedSlots}
                    </p>
                    <p className="text-[11px] text-stone-600">Chưa có tên</p>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-stone-700">
                  Thêm {activeNewMembers.length} thành viên vào nhóm · Cập nhật{" "}
                  {selectedFields.length + memberUpdatedFieldsCount} trường thông tin
                  {unchangedExistingRecs.length > 0 &&
                    ` · Giữ nguyên phân bổ tại ${unchangedExistingRecs
                      .map((r) => receptionTypeLabel(r.receptionType))
                      .join(", ")}`}
                  .
                </p>
              </div>

              {overLimit && (
                <p role="alert" className="flex items-center gap-1.5 font-medium text-red-600">
                  <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Vượt {totalNamedSelected - targetSlots} suất. Tăng số suất mời hoặc bỏ chọn
                    thành viên.
                  </span>
                </p>
              )}
            </div>
          )}

          {missingReceptionsForAllocate && (
            <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
              Chưa có tiệc nào được chọn cho dòng này. Hãy quay lại bước chọn tiệc trước khi tiếp
              tục.
            </p>
          )}
        </div>
      )}

      {selectedOption?.kind === "create" &&
        (() => {
          const newPartyMembersCount = incomingPeople.length || 1;
          const newPartyNamedSlots = targetAllocation
            ? Math.min(targetSlots, newGroupAllocatedLines.length)
            : newPartyMembersCount;
          const newPartyUnnamedSlots = Math.max(0, targetSlots - newPartyNamedSlots);
          const allNewGroupSelected =
            incomingPeople.length > 0 &&
            incomingPeople.every((p) => newGroupAllocatedLines.includes(p.line));
          const toggleAllNewGroup = () => {
            if (!targetAllocation || !onChangeMembers) return;
            onChangeMembers(
              row.line,
              targetAllocation.receptionId,
              allNewGroupSelected ? [] : incomingPeople.map((p) => p.line),
            );
          };
          const saveNewPartyInfo = () => {
            const [checked] = validateCoupleRows([{ line: row.line, values: draftValues }]);
            if (!checked || checked.errors.length > 0) {
              setCreatePartyError(checked?.errors[0] ?? "Kiểm tra lại thông tin nhóm mới.");
              return;
            }
            setCreatePartyError("");
            setEditingNewParty(false);
            onEdit?.(row.line, checked.values);
            if (row.people && onEditGroup) {
              onEditGroup(
                row.line,
                row.people.map((p) =>
                  p.representative || p.line === row.line
                    ? {
                        ...p,
                        values: [
                          checked.values[0] ?? "",
                          p.values[1] ?? "",
                          p.values[2] ?? "",
                          p.values[3] ?? "",
                          p.values[4] ?? "",
                          checked.values[5] ?? "",
                          p.values[6] ?? "",
                          checked.values[7] ?? "",
                        ],
                      }
                    : p,
                ),
              );
            }
          };

          return (
            <div className="space-y-3.5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-stone-900">Tạo nhóm mới hoàn toàn độc lập</h4>
                  <p className="mt-0.5 text-stone-600">
                    Giữ nguyên nhóm <strong>{guest?.recipientName || row.values[0]}</strong> đang có
                    trong hệ thống.
                  </p>
                </div>
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => setEditingNewParty((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#8f1d3d] hover:underline"
                  >
                    <Pencil className="size-3" aria-hidden="true" />
                    {editingNewParty ? "Đóng sửa nhóm" : `Sửa thông tin ${row.values[0] || "nhóm"}`}
                  </button>
                )}
              </div>

              {editingNewParty && (
                <div className="space-y-2.5 border-t border-stone-200 pt-3">
                  <p className="font-semibold text-stone-900">Thông tin nhóm mới</p>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {partyFields.map(([field, label, index]) => (
                      <label key={field} className="space-y-1">
                        <span className="block font-medium text-stone-800">{label}</span>
                        {field === "group" ? (
                          <select
                            value={draftValues[index] ?? ""}
                            onChange={(e) => {
                              setCreatePartyError("");
                              setDraftValues((prev) =>
                                prev.map((v, i) => (i === index ? e.target.value : v)),
                              );
                            }}
                            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                          >
                            {Object.values(groupLabels).map((gl) => (
                              <option key={gl} value={gl}>
                                {gl}
                              </option>
                            ))}
                          </select>
                        ) : field === "side" ? (
                          <select
                            value={draftValues[index] ?? ""}
                            onChange={(e) => {
                              setCreatePartyError("");
                              setDraftValues((prev) =>
                                prev.map((v, i) => (i === index ? e.target.value : v)),
                              );
                            }}
                            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                          >
                            {Object.values(sideLabels).map((sl) => (
                              <option key={sl} value={sl}>
                                {sl}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={draftValues[index] ?? ""}
                            onChange={(e) => {
                              setCreatePartyError("");
                              setDraftValues((prev) =>
                                prev.map((v, i) => (i === index ? e.target.value : v)),
                              );
                            }}
                            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                          />
                        )}
                      </label>
                    ))}
                  </div>
                  {createPartyError && (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {createPartyError}
                    </p>
                  )}
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setDraftValues([...row.values]);
                        setCreatePartyError("");
                        setEditingNewParty(false);
                      }}
                    >
                      Hủy
                    </Button>
                    <Button type="button" size="sm" onClick={saveNewPartyInfo}>
                      Lưu thông tin nhóm
                    </Button>
                  </div>
                </div>
              )}

              {incomingPeople.length > 0 && targetAllocation && (
                <div className="space-y-2 border-t border-stone-200 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-900">
                      Thành viên nhóm mới ({newPartyMembersCount} người)
                    </span>
                    {onChangeMembers && (
                      <button
                        type="button"
                        onClick={toggleAllNewGroup}
                        className="text-xs font-semibold text-[#8f1d3d] hover:underline"
                      >
                        {allNewGroupSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#fdf4f6] text-stone-800">
                        <tr>
                          <th className="px-2.5 py-2 font-semibold">Thành viên</th>
                          <th className="w-28 px-2 py-2 text-center font-semibold text-[#8f1d3d]">
                            {targetReceptionName}
                          </th>
                          <th className="w-10 px-2 py-2" aria-label="Sửa" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 bg-white">
                        {incomingPeople.map((p) => {
                          const isChecked = newGroupAllocatedLines.includes(p.line);
                          const isEditingThis = p.isRepresentative
                            ? editingNewParty
                            : editingNewLine === p.line;
                          return (
                            <tr key={p.line}>
                              <td className="px-2.5 py-2">
                                <span className="block font-medium text-stone-900">{p.name}</span>
                                <span className="block text-[11px] text-stone-600">
                                  {p.isRepresentative ? "Người đại diện" : "Thành viên mới"}
                                  {p.phone ? ` · ${p.phone}` : ""}
                                </span>
                              </td>
                              <td className="w-28 px-2 py-2 text-center">
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={isChecked}
                                  aria-label={`Chọn ${p.name} vào ${targetReceptionName}`}
                                  onClick={() =>
                                    onChangeMembers?.(
                                      row.line,
                                      targetAllocation.receptionId,
                                      isChecked
                                        ? newGroupAllocatedLines.filter((l) => l !== p.line)
                                        : [...newGroupAllocatedLines, p.line],
                                    )
                                  }
                                  className={cn(
                                    "mx-auto inline-flex size-5 items-center justify-center rounded-full border transition-colors",
                                    isChecked
                                      ? "border-[#a62b4c] bg-[#a62b4c] text-white"
                                      : "border-stone-400 bg-white hover:border-stone-700",
                                  )}
                                >
                                  {isChecked && <Check className="size-3 stroke-[3]" />}
                                </button>
                              </td>
                              <td className="px-2 py-2 text-right">
                                {((p.isRepresentative && onEdit) ||
                                  (!p.isRepresentative && onEditGroup)) && (
                                  <button
                                    type="button"
                                    aria-label={`Chỉnh sửa ${p.name}`}
                                    onClick={() => {
                                      if (p.isRepresentative) {
                                        setEditingNewLine(null);
                                        setEditingNewParty((v) => !v);
                                      } else if (isEditingThis) {
                                        setEditingNewLine(null);
                                      } else {
                                        setEditingNewParty(false);
                                        openNewMemberEditor(p);
                                      }
                                    }}
                                    className={cn(
                                      "rounded-md p-1 text-stone-600 hover:bg-stone-100 hover:text-stone-900",
                                      isEditingThis && "bg-rose-50 text-[#8f1d3d]",
                                    )}
                                  >
                                    <Pencil className="size-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {editingNewLine !== null && newMemberDraft && (
                    <div className="space-y-2.5 border-t border-stone-200 pt-3">
                      <p className="font-semibold text-stone-900">Chỉnh sửa thành viên</p>
                      <div className="grid gap-2.5 sm:grid-cols-3">
                        <label className="space-y-1">
                          <span className="block font-medium text-stone-800">Họ và tên *</span>
                          <input
                            type="text"
                            value={newMemberDraft.fullName}
                            onChange={(e) =>
                              setNewMemberDraft({
                                ...newMemberDraft,
                                fullName: e.target.value,
                                error: "",
                              })
                            }
                            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="block font-medium text-stone-800">Số điện thoại</span>
                          <input
                            type="text"
                            value={newMemberDraft.phone}
                            onChange={(e) =>
                              setNewMemberDraft({
                                ...newMemberDraft,
                                phone: e.target.value,
                                error: "",
                              })
                            }
                            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="block font-medium text-stone-800">Email</span>
                          <input
                            type="email"
                            value={newMemberDraft.email}
                            onChange={(e) =>
                              setNewMemberDraft({
                                ...newMemberDraft,
                                email: e.target.value,
                                error: "",
                              })
                            }
                            className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                          />
                        </label>
                      </div>
                      {newMemberDraft.error && (
                        <p role="alert" className="text-xs font-medium text-red-600">
                          {newMemberDraft.error}
                        </p>
                      )}
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingNewLine(null);
                            setNewMemberDraft(null);
                          }}
                        >
                          Hủy
                        </Button>
                        <Button type="button" size="sm" onClick={saveNewMemberEditor}>
                          Lưu & kiểm tra trùng
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {targetAllocation && (
                <div className="space-y-2.5 border-t border-stone-200 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-900">
                      Số suất mời tại {targetReceptionName}
                    </span>
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Giảm số suất mời"
                        disabled={targetSlots <= 1 || !onChangeRowAllocation}
                        onClick={() =>
                          onChangeRowAllocation?.(
                            row.line,
                            targetAllocation.receptionId,
                            Math.max(1, targetSlots - 1),
                          )
                        }
                        className="flex size-6 items-center justify-center rounded-full border border-stone-300 text-stone-800 hover:bg-stone-100 disabled:opacity-40"
                      >
                        −
                      </button>
                      <strong className="w-5 text-center text-sm font-semibold tabular-nums text-stone-900">
                        {targetSlots}
                      </strong>
                      <button
                        type="button"
                        aria-label="Tăng số suất mời"
                        disabled={targetSlots >= 10 || !onChangeRowAllocation}
                        onClick={() =>
                          onChangeRowAllocation?.(
                            row.line,
                            targetAllocation.receptionId,
                            Math.min(10, targetSlots + 1),
                          )
                        }
                        className="flex size-6 items-center justify-center rounded-full border border-stone-300 text-stone-800 hover:bg-stone-100 disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#fdf4f6] p-3 text-center">
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <p className="text-base font-bold tabular-nums text-stone-900">
                          {targetSlots}
                        </p>
                        <p className="text-[11px] text-stone-600">Tổng suất</p>
                      </div>
                      <div>
                        <p
                          className={cn(
                            "text-base font-bold tabular-nums",
                            overLimit ? "text-red-600" : "text-stone-900",
                          )}
                        >
                          {newGroupNamedCount}
                        </p>
                        <p className="text-[11px] text-stone-600">Có tên</p>
                      </div>
                      <div>
                        <p className="text-base font-bold tabular-nums text-stone-900">
                          {newPartyUnnamedSlots}
                        </p>
                        <p className="text-[11px] text-stone-600">Chưa có tên</p>
                      </div>
                    </div>
                  </div>

                  {overLimit && (
                    <p role="alert" className="flex items-center gap-1.5 font-medium text-red-600">
                      <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Vượt {newGroupNamedCount - targetSlots} suất. Tăng số suất mời hoặc bỏ chọn
                        thành viên.
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })()}

      {selectedOption?.kind === "skip" && (
        <div className="border-t border-stone-200 pt-3 text-xs">
          <h4 className="font-semibold text-stone-900">Bỏ qua dòng này</h4>
          <p className="mt-1 text-stone-600">
            Không tạo nhóm mới và không thêm lời mời vào{" "}
            {targetAllocation ? targetReceptionName : "tiệc đang chọn"}. Mọi dữ liệu hiện có trong
            hệ thống được giữ nguyên.
          </p>
        </div>
      )}

      {allocationError && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700"
        >
          {allocationError}
        </p>
      )}

      <div className="flex justify-end">
        <Button
          size="sm"
          className="bg-[#a62b4c] text-white hover:bg-[#8f1d3d]"
          disabled={
            busy ||
            !selectedOption ||
            missingReceptionsForAllocate ||
            overLimit ||
            (selectedOption.kind === "create" && conflictingContacts)
          }
          onClick={() => {
            if (!selectedOption) return;
            if (selectedOption.kind === "allocate" && onAllocate) {
              let memberAllocation: ImportMemberAllocation | undefined;
              if (row.people?.length && targetAllocation) {
                const leaderSelected = existingMemberDetails.some(
                  (m) => m.isLeader && selectedExistingIds.includes(m.id),
                );
                const matchedMemberLines = existingMemberDetails
                  .filter((m) => !m.isLeader && selectedExistingIds.includes(m.id))
                  .map((m) => incomingByName.get(normalizeName(m.fullName))?.line)
                  .filter((n): n is number => typeof n === "number");
                const newMemberLines = allocatedNewMembers.map((m) => m.line);
                memberAllocation = {
                  receptionId: targetAllocation.receptionId,
                  memberRowNumbers: [
                    ...(leaderSelected ? [representativeLine] : []),
                    ...matchedMemberLines,
                    ...newMemberLines,
                  ],
                };
              }
              const builtRow =
                selectedFields.length > 0
                  ? importBody([{ ...row, values: draftValues }]).rows[0]
                  : undefined;
              const preparedMemberUpdates = Object.entries(memberUpdates)
                .filter(([, draft]) => draft.selectedFields.length > 0)
                .map(([guestId, draft]) => ({
                  guestId,
                  selectedFields: draft.selectedFields,
                  fullName: draft.fullName,
                  phone: draft.phone || null,
                  email: draft.email || null,
                }));
              const createNewRowNumbers = activeNewMembers.map((m) => m.payloadRow);
              onAllocate(
                selectedOption.targetId,
                createNewRowNumbers.length > 0,
                selectedOption.memberId,
                createNewRowNumbers.length > 0 ? createNewRowNumbers : undefined,
                selectedExistingIds,
                selectedFields.length > 0 ? selectedFields : undefined,
                builtRow,
                preparedMemberUpdates.length > 0 ? preparedMemberUpdates : undefined,
                memberAllocation,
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
