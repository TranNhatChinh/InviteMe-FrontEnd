"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  AlertTriangle,
  ArrowUpRight,
  Armchair,
  BadgeDollarSign,
  CalendarHeart,
  ClipboardList,
  Flower2,
  Mail,
  PencilLine,
  Plus,
  ScanLine,
  Send,
  Users,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { ErrorState } from "@/shared/feedback/error-state";
import { useLocale } from "@/i18n/language-context";
import { formatDate, formatNumber } from "@/i18n/format";
import { getWeddingSetup } from "../api/wedding.api";
import { weddingKeys } from "../api/wedding.keys";
import {
  getWeddingOperationalOverview,
  receptionKeys,
  type ReceptionOperationalMetrics,
} from "../api/reception.api";
import { receptionPath } from "./reception-selector";
// eslint-disable-next-line architecture/boundaries -- Reuse account identity to share the dashboard reception selection.
import { useCurrentUser } from "@/features/auth";
// eslint-disable-next-line architecture/boundaries -- Overview surfaces shared wedding plan usage summary alongside per-reception operational cards.
import { useWeddingPlan } from "@/features/plans";
import { useDashboardReception } from "../hooks/use-dashboard-reception";
import { OverviewReceptionHeader } from "./overview-reception-schedule";
import { OverviewWebsiteCard } from "./overview-website-card";
import { resolveWeddingMediaUrl } from "./wedding-cover-uploader";
import { CoHostWeddingWorkspace } from "./co-host-workspace";

const designOverviewSchema = z.object({
  status: z.enum(["DRAFT", "PUBLISHED", "UNPUBLISHED"]).catch("DRAFT"),
  document: z.unknown().nullable().optional(),
});

const subscribeOverviewClock = (callback: () => void) => {
  const id = setInterval(callback, 60_000);
  return () => clearInterval(id);
};
const getOverviewClock = () => Math.floor(Date.now() / 60_000) * 60_000;

function WeddingOverviewSkeleton() {
  const { t } = useTranslation("weddings");
  return (
    <section
      role="status"
      aria-label={t("loadingOverview")}
      className="mx-auto max-w-6xl space-y-7 pb-10"
    >
      <span className="sr-only">{t("loadingOverview")}</span>
      <div
        aria-hidden="true"
        className="grid overflow-hidden rounded-3xl border border-[#e8ddd2] bg-white/80 lg:grid-cols-2"
      >
        <div className="space-y-5 p-7 sm:p-10">
          <div className="h-3 w-44 animate-pulse rounded bg-[#e8ddd2] motion-reduce:animate-none" />
          <div className="h-12 w-4/5 animate-pulse rounded bg-[#e8ddd2] motion-reduce:animate-none" />
          <div className="h-5 w-2/3 animate-pulse rounded bg-[#e8ddd2] motion-reduce:animate-none" />
          <div className="h-11 w-48 animate-pulse rounded-xl bg-[#e8ddd2] motion-reduce:animate-none" />
        </div>
        <div
          aria-hidden="true"
          className="min-h-64 animate-pulse bg-[#f4ece5] motion-reduce:animate-none sm:min-h-80"
        />
      </div>
    </section>
  );
}

