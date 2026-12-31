"use client";

import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/core/api/api-error";
import {
  hasFormulaPrefix,
  isValidGuestEmail,
  isValidGuestPhone,
} from "../utils/couple-import";
import { DIETARY_NOTE_MAX } from "../utils/party-limits";

export function PartyMemberForm({
  onAdd,
  groups,
}: {
  groups: { id: string; name: string }[];
  onAdd: (
    fullName: string,
    requestId: string,
    details: {
      side?: string;
      group?: string;
      note?: string;
      dietaryNote?: string;
      honorific?: string;
      phone?: string;
      email?: string;
    },
  ) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [dietaryNote, setDietaryNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ name: string; id: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const fullName = name.trim();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? "").trim() || undefined;
    const details = {
      side: value("side"),
      group: value("group"),
      note: value("note"),
      dietaryNote: dietaryNote.trim() || undefined,
      honorific: value("honorific"),
      phone: value("phone"),
      email: value("email"),
    };
    if (!fullName) {
      setError("Vui lòng nhập họ và tên thành viên.");
      return;
    }
    if (hasFormulaPrefix(fullName)) {
      setError("Họ và tên không được bắt đầu bằng =, +, @ hoặc -.");
      return;
    }
    if (details.honorific && hasFormulaPrefix(details.honorific)) {
      setError("Xưng hô không được bắt đầu bằng =, +, @ hoặc -.");
      return;
    }
    if (details.phone && !isValidGuestPhone(details.phone)) {
      setError(
        "SĐT cần 7–15 chữ số, có thể có dấu + ở đầu, khoảng trắng, dấu chấm, gạch nối hoặc ngoặc.",
      );
      return;
    }
    if (details.email && !isValidGuestEmail(details.email)) {
      setError("Email không hợp lệ (không chứa khoảng trắng và cần có tên miền hợp lệ).");
      return;
    }
    if (details.note && hasFormulaPrefix(details.note)) {
      setError("Ghi chú không được bắt đầu bằng =, +, @ hoặc -.");
      return;
    }
    if (dietaryNote.trim().length > DIETARY_NOTE_MAX) {
      setError(`Ghi chú ăn uống / dị ứng tối đa ${DIETARY_NOTE_MAX} ký tự.`);
      return;
    }
    const key = JSON.stringify([fullName, details]);
    if (saving) return;
    if (request.current?.name !== key) request.current = { name: key, id: crypto.randomUUID() };
    setSaving(true);
    setError("");
    try {
      await onAdd(fullName, request.current.id, details);
      form.reset();
      setName("");
      setDietaryNote("");
      request.current = null;
    } catch (cause) {
      if (cause instanceof ApiError && cause.backendCode === "PARTY_MEMBER_LIMIT_REACHED") {
        setError("Một nhóm khách tối đa 50 thành viên.");
      } else if (cause instanceof ApiError && cause.fieldErrors) {
        const firstMsg = Object.values(cause.fieldErrors).flat().find(Boolean);
        setError(firstMsg ?? cause.message);
      } else {
        setError(cause instanceof Error ? cause.message : "Chưa thêm được thành viên. Thử lại.");
      }
    } finally {
      setSaving(false);
    }
  }

  const dietaryLen = dietaryNote.length;

  return (
    <form noValidate onSubmit={submit} className="mb-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Tên thành viên mới"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={150}
          disabled={saving}
          placeholder="Thêm người đã biết tên vào nhóm"
          className="min-w-48 flex-1 rounded-lg border border-stone-200 px-3 py-2 text-xs"
        />
        <button
          type="submit"
          disabled={saving || !name.trim()}
          className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-[#a62b4c] disabled:opacity-50"
        >
          {saving ? "Đang thêm…" : "Thêm thành viên"}
        </button>
      </div>
      <details>
        <summary className="cursor-pointer text-xs">Thông tin cá nhân và liên hệ</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {[
            ["honorific", "Xưng hô", "text"],
            ["phone", "Số điện thoại", "tel"],
            ["email", "Email", "email"],
            ["note", "Ghi chú nội bộ", "text"],
          ].map(([key, label, type]) => (
            <label key={key} className="text-xs">
              {label}
              <input
                type={type}
                name={key}
                disabled={saving}
                className="mt-1 block w-full rounded-lg border px-3 py-2"
              />
            </label>
          ))}
          <label className="text-xs sm:col-span-2">
            <span className="flex items-center justify-between gap-2">
              <span>Ăn uống / dị ứng</span>
              <span
                className={`tabular-nums ${
                  dietaryLen > DIETARY_NOTE_MAX ? "font-semibold text-red-600" : "text-stone-400"
                }`}
              >
                {dietaryLen}/{DIETARY_NOTE_MAX}
              </span>
            </span>
            <input
              type="text"
              name="dietaryNote"
              value={dietaryNote}
              onChange={(event) => setDietaryNote(event.target.value)}
              disabled={saving}
              placeholder="Ví dụ: ăn chay, dị ứng hải sản…"
              className={`mt-1 block w-full rounded-lg border px-3 py-2 ${
                dietaryLen > DIETARY_NOTE_MAX ? "border-red-500" : ""
              }`}
            />
          </label>
          <label className="text-xs">
            Phía khách mời
            <select name="side" className="mt-1 block w-full rounded-lg border px-3 py-2">
              <option value="UNSPECIFIED">Chưa xác định</option>
              <option value="GROOM">Nhà trai</option>
              <option value="BRIDE">Nhà gái</option>
              <option value="MUTUAL">Chung</option>
            </select>
          </label>
          <label className="text-xs">
            Mối quan hệ
            <select
              name="group"
              defaultValue={groups.some((g) => g.id === "OTHER") ? "OTHER" : groups[0]?.id}
              className="mt-1 block w-full rounded-lg border px-3 py-2"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>
      <p className="text-xs text-stone-500">
        Sau khi thêm tên, mở mục bên dưới để cấp chỗ cho khách trước khi gửi thiệp.
      </p>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
