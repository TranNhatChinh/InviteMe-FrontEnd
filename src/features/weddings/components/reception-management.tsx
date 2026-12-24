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
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Info,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Plus,
  QrCode,
  Sparkles,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { ReceptionRsvpControl } from "@/shared/components/reception-rsvp-control";
import { ReceptionDeletionPanel } from "./reception-deletion-panel";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { ApiError } from "@/core/api/api-error";
import { usePermission } from "@/shared/components/permission-guard";
import { ActionMenu } from "@/shared/ui/action-menu";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { DateTimePicker } from "@/shared/ui/date-time-picker";
import { Input } from "@/shared/ui/input";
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
  updateReception,
  type Reception,
  type ReceptionInformation,
  type ReceptionUpdateImpact,
} from "../api/reception.api";
import { isoToLocalDateTime, localDateTimeToIso } from "../schemas/wedding.schema";
import {
  appendReceptionNameSuffix,
  buildReceptionNameSuggestions,
  DUPLICATE_NAME_SUFFIX_SUGGESTIONS,
  isDuplicateReceptionName,
  MAX_RECEPTION_NAME_LENGTH,
  normalizeReceptionName,
} from "../lib/reception-name-presets";
import { receptionPath } from "./reception-selector";
import { CoHostReceptionList, CoHostReceptionWorkspace } from "./co-host-workspace";

