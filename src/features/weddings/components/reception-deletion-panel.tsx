"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { ErrorState } from "@/shared/feedback/error-state";
import {
  listReceptions,
  receptionDisplayName,
  receptionKeys,
  receptionDeletionPreview,
  receptionDeletionOperation,
  requestReceptionDeletion,
  retryReceptionDeletion,
  type Reception,
} from "../api/reception.api";
import { receptionPath } from "../lib/reception-navigation";

export function ReceptionDeletionPanel({
  weddingId,
  receptionId,
  reception,
}: {
  weddingId: string;
  receptionId: string;
  reception?: Reception;
}) {
  const { api } = useRuntime();
  const { isOwner } = usePermission();
  const router = useRouter();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [acknowledgedHash, setAcknowledgedHash] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const key = useRef<string | null>(null);
  const operationKey = ["reception-deletion", weddingId, receptionId];
  const operation = useQuery({
    queryKey: operationKey,
    queryFn: ({ signal }) => receptionDeletionOperation(api, weddingId, receptionId, signal),
    enabled: isOwner,
    refetchInterval: (query) => (query.state.data?.stage === "COMPLETED" ? false : 2000),
  });
  const preview = useQuery({
    queryKey: ["reception-deletion-preview", weddingId, receptionId],
    queryFn: ({ signal }) => receptionDeletionPreview(api, weddingId, receptionId, signal),
    enabled: isOwner && open && !operation.data,
  });
  const acknowledged = Boolean(preview.data && acknowledgedHash === preview.data.previewHash);
  const remove = useMutation({
    mutationFn: async () => {
      if (
        !preview.data ||
        !reception ||
        !acknowledged ||
        confirmation.trim() !== receptionDisplayName(reception)
      )
        throw new Error("Review the deletion impact first.");
      key.current ??= crypto.randomUUID();
      return requestReceptionDeletion(api, weddingId, receptionId, key.current, {
        expectedVersion: preview.data.receptionVersion,
        previewHash: preview.data.previewHash,
        confirmationType: preview.data.receptionType,
        acknowledged,
      });
    },
    onSuccess: (value) => {
      client.setQueryData(operationKey, value);
      setOpen(false);
      void client.invalidateQueries({ queryKey: receptionKeys.list(weddingId) });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        setAcknowledgedHash(null);
        setConfirmation("");
        key.current = null;
        void preview.refetch();
      }
      void operation.refetch();
    },
  });
  const retry = useMutation({
    mutationFn: () => {
      const current = operation.data;
      if (!current) throw new Error("Không tìm thấy yêu cầu xóa.");
      return retryReceptionDeletion(api, weddingId, receptionId, current.id);
    },
    onSuccess: (value) => client.setQueryData(operationKey, value),
  });
  useEffect(() => {
    if (operation.data?.stage === "CLEANUP_PENDING" || operation.data?.stage === "COMPLETED") {
      void client.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    }
  }, [client, operation.data?.stage, weddingId]);
  useEffect(() => {
    if (operation.data?.stage !== "COMPLETED") return;
    let active = true;
    void listReceptions(api, weddingId)
      .then((rows) => {
        if (!active) return;
        void client.invalidateQueries();
        router.replace(receptionPath(weddingId, rows.find((row) => row.status === "ACTIVE")?.id));
      })
      .catch(() => {
        if (active) router.replace(receptionPath(weddingId));
      });
    return () => {
      active = false;
    };
  }, [api, client, operation.data?.stage, router, weddingId]);
  if (!isOwner) return null;
  if (operation.isError)
    return <ErrorState error={operation.error} retry={() => void operation.refetch()} />;
  if (operation.data)
    return (
      <section className="space-y-3 rounded-xl border bg-card p-5" aria-live="polite">
        <h2 className="font-semibold">Tiến trình xóa tiệc</h2>
        <p>
          {operation.data.stage === "COMPLETED"
            ? "Đã xóa tiệc. Đang chuyển trang…"
            : operation.data.stage === "NEEDS_REVIEW"
              ? "Đang chờ xác minh hoặc đối soát tác vụ gửi. Tiệc vẫn đóng, không gửi lại tin nhắn."
              : "Tiệc đã đóng và đang được xử lý. Dữ liệu dùng chung được giữ lại."}
        </p>
        <p className="text-sm text-muted-foreground">
          Số lần xử lý: {operation.data.attemptCount}. Quota khách chỉ được giải phóng sau khi dữ
          liệu tiệc được xóa thành công.
        </p>
        {operation.data.errorCode && (
          <p role="alert">
            Chưa hoàn tất xử lý. Kiểm tra kết quả đối soát với người quản trị trước khi thử lại.
          </p>
        )}
        {operation.data.stage !== "COMPLETED" && (
          <Button variant="outline" disabled={retry.isPending} onClick={() => retry.mutate()}>
            {retry.isPending ? "Đang yêu cầu…" : "Yêu cầu kiểm tra lại"}
          </Button>
        )}
        {retry.isError && <p role="alert">Chưa gửi được yêu cầu. Vui lòng thử lại.</p>}
      </section>
    );
  if (!reception || reception.status !== "ACTIVE")
    return <p role="status">Đang tải tiến trình xử lý tiệc…</p>;
  return (
    <section className="space-y-3 rounded-xl border border-destructive/30 p-5">
      <h2 className="font-semibold">Xóa buổi tiệc</h2>
      <p className="text-sm text-muted-foreground">
        Xóa vĩnh viễn dữ liệu vận hành của tiệc này. Không thể hoàn tác.
      </p>
      <Button
        variant="outline"
        onClick={() => {
          key.current = null;
          setAcknowledgedHash(null);
          setConfirmation("");
          setOpen(true);
        }}
      >
        Xem ảnh hưởng và xóa tiệc
      </Button>
      <Modal
        open={open}
        onClose={() => {
          if (!remove.isPending) setOpen(false);
        }}
        title={`Xóa ${receptionDisplayName(reception)}`}
      >
        {preview.isPending && <p role="status">Đang tính ảnh hưởng…</p>}
        {preview.isError && (
          <ErrorState error={preview.error} retry={() => void preview.refetch()} />
        )}
        {preview.data && (
          <div className="space-y-4">
            <p>
              Sẽ xóa {preview.data.guests} nhóm khách ({preview.data.invitedPlaces} suất mời) và{" "}
              {preview.data.tables} bàn của tiệc này, cùng RSVP, check-in, thiệp và lịch sử gửi vận
              hành. Các liên kết mời cũ sẽ mất hiệu lực vĩnh viễn.
            </p>
            <p>
              Quota khách: {preview.data.currentGuestPlaces} → {preview.data.projectedGuestPlaces}.
              Quota bàn: {preview.data.currentTables} → {preview.data.projectedTables}.
            </p>
            <p>
              Giữ nguyên Wedding, Story, tiệc khác, sổ mừng, ảnh chứng từ, tài khoản ngân hàng và
              mẫu cảm ơn dùng chung. Lưu lại lịch sử cảm ơn và bằng chứng cần cho đối soát. Lượt gửi
              đã được tính không được hoàn lại; tin đã gửi không thể thu hồi.
            </p>
            {!preview.data.admissionEnabled && (
              <p role="status">Tính năng xóa vĩnh viễn hiện chưa khả dụng.</p>
            )}
            {acknowledgedHash !== null && !acknowledged && (
              <p role="alert">Dữ liệu đã thay đổi. Kiểm tra ảnh hưởng mới và xác nhận lại.</p>
            )}
            <label className="block text-sm">
              Nhập “{receptionDisplayName(reception)}” để xác nhận
              <input
                className="mt-1 w-full rounded-lg border bg-background p-2"
                value={confirmation}
                disabled={remove.isPending}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={acknowledged}
                disabled={remove.isPending}
                onChange={(event) =>
                  setAcknowledgedHash(
                    event.target.checked ? (preview.data?.previewHash ?? null) : null,
                  )
                }
              />
              Tôi hiểu dữ liệu nêu trên sẽ bị xóa vĩnh viễn và đã kiểm tra thông tin được giữ lại.
            </label>
            {remove.isError && (
              <p role="alert">
                {remove.error instanceof ApiError && remove.error.status === 409
                  ? "Dữ liệu đã thay đổi. Kiểm tra ảnh hưởng mới và xác nhận lại."
                  : "Chưa tiếp nhận được yêu cầu. Kiểm tra tiến trình trước khi thử lại."}
              </p>
            )}
            <Button
              disabled={
                !preview.data.admissionEnabled ||
                !acknowledged ||
                confirmation.trim() !== receptionDisplayName(reception) ||
                remove.isPending
              }
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? "Đang tiếp nhận…" : "Xóa vĩnh viễn tiệc này"}
            </Button>
          </div>
        )}
      </Modal>
    </section>
  );
}
