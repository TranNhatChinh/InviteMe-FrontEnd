"use client";
import { z } from "zod";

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
  ChevronDown,
  Clock,
  ExternalLink,
  Info,
  Lock,
  MapPin,
  Pencil,
  Plus,
  QrCode,
  Sparkles,
  Users,
  UsersRound,
} from "lucide-react";
import { ReceptionRsvpControl } from "@/shared/components/reception-rsvp-control";
import { ReceptionDeletionPanel } from "./reception-deletion-panel";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { ApiError } from "@/core/api/api-error";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { Input } from "@/shared/ui/input";
import { DateTimePicker } from "@/shared/ui/date-time-picker";
import { ErrorState } from "@/shared/feedback/error-state";
import {
  createReception,
  finalizeReception,
  getFinalizationPreview,
  getReception,
  listReceptions,
  previewReceptionUpdateImpact,
  receptionDisplayName,
  receptionKeys,
  receptionPublicTitle,
  updateReception,
  type Reception,
  type ReceptionInformation,
  type ReceptionUpdateImpact,
} from "../api/reception.api";
import { isoToLocalDateTime, localDateTimeToIso } from "../schemas/wedding.schema";
import { receptionPath } from "./reception-selector";
import { CoHostReceptionList, CoHostReceptionWorkspace } from "./co-host-workspace";

export type ReceptionCapacityPlan = {
  planName: string;
  limits: { guestPlaces: number | null; receptions?: number | null };
};

function formatDateTimeVi(iso: string | null | undefined, timezone: string) {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: timezone || "Asia/Ho_Chi_Minh",
  }).format(parsed);
}