export type ReceptionCapacityPlan = {
  planName: string;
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

  return (
    <section
      data-reception-screen
      className={creating ? "mx-auto max-w-2xl space-y-5" : "mx-auto max-w-6xl space-y-8"}
    >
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
              data-testid="open-create-reception"
            >
              <Plus className="size-4" />
              Tạo tiệc
            </Button>
          )}
        </header>
      )}

      {!receptionId && creating && isOwner && (
        <ReceptionForm
          weddingId={weddingId}
          plan={plan}
          existingNames={receptions.map((r) => r.name)}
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

function ReceptionForm({
  row,
  weddingId,
  editable,
  plan,
  existingNames = [],
  onCancel,
  onSaved,
}: {
  row?: Reception;
  weddingId: string;
  editable: boolean;
  plan?: ReceptionCapacityPlan;
  existingNames?: readonly string[];
  onCancel: () => void;
  onSaved: (saved: Reception) => void;
}) {
  const { api } = useRuntime();
  const client = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const [nameValue, setNameValue] = useState(row?.name ?? "");
  const [showPresets, setShowPresets] = useState(!row);
  const [showExtendedPresets, setShowExtendedPresets] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  const [impactConfirmation, setImpactConfirmation] = useState<{
    input: ReceptionInformation;
    impact: ReceptionUpdateImpact;
  } | null>(null);
  const nameSuggestions = useMemo(
    () => buildReceptionNameSuggestions(existingNames, row?.name),
    [existingNames, row?.name],
  );
  const duplicateNameWarning = useMemo(
    () => isDuplicateReceptionName(nameValue, existingNames, row?.name),
    [existingNames, nameValue, row?.name],
  );
  const normalizedCurrentInput = normalizeReceptionName(nameValue);
  const timezone = row?.timezone ?? "Asia/Ho_Chi_Minh";
  const initialLocation = [
    ...new Set([row?.venueName?.trim(), row?.venueAddress?.trim()].filter(Boolean)),
  ].join(" · ");

  const initialStart = isoToLocalDateTime(row?.startsAt ?? null, timezone);
  const initialWelcome = isoToLocalDateTime(row?.welcomeAt ?? null, timezone);
  const hasSeparateWelcomeDay = Boolean(
    initialWelcome && initialStart && initialWelcome.slice(0, 10) !== initialStart.slice(0, 10),
  );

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
      void client.invalidateQueries({ queryKey: ["reception-resolved-preview", weddingId] });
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
      if (!cleanName) throw new Error("Vui lòng nhập tên tiệc.");
      if (cleanName.length > 120) throw new Error("Tên tiệc tối đa 120 ký tự.");
      const day = text("eventDate");
      const welcomeDay = text("welcomeDate") || day;
      const startTime = text("startTime");
      const welcomeTime = text("welcomeTime");
      if ((startTime && !day) || (welcomeTime && !welcomeDay))
        throw new Error("Vui lòng chọn ngày tổ chức.");
      if (day && !startTime && (!welcomeTime || day !== welcomeDay))
        throw new Error("Vui lòng chọn giờ tổ chức.");
      const timestamp = (local: string, original?: string | null) =>
        !local
          ? null
          : original && local === isoToLocalDateTime(original, timezone)
            ? original
            : localDateTimeToIso(local, timezone);
      const welcomeAt = timestamp(
        welcomeTime ? welcomeDay + "T" + welcomeTime : "",
        row?.welcomeAt,
      );
      const startsAt = timestamp(startTime ? day + "T" + startTime : "", row?.startsAt);
      const endsAt = timestamp(text("endsAt"), row?.endsAt);
      const rsvpDeadline = row?.rsvpDeadline ?? null;

      if (welcomeAt && startsAt && Date.parse(welcomeAt) > Date.parse(startsAt))
        throw new Error("Giờ đón khách phải trước hoặc bằng giờ tổ chức.");
      if (endsAt && (!startsAt || Date.parse(endsAt) <= Date.parse(startsAt)))
        throw new Error("Giờ kết thúc phải sau giờ tổ chức.");
      if (rsvpDeadline && startsAt && Date.parse(rsvpDeadline) > Date.parse(startsAt))
        throw new Error(
          "Hạn RSVP hiện tại muộn hơn giờ tổ chức. Hãy chỉnh hạn trong Cài đặt RSVP trước khi đổi lịch.",
        );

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

      const location = text("venueName");
      const locationChanged = location !== initialLocation;
      if (locationChanged && location.length > 200)
        throw new Error("Địa điểm tổ chức tối đa 200 ký tự.");

      save.mutate({
        expectedVersion: row?.version ?? 1,
        name: cleanName,
        invitationTitle: row?.invitationTitle ?? null,
        welcomeAt,
        startsAt,
        endsAt,
        rsvpDeadline,
        timezone,
        venueName: locationChanged ? location || null : (row?.venueName ?? null),
        venueAddress: locationChanged ? null : (row?.venueAddress ?? null),
        mapUrl: rawMapUrl || null,
        maxCapacity,
        defaultPartySlots: row?.defaultPartySlots ?? 1,
        allowExtraSlotRequests: row?.allowExtraSlotRequests ?? true,
      });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Thông tin chưa hợp lệ.");
    }
  }

  function markChanged() {
    setDirty(true);
    setFormError(null);
    if (save.isError) save.reset();
  }

  function applyNamePreset(nextName: string) {
    setNameValue(nextName);
    markChanged();
  }

  return (
    <form
      data-reception-form
      data-reception-dirty={dirty}
      onChange={markChanged}
      onSubmit={submit}
      className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6 shadow-sm"
    >
      <h2 className="text-xl font-semibold">{row ? "Chỉnh sửa tiệc" : "Tạo tiệc"}</h2>
      <fieldset
        disabled={!editable || save.isPending}
        className="grid gap-4 text-sm sm:grid-cols-2 [&_label]:grid [&_label]:gap-1.5"
      >
        <div className="space-y-2.5 sm:col-span-2">
          <label className="grid gap-1.5">
            <span className="flex items-center justify-between gap-2">
              <span>
                Tên tiệc <span className="text-destructive">*</span>
              </span>
              <span className="text-xs font-normal tabular-nums text-muted-foreground">
                {nameValue.length}/{MAX_RECEPTION_NAME_LENGTH}
              </span>
            </span>
            <div className="relative">
              <Input
                name="name"
                required
                maxLength={MAX_RECEPTION_NAME_LENGTH}
                value={nameValue}
                onChange={(e) => setNameValue(e.target.value)}
                placeholder="Ví dụ: Tiệc nhà trai"
                className={nameValue && editable ? "pr-9" : undefined}
              />
              {nameValue && editable && (
                <button
                  type="button"
                  aria-label="Xóa tên tiệc"
                  onClick={() => applyNamePreset("")}
                  className="absolute right-2.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </label>

          {editable && (
            <div className="space-y-2" data-testid="reception-name-presets">
              {row && !showPresets ? (
                <button
                  type="button"
                  onClick={() => setShowPresets(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  Gợi ý tên tiệc nhanh
                </button>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                      Gợi ý nhanh:
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowExtendedPresets((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        {showExtendedPresets ? (
                          <>
                            Thu gọn
                            <ChevronUp className="size-3.5" aria-hidden="true" />
                          </>
                        ) : (
                          <>
                            Xem thêm gợi ý
                            <ChevronDown className="size-3.5" aria-hidden="true" />
                          </>
                        )}
                      </button>
                      {row && (
                        <button
                          type="button"
                          onClick={() => setShowPresets(false)}
                          className="text-xs text-muted-foreground hover:text-foreground"
                        >
                          Ẩn
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    role="group"
                    aria-label="Đề xuất tên tiệc nhanh"
                    className="flex flex-wrap gap-1.5"
                  >
                    {[
                      ...nameSuggestions.primary,
                      ...(showExtendedPresets ? nameSuggestions.extended : []),
                    ].map((preset) => {
                      const isSelected =
                        normalizedCurrentInput === normalizeReceptionName(preset.label);
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => applyNamePreset(preset.label)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            isSelected
                              ? "border-primary bg-primary/10 text-primary shadow-2xs"
                              : preset.alreadyUsed
                                ? "border-border/70 bg-muted/40 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                                : "border-border bg-background text-foreground hover:border-primary/50 hover:bg-primary/5"
                          }`}
                        >
                          {isSelected && <Check className="size-3 shrink-0" aria-hidden="true" />}
                          <span>{preset.label}</span>
                          {preset.alreadyUsed && !isSelected && (
                            <span className="rounded-full bg-muted px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
                              Đã có
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {duplicateNameWarning && (
            <div
              role="status"
              data-testid="duplicate-reception-name-warning"
              className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950"
            >
              <p className="flex items-start gap-2 leading-relaxed">
                <AlertTriangle
                  className="mt-0.5 size-3.5 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <span>
                  Tên này trùng với một buổi tiệc đã tạo. Bạn vẫn có thể dùng tiếp hoặc thêm hậu tố
                  nhanh bên dưới để dễ phân biệt:
                </span>
              </p>
              <div className="flex flex-wrap gap-1.5 pl-5">
                {DUPLICATE_NAME_SUFFIX_SUGGESTIONS.map((suffix) => (
                  <button
                    key={suffix}
                    type="button"
                    onClick={() => applyNamePreset(appendReceptionNameSuffix(nameValue, suffix))}
                    className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-amber-900 transition hover:bg-amber-100"
                  >
                    + {suffix}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="grid gap-3 grid-cols-2 sm:col-span-2 [&_label]:min-w-0">
          <div className={initialWelcome && !hasSeparateWelcomeDay ? "col-span-2" : ""}>
            <DateTimePicker
              dateOnly
              label="Ngày tổ chức"
              name="eventDate"
              timezone={timezone}
              defaultValue={(initialStart || initialWelcome).slice(0, 10)}
              onValueChange={markChanged}
            />
          </div>
          {hasSeparateWelcomeDay && (
            <DateTimePicker
              dateOnly
              label="Ngày đón khách"
              name="welcomeDate"
              timezone={timezone}
              defaultValue={initialWelcome.slice(0, 10)}
              onValueChange={markChanged}
            />
          )}
          {initialWelcome && (
            <label>
              Giờ đón khách
              <Input name="welcomeTime" type="time" defaultValue={initialWelcome.slice(11)} />
            </label>
          )}
          <label>
            Giờ tổ chức
            <Input name="startTime" type="time" defaultValue={initialStart.slice(11)} />
          </label>
          {row && (
            <div className="col-span-2">
              <DateTimePicker
                label="Kết thúc tiệc (tùy chọn)"
                timezone={timezone}
                name="endsAt"
                onValueChange={markChanged}
                defaultValue={isoToLocalDateTime(row.endsAt, timezone)}
              />
            </div>
          )}
        </div>
        <label>
          Địa điểm tổ chức
          <Input
            name="venueName"
            placeholder="Tên địa điểm, địa chỉ"
            defaultValue={initialLocation}
          />
        </label>
        <label>
          Số khách tối đa
          <Input
            name="maxCapacity"
            type="number"
            min={1}
            max={2147483647}
            step={1}
            placeholder="Ví dụ: 250"
            defaultValue={row?.maxCapacity ?? ""}
          />
        </label>
        {row?.mapUrl && (
          <label>
            Đường dẫn Google Maps
            <Input
              name="mapUrl"
              type="url"
              maxLength={2048}
              placeholder="https://maps.google.com/..."
              defaultValue={row?.mapUrl ?? ""}
            />
          </label>
        )}
      </fieldset>

      {formError && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {formError}
        </p>
      )}
      {save.isError && !guestPlacesLimit(save.error) && (
        <ReceptionError error={save.error} weddingId={weddingId} />
      )}
      {editable && (
        <div className="flex flex-wrap items-center justify-end gap-3">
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
          <Button type="submit" disabled={save.isPending || (!dirty && Boolean(row))}>
            {save.isPending ? "Đang lưu…" : row ? "Lưu thông tin tiệc" : "Tạo tiệc"}
          </Button>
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
        title="Cập nhật thông tin trên thiệp?"
      >
        {impactConfirmation && (
          <div className="space-y-4 text-sm" data-testid="reception-impact-modal">
            <p className="text-muted-foreground">
              Lưu thay đổi sẽ cập nhật các widget dưới đây trên thiệp của{" "}
              <strong>{row?.name ?? impactConfirmation.input.name}</strong>.
            </p>
            <div className="space-y-2 rounded-xl border bg-muted/25 p-3">
              {impactConfirmation.impact.changes.map((c) => (
                <div
                  key={JSON.stringify(c)}
                  className="grid gap-1 border-b pb-2 last:border-0 last:pb-0"
                >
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

            <p className="text-xs text-muted-foreground">
              Link thiệp giữ nguyên. Email/SMS đã gửi hoặc đang chờ gửi giữ nội dung đã lưu.
            </p>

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
