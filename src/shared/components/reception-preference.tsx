"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  previewReceptionUpdateImpact,
  receptionKeys,
  updateReception,
  type Reception,
  type ReceptionInformation,
  type ReceptionUpdateImpact,
} from "@/shared/api/receptions";

export function ReceptionPreference({
  row,
  field,
}: {
  row: Reception;
  field: "invitationTitle" | "defaultPartySlots";
}) {
  const { api } = useRuntime();
  const cache = useQueryClient();
  const title = field === "invitationTitle";
  const initial = title ? (row.invitationTitle ?? "") : String(row.defaultPartySlots ?? 1);
  const [value, setValue] = useState(initial);
  const [impact, setImpact] = useState<ReceptionUpdateImpact | null>(null);
  const { weddingId, id } = row;
  const save = useMutation({
    mutationFn: async () => {
      const input: ReceptionInformation = {
        expectedVersion: row.version,
        name: row.name,
        timezone: row.timezone,
        startsAt: row.startsAt,
        welcomeAt: row.welcomeAt,
        endsAt: row.endsAt,
        venueName: row.venueName,
        venueAddress: row.venueAddress,
        mapUrl: row.mapUrl,
        maxCapacity: row.maxCapacity,
        rsvpDeadline: row.rsvpDeadline,
        allowExtraSlotRequests: row.allowExtraSlotRequests,
        invitationTitle: title ? value.trim() || null : row.invitationTitle,
        defaultPartySlots: title ? row.defaultPartySlots : Number(value),
        confirmInvitationImpact: Boolean(impact),
      };
      if (title && !impact) {
        const preview = await previewReceptionUpdateImpact(api, weddingId, id, input);
        if (preview.requiresConfirmation) {
          setImpact(preview);
          return null;
        }
      }
      return updateReception(api, weddingId, id, input);
    },
    onSuccess: (result) => {
      if (!result) return;
      cache.setQueryData(receptionKeys.detail(weddingId, id), result);
      cache.setQueryData<Reception[]>(receptionKeys.list(weddingId), (rows) =>
        rows?.map((r) => (r.id === id ? result : r)),
      );
      void cache.invalidateQueries({ queryKey: receptionKeys.list(weddingId) });
      if (title) {
        void cache.invalidateQueries({ queryKey: ["invitation-design", weddingId] });
        void cache.invalidateQueries({ queryKey: ["invitation-design-overview", weddingId] });
        void cache.invalidateQueries({ queryKey: ["reception-resolved-preview", weddingId] });
      }
    },
  });
  const label = title ? "Tiêu đề trên thiệp" : "Số người mặc định mỗi nhóm";
  return (
    <details className="rounded-xl border bg-card px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">
        {label} · {initial || row.name}
      </summary>
      <form
        className="mt-3 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!save.isPending) save.mutate();
        }}
      >
        <p className="text-xs text-muted-foreground">
          {title
            ? "Để trống để dùng tên tiệc."
            : "Áp dụng cho nhóm mới khi chưa nhập số người được mời."}
        </p>
        <div className="flex items-center gap-2">
          <Input
            aria-label={label}
            name={field}
            type={title ? "text" : "number"}
            required={!title}
            maxLength={title ? 150 : undefined}
            min={title ? undefined : 1}
            max={title ? undefined : 10}
            placeholder={title ? row.name : undefined}
            value={value}
            disabled={save.isPending}
            className={title ? "max-w-md" : "w-24"}
            onChange={(e) => {
              setValue(e.target.value);
              setImpact(null);
              save.reset();
            }}
          />
          <Button type="submit" disabled={save.isPending || value.trim() === initial}>
            {impact ? "Xác nhận lưu" : "Lưu"}
          </Button>
        </div>
        {impact && (
          <p role="alert" className="text-sm text-amber-800">
            Tiêu đề mới sẽ hiện trên thiệp động. Nội dung in và tin nhắn đã gửi vẫn giữ nguyên.{" "}
            {impact.queuedJobsCount > 0 && impact.queuedJobsNotice}
          </p>
        )}
        {save.isError && (
          <p role="alert" className="text-destructive">
            {save.error instanceof ApiError && save.error.status === 409
              ? "Thông tin tiệc đã thay đổi. Hãy tải lại trang trước khi lưu."
              : "Không lưu được thay đổi. Hãy kiểm tra lại thông tin tiệc."}
          </p>
        )}
      </form>
    </details>
  );
}
