"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/core/api/api-error";
import { Button } from "@/shared/ui/button";

export function PartyMemberForm({
  onAdd,
  disabled = false,
  onCancel,
}: {
  onAdd: (fullName: string, requestId: string) => Promise<void>;
  disabled?: boolean;
  onCancel?: () => void;
}) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ name: string; id: string } | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameInput.current?.focus();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const fullName = name.trim();
    if (!fullName || saving || disabled) return;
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
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-border bg-background p-4">
      <label className="grid gap-2 text-sm font-medium">
        Họ và tên thành viên mới
        <input
          ref={nameInput}
          aria-label="Tên thành viên mới"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={150}
          disabled={saving || disabled}
          placeholder="Ví dụ: Nguyễn Minh An"
          className="min-h-11 w-full rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-primary"
        />
      </label>
      <p className="text-sm text-muted-foreground">
        Người mới được thêm vào danh sách nhóm. Bạn chọn tiệc và gán suất ở phần bên dưới.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
            Hủy
          </Button>
        )}
        <Button type="submit" disabled={saving || disabled || !name.trim()}>
          {saving ? "Đang thêm…" : "Thêm thành viên"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
