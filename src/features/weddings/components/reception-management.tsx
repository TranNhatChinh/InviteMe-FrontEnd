"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Armchair,
  ArrowLeft,
  BarChart3,
  CalendarCheck2,
  CalendarClock,
  CalendarHeart,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Plus,
  QrCode,
  Users,
  UsersRound,
} from "lucide-react";
import { ReceptionRsvpControl } from "@/shared/components/reception-rsvp-control";
import { ReceptionDeletionPanel } from "./reception-deletion-panel";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { ApiError } from "@/core/api/api-error";
import { usePermission } from "@/shared/components/permission-guard";
import { ActionMenu } from "@/shared/ui/action-menu";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { Input } from "@/shared/ui/input";
import { ErrorState } from "@/shared/feedback/error-state";
import {
  finalizeReception,
  getFinalizationPreview,
  getReception,
  listReceptions,
  receptionDisplayName,
  receptionKeys,
  type Reception,
} from "../api/reception.api";
import { ReceptionForm } from "./reception-form";
import { chosenTemplateStudio } from "../lib/chosen-template";
import { receptionPath } from "./reception-selector";
import { CoHostReceptionList, CoHostReceptionWorkspace } from "./co-host-workspace";

export type ReceptionCapacityPlan = {
  planName: string;
  usage?: { receptions: number };
  limits: { guestPlaces: number | null; receptions?: number | null };
};

function formatDateTimeVi(iso: string | null | undefined, timezone: string, dateOnly = false) {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    ...(!dateOnly && { timeStyle: "short" }),
    timeZone: timezone || "Asia/Ho_Chi_Minh",
  }).format(parsed);
}

function needsCapacity(row: Reception) {
  return row.readyForGuests === false || (row.readyForGuests === undefined && !row.maxCapacity);
}

