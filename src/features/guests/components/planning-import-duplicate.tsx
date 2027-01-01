"use client";

import { useState } from "react";
import { AlertCircle, Pencil } from "lucide-react";
import { sideLabels, type PlanningImportPreview } from "../api/planning.api";
import {
  normalizePhoneKey,
  validateCoupleRows,
  type CoupleRow,
  type ImportPerson,
} from "../utils/couple-import";
import { importDuplicateContext } from "../utils/planning-import-review";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { groupLabels } from "@/shared/lib/planning-groups";

function normalizeName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

const partyFields = [
  ["recipientName", "Tên người nhận", 0],
  ["honorific", "Danh xưng", 1],
  ["side", "Phía khách mời", 3],
  ["group", "Mối quan hệ", 4],
  ["phone", "SĐT", 5],
  ["email", "Email", 7],
  ["note", "Ghi chú", 6],
] as const;

export function PlanningImportDuplicate({
  row,
  check,
  currentAction,
  receptionId,
  targetReceptionName,
  onEdit,
  onEditGroup,
  allocationError,
  onCreate,
  onSkip,
  busy = false,
}: {
  row: CoupleRow;
  check: PlanningImportPreview["rows"][number];
  currentAction?: string;
  receptionId: string;
  targetReceptionName?: string;
  onEdit?: (line: number, values: string[]) => void;
  onEditGroup?: (line: number, people: ImportPerson[]) => void;
  allocationError?: string;
  onCreate: () => void;
  onSkip: () => void;
  busy?: boolean;
}) {
  const conflictingContacts = check.reasons.includes("CONFLICTING_IMPORT_CONTACTS");
  const context = importDuplicateContext(check, row, [receptionId], true);
  const guest = context.target?.guest;

  const sameMemberConflict = (() => {
    const incomingName = normalizeName(row.values[0] ?? "");
    const incomingPhone = normalizePhoneKey(row.values[5]);
    const incomingEmail = (row.values[7] ?? "").trim().toLowerCase();
    for (const { match } of context.candidates) {
      const existing = match.guest;
      if (!existing) continue;
      const sameName =
        incomingName.length > 0 && normalizeName(existing.recipientName) === incomingName;
      const existingPhone = normalizePhoneKey(existing.phone);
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

  const options = [
    { value: "create", title: "Vẫn tạo riêng" },
    { value: "skip", title: "Bỏ qua" },
  ];
  const [choice, setChoice] = useState(currentAction === "CREATE_SEPARATE" ? "create" : "skip");
  const firstLine = row.people?.[0]?.line ?? row.line;

  const incomingPeople = row.people?.length
    ? row.people.map((p) => ({
        line: p.line,
        name: p.values[0]?.trim() || "—",
        phone: p.values[5]?.trim() || "",
        email: p.values[7]?.trim() || "",
      }))
    : [];

  const [draftValues, setDraftValues] = useState<string[]>(() => [...row.values]);
  const [editingNewLine, setEditingNewLine] = useState<number | null>(null);
  const [newMemberDraft, setNewMemberDraft] = useState<{
    fullName: string;
    phone: string;
    email: string;
    error: string;
  } | null>(null);
  const [editingNewParty, setEditingNewParty] = useState(false);
  const [createPartyError, setCreatePartyError] = useState("");

  const allLines = row.people?.length ? row.people.map((p) => p.line) : [row.line];
  const minLine = Math.min(...allLines);
  const maxLine = Math.max(...allLines);
  const lineBadge = minLine === maxLine ? `Dòng ${minLine}` : `Dòng ${minLine}–${maxLine}`;

  const openNewMemberEditor = (m: (typeof incomingPeople)[number]) => {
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
    if (editedPerson && editedPerson.line === firstLine) {
      const nextRowValues = [...row.values];
      nextRowValues[0] = checked.values[0] ?? "";
      nextRowValues[5] = checked.values[5] ?? "";
      nextRowValues[7] = checked.values[7] ?? "";
      setDraftValues(nextRowValues);
      onEdit?.(row.line, nextRowValues);
    }
  };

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
                )}
              >
                <input
                  type="radio"
                  name={`duplicate-${row.line}`}
                  value={option.value}
                  checked={checked}
                  onChange={() => setChoice(option.value)}
                  className="size-4 accent-[#a62b4c]"
                />
                <span>{option.title}</span>
              </label>
            );
          })}
        </div>
        {sameMemberConflict && (
          <p className="text-xs font-medium text-amber-800">
            Trùng thông tin khách với hồ sơ <strong>{sameMemberConflict.name}</strong> (
            {sameMemberConflict.contacts.join(", ")}) trong tiệc đang chọn. Bạn có thể chọn{" "}
            <strong>Bỏ qua</strong> để giữ nguyên hoặc <strong>Vẫn tạo riêng</strong> nếu đây là lời
            mời độc lập.
          </p>
        )}
      </div>

      {conflictingContacts && (
        <div
          role="alert"
          className="space-y-1 rounded-lg bg-red-50 px-3 py-2 font-medium text-red-700"
        >
          {check.contactConflicts && check.contactConflicts.length > 0 ? (
            check.contactConflicts.map((conflict, idx) => {
              const formatOwners = (
                owners: NonNullable<typeof check.contactConflicts>[number]["phoneOwners"],
              ) =>
                owners
                  .map((o) =>
                    o.fullName.toLowerCase() === o.partyName.toLowerCase()
                      ? o.fullName
                      : `${o.fullName} (nhóm ${o.partyName})`,
                  )
                  .join(", ");
              return (
                <p key={idx}>
                  {conflict.incomingName ? `${conflict.incomingName}: ` : ""}
                  SĐT{conflict.phone ? ` (${conflict.phone})` : ""} khớp với{" "}
                  <strong>{formatOwners(conflict.phoneOwners)}</strong> · Email
                  {conflict.email ? ` (${conflict.email})` : ""} khớp với{" "}
                  <strong>{formatOwners(conflict.emailOwners)}</strong>. Sửa liên hệ trong Preview
                  hoặc bỏ qua nhóm này.
                </p>
              );
            })
          ) : (
            <p>
              SĐT và email khớp hai người khác nhau. Hãy chỉnh dữ liệu trong Preview hoặc bỏ qua
              dòng này.
            </p>
          )}
        </div>
      )}

      {choice === "create" &&
        (() => {
          const newPartyMembersCount = incomingPeople.length || 1;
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
                  p.line === firstLine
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

              {incomingPeople.length > 0 && (
                <div className="space-y-2 border-t border-stone-200 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-900">
                      Thành viên nhóm mới ({newPartyMembersCount} người)
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#fdf4f6] text-stone-800">
                        <tr>
                          <th className="px-2.5 py-2 font-semibold">Thành viên</th>
                          <th className="w-10 px-2 py-2" aria-label="Sửa" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 bg-white">
                        {incomingPeople.map((p) => {
                          const isEditingThis =
                            p.line === firstLine ? editingNewParty : editingNewLine === p.line;
                          return (
                            <tr key={p.line}>
                              <td className="px-2.5 py-2">
                                <span className="block font-medium text-stone-900">{p.name}</span>
                                <span className="block text-[11px] text-stone-600">
                                  {"Thành viên mới"}
                                  {p.phone ? ` · ${p.phone}` : ""}
                                </span>
                              </td>
                              <td className="px-2 py-2 text-right">
                                {((p.line === firstLine && onEdit) ||
                                  (!(p.line === firstLine) && onEditGroup)) && (
                                  <button
                                    type="button"
                                    aria-label={`Chỉnh sửa ${p.name}`}
                                    onClick={() => {
                                      if (p.line === firstLine) {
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
            </div>
          );
        })()}

      {choice === "skip" && (
        <div className="border-t border-stone-200 pt-3 text-xs">
          <h4 className="font-semibold text-stone-900">Bỏ qua dòng này</h4>
          <p className="mt-1 text-stone-600">
            Không tạo nhóm mới và không thêm lời mời vào {targetReceptionName ?? "tiệc đang chọn"}.
            Mọi dữ liệu hiện có trong hệ thống được giữ nguyên.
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
          disabled={busy}
          onClick={choice === "create" ? onCreate : onSkip}
        >
          Tiếp tục<span className="sr-only"> xử lý dòng {row.line}</span>
        </Button>
      </div>
    </div>
  );
}
