"use client";

import Link from "next/link";
import { ReceptionDeletionPanel } from "./reception-deletion-panel";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { ApiError } from "@/core/api/api-error";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { ErrorState } from "@/shared/feedback/error-state";
import {
  createReception,
  getReception,
  listReceptions,
  receptionKeys,
  receptionLabels,
  receptionTypes,
  updateReception,
  type Reception,
  type ReceptionInformation,
} from "../api/reception.api";
import { isoToLocalDateTime, localDateTimeToIso } from "../schemas/wedding.schema";
import { receptionPath } from "./reception-selector";

export function ReceptionManagement({
  weddingId,
  receptionId,
}: {
  weddingId: string;
  receptionId?: string;
}) {
  const { api } = useRuntime();
  const { isOwner } = usePermission();
  const client = useQueryClient();
  const list = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: env.multiReception,
  });
  const detail = useQuery({
    queryKey: receptionKeys.detail(weddingId, receptionId ?? ""),
    queryFn: ({ signal }) => getReception(api, weddingId, receptionId ?? "", signal),
    enabled: env.multiReception && Boolean(receptionId),
    // Preserve in-progress values. Server version checks still reject stale saves.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const create = useMutation({
    mutationFn: (type: (typeof receptionTypes)[number]) => createReception(api, weddingId, type),
    onSuccess: () => client.invalidateQueries({ queryKey: receptionKeys.list(weddingId) }),
  });
  if (!env.multiReception) return <p>Trang này hiện chưa khả dụng.</p>;
  if (list.isPending || (receptionId && detail.isPending))
    return <p role="status">Đang tải tiệc cưới…</p>;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  if (receptionId && detail.isError)
    return detail.error instanceof ApiError && detail.error.status === 404 && isOwner ? (
      <ReceptionDeletionPanel weddingId={weddingId} receptionId={receptionId} />
    ) : (
      <ErrorState error={detail.error} retry={() => void detail.refetch()} />
    );
  const row = detail.data?.id === receptionId ? detail.data : undefined;
  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="font-display text-3xl">{row ? receptionLabels[row.type] : "Tiệc cưới"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Mỗi tiệc có thông tin và danh sách khách riêng. Thông tin đám cưới và Story được dùng
          chung.
        </p>
      </header>
      {!receptionId && (
        <>
          {list.data.length === 0 && (
            <div className="rounded-xl border border-dashed p-6">
              <h2 className="text-lg font-semibold">Tạo tiệc cưới đầu tiên</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Chọn Nhà trai, Nhà gái hoặc Tiệc chung để bắt đầu.
              </p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            {receptionTypes.map((type) => {
              const reception = list.data.find((item) => item.type === type);
              return (
                <div key={type} className="space-y-4 rounded-xl border bg-card p-4">
                  <h2 className="font-semibold">{receptionLabels[type]}</h2>
                  {reception ? (
                    <Button asChild variant="outline">
                      <Link href={receptionPath(weddingId, reception.id)}>Xem thông tin</Link>
                    </Button>
                  ) : isOwner ? (
                    <Button disabled={create.isPending} onClick={() => create.mutate(type)}>
                      Tạo tiệc
                    </Button>
                  ) : (
                    <p className="text-sm text-muted-foreground">Chưa tạo tiệc</p>
                  )}
                </div>
              );
            })}
          </div>
          {create.isError && <ReceptionError error={create.error} />}
        </>
      )}
      {row && (
        <>
          <Link className="text-sm text-primary hover:underline" href={receptionPath(weddingId)}>
            ← Tất cả tiệc cưới
          </Link>
          {row.status === "DELETING" ? (
            <p role="status">Tiệc đang được xóa. Bạn không thể thay đổi thông tin tiệc này.</p>
          ) : (
            <ReceptionForm
              key={`${weddingId}:${row.id}:${row.version}`}
              row={row}
              editable={isOwner}
            />
          )}
        </>
      )}
      {row && isOwner && (
        <ReceptionDeletionPanel weddingId={weddingId} receptionId={row.id} reception={row} />
      )}
    </section>
  );
}

function ReceptionForm({ row, editable }: { row: Reception; editable: boolean }) {
  const { api } = useRuntime();
  const client = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (input: ReceptionInformation) => updateReception(api, row.weddingId, row.id, input),
    onSuccess: (saved) => {
      client.setQueryData(receptionKeys.detail(row.weddingId, row.id), saved);
      void client.invalidateQueries({ queryKey: receptionKeys.list(row.weddingId) });
    },
  });
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const timezone = text("timezone");
    try {
      const date = (name: string) => (text(name) ? localDateTimeToIso(text(name), timezone) : null);
      const startsAt = date("startsAt"),
        endsAt = date("endsAt"),
        rsvpDeadline = date("rsvpDeadline");
      if (endsAt && (!startsAt || endsAt <= startsAt))
        throw new Error("Giờ kết thúc phải sau giờ bắt đầu.");
      if (rsvpDeadline && startsAt && rsvpDeadline > startsAt)
        throw new Error("Hạn RSVP phải trước hoặc bằng giờ bắt đầu tiệc.");
      save.mutate({
        expectedVersion: row.version,
        startsAt,
        endsAt,
        rsvpDeadline,
        timezone,
        venueName: text("venueName") || null,
        venueAddress: text("venueAddress") || null,
        maxCapacity: text("maxCapacity") ? Number(text("maxCapacity")) : null,
      });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Thông tin chưa hợp lệ.");
    }
  }
  return (
    <form
      data-reception-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={submit}
      className="space-y-5 rounded-xl border bg-card p-5"
    >
      <h2 className="text-lg font-semibold">Thông tin tiệc</h2>
      <fieldset disabled={!editable || save.isPending} className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-2 text-sm">
          Bắt đầu
          <Input
            name="startsAt"
            type="datetime-local"
            defaultValue={isoToLocalDateTime(row.startsAt, row.timezone)}
          />
        </label>
        <label className="space-y-2 text-sm">
          Kết thúc
          <Input
            name="endsAt"
            type="datetime-local"
            defaultValue={isoToLocalDateTime(row.endsAt, row.timezone)}
          />
        </label>
        <label className="space-y-2 text-sm">
          Múi giờ
          <Input name="timezone" required maxLength={100} defaultValue={row.timezone} />
        </label>
        <label className="space-y-2 text-sm">
          Hạn RSVP
          <Input
            name="rsvpDeadline"
            type="datetime-local"
            defaultValue={isoToLocalDateTime(row.rsvpDeadline, row.timezone)}
          />
        </label>
        <label className="space-y-2 text-sm sm:col-span-2">
          Địa điểm
          <Input name="venueName" maxLength={200} defaultValue={row.venueName ?? ""} />
        </label>
        <label className="space-y-2 text-sm sm:col-span-2">
          Địa chỉ
          <Input name="venueAddress" maxLength={2000} defaultValue={row.venueAddress ?? ""} />
        </label>
        <label className="space-y-2 text-sm">
          Sức chứa
          <Input
            name="maxCapacity"
            type="number"
            min={1}
            max={2147483647}
            step={1}
            defaultValue={row.maxCapacity ?? ""}
          />
        </label>
      </fieldset>
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      {save.isError && (
        <ReceptionError
          error={save.error}
          retry={() =>
            void client.invalidateQueries({ queryKey: receptionKeys.detail(row.weddingId, row.id) })
          }
        />
      )}
      {editable && (
        <Button type="submit" disabled={save.isPending || !dirty}>
          {save.isPending ? "Đang lưu…" : "Lưu thông tin"}
        </Button>
      )}
    </form>
  );
}

function ReceptionError({ error, retry }: { error: unknown; retry?: () => void }) {
  const messages: Record<string, string> = {
    RECEPTION_TYPE_EXISTS: "Loại tiệc này đã tồn tại. Tải lại danh sách để xem tiệc đã tạo.",
    RECEPTION_CONCURRENCY_CONFLICT:
      "Thông tin tiệc đã thay đổi. Tải lại thông tin mới nhất trước khi lưu tiếp.",
    RECEPTION_DELETING: "Tiệc đang được xóa nên không thể chỉnh sửa.",
    RECEPTION_DELETION_DISABLED: "Chức năng xóa tiệc hiện chưa khả dụng.",
  };
  const message = error instanceof ApiError ? messages[error.backendCode ?? ""] : undefined;
  if (!message) return <ErrorState error={error} retry={retry} />;
  return (
    <div role="alert" className="space-y-3 rounded-xl border border-destructive/30 p-4">
      <p className="text-sm">{message}</p>
      {retry && (
        <Button type="button" variant="outline" onClick={retry}>
          Tải lại thông tin
        </Button>
      )}
    </div>
  );
}
