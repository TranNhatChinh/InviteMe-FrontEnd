"use client";

import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/core/api/api-error";

export function PartyMemberForm({
  onAdd,
}: {
  onAdd: (fullName: string, requestId: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ name: string; id: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const fullName = name.trim();
    if (!fullName || saving) return;
    if (request.current?.name !== fullName)
      request.current = { name: fullName, id: crypto.randomUUID() };
    setSaving(true);
    setError("");
    try {
      await onAdd(fullName, request.current.id);
      setName("");
      request.current = null;
    } catch (cause) {
      if (cause instanceof ApiError && cause.backendCode === "PARTY_MEMBER_LIMIT_REACHED") {
        setError("Một nhóm khách tối đa 50 thành viên.");
      } else {
        setError(cause instanceof Error ? cause.message : "Chưa thêm được thành viên. Thử lại.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-3 space-y-2">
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
      <p className="text-xs text-stone-500">
        Thêm tên chưa cấp thêm suất. Chọn tiệc ở bảng bên dưới để dùng suất còn trống hoặc cấp thêm
        suất.
      </p>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