export function ReceptionManagement({
  weddingId,
  receptionId,
  plan,
}: {
  weddingId: string;
  receptionId?: string;
  plan?: ReceptionCapacityPlan;
}) {
  const { api } = useRuntime();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { access, isOwner } = usePermission();
  const [editing, setEditing] = useState(false);
  const [deletionOpen, setDeletionOpen] = useState(false);
  const [creatingManual, setCreatingManual] = useState(false);
  const creating = creatingManual || (!receptionId && searchParams.get("create") === "1");
  const setCreating = (next: boolean) => {
    setCreatingManual(next);
    if (!next && searchParams.get("create") === "1") {
      router.replace(receptionPath(weddingId));
    }
  };
  const [finalizingReception, setFinalizingReception] = useState<Reception | null>(null);

  const list = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: env.multiReception,
  });
  const detail = useQuery({
    queryKey: receptionKeys.detail(weddingId, receptionId ?? ""),
    queryFn: ({ signal }) => getReception(api, weddingId, receptionId ?? "", signal),
    enabled: env.multiReception && Boolean(receptionId),
    staleTime: 0,
    refetchOnWindowFocus: !editing,
    refetchInterval: editing ? false : 10000,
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
  if (access?.receptionIds) {
    if (row)
      return <CoHostReceptionWorkspace weddingId={weddingId} reception={row} access={access} />;
    return <CoHostReceptionList weddingId={weddingId} receptions={list.data} />;
  }

  const receptions = list.data ?? [];
  const activeReceptionCount =
    plan?.usage?.receptions ?? receptions.filter((r) => r.status === "ACTIVE").length;
  const limit = plan?.limits.receptions;
  const full = limit != null && activeReceptionCount >= limit;

  return (
    <section data-reception-screen className="mx-auto max-w-6xl space-y-6">
      {!creating && !receptionId && (
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 font-display text-3xl font-semibold sm:text-4xl">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
                <CalendarHeart className="size-6" />
              </span>
              Quản lý tiệc cưới
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Mỗi tiệc có danh sách khách và RSVP riêng.
            </p>
          </div>
          {!receptionId && !creating && isOwner && (
            <Button
              className="rounded-xl gap-2"
              onClick={() => setCreating(true)}
              disabled={full}
              data-testid="open-create-reception"
            >
              <Plus className="size-4" />
              Tạo tiệc
            </Button>
          )}
        </header>
      )}

      {!receptionId && isOwner && full && (
        <p role="status" className="rounded-xl border p-4 text-sm">
          Đã dùng {activeReceptionCount}/{limit} buổi tiệc của gói {plan?.planName}.{" "}
          <Link className="underline" href={`/weddings/${encodeURIComponent(weddingId)}/plan`}>
            Xem gói dịch vụ
          </Link>
          {creating && (
            <Button variant="outline" onClick={() => setCreating(false)}>
              Quay lại
            </Button>
          )}
        </p>
      )}
      {!receptionId && creating && isOwner && !full && (
        <ReceptionForm
          weddingId={weddingId}
          plan={plan}
          existingNames={receptions.map((r) => r.name)}
          activeReceptionCount={activeReceptionCount}
          editable
          onCancel={() => setCreating(false)}
          onSaved={(saved) => {
            setCreating(false);
            const base = receptionPath(weddingId, saved.id);
            const paperTemplate = searchParams.get("paperTemplate") ?? undefined;
            router.push(chosenTemplateStudio(base, { paperTemplate }) ?? base);
          }}
        />
      )}

      {!receptionId && !creating && (
        <>
          {receptions.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-primary/25 bg-card/80 px-6 py-12 text-center shadow-sm">
              <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-primary/10 text-primary">
                <CalendarHeart className="size-8" />
              </div>
              <h2 className="mt-4 font-display text-2xl font-semibold">
                Chưa có buổi tiệc nào được tạo
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
                Bạn vẫn có thể thiết kế Website cưới và Mẫu thiệp chung ngay bây giờ, hoặc tạo buổi
                tiệc đầu tiên để bắt đầu chuẩn bị danh sách khách mời.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {isOwner && (
                  <Button
                    className="rounded-xl gap-2"
                    onClick={() => setCreating(true)}
                    disabled={full}
                    data-testid="empty-create-reception"
                  >
                    <Plus className="size-4" />
                    Tạo tiệc đầu tiên
                  </Button>
                )}
                <Button asChild variant="outline" className="rounded-xl">
                  <Link href={`/weddings/${encodeURIComponent(weddingId)}/website`}>
                    Thiết kế website cưới
                  </Link>
                </Button>
                <Button asChild variant="outline" className="rounded-xl">
                  <Link href={`/weddings/${encodeURIComponent(weddingId)}/studio`}>
                    Thiết kế mẫu thiệp chung
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {receptions.map((reception) => {
                const isDraftIncomplete = needsCapacity(reception);
                const startLabel = formatDateTimeVi(reception.startsAt, reception.timezone);
                const welcomeLabel = formatDateTimeVi(reception.welcomeAt, reception.timezone);

                return (
                  <article
                    key={reception.id}
                    data-reception-card={reception.id}
                    className="flex flex-col justify-between rounded-3xl border border-primary/15 bg-card/90 p-6 shadow-sm"
                  >
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-medium ${
                            reception.status === "DELETING"
                              ? "bg-primary/10 text-primary"
                              : reception.status === "FINALIZED"
                                ? "border border-slate-200 bg-slate-100 text-slate-800"
                                : isDraftIncomplete
                                  ? "bg-amber-100/80 text-amber-900"
                                  : "bg-emerald-50 text-emerald-800"
                          }`}
                        >
                          {reception.status === "DELETING"
                            ? "Đang xóa"
                            : reception.status === "FINALIZED"
                              ? "Đã kết thúc"
                              : isDraftIncomplete
                                ? "Chưa đặt sức chứa"
                                : "Có thể thêm khách"}
                        </span>
                        {reception.maxCapacity ? (
                          <span className="text-xs font-medium text-muted-foreground">
                            Tối đa {reception.maxCapacity} khách
                          </span>
                        ) : null}
                      </div>

                      <div>
                        <h2 className="font-display text-2xl font-semibold text-foreground">
                          {receptionDisplayName(reception)}
                        </h2>
                      </div>

                      <dl className="space-y-2 text-xs text-muted-foreground">
                        <div className="flex items-start gap-2">
                          <CalendarClock className="mt-0.5 size-3.5 shrink-0 text-primary" />
                          <div>
                            <dt className="sr-only">Thời gian</dt>
                            <dd>
                              {startLabel ? `Tổ chức: ${startLabel}` : "Chưa đặt ngày giờ tổ chức"}
                              {welcomeLabel ? ` · Đón khách: ${welcomeLabel}` : ""}
                            </dd>
                          </div>
                        </div>
                        <div className="flex items-start gap-2">
                          <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                          <div>
                            <dt className="sr-only">Địa điểm</dt>
                            <dd>
                              {[reception.venueName, reception.venueAddress]
                                .filter(Boolean)
                                .join(" · ") || "Chưa đặt địa điểm"}
                            </dd>
                          </div>
                        </div>
                      </dl>

                      {reception.status === "FINALIZED" && reception.finalizedAt && (
                        <p className="text-xs text-muted-foreground">
                          Chốt tiệc lúc{" "}
                          {formatDateTimeVi(reception.finalizedAt, reception.timezone)}
                          {reception.finalizedByName ? ` bởi ${reception.finalizedByName}` : ""}
                        </p>
                      )}
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border/50 pt-4">
                      <Button asChild variant="outline" size="sm" className="rounded-xl">
                        <Link href={receptionPath(weddingId, reception.id)}>Xem thông tin</Link>
                      </Button>
                      <Button asChild variant="outline" size="sm" className="rounded-xl">
                        <Link
                          href={`/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(reception.id)}/guests`}
                        >
                          Khách mời
                        </Link>
                      </Button>
                      {reception.status === "FINALIZED" ? (
                        <Button asChild size="sm" className="rounded-xl">
                          <Link
                            href={`/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(reception.id)}/summary`}
                          >
                            <BarChart3 className="size-3.5" />
                            Xem tổng kết
                          </Link>
                        </Button>
                      ) : (
                        reception.status === "ACTIVE" &&
                        isOwner && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="rounded-xl text-muted-foreground"
                            onClick={() => setFinalizingReception(reception)}
                          >
                            <Lock className="size-3.5" />
                            Kết thúc tiệc
                          </Button>
                        )
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {row && (
        <>
          <header className="space-y-5">
            <Link
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground hover:underline"
              href={receptionPath(weddingId)}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Danh sách tiệc cưới
            </Link>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"
                  aria-hidden="true"
                >
                  <CalendarHeart className="size-6" />
                </span>
                <div className="min-w-0">
                  <h1 className="font-display text-3xl font-semibold [overflow-wrap:anywhere] sm:text-4xl">
                    {receptionDisplayName(row)}
                  </h1>
                  {(row.startsAt || row.venueName || row.venueAddress) && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {[
                        formatDateTimeVi(row.startsAt, row.timezone, true),
                        row.venueName || row.venueAddress,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </div>
              </div>
              {isOwner && row.status === "ACTIVE" && (
                <ActionMenu
                  label="Thao tác buổi tiệc"
                  items={[
                    { label: "Kết thúc tiệc", onSelect: () => setFinalizingReception(row) },
                    {
                      label: "Xóa tiệc",
                      onSelect: () => setDeletionOpen(true),
                      destructive: true,
                      separatorBefore: true,
                    },
                  ]}
                />
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
              <Button asChild variant="outline" className="rounded-xl">
                <Link href={receptionPath(weddingId, row.id) + "/invitations"}>
                  <Mail className="size-4" />
                  Thiệp mời &amp; gửi thiệp
                </Link>
              </Button>
              <Button asChild className="rounded-xl">
                <Link href={receptionPath(weddingId, row.id) + "/guests"}>
                  <Users className="size-4" />
                  Danh sách khách mời
                </Link>
              </Button>
            </div>
          </header>

          {row.status === "ACTIVE" && needsCapacity(row) && !editing && (
            <div
              role="status"
              data-reception-readiness-banner
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300/80 bg-amber-50/80 px-5 py-4 text-sm text-amber-950"
            >
              <p>Đặt số khách tối đa trước khi thêm khách mời.</p>
              {isOwner && (
                <Button
                  size="sm"
                  className="rounded-xl"
                  onClick={() => setEditing(true)}
                  data-testid="complete-missing-reception-fields"
                >
                  <Pencil className="size-3.5" />
                  Đặt số khách tối đa
                </Button>
              )}
            </div>
          )}

          {row.status === "FINALIZED" && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/90 px-5 py-4">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 size-4 text-slate-700" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Tiệc đã kết thúc</p>
                  <p className="text-xs text-muted-foreground">
                    Dữ liệu vận hành đã chuyển sang chế độ chỉ xem
                    {row.finalizedAt
                      ? ` · Chốt lúc ${formatDateTimeVi(row.finalizedAt, row.timezone)}`
                      : ""}
                    {row.finalizedByName ? ` bởi ${row.finalizedByName}` : ""}
                  </p>
                </div>
              </div>
              <Button asChild>
                <Link href={`/weddings/${weddingId}/receptions/${row.id}/summary`}>
                  <BarChart3 />
                  Xem tổng kết
                </Link>
              </Button>
            </div>
          )}

          <div
            className={
              row.status === "ACTIVE" && !editing
                ? "grid items-stretch gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
                : "grid gap-4"
            }
          >
            {row.status === "DELETING" ? (
              <p role="status">Tiệc đang được xóa. Bạn không thể thay đổi thông tin tiệc này.</p>
            ) : editing && row.status === "ACTIVE" ? (
              <ReceptionForm
                key={`${weddingId}:${row.id}:${row.version}`}
                row={row}
                weddingId={weddingId}
                plan={plan}
                existingNames={receptions.map((r) => r.name)}
                activeReceptionCount={activeReceptionCount}
                editable={isOwner}
                onCancel={() => setEditing(false)}
                onSaved={() => setEditing(false)}
              />
            ) : (
              <div className="rounded-2xl border bg-card p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
                  <h2 className="text-lg font-semibold">Thông tin tiệc</h2>
                  {isOwner && row.status === "ACTIVE" && (
                    <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                      <Pencil className="size-4" />
                      Chỉnh sửa
                    </Button>
                  )}
                </div>
                <dl className="divide-y divide-border/60">
                  {[
                    ...(row.welcomeAt
                      ? [
                          {
                            Icon: Clock,
                            label: "Giờ đón khách",
                            value: formatDateTimeVi(row.welcomeAt, row.timezone),
                          },
                        ]
                      : []),
                    {
                      Icon: CalendarHeart,
                      label: "Ngày giờ tổ chức",
                      value:
                        formatDateTimeVi(row.startsAt, row.timezone) ?? "Chưa đặt ngày giờ tổ chức",
                    },
                    {
                      Icon: UsersRound,
                      label: "Sức chứa tối đa",
                      value: row.maxCapacity ? `${row.maxCapacity} khách` : "Chưa đặt sức chứa",
                    },
                    {
                      Icon: MapPin,
                      label: "Địa điểm",
                      value:
                        [row.venueName, row.venueAddress].filter(Boolean).join(" · ") ||
                        "Chưa đặt địa điểm",
                    },
                  ].map(({ Icon, label, value }) => (
                    <div key={label} className="flex flex-wrap justify-between gap-3 py-4 text-sm">
                      <dt className="flex items-center gap-3 text-muted-foreground">
                        <Icon className="size-4" />
                        {label}
                      </dt>
                      <dd className="text-right font-medium">{value}</dd>
                    </div>
                  ))}
                  {row.mapUrl && (
                    <div className="flex flex-wrap justify-between gap-3 py-4 text-sm">
                      <dt className="flex items-center gap-3 text-muted-foreground">
                        <ExternalLink className="size-4" />
                        Bản đồ chỉ đường
                      </dt>
                      <dd className="text-right font-medium">
                        <a
                          href={row.mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          Mở bản đồ
                          <ExternalLink className="size-3.5" />
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            )}
            {row.status === "ACTIVE" && (
              <ReceptionRsvpControl
                weddingId={weddingId}
                receptions={[row]}
                editable={isOwner}
                detail
              />
            )}
          </div>
        </>
      )}

      {row && isOwner && row.status !== "FINALIZED" && (
        <ReceptionDeletionPanel
          weddingId={weddingId}
          receptionId={row.id}
          reception={row}
          open={deletionOpen}
          onClose={() => setDeletionOpen(false)}
        />
      )}
      {finalizingReception && (
        <FinalizeReceptionModal
          weddingId={weddingId}
          reception={finalizingReception}
          onClose={() => setFinalizingReception(null)}
        />
      )}
    </section>
  );
}

function ReceptionError({
  error,
  weddingId,
  retry,
}: {
  error: unknown;
  weddingId: string;
  retry?: () => void;
}) {
  if (
    error instanceof ApiError &&
    error.backendCode === "PLAN_LIMIT_REACHED" &&
    error.entitlement?.feature === "receptions"
  ) {
    const { limit, used, requested } = error.entitlement;
    return (
      <div role="alert" className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <div className="space-y-1">
          <p className="text-sm font-semibold">Đã đạt giới hạn số tiệc của gói hiện tại</p>
          <p className="text-sm text-muted-foreground">
            {limit == null
              ? `Đã dùng ${used} tiệc.`
              : `Gói hiện tại cho phép tối đa ${limit} tiệc; bạn đã dùng ${used}.`}{" "}
            Hãy xem gói dịch vụ để thêm {requested} tiệc.
          </p>
        </div>
        <Button asChild type="button" variant="outline">
          <Link href={`/weddings/${weddingId}/plan`}>Xem gói dịch vụ</Link>
        </Button>
      </div>
    );
  }

  const messages: Record<string, string> = {
    RSVP_WINDOW_INVALID: "Hãy kiểm tra giờ mở và hạn phản hồi trong Cài đặt RSVP.",
    RECEPTION_CONCURRENCY_CONFLICT:
      "Thông tin tiệc đã thay đổi. Tải lại thông tin mới nhất trước khi lưu tiếp.",
    RECEPTION_CAPACITY_REQUIRED: "Không thể xóa sức chứa khi tiệc đã có khách được phân bổ.",
    RECEPTION_DELETING: "Tiệc đang được xóa nên không thể chỉnh sửa.",
    RECEPTION_DELETION_DISABLED: "Chức năng xóa tiệc hiện chưa khả dụng.",
    RECEPTION_FINALIZED: "Tiệc đã kết thúc và dữ liệu đã chuyển sang chế độ chỉ xem.",
    RECEPTION_ALREADY_FINALIZED: "Tiệc này đã được kết thúc trước đó.",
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

export function FinalizeReceptionModal({
  weddingId,
  reception,
  onClose,
  onFinalized,
}: {
  weddingId: string;
  reception: Reception;
  onClose: () => void;
  onFinalized?: () => void;
}) {
  const { api } = useRuntime();
  const client = useQueryClient();
  const [confirmText, setConfirmText] = useState("");
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const preview = useQuery({
    queryKey: receptionKeys.finalizationPreview(weddingId, reception.id),
    queryFn: ({ signal }) => getFinalizationPreview(api, weddingId, reception.id, signal),
  });
  const finalize = useMutation({
    mutationFn: () =>
      finalizeReception(api, weddingId, reception.id, preview.data?.version ?? reception.version),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: receptionKeys.list(weddingId) }),
        client.invalidateQueries({ queryKey: receptionKeys.detail(weddingId, reception.id) }),
      ]);
      onClose();
      onFinalized?.();
    },
  });

  const label = receptionDisplayName(reception);
  const hasPending =
    preview.data &&
    (preview.data.pendingRsvpChangeRequests > 0 ||
      preview.data.pendingArrivalRecords > 0 ||
      preview.data.pendingInvitationJobs > 0);

  function handleConfirmSubmit(event: FormEvent) {
    event.preventDefault();
    if (confirmText.trim() !== "KẾT THÚC") {
      setConfirmError('Vui lòng nhập đúng chữ "KẾT THÚC" để xác nhận.');
      return;
    }
    setConfirmError(null);
    finalize.mutate();
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="small"
      title={`Kết thúc tiệc ${label}?`}
      description="Dữ liệu của tiệc sẽ được khóa sau khi xác nhận."
    >
      <form onSubmit={handleConfirmSubmit} className="space-y-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-foreground/90">
            Dữ liệu chuyển sang chế độ chỉ xem
          </p>
          <ul className="divide-y divide-border/40 rounded-2xl bg-muted/35 px-3.5 py-1">
            {[
              { Icon: CalendarHeart, text: "Thông tin và cấu hình tiệc" },
              { Icon: Users, text: "Danh sách khách mời & nhóm hộ" },
              { Icon: CalendarCheck2, text: "Thiệp mời và xác nhận tham dự" },
              { Icon: Armchair, text: "Sơ đồ bàn và phân bổ chỗ ngồi" },
              { Icon: QrCode, text: "Check-in và xử lý khách phát sinh" },
            ].map(({ Icon, text }) => (
              <li
                key={text}
                className="flex items-center justify-between gap-3 py-2 text-xs text-foreground/90"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="size-3.5 shrink-0 text-primary/75" />
                  <span>{text}</span>
                </span>
                <Lock className="size-3 shrink-0 text-muted-foreground/70" />
              </li>
            ))}
          </ul>
        </div>

        {preview.isPending ? (
          <p className="text-xs text-muted-foreground">Đang kiểm tra nghiệp vụ tồn đọng...</p>
        ) : preview.isError ? (
          <ErrorState error={preview.error} retry={() => void preview.refetch()} />
        ) : hasPending ? (
          <div className="space-y-1.5 rounded-xl border border-amber-300/80 bg-amber-50/80 p-3 text-xs text-amber-950">
            <p className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="size-3.5 shrink-0 text-amber-700" />
              Cần rà soát trước khi kết thúc
            </p>
            <ul className="list-disc space-y-1 pl-5">
              {preview.data.pendingRsvpChangeRequests > 0 && (
                <li>
                  {preview.data.pendingRsvpChangeRequests} yêu cầu RSVP chờ duyệt
                  {preview.data.pendingRsvpExtraPlaces > 0
                    ? ` (+${preview.data.pendingRsvpExtraPlaces} người)`
                    : ""}
                  .{" "}
                  <Link
                    href={`/weddings/${weddingId}/receptions/${reception.id}/rsvp`}
                    onClick={onClose}
                    className="font-medium text-primary underline"
                  >
                    Rà soát RSVP
                  </Link>
                </li>
              )}
              {preview.data.pendingArrivalRecords > 0 && (
                <li>
                  {preview.data.pendingArrivalRecords} lượt khách đến chưa xử lý (
                  {preview.data.pendingArrivalPeople} người).{" "}
                  <Link
                    href={`/weddings/${weddingId}/receptions/${reception.id}/check-in`}
                    onClick={onClose}
                    className="font-medium text-primary underline"
                  >
                    Rà soát Check-in
                  </Link>
                </li>
              )}
              {preview.data.pendingInvitationJobs > 0 && (
                <li>
                  {preview.data.pendingInvitationJobs} lượt gửi thiệp đang chờ.{" "}
                  <Link
                    href={`/weddings/${weddingId}/receptions/${reception.id}/invitations`}
                    onClick={onClose}
                    className="font-medium text-primary underline"
                  >
                    Kiểm tra Thiệp mời
                  </Link>
                </li>
              )}
            </ul>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 px-0.5 text-xs">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold text-emerald-700">Sẵn sàng kết thúc tiệc</p>
              <p className="text-muted-foreground">
                Không còn yêu cầu RSVP hoặc lượt đón khách đang chờ xử lý.
              </p>
            </div>
          </div>
        )}

        <div className="flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Các tiệc khác không bị ảnh hưởng. Bạn vẫn có thể xem báo cáo và đối soát quà mừng.
          </span>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="finalize-confirm-input"
            className="block text-xs font-medium text-foreground"
          >
            Nhập <span className="font-semibold">KẾT THÚC</span> để xác nhận
          </label>
          <Input
            id="finalize-confirm-input"
            value={confirmText}
            onChange={(e) => {
              setConfirmText(e.target.value);
              if (confirmError) setConfirmError(null);
            }}
            placeholder="KẾT THÚC"
            autoComplete="off"
            aria-invalid={confirmError ? true : undefined}
          />
          {confirmError && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {confirmError}
            </p>
          )}
        </div>

        {finalize.isError && (
          <ReceptionError
            error={finalize.error}
            weddingId={weddingId}
            retry={() => void preview.refetch()}
          />
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose} disabled={finalize.isPending}>
            Hủy
          </Button>
          <Button type="submit" disabled={finalize.isPending || preview.isPending}>
            {finalize.isPending ? "Đang kết thúc..." : "Kết thúc tiệc"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