function ReceptionMetricsCard({
  weddingId,
  item,
  language,
}: {
  weddingId: string;
  item: ReceptionOperationalMetrics;
  language: "vi" | "en";
}) {
  const baseHref = receptionPath(weddingId, item.receptionId);
  const publicTitle = item.invitationTitle?.trim() || item.name;
  const capacityText =
    item.invitedPlaces != null
      ? item.maxCapacity != null
        ? `${formatNumber(item.invitedPlaces, language)} / ${formatNumber(item.maxCapacity, language)} suất`
        : `${formatNumber(item.invitedPlaces, language)} suất`
      : "—";

  return (
    <article
      data-overview-reception-card={item.receptionId}
      className="flex flex-col justify-between rounded-2xl border border-[#e8ddd2] bg-card p-5 shadow-2xs"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-xl font-semibold text-foreground">{item.name}</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Tiêu đề thiệp: <strong className="text-foreground">{publicTitle}</strong>
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              item.status === "FINALIZED"
                ? "bg-slate-100 text-slate-700"
                : item.readyForGuests && item.readyForPublish
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-amber-50 text-amber-900"
            }`}
          >
            {item.status === "FINALIZED"
              ? "Đã kết thúc"
              : item.readyForGuests && item.readyForPublish
                ? "Sẵn sàng vận hành"
                : "Nháp · Cần bổ sung"}
          </span>
        </div>

        <div className="space-y-1 text-xs text-muted-foreground">
          <p>
            {item.startsAt
              ? formatDate(item.startsAt, language, {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: item.timezone,
                })
              : "Chưa đặt ngày giờ khai tiệc"}
          </p>
          <p className="truncate">{item.venueName || "Chưa đặt địa điểm"}</p>
        </div>

        <dl className="grid grid-cols-2 gap-2 rounded-xl bg-muted/35 p-3 text-xs">
          <div>
            <dt className="text-muted-foreground">Nhóm mời</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
              {item.invitedParties != null
                ? `${formatNumber(item.invitedParties, language)} nhóm`
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Suất đã cấp</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
              {capacityText}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Người có tên</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
              {item.namedGuests != null ? `${formatNumber(item.namedGuests, language)} người` : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Lượt check-in</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
              {item.checkedInCount != null
                ? `${formatNumber(item.checkedInCount, language)} lượt`
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Xác nhận đi / Phân vân</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-emerald-700">
              {item.attendingRegistrations != null
                ? `${formatNumber(item.attendingRegistrations, language)} lượt`
                : "—"}
              {item.maybeRegistrations != null
                ? ` · ${formatNumber(item.maybeRegistrations, language)} phân vân`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Chưa phản hồi / Từ chối</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
              {item.unrespondedParties != null && item.unrespondedPlaces != null
                ? `${formatNumber(item.unrespondedParties, language)} nhóm (${formatNumber(item.unrespondedPlaces, language)} suất)`
                : "—"}
              {item.declinedRegistrations != null
                ? ` · ${formatNumber(item.declinedRegistrations, language)} từ chối`
                : ""}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
        <Button asChild size="sm" variant="outline" className="rounded-lg">
          <Link href={baseHref}>Thông tin tiệc</Link>
        </Button>
        {item.canViewGuests && (
          <Button asChild size="sm" variant="outline" className="rounded-lg">
            <Link href={`${baseHref}/guests`}>Khách mời</Link>
          </Button>
        )}
        <Button asChild size="sm" variant="ghost" className="rounded-lg">
          <Link href={`${baseHref}/seating`}>Sơ đồ bàn</Link>
        </Button>
      </div>
    </article>
  );
}

export function WeddingOverview({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("weddings");
  const { language } = useLocale();
  const [coverFailed, setCoverFailed] = useState(false);
  const searchParams = useSearchParams();
  const { api } = useRuntime();
  const { can, access } = usePermission();
  const { t: tCoHost } = useTranslation("cohost");
  const { user } = useCurrentUser();
  const now = useSyncExternalStore(subscribeOverviewClock, getOverviewClock, () => null);
  const reception = useDashboardReception(weddingId, user?.id ?? user?.email, now);
  const isOwner = access?.isOwner === true;
  const canEditSetup = isOwner && can("WEDDING_EDIT");
  const wedding = useQuery({
    queryKey: weddingKeys.detail(weddingId),
    queryFn: ({ signal }) => getWeddingSetup(api, weddingId, signal),
  });
  const overviewMetrics = useQuery({
    queryKey: receptionKeys.overviewMetrics(weddingId),
    queryFn: ({ signal }) => getWeddingOperationalOverview(api, weddingId, signal),
    enabled: Boolean(access),
  });
  const planQuery = useWeddingPlan(weddingId, isOwner);
  const templateQuery = useQuery({
    queryKey: ["invitation-design-overview", weddingId],
    queryFn: ({ signal }) =>
      api.request(`/weddings/${encodeURIComponent(weddingId)}/invitation-design`, {
        signal,
        schema: designOverviewSchema,
      }),
    enabled: isOwner,
  });

  if (wedding.isPending) return <WeddingOverviewSkeleton />;
  if (wedding.isError)
    return <ErrorState error={wedding.error} retry={() => void wedding.refetch()} />;
  const data = wedding.data;
  const cover = resolveWeddingMediaUrl(data.coverImageUrl);
  if (access && !access.isOwner)
    return (
      <CoHostWeddingWorkspace
        weddingId={weddingId}
        weddingName={data.name}
        weddingSlug={data.slug}
        coverImageUrl={cover}
      />
    );

  const coHostWorkAreas = [
    {
      permission: "GUEST_VIEW" as const,
      slug: "guests",
      title: t("areaGuests"),
      description: t("areaGuestsDescription"),
      icon: Users,
    },
    {
      permission: "INVITATION_SEND" as const,
      slug: "invitations",
      title: t("areaInvitations"),
      description: t("areaInvitationsDescription"),
      icon: Send,
    },
    {
      permission: "RSVP_VIEW" as const,
      slug: "rsvp",
      title: t("areaRsvp"),
      description: t("areaRsvpDescription"),
      icon: ClipboardList,
    },
    {
      permission: "SEATING_VIEW" as const,
      slug: "seating",
      title: t("areaSeating"),
      description: can("SEATING_EDIT")
        ? t("areaSeatingEditDescription")
        : t("areaSeatingViewDescription"),
      icon: Armchair,
    },
    {
      permission: "CHECKIN_MANAGE" as const,
      slug: "check-in",
      title: t("areaCheckIn"),
      description: t("areaCheckInDescription"),
      icon: ScanLine,
    },
  ].filter((area) => can(area.permission));

  const metricsData = overviewMetrics.data;
  const receptionsList = metricsData?.receptions ?? [];

  return (
    <section className="mx-auto max-w-6xl space-y-7 pb-10 sm:space-y-9">
      {(searchParams.has("created") || searchParams.has("updated")) && (
        <p
          role="status"
          className="rounded-2xl border border-[#c9d8c9] bg-[#f2f7f1] p-4 text-sm font-medium text-[#385e42]"
        >
          {searchParams.has("created") ? t("createdSuccessfully") : t("weddingSaved")}
        </p>
      )}

      <div className="overflow-hidden rounded-3xl border border-[#e8ddd2] bg-[#fffdfa] shadow-sm">
        <div className="grid lg:grid-cols-[1.05fr_0.95fr]">
          <div className="flex flex-col justify-center p-6 sm:p-9 lg:p-11">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#8b5960]">
              <Flower2 className="size-4" aria-hidden="true" />
              {t("workspaceEyebrow")}
            </p>
            <h1 className="mt-5 break-words font-display text-3xl leading-tight tracking-tight text-[#49383a] sm:text-4xl lg:text-[2.75rem]">
              {data.name}
            </h1>
            <div className="mt-6">
              <OverviewReceptionHeader
                reception={reception}
                weddingId={weddingId}
                canEdit={canEditSetup}
              />
            </div>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              {canEditSetup && (
                <>
                  <Button asChild className="min-h-11 rounded-xl px-5 shadow-sm">
                    <Link href={`${receptionPath(weddingId)}?create=1`}>
                      <Plus aria-hidden="true" />
                      Tạo buổi tiệc
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="min-h-11 rounded-xl px-5">
                    <Link href={`/weddings/${encodeURIComponent(weddingId)}/settings`}>
                      <PencilLine aria-hidden="true" />
                      {t("editWeddingDetails")}
                    </Link>
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="relative flex min-h-64 items-center justify-center overflow-hidden bg-[#f3ebe4] p-4 sm:min-h-80 sm:p-6 lg:min-h-[26rem]">
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_110%,rgba(195,151,132,0.24),transparent_62%)]"
            />
            {cover && !coverFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cover}
                alt={t("coverFor", { name: data.name })}
                onError={() => setCoverFailed(true)}
                className="relative h-full max-h-[26rem] w-full rounded-2xl object-contain"
              />
            ) : (
              <div className="relative flex h-full min-h-56 w-full flex-col items-center justify-center rounded-2xl border border-white/80 bg-white/35 px-6 text-center sm:min-h-72">
                <span className="flex size-16 items-center justify-center rounded-full border border-[#d9cabe] bg-white/75 text-[#8b5960] shadow-sm">
                  <Flower2 className="size-7" aria-hidden="true" />
                </span>
                <p className="mt-4 font-display text-xl text-[#604448]">{t("memorableDay")}</p>
                <p className="mt-2 max-w-xs text-sm leading-5 text-muted-foreground">
                  {coverFailed ? t("coverLoadFailedHint") : t("coverMissingHint")}
                </p>
                {canEditSetup && (
                  <Link
                    href={`/weddings/${encodeURIComponent(weddingId)}/settings`}
                    className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[#704b50] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t("addCover")} <ArrowUpRight className="size-4" aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Per-reception operational cards & unit-accurate summary */}
      <section className="space-y-4" aria-labelledby="overview-operational-receptions">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div>
            <h2 id="overview-operational-receptions" className="font-display text-2xl">
              Các buổi tiệc &amp; tiến độ vận hành
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Thống kê độc lập theo từng buổi tiệc (đơn vị theo nhóm mời, suất đã cấp và lượt phản
              hồi; một khách dự nhiều tiệc tiêu thụ suất riêng ở mỗi tiệc).
            </p>
          </div>
          {canEditSetup && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm" className="rounded-xl">
                <Link href={receptionPath(weddingId)}>Quản lý danh sách tiệc</Link>
              </Button>
              <Button asChild size="sm" className="rounded-xl gap-1.5">
                <Link href={`${receptionPath(weddingId)}?create=1`}>
                  <Plus className="size-4" aria-hidden="true" />
                  Thêm tiệc
                </Link>
              </Button>
            </div>
          )}
        </div>

        {overviewMetrics.isPending ? (
          <p role="status" className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
            Đang tải số liệu vận hành theo từng buổi tiệc…
          </p>
        ) : overviewMetrics.isError ? (
          <div role="alert" className="rounded-2xl border bg-card p-5 text-sm">
            <p>Không thể tải số liệu các buổi tiệc.</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => void overviewMetrics.refetch()}
            >
              Thử lại
            </Button>
          </div>
        ) : receptionsList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-primary/25 bg-card p-6 text-center">
            <CalendarHeart className="mx-auto size-8 text-primary" aria-hidden="true" />
            <h3 className="mt-3 font-display text-xl font-semibold">
              Chưa có buổi tiệc nào trong không gian cưới
            </h3>
            <p className="mx-auto mt-1.5 max-w-lg text-sm text-muted-foreground">
              Bạn có thể chuẩn bị Website cưới và Mẫu thiệp chung trước, hoặc tạo buổi tiệc đầu tiên
              để bắt đầu thêm danh sách khách mời.
            </p>
            {canEditSetup && (
              <Button asChild className="mt-4 rounded-xl gap-1.5">
                <Link href={`${receptionPath(weddingId)}?create=1`}>
                  <Plus className="size-4" aria-hidden="true" />
                  Tạo tiệc đầu tiên
                </Link>
              </Button>
            )}
          </div>
        ) : (
          <>
            <div data-overview-totals className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">Tổng suất đã cấp qua các tiệc</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                  {formatNumber(metricsData?.totalInvitedPlacesAcrossReceptions ?? 0, language)}{" "}
                  suất
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatNumber(metricsData?.totalInvitedPartiesAcrossReceptions ?? 0, language)}{" "}
                  lượt nhóm mời ·{" "}
                  {formatNumber(
                    metricsData?.totalNamedRegistrationsAcrossReceptions ?? 0,
                    language,
                  )}{" "}
                  lượt người có tên
                </p>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">Lượt xác nhận tham dự</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
                  {formatNumber(metricsData?.totalAttendingRegistrations ?? 0, language)} lượt
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatNumber(metricsData?.totalMaybeRegistrations ?? 0, language)} lượt chưa chắc
                  · {formatNumber(metricsData?.totalDeclinedRegistrations ?? 0, language)} lượt từ
                  chối
                </p>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">Suất thuộc nhóm chưa phản hồi</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-sky-700">
                  {formatNumber(metricsData?.totalUnrespondedPlaces ?? 0, language)} suất
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Thuộc {formatNumber(metricsData?.totalUnrespondedParties ?? 0, language)} lượt
                  nhóm mời chưa gửi RSVP
                </p>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">Tổng lượt đã check-in</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                  {formatNumber(metricsData?.totalCheckedInRegistrations ?? 0, language)} lượt
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Tại {formatNumber(receptionsList.length, language)} buổi tiệc trong phạm vi xem
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {receptionsList.map((item) => (
                <ReceptionMetricsCard
                  key={item.receptionId}
                  weddingId={weddingId}
                  item={item}
                  language={language}
                />
              ))}
            </div>
          </>
        )}

        {metricsData?.legacyUnscoped && (
          <div
            data-legacy-unscoped-notice
            className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/70 p-4 text-xs text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">Dữ liệu lịch sử chưa gắn buổi tiệc cụ thể</p>
                <p className="mt-0.5 leading-relaxed">
                  Có {formatNumber(metricsData.legacyUnscoped.unscopedInvitations, language)} lời
                  mời cũ ({formatNumber(metricsData.legacyUnscoped.unscopedPlaces, language)} suất)
                  và {formatNumber(metricsData.legacyUnscoped.unallocatedParties, language)} nhóm
                  khách chưa phân bổ tiệc từ phiên bản trước, được tách riêng để không làm sai số
                  liệu từng buổi tiệc.
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      <OverviewWebsiteCard
        key={weddingId}
        weddingId={weddingId}
        slug={data.slug}
        isOwner={isOwner}
      />

      {isOwner && (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="flex flex-col justify-between rounded-2xl border border-[#e8ddd2] bg-card p-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                  <Mail className="size-4" aria-hidden="true" />
                  Mẫu thiệp chung
                </span>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
                  {templateQuery.data?.status === "PUBLISHED"
                    ? "Đã xuất bản"
                    : templateQuery.data?.document
                      ? "Bản nháp"
                      : "Chưa chọn mẫu"}
                </span>
              </div>
              <h2 className="font-display text-xl font-semibold">Khung thiết kế thiệp mặc định</h2>
              <p className="text-sm text-muted-foreground">
                Thiết kế một lần ở không gian cưới để dùng chung cho các buổi tiệc, hoặc tùy chỉnh
                riêng cho từng tiệc khi cần.
              </p>
            </div>
            <div className="mt-4 pt-2">
              <Button asChild variant="outline" size="sm" className="rounded-xl">
                <Link href={`/weddings/${encodeURIComponent(weddingId)}/invitations`}>
                  Mở Mẫu thiệp
                </Link>
              </Button>
            </div>
          </section>

          <section className="flex flex-col justify-between rounded-2xl border border-[#e8ddd2] bg-card p-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                  <BadgeDollarSign className="size-4" aria-hidden="true" />
                  Gói dịch vụ
                </span>
                {planQuery.data && (
                  <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                    {planQuery.data.planName}
                  </span>
                )}
              </div>
              <h2 className="font-display text-xl font-semibold">Mức sử dụng hạn mức đám cưới</h2>
              <p className="text-sm text-muted-foreground">
                {planQuery.data ? (
                  <>
                    Suất khách mời đã cấp:{" "}
                    <strong className="text-foreground">
                      {formatNumber(planQuery.data.usage.guestPlaces, language)}
                      {planQuery.data.limits.guestPlaces != null
                        ? ` / ${formatNumber(planQuery.data.limits.guestPlaces, language)} suất`
                        : " suất"}
                    </strong>{" "}
                    · Số buổi tiệc:{" "}
                    <strong className="text-foreground">
                      {formatNumber(receptionsList.length, language)}
                      {planQuery.data.limits.receptions != null
                        ? ` / ${formatNumber(planQuery.data.limits.receptions, language)} tiệc`
                        : " tiệc"}
                    </strong>
                    .
                  </>
                ) : (
                  "Theo dõi hạn mức suất mời, lượt gửi Email/SMS và số buổi tiệc của gói hiện tại."
                )}
              </p>
            </div>
            <div className="mt-4 pt-2">
              <Button asChild variant="outline" size="sm" className="rounded-xl">
                <Link href={`/weddings/${encodeURIComponent(weddingId)}/plan`}>
                  Xem chi tiết gói dịch vụ
                </Link>
              </Button>
            </div>
          </section>
        </div>
      )}

      {!access?.isOwner && access && (
        <section className="space-y-5 rounded-2xl border border-[#e8ddd2] bg-white/80 p-5 sm:p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8b5960]">
              {t("cohostWorkspace")}
            </p>
            <h2 className="mt-1 font-display text-xl text-[#49383a]">{t("assignedWork")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("assignedWorkDescription")}</p>
          </div>
          {coHostWorkAreas.length ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {coHostWorkAreas.map((area) => {
                  const Icon = area.icon;
                  return (
                    <Link
                      key={area.slug}
                      href={`${reception.base}/${area.slug}`}
                      className="group rounded-xl border border-[#eee5de] bg-[#fffdfa] p-4 transition hover:border-[#cdb6a5] hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex size-10 items-center justify-center rounded-lg bg-[#f6ece8] text-[#8b5960]">
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <span className="mt-3 flex items-center gap-2 font-semibold text-[#49383a]">
                        {area.title}
                        <ArrowUpRight
                          className="size-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="mt-1 block text-sm leading-5 text-muted-foreground">
                        {area.description}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </>
          ) : access.receptionIds ? (
            <Link
              className="text-sm font-medium text-primary underline"
              href={"/weddings/" + encodeURIComponent(weddingId) + "/receptions"}
            >
              {tCoHost("openAssignedReceptions")}
            </Link>
          ) : (
            <p className="rounded-xl border border-dashed border-[#d9cabe] bg-[#fffdfa] p-4 text-sm leading-6 text-muted-foreground">
              {t("noAssignedWork")}
            </p>
          )}
          {can("SEATING_EDIT") && !can("SEATING_VIEW") && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              {t("seatingEditNeedsView")}
            </p>
          )}
          {can("SEATING_VIEW") && !can("SEATING_EDIT") && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              {t("seatingViewOnly")}
            </p>
          )}
          <div>
            <h3 className="font-semibold text-[#49383a]">{t("currentPermissionScope")}</h3>
            <ul className="grid gap-2 sm:grid-cols-2">
              {access.permissions.map((permission) => {
                const scope = access.scopes?.find((item) => item.permission === permission);
                const label = t(`permissions.${permission}`);
                const scopeText =
                  permission === "CHECKIN_MANAGE" || scope?.weddingWide
                    ? t("wholeWedding")
                    : scope?.groups.length
                      ? scope.groups.map((group) => group.name).join(", ")
                      : t("loadingPermissionScope");
                return (
                  <li
                    key={permission}
                    className="rounded-xl border border-[#eee5de] bg-[#fffdfa] p-3"
                  >
                    <p className="font-medium text-[#49383a]">{label}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{scopeText}</p>
                  </li>
                );
              })}
            </ul>
            {!access.permissions.length && (
              <p className="rounded-lg bg-[#f8f3ef] p-3 text-sm text-muted-foreground">
                {t("noBusinessPermissions")}
              </p>
            )}
          </div>
        </section>
      )}
    </section>
  );
}