function getReceptionMissingItems(row: Reception) {
  const missingForGuests: string[] = [];
  const missingForPublish: string[] = [];
  if (row.readyForGuests === false || (row.readyForGuests === undefined && !row.maxCapacity)) {
    missingForGuests.push("Sức chứa tối đa");
  }
  if (!row.startsAt) missingForPublish.push("Ngày giờ khai tiệc");
  if (!row.venueName) missingForPublish.push("Tên địa điểm");
  return { missingForGuests, missingForPublish };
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
  const rowMissing = row ? getReceptionMissingItems(row) : null;

  return (
    <section data-reception-screen className="mx-auto max-w-6xl space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 font-display text-3xl font-semibold sm:text-4xl">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <CalendarHeart className="size-6" />
            </span>
            {row ? receptionDisplayName(row) : "Quản lý tiệc cưới"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {row
              ? `Tiêu đề hiển thị trên thiệp: “${receptionPublicTitle(row)}”. Mỗi buổi tiệc có danh sách khách mời, RSVP, sơ đồ bàn và đón khách độc lập.`
              : "Tạo một hoặc nhiều buổi tiệc với tên tự đặt (ví dụ: Tiệc ở quê, Tiệc bạn bè, Lễ Vu Quy). Có thể lưu nháp chỉ với tên tiệc và bổ sung dần thông tin vận hành."}
          </p>
        </div>
        {!receptionId && !creating && isOwner && (
          <Button
            className="rounded-xl gap-2"
            onClick={() => setCreating(true)}
            data-testid="open-create-reception"
          >
            <Plus className="size-4" />
            Tạo tiệc
          </Button>
        )}
      </header>

      {!receptionId && creating && isOwner && (
        <ReceptionForm
          weddingId={weddingId}
          plan={plan}
          editable
          onCancel={() => setCreating(false)}
          onSaved={(saved) => {
            setCreating(false);
            router.push(receptionPath(weddingId, saved.id));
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
                const { missingForGuests, missingForPublish } = getReceptionMissingItems(reception);
                const isDraftIncomplete =
                  missingForGuests.length > 0 || missingForPublish.length > 0;
                const publicTitle = receptionPublicTitle(reception);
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
                                ? "Nháp · Cần bổ sung thông tin"
                                : "Sẵn sàng vận hành"}
                        </span>
                        {reception.maxCapacity ? (
                          <span className="text-xs font-medium text-muted-foreground">
                            Tối đa {reception.maxCapacity} khách
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-amber-800">
                            Chưa đặt sức chứa
                          </span>
                        )}
                      </div>

                      <div>
                        <h2 className="font-display text-2xl font-semibold text-foreground">
                          {receptionDisplayName(reception)}
                        </h2>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Tiêu đề công khai:{" "}
                          <span className="font-medium text-foreground">{publicTitle}</span>
                          {!reception.invitationTitle?.trim() ? " (theo tên quản lý)" : ""}
                        </p>
                      </div>

                      <dl className="space-y-2 text-xs text-muted-foreground">
                        <div className="flex items-start gap-2">
                          <CalendarClock className="mt-0.5 size-3.5 shrink-0 text-primary" />
                          <div>
                            <dt className="sr-only">Thời gian</dt>
                            <dd>
                              {startLabel
                                ? `Khai tiệc: ${startLabel}`
                                : "Chưa đặt ngày giờ khai tiệc"}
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

                      {reception.status === "ACTIVE" && isDraftIncomplete && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                          {missingForGuests.length > 0 && (
                            <p>Cần đặt sức chứa trước khi thêm khách mời.</p>
                          )}
                          {missingForPublish.length > 0 && (
                            <p>
                              Cần bổ sung {missingForPublish.join(", ").toLowerCase()} trước khi
                              xuất bản hoặc gửi thiệp.
                            </p>
                          )}
                        </div>
                      )}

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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link className="text-sm text-primary hover:underline" href={receptionPath(weddingId)}>
              <ArrowLeft className="mr-2 inline size-4" />
              Danh sách tiệc cưới
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm" className="rounded-xl">
                <Link
                  href={`/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(row.id)}/guests`}
                >
                  <Users className="size-4" />
                  Mở danh sách khách mời
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="rounded-xl">
                <Link
                  href={`/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(row.id)}/invitations`}
                >
                  Thiệp mời &amp; Gửi thiệp
                </Link>
              </Button>
            </div>
          </div>

          {row.status === "ACTIVE" &&
            rowMissing &&
            (rowMissing.missingForGuests.length > 0 || rowMissing.missingForPublish.length > 0) &&
            !editing && (
              <div
                role="status"
                data-reception-readiness-banner
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300/80 bg-amber-50/80 px-5 py-4 text-sm text-amber-950"
              >
                <div className="space-y-1">
                  <p className="font-semibold">
                    Buổi tiệc đã được lưu nháp — cần bổ sung thông tin để vận hành đầy đủ
                  </p>
                  <ul className="list-disc space-y-0.5 pl-5 text-xs">
                    {rowMissing.missingForGuests.length > 0 && (
                      <li>
                        Thêm khách mời / Import Excel: cần đặt{" "}
                        <strong>{rowMissing.missingForGuests.join(", ")}</strong>.
                      </li>
                    )}
                    {rowMissing.missingForPublish.length > 0 && (
                      <li>
                        Xuất bản &amp; gửi thiệp thật: cần bổ sung{" "}
                        <strong>{rowMissing.missingForPublish.join(", ")}</strong>.
                      </li>
                    )}
                  </ul>
                </div>
                {isOwner && (
                  <Button
                    size="sm"
                    className="rounded-xl"
                    onClick={() => setEditing(true)}
                    data-testid="complete-missing-reception-fields"
                  >
                    <Pencil className="size-3.5" />
                    Bổ sung thông tin còn thiếu
                  </Button>
                )}
              </div>
            )}

          {row.status === "ACTIVE" && !row.invitationTitle?.trim() && !editing && (
            <div
              role="note"
              className="flex items-start gap-3 rounded-2xl border border-primary/20 bg-primary/5 px-5 py-3.5 text-xs text-foreground"
            >
              <Info className="mt-0.5 size-4 shrink-0 text-primary" />
              <div>
                <p className="font-medium">
                  Đang sử dụng tên quản lý “{row.name}” làm tiêu đề công khai trên thiệp mời
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  Nếu “{row.name}” là tên ghi chú nội bộ, hãy bấm Chỉnh sửa để đặt Tiêu đề công khai
                  riêng (ví dụ: Lễ Vu Quy, Lễ Tân Hôn, Tiệc Báo Hỷ) trước khi xuất bản thiệp.
                </p>
              </div>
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

          {row.status === "ACTIVE" && (
            <ReceptionRsvpControl weddingId={weddingId} receptions={[row]} editable={isOwner} />
          )}

          {row.status === "DELETING" ? (
            <p role="status">Tiệc đang được xóa. Bạn không thể thay đổi thông tin tiệc này.</p>
          ) : editing && row.status === "ACTIVE" ? (
            <ReceptionForm
              key={`${weddingId}:${row.id}:${row.version}`}
              row={row}
              weddingId={weddingId}
              plan={plan}
              editable={isOwner}
              onCancel={() => setEditing(false)}
              onSaved={() => setEditing(false)}
            />
          ) : (
            <div className="max-w-3xl rounded-2xl border bg-card p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-lg font-semibold">Thông tin tiệc</h2>
                <div className="flex flex-wrap items-center gap-2">
                  {isOwner && row.status === "ACTIVE" && (
                    <>
                      <Button variant="outline" onClick={() => setEditing(true)}>
                        <Pencil />
                        Chỉnh sửa
                      </Button>
                      <Button variant="outline" onClick={() => setFinalizingReception(row)}>
                        <Lock />
                        Kết thúc tiệc
                      </Button>
                    </>
                  )}
                </div>
              </div>
              <dl className="divide-y divide-border/60">
                {[
                  {
                    Icon: CalendarHeart,
                    label: "Tên quản lý",
                    value: row.name,
                  },
                  {
                    Icon: Sparkles,
                    label: "Tiêu đề công khai trên thiệp",
                    value: row.invitationTitle?.trim()
                      ? row.invitationTitle
                      : `${row.name} (mặc định theo tên quản lý)`,
                  },
                  {
                    Icon: Clock,
                    label: "Giờ đón khách",
                    value:
                      formatDateTimeVi(row.welcomeAt, row.timezone) ?? "Chưa đặt giờ đón khách",
                  },
                  {
                    Icon: CalendarHeart,
                    label: "Ngày giờ khai tiệc",
                    value:
                      formatDateTimeVi(row.startsAt, row.timezone) ?? "Chưa đặt ngày giờ khai tiệc",
                  },
                  {
                    Icon: UsersRound,
                    label: "Sức chứa tối đa",
                    value: row.maxCapacity ? `${row.maxCapacity} khách` : "Chưa đặt sức chứa",
                  },
                  {
                    Icon: CalendarClock,
                    label: "Hạn xác nhận tham dự",
                    value: formatDateTimeVi(row.rsvpDeadline, row.timezone) ?? "Chưa đặt hạn",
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
        </>
      )}

      {row && isOwner && row.status !== "FINALIZED" && (
        <ReceptionDeletionPanel weddingId={weddingId} receptionId={row.id} reception={row} />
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

function ReceptionForm({
  row,
  weddingId,
  editable,
  plan,
  onCancel,
  onSaved,
}: {
  row?: Reception;
  weddingId: string;
  editable: boolean;
  plan?: ReceptionCapacityPlan;
  onCancel: () => void;
  onSaved: (saved: Reception) => void;
}) {
  const { api } = useRuntime();
  const client = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const [nameValue, setNameValue] = useState(row?.name ?? "");
  const [invitationTitleValue, setInvitationTitleValue] = useState(row?.invitationTitle ?? "");
  const [allowExtraRequests, setAllowExtraRequests] = useState(row?.allowExtraSlotRequests ?? true);
  const [formError, setFormError] = useState<string | null>(null);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  const [impactConfirmation, setImpactConfirmation] = useState<{
    input: ReceptionInformation;
    impact: ReceptionUpdateImpact;
  } | null>(null);
  const timezone = row?.timezone ?? "Asia/Ho_Chi_Minh";

  const trimmedName = nameValue.trim();
  const trimmedPublicTitle = invitationTitleValue.trim();
  const effectivePublicTitle = trimmedPublicTitle || trimmedName || "Tên buổi tiệc trên thiệp";
  const usesInternalNameForPublic = trimmedPublicTitle.length === 0 && trimmedName.length > 0;

  const save = useMutation({
    mutationFn: async (input: ReceptionInformation): Promise<Reception | null> => {
      if (row) {
        const capacity = await api.request(
          `/weddings/${weddingId}/receptions/${row.id}/guest-planning/capacity`,
          {
            schema: z.object({
              remaining: z.number().nullable(),
              limit: z.number().nullable(),
              allocated: z.number(),
            }),
          },
        );
        const allocated = capacity.allocated;
        if (allocated != null && input.maxCapacity != null && input.maxCapacity < allocated)
          throw new Error(
            `Không thể giảm sức chứa xuống ${input.maxCapacity} vì tiệc hiện có ${allocated} suất đã phân bổ.`,
          );
        if (allocated > 0 && input.maxCapacity == null && row.maxCapacity != null)
          throw new Error("Không thể để trống sức chứa khi tiệc đã có khách được phân bổ.");

        if (!input.confirmInvitationImpact) {
          const impact = await previewReceptionUpdateImpact(api, weddingId, row.id, input);
          if (impact.requiresConfirmation) {
            setImpactConfirmation({ input, impact });
            return null;
          }
        }
        return updateReception(api, weddingId, row.id, input);
      }
      const { expectedVersion: _unusedVersion, ...createInput } = input;
      void _unusedVersion;
      return createReception(api, weddingId, createInput);
    },
    onSuccess: (saved) => {
      if (!saved) return;
      setImpactConfirmation(null);
      setDirty(false);
      client.setQueryData(receptionKeys.detail(weddingId, saved.id), saved);
      void client.invalidateQueries({ queryKey: receptionKeys.list(weddingId) });
      void client.invalidateQueries({ queryKey: ["invitation-design"] });
      void client.invalidateQueries({ queryKey: ["invitation-design-overview", weddingId] });
      void client.invalidateQueries({ queryKey: ["guest-planning"] });
      void client.invalidateQueries({ queryKey: ["guest-planning-party", weddingId] });
      void client.invalidateQueries({ queryKey: ["host-rsvp", weddingId] });
      onSaved(saved);
    },
    onError: (error) => {
      const quota = guestPlacesLimit(error);
      if (quota) {
        const { limit, requested } = quota;
        setLimitMessage(
          `Gói hiện tại cho phép tối đa ${limit} suất. Hãy nâng cấp gói để đặt sức chứa ${requested} người.`,
        );
      }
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
    const text = (fieldName: string) => String(data.get(fieldName) ?? "").trim();
    try {
      const cleanName = nameValue.trim();
      if (!cleanName) throw new Error("Vui lòng nhập tên quản lý cho buổi tiệc.");
      if (cleanName.length > 120) throw new Error("Tên tiệc tối đa 120 ký tự.");
      const cleanTitle = invitationTitleValue.trim();
      if (cleanTitle.length > 150) throw new Error("Tiêu đề công khai tối đa 150 ký tự.");

      const date = (fieldName: string) =>
        text(fieldName) ? localDateTimeToIso(text(fieldName), timezone) : null;
      const welcomeAt = date("welcomeAt");
      const startsAt = date("startsAt");
      const endsAt = date("endsAt") ?? row?.endsAt ?? null;
      const rsvpDeadline = date("rsvpDeadline");

      if (welcomeAt && startsAt && welcomeAt > startsAt)
        throw new Error("Giờ đón khách phải trước hoặc bằng giờ khai tiệc.");
      if (endsAt && (!startsAt || endsAt <= startsAt))
        throw new Error("Giờ kết thúc phải sau giờ khai tiệc.");
      if (rsvpDeadline && startsAt && rsvpDeadline > startsAt)
        throw new Error("Hạn RSVP phải trước hoặc bằng giờ khai tiệc.");

      const rawMapUrl = text("mapUrl");
      if (rawMapUrl) {
        let parsedUrl: URL | null = null;
        try {
          parsedUrl = new URL(rawMapUrl);
        } catch {
          parsedUrl = null;
        }
        if (
          !parsedUrl ||
          (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") ||
          parsedUrl.username ||
          parsedUrl.password
        ) {
          throw new Error("Đường dẫn bản đồ phải bắt đầu bằng https:// hoặc http:// hợp lệ.");
        }
      }

      const rawMaxCapacity = text("maxCapacity");
      let maxCapacity: number | null = null;
      if (rawMaxCapacity) {
        maxCapacity = Number(rawMaxCapacity);
        if (!Number.isInteger(maxCapacity) || maxCapacity < 1 || maxCapacity > 2147483647)
          throw new Error("Sức chứa phải là số nguyên dương từ 1 trở lên.");
        if (plan?.limits.guestPlaces != null && maxCapacity > plan.limits.guestPlaces) {
          setLimitMessage(
            `Gói ${plan.planName} cho phép tối đa ${plan.limits.guestPlaces} suất. Hãy nâng cấp gói để đặt sức chứa ${maxCapacity} người.`,
          );
          return;
        }
      }

      const defaultSlots = Number(text("defaultPartySlots") || row?.defaultPartySlots || 1);
      if (!Number.isInteger(defaultSlots) || defaultSlots < 1 || defaultSlots > 10) {
        throw new Error("Số suất mời mặc định mỗi nhóm phải từ 1 đến 10.");
      }

      save.mutate({
        expectedVersion: row?.version ?? 1,
        name: cleanName,
        invitationTitle: cleanTitle || null,
        welcomeAt,
        startsAt,
        endsAt,
        rsvpDeadline,
        timezone,
        venueName: text("venueName") || null,
        venueAddress: text("venueAddress") || null,
        mapUrl: rawMapUrl || null,
        maxCapacity,
        defaultPartySlots: defaultSlots,
        allowExtraSlotRequests: allowExtraRequests,
      });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Thông tin chưa hợp lệ.");
    }
  }

  return (
    <form
      data-reception-form
      data-reception-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={submit}
      className="space-y-6 rounded-2xl border bg-card p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">
            {row ? `Chỉnh sửa · ${row.name}` : "Tạo buổi tiệc mới"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Chỉ bắt buộc nhập <strong>Tên quản lý</strong> để lưu nháp. Cần đặt{" "}
            <strong>Sức chứa</strong> trước khi thêm khách mời và bổ sung{" "}
            <strong>Ngày giờ khai tiệc, Địa điểm</strong> trước khi xuất bản/gửi thiệp.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          disabled={save.isPending}
          onClick={() => {
            if (!dirty || window.confirm("Bỏ các thay đổi chưa lưu?")) onCancel();
          }}
        >
          Hủy
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        {timezone === "Asia/Ho_Chi_Minh"
          ? "Thời gian theo giờ Việt Nam (UTC+7)."
          : `Múi giờ hiện tại: ${timezone}.`}
      </p>

      <fieldset disabled={!editable || save.isPending} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-2 text-sm">
            <span>
              Tên quản lý buổi tiệc <span className="text-destructive">*</span>
            </span>
            <Input
              name="name"
              required
              maxLength={120}
              value={nameValue}
              onChange={(e) => {
                setNameValue(e.target.value);
                setDirty(true);
              }}
              placeholder="Ví dụ: Tiệc ở quê, Tiệc bạn bè, Tiệc Sài Gòn"
            />
            <span className="block text-xs text-muted-foreground">
              Dùng trong menu quản lý, danh sách khách mời và báo cáo nội bộ (tối đa 120 ký tự, cho
              phép trùng tên).
            </span>
          </label>

          <label className="space-y-2 text-sm">
            <span>Tiêu đề công khai trên thiệp mời</span>
            <Input
              name="invitationTitle"
              maxLength={150}
              value={invitationTitleValue}
              onChange={(e) => {
                setInvitationTitleValue(e.target.value);
                setDirty(true);
              }}
              placeholder={
                trimmedName
                  ? `Mặc định: ${trimmedName}`
                  : "Ví dụ: Lễ Vu Quy, Lễ Tân Hôn, Tiệc Báo Hỷ"
              }
            />
            <span className="block text-xs text-muted-foreground">
              Hiển thị cho khách mời trên thiệp online, trang RSVP và email/SMS. Để trống sẽ lấy
              theo tên quản lý.
            </span>
          </label>
        </div>

        <div
          data-public-title-preview
          className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-xs"
        >
          <p className="text-muted-foreground">
            Preview tiêu đề khách mời nhìn thấy:{" "}
            <strong className="text-sm text-foreground">{effectivePublicTitle}</strong>
          </p>
          {usesInternalNameForPublic && (
            <p className="mt-1.5 flex items-start gap-1.5 text-amber-900">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-700" />
              <span>
                Lưu ý trước khi xuất bản: tên quản lý <strong>“{trimmedName}”</strong> sẽ hiển thị
                công khai với khách mời nếu bạn không nhập tiêu đề công khai riêng.
              </span>
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <DateTimePicker
            label="Ngày giờ đón khách"
            name="welcomeAt"
            timezone={timezone}
            onValueChange={() => setDirty(true)}
            defaultValue={isoToLocalDateTime(row?.welcomeAt ?? null, timezone)}
          />
          <DateTimePicker
            label="Ngày giờ khai tiệc"
            name="startsAt"
            timezone={timezone}
            onValueChange={() => setDirty(true)}
            defaultValue={isoToLocalDateTime(row?.startsAt ?? null, timezone)}
          />
          <label className="space-y-2 text-sm">
            Địa điểm tổ chức
            <Input
              name="venueName"
              maxLength={200}
              placeholder="Ví dụ: Trung tâm hội nghị Đà Nẵng Palace"
              defaultValue={row?.venueName ?? ""}
            />
          </label>
          <label className="space-y-2 text-sm">
            Địa chỉ chi tiết
            <Input
              name="venueAddress"
              maxLength={2000}
              placeholder="Số nhà, đường, quận/huyện, tỉnh/thành"
              defaultValue={row?.venueAddress ?? ""}
            />
          </label>
          <label className="space-y-2 text-sm">
            Đường dẫn bản đồ (Google Maps)
            <Input
              name="mapUrl"
              type="url"
              maxLength={2048}
              placeholder="https://maps.google.com/..."
              defaultValue={row?.mapUrl ?? ""}
            />
          </label>
          <label className="space-y-2 text-sm">
            <span>Sức chứa dự kiến (số suất tối đa)</span>
            <Input
              name="maxCapacity"
              type="number"
              min={1}
              max={2147483647}
              step={1}
              placeholder="Ví dụ: 250 (có thể bổ sung sau khi lưu nháp)"
              defaultValue={row?.maxCapacity ?? ""}
            />
            <span className="block text-xs text-muted-foreground">
              Cần nhập sức chứa hợp lệ trước lần đầu phân bổ khách mời vào tiệc này.
            </span>
          </label>
        </div>

        <details className="group rounded-xl border border-border/80 bg-muted/20 p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-foreground">
            <span>Thiết lập mở rộng · RSVP, giờ kết thúc &amp; mẫu thiệp</span>
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-4 space-y-4 border-t border-border/60 pt-4">
            <div className="rounded-lg border border-border/70 bg-card px-3.5 py-2.5 text-xs text-muted-foreground">
              Mẫu thiệp mặc định:{" "}
              <strong className="text-foreground">Dùng mẫu thiệp chung của không gian cưới</strong>.
              Bạn có thể chuyển sang thiết kế riêng cho tiệc này bất cứ lúc nào tại mục Thiệp mời.
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <DateTimePicker
                label="Hạn xác nhận tham dự (RSVP)"
                name="rsvpDeadline"
                timezone={timezone}
                onValueChange={() => setDirty(true)}
                defaultValue={isoToLocalDateTime(
                  row?.rsvpDeadlineOverride ?? row?.rsvpDeadline ?? null,
                  timezone,
                )}
              />
              <DateTimePicker
                label="Ngày giờ kết thúc tiệc (tùy chọn)"
                name="endsAt"
                timezone={timezone}
                onValueChange={() => setDirty(true)}
                defaultValue={isoToLocalDateTime(row?.endsAt ?? null, timezone)}
              />
              <label className="space-y-2 text-sm">
                Số suất mời mặc định mỗi nhóm
                <Input
                  name="defaultPartySlots"
                  type="number"
                  min={1}
                  max={10}
                  step={1}
                  defaultValue={row?.defaultPartySlots ?? 1}
                />
                <span className="block text-xs text-muted-foreground">
                  Áp dụng khi không khai báo số suất riêng cho nhóm mới.
                </span>
              </label>
              <label className="flex items-start gap-2.5 pt-7 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 size-4 rounded border-border"
                  checked={allowExtraRequests}
                  onChange={(e) => {
                    setAllowExtraRequests(e.target.checked);
                    setDirty(true);
                  }}
                />
                <span>
                  Cho phép khách gửi yêu cầu xin thêm suất chờ cô dâu chú rể duyệt
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Theo chính sách RSVP hiện hành: phần vượt suất mời sẽ nằm trong danh sách chờ
                    duyệt, không tự tăng suất trước khi duyệt.
                  </span>
                </span>
              </label>
            </div>
          </div>
        </details>
      </fieldset>

      {formError && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {formError}
        </p>
      )}
      {save.isError && !guestPlacesLimit(save.error) && (
        <ReceptionError
          error={save.error}
          weddingId={weddingId}
          retry={() =>
            void client.invalidateQueries({
              queryKey: row
                ? receptionKeys.detail(weddingId, row.id)
                : receptionKeys.list(weddingId),
            })
          }
        />
      )}
      {editable && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={save.isPending || (!dirty && Boolean(row))}>
            {save.isPending ? "Đang lưu…" : row ? "Lưu thông tin tiệc" : "Tạo tiệc"}
          </Button>
          {!row && (
            <span className="text-xs text-muted-foreground">
              Có thể để trống ngày giờ, địa điểm và sức chứa nếu bạn chỉ muốn lưu nháp tên tiệc
              trước.
            </span>
          )}
        </div>
      )}
      <Modal
        open={limitMessage !== null}
        onClose={() => setLimitMessage(null)}
        title="Sức chứa vượt giới hạn gói"
        size="small"
      >
        <p className="text-sm">{limitMessage}</p>
        <Button asChild className="mt-4">
          <Link href={`/weddings/${weddingId}/plan`}>Xem gói nâng cấp</Link>
        </Button>
      </Modal>
      <Modal
        open={impactConfirmation !== null}
        onClose={() => {
          if (!save.isPending) setImpactConfirmation(null);
        }}
        title="Xác nhận tác động khi cập nhật thông tin buổi tiệc"
      >
        {impactConfirmation && (
          <div className="space-y-4 text-sm" data-testid="reception-impact-modal">
            <p className="text-muted-foreground">
              Bạn đang thay đổi thông tin hiển thị của buổi tiệc{" "}
              <strong>{row?.name ?? impactConfirmation.input.name}</strong>:
            </p>
            <div className="space-y-2 rounded-xl border bg-muted/25 p-3">
              {impactConfirmation.impact.changes.map((c) => (
                <div key={c.field} className="grid gap-1 border-b pb-2 last:border-0 last:pb-0">
                  <div className="text-xs font-semibold text-foreground">{c.label}</div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded bg-rose-50/80 px-2 py-1 text-rose-900">
                      <span className="font-medium">Trước:</span> {c.before ?? "Chưa đặt"}
                    </div>
                    <div className="rounded bg-emerald-50/80 px-2 py-1 text-emerald-900">
                      <span className="font-medium">Sau:</span> {c.after ?? "Chưa đặt"}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <ul className="space-y-1.5 rounded-xl border p-3 text-xs text-muted-foreground">
              <li>
                •{" "}
                <strong className="text-foreground">
                  {impactConfirmation.impact.activeElectronicInvitationsCount} đường dẫn thiệp điện
                  tử
                </strong>{" "}
                đang hoạt động sẽ giữ nguyên link và tự cập nhật các trường dữ liệu động.
              </li>
              <li>
                •{" "}
                <strong className="text-foreground">
                  {impactConfirmation.impact.sentOnlineMessagesCount} lượt Email/SMS đã gửi
                </strong>{" "}
                và{" "}
                <strong className="text-foreground">
                  {impactConfirmation.impact.handDeliveredOrPrintedCount} thiệp giấy/QR đã in hoặc
                  đã phát
                </strong>{" "}
                không tự thay đổi nội dung cũ.
              </li>
              {impactConfirmation.impact.queuedJobsCount > 0 && (
                <li>
                  •{" "}
                  <strong className="text-foreground">
                    {impactConfirmation.impact.queuedJobsCount} lượt gửi đang xếp hàng
                  </strong>{" "}
                  — {impactConfirmation.impact.queuedJobsNotice}
                </li>
              )}
            </ul>

            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950">
              {impactConfirmation.impact.staticTextWarning}
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={save.isPending}
                data-testid="cancel-reception-impact"
                onClick={() => setImpactConfirmation(null)}
              >
                Hủy thay đổi
              </Button>
              <Button
                type="button"
                disabled={save.isPending}
                data-testid="confirm-reception-impact"
                onClick={() =>
                  save.mutate({
                    ...impactConfirmation.input,
                    confirmInvitationImpact: true,
                  })
                }
              >
                {save.isPending ? "Đang cập nhật…" : "Xác nhận cập nhật"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </form>
  );
}

function guestPlacesLimit(error: unknown) {
  return error instanceof ApiError &&
    error.backendCode === "PLAN_LIMIT_REACHED" &&
    error.entitlement?.feature === "guestPlaces"
    ? error.entitlement
    : undefined;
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
              { Icon: Users, text: "Danh sách khách mời và suất khách" },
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
                    ? ` (+${preview.data.pendingRsvpExtraPlaces} suất)`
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
