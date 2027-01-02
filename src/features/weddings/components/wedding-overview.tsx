"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  ArrowUpRight,
  BadgeDollarSign,
  CalendarDays,
  CalendarHeart,
  Flower2,
  Mail,
  MapPin,
  PencilLine,
  Plus,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/feedback/empty-state";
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

export type ReceptionCapacityState =
  "finalized" | "missing_capacity" | "over_capacity" | "full" | "ready";

export function resolveReceptionCapacityState(
  item: Pick<
    ReceptionOperationalMetrics,
    "status" | "readyForGuests" | "invitedPlaces" | "maxCapacity"
  >,
): ReceptionCapacityState {
  if (item.status === "FINALIZED") return "finalized";
  if (!item.readyForGuests || item.maxCapacity == null || item.maxCapacity <= 0) {
    return "missing_capacity";
  }
  if (item.invitedPlaces != null && item.invitedPlaces > item.maxCapacity) {
    return "over_capacity";
  }
  if (item.invitedPlaces != null && item.invitedPlaces === item.maxCapacity) {
    return "full";
  }
  return "ready";
}

export function calculateCapacityPercent(
  invitedPlaces: number | null | undefined,
  maxCapacity: number | null | undefined,
): number | null {
  if (invitedPlaces == null || maxCapacity == null || maxCapacity <= 0) return null;
  return Math.round((invitedPlaces / maxCapacity) * 100);
}

export function OverviewAccessRestricted() {
  const { t } = useTranslation("weddings");
  return (
    <EmptyState
      title={t("overview.accessRestrictedTitle")}
      description={t("overview.accessRestrictedDescription")}
    />
  );
}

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
        className="grid overflow-hidden rounded-3xl border border-border/80 bg-card lg:grid-cols-2"
      >
        <div className="space-y-5 p-7 sm:p-10">
          <div className="h-3 w-44 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          <div className="h-12 w-4/5 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          <div className="h-24 w-full animate-pulse rounded-2xl bg-muted/70 motion-reduce:animate-none" />
          <div className="h-11 w-48 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
        </div>
        <div
          aria-hidden="true"
          className="min-h-64 animate-pulse bg-muted/50 motion-reduce:animate-none sm:min-h-80"
        />
      </div>
    </section>
  );
}

const CAPACITY_BADGE_STYLES: Record<ReceptionCapacityState, string> = {
  finalized: "bg-slate-100 text-slate-700",
  missing_capacity: "bg-amber-50 text-amber-800",
  over_capacity: "bg-rose-50 text-rose-700",
  full: "bg-amber-50 text-amber-800",
  ready: "bg-emerald-50 text-emerald-700",
};

const CAPACITY_BADGE_KEYS: Record<ReceptionCapacityState, string> = {
  finalized: "overview.card.statusFinalized",
  missing_capacity: "overview.card.statusMissingCapacity",
  over_capacity: "overview.card.statusOverCapacity",
  full: "overview.card.statusFull",
  ready: "overview.card.statusReady",
};

export function ReceptionMetricsCard({
  weddingId,
  item,
  language,
}: {
  weddingId: string;
  item: ReceptionOperationalMetrics;
  language: "vi" | "en";
}) {
  const { t } = useTranslation("weddings");
  const baseHref = receptionPath(weddingId, item.receptionId);
  const capacityState = resolveReceptionCapacityState(item);
  const percent = calculateCapacityPercent(item.invitedPlaces, item.maxCapacity);
  const barWidth = percent != null ? Math.min(100, Math.max(0, percent)) : 0;
  const barColor =
    capacityState === "over_capacity"
      ? "bg-rose-500"
      : capacityState === "full" || (percent != null && percent >= 90)
        ? "bg-amber-500"
        : "bg-emerald-500";

  const secondaryParts: string[] = [];
  if (item.invitedParties != null && item.namedGuests != null) {
    secondaryParts.push(
      t("overview.card.footerSummary", {
        parties: formatNumber(item.invitedParties, language),
        named: formatNumber(item.namedGuests, language),
      }),
    );
  }
  if (item.maybeRegistrations != null && item.maybeRegistrations > 0) {
    secondaryParts.push(
      t("overview.card.maybeInline", {
        count: formatNumber(item.maybeRegistrations, language),
      }),
    );
  }
  if (item.declinedRegistrations != null && item.declinedRegistrations > 0) {
    secondaryParts.push(
      t("overview.card.declinedInline", {
        count: formatNumber(item.declinedRegistrations, language),
      }),
    );
  }

  return (
    <article
      data-overview-reception-card={item.receptionId}
      className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5 shadow-2xs transition hover:border-primary/30 hover:shadow-sm"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 font-display text-xl font-semibold text-foreground">
            {item.name}
          </h3>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${CAPACITY_BADGE_STYLES[capacityState]}`}
          >
            {t(CAPACITY_BADGE_KEYS[capacityState])}
          </span>
        </div>

        <div className="space-y-1.5 text-xs text-muted-foreground">
          <p className="flex items-center gap-1.5">
            <CalendarDays className="size-3.5 shrink-0 text-primary/80" aria-hidden="true" />
            <span className="truncate">
              {item.startsAt
                ? formatDate(item.startsAt, language, {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: item.timezone,
                  })
                : t("overview.card.missingStart")}
            </span>
          </p>
          <p className="flex items-center gap-1.5">
            <MapPin className="size-3.5 shrink-0 text-primary/80" aria-hidden="true" />
            <span className="truncate">{item.venueName || t("overview.card.missingVenue")}</span>
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium text-muted-foreground">
              {t("overview.card.capacityLabel")}
            </span>
            <span className="font-semibold tabular-nums text-foreground">
              {item.invitedPlaces != null && item.maxCapacity != null && item.maxCapacity > 0
                ? t("overview.card.capacityValue", {
                    invited: formatNumber(item.invitedPlaces, language),
                    max: formatNumber(item.maxCapacity, language),
                  })
                : item.invitedPlaces != null
                  ? t("overview.card.capacityOpen", {
                      invited: formatNumber(item.invitedPlaces, language),
                    })
                  : "—"}
              {percent != null ? (
                <span className="ml-1.5 font-normal text-muted-foreground">({percent}%)</span>
              ) : null}
            </span>
          </div>
          {percent != null ? (
            <div
              className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full transition-all ${barColor}`}
                style={{ width: `${barWidth}%` }}
              />
            </div>
          ) : (
            <p className="text-[11px] text-amber-800">{t("overview.card.capacityPrompt")}</p>
          )}
        </div>

        <div className="grid grid-cols-3 divide-x divide-border/70 rounded-xl border border-border/70 bg-muted/20 py-2.5 text-center">
          <div className="px-2">
            <p className="text-[11px] text-muted-foreground">{t("overview.card.attending")}</p>
            <p className="mt-0.5 text-base font-bold tabular-nums text-emerald-700">
              {item.attendingRegistrations != null
                ? formatNumber(item.attendingRegistrations, language)
                : "—"}
            </p>
          </div>
          <div className="px-2">
            <p className="text-[11px] text-muted-foreground">{t("overview.card.unresponded")}</p>
            <p
              className={`mt-0.5 text-base font-bold tabular-nums ${
                (item.unrespondedPlaces ?? 0) > 0 ? "text-amber-700" : "text-foreground"
              }`}
            >
              {item.unrespondedPlaces != null
                ? formatNumber(item.unrespondedPlaces, language)
                : "—"}
            </p>
          </div>
          <div className="px-2">
            <p className="text-[11px] text-muted-foreground">{t("overview.card.checkedIn")}</p>
            <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
              {item.checkedInCount != null ? formatNumber(item.checkedInCount, language) : "—"}
            </p>
          </div>
        </div>

        {secondaryParts.length > 0 && (
          <p className="truncate text-xs text-muted-foreground">{secondaryParts.join(" · ")}</p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3.5">
        <Button asChild size="sm" variant="outline" className="rounded-xl gap-1">
          <Link href={baseHref}>
            {t("overview.card.openReception")}
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        </Button>
        {item.canViewGuests && (
          <Button asChild size="sm" variant="ghost" className="rounded-xl">
            <Link href={`${baseHref}/guests`}>{t("overview.card.guests")}</Link>
          </Button>
        )}
        <Button asChild size="sm" variant="ghost" className="rounded-xl">
          <Link href={`${baseHref}/seating`}>{t("overview.card.seating")}</Link>
        </Button>
      </div>
    </article>
  );
}

function PlanQuotaBar({
  label,
  used,
  limit,
  unlimitedLabel,
  language,
}: {
  label: string;
  used: number;
  limit: number | null | undefined;
  unlimitedLabel: string;
  language: "vi" | "en";
}) {
  const pct = limit != null && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : null;
  const barColor =
    pct != null && pct >= 95
      ? "bg-rose-500"
      : pct != null && pct >= 80
        ? "bg-amber-500"
        : "bg-primary";

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums text-foreground">
          {formatNumber(used, language)}
          {limit != null ? ` / ${formatNumber(limit, language)}` : ` · ${unlimitedLabel}`}
        </span>
      </div>
      {pct != null && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

export function WeddingOverview({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("weddings");
  const { t: tPlans } = useTranslation("plans");
  const { language } = useLocale();
  const [coverFailed, setCoverFailed] = useState(false);
  const searchParams = useSearchParams();
  const { api } = useRuntime();
  const { can, access } = usePermission();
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
  if (access && !access.isOwner) {
    return (
      <CoHostWeddingWorkspace
        weddingId={weddingId}
        weddingName={data.name}
        weddingSlug={data.slug}
        coverImageUrl={cover}
      />
    );
  }

  const metricsData = overviewMetrics.data;
  const receptionsList = metricsData?.receptions ?? [];
  const hasNotice = Boolean(searchParams?.has("created") || searchParams?.has("updated"));
  const isCreatedNotice = Boolean(searchParams?.has("created"));
  const heroTargetReceptionId = reception.selected?.id ?? receptionsList[0]?.receptionId ?? null;

  const templateStatus =
    templateQuery.data?.status === "PUBLISHED"
      ? "published"
      : templateQuery.data?.document
        ? "draft"
        : "empty";

  return (
    <section className="mx-auto max-w-6xl space-y-8 pb-12 sm:space-y-10">
      {hasNotice && (
        <p
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm font-medium text-emerald-900"
        >
          {isCreatedNotice ? t("createdSuccessfully") : t("weddingSaved")}
        </p>
      )}

      {/* Tier 1: Luxury White Hero */}
      <div className="overflow-hidden rounded-3xl border border-border/80 bg-card shadow-sm">
        <div className="grid lg:grid-cols-[1.08fr_0.92fr]">
          <div className="flex flex-col justify-center p-6 sm:p-9 lg:p-11">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              <Flower2 className="size-4" aria-hidden="true" />
              {t("workspaceEyebrow")}
            </p>
            <h1 className="mt-4 break-words font-display text-3xl leading-tight tracking-tight text-foreground sm:text-4xl lg:text-[2.65rem]">
              {data.name}
            </h1>
            <div className="mt-5">
              <OverviewReceptionHeader
                reception={reception}
                weddingId={weddingId}
                canEdit={canEditSetup}
              />
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {heroTargetReceptionId ? (
                <Button asChild className="min-h-11 rounded-xl px-5 shadow-xs">
                  <Link href={receptionPath(weddingId, heroTargetReceptionId)}>
                    {t("overview.hero.openSelectedReception")}
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              ) : canEditSetup && !overviewMetrics.isPending ? (
                <Button asChild className="min-h-11 rounded-xl px-5 shadow-xs">
                  <Link href={`${receptionPath(weddingId)}?create=1`}>
                    <Plus className="size-4" aria-hidden="true" />
                    {t("overview.hero.createFirstReception")}
                  </Link>
                </Button>
              ) : null}
              {canEditSetup && (
                <Button asChild variant="outline" className="min-h-11 rounded-xl px-5">
                  <Link href={`/weddings/${encodeURIComponent(weddingId)}/settings`}>
                    <PencilLine className="size-4" aria-hidden="true" />
                    {t("editWeddingDetails")}
                  </Link>
                </Button>
              )}
            </div>
          </div>

          <div className="relative flex min-h-64 items-center justify-center overflow-hidden bg-muted/25 sm:min-h-80 lg:min-h-[24rem]">
            {cover && !coverFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cover}
                alt={t("coverFor", { name: data.name })}
                onError={() => setCoverFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full min-h-64 w-full flex-col items-center justify-center border-t border-border/60 bg-muted/20 px-6 py-10 text-center lg:border-l lg:border-t-0">
                <span className="flex size-14 items-center justify-center rounded-full border border-border/80 bg-card text-primary shadow-2xs">
                  <Flower2 className="size-6" aria-hidden="true" />
                </span>
                <p className="mt-4 font-display text-xl text-foreground">{t("memorableDay")}</p>
                <p className="mt-1.5 max-w-xs text-sm leading-5 text-muted-foreground">
                  {coverFailed ? t("coverLoadFailedHint") : t("coverMissingHint")}
                </p>
                {canEditSetup && (
                  <Link
                    href={`/weddings/${encodeURIComponent(weddingId)}/settings`}
                    className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3.5 text-sm font-medium text-foreground transition hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t("addCover")}
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tier 2: Receptions & Operational Progress */}
      <section className="space-y-5" aria-labelledby="overview-operational-receptions">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="overview-operational-receptions"
              className="font-display text-2xl font-semibold text-foreground"
            >
              {t("overview.receptions.title")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("overview.receptions.subtitle")}
            </p>
          </div>
          {canEditSetup && receptionsList.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm" className="rounded-xl">
                <Link href={receptionPath(weddingId)}>{t("overview.receptions.manageList")}</Link>
              </Button>
              <Button asChild size="sm" className="rounded-xl gap-1.5">
                <Link href={`${receptionPath(weddingId)}?create=1`}>
                  <Plus className="size-4" aria-hidden="true" />
                  {t("overview.receptions.addReception")}
                </Link>
              </Button>
            </div>
          )}
        </div>

        {overviewMetrics.isPending ? (
          <p
            role="status"
            className="rounded-2xl border border-border/80 bg-card p-5 text-sm text-muted-foreground"
          >
            {t("overview.receptions.loading")}
          </p>
        ) : overviewMetrics.isError ? (
          <div role="alert" className="rounded-2xl border border-border/80 bg-card p-5 text-sm">
            <p className="text-foreground">{t("overview.receptions.error")}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3 rounded-xl"
              onClick={() => void overviewMetrics.refetch()}
            >
              {t("overview.receptions.retry")}
            </Button>
          </div>
        ) : receptionsList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-primary/30 bg-card p-8 text-center">
            <CalendarHeart className="mx-auto size-8 text-primary" aria-hidden="true" />
            <h3 className="mt-3 font-display text-xl font-semibold text-foreground">
              {t("overview.receptions.emptyTitle")}
            </h3>
            <p className="mx-auto mt-1.5 max-w-lg text-sm text-muted-foreground">
              {t("overview.receptions.emptyDescription")}
            </p>
            {canEditSetup && (
              <Button asChild className="mt-5 rounded-xl gap-1.5">
                <Link href={`${receptionPath(weddingId)}?create=1`}>
                  <Plus className="size-4" aria-hidden="true" />
                  {t("overview.receptions.createFirst")}
                </Link>
              </Button>
            )}
          </div>
        ) : (
          <>
            <div
              data-overview-totals
              className="grid divide-y divide-border/70 rounded-2xl border border-border/80 bg-card shadow-2xs sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x"
            >
              <div className="p-4 sm:p-5">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("overview.kpi.invitedLabel")}
                </p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
                  {formatNumber(metricsData?.totalInvitedPlacesAcrossReceptions ?? 0, language)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("overview.kpi.invitedMeta", {
                    parties: formatNumber(
                      metricsData?.totalInvitedPartiesAcrossReceptions ?? 0,
                      language,
                    ),
                    named: formatNumber(
                      metricsData?.totalNamedRegistrationsAcrossReceptions ?? 0,
                      language,
                    ),
                  })}
                </p>
              </div>
              <div className="p-4 sm:border-l sm:border-border/70 sm:p-5 lg:border-l-0">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("overview.kpi.attendingLabel")}
                </p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-700">
                  {formatNumber(metricsData?.totalAttendingRegistrations ?? 0, language)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("overview.kpi.attendingMeta", {
                    maybe: formatNumber(metricsData?.totalMaybeRegistrations ?? 0, language),
                    declined: formatNumber(metricsData?.totalDeclinedRegistrations ?? 0, language),
                  })}
                </p>
              </div>
              <div className="p-4 sm:border-t sm:border-border/70 sm:p-5 lg:border-t-0">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("overview.kpi.unrespondedLabel")}
                </p>
                <p
                  className={`mt-1.5 text-2xl font-bold tabular-nums ${
                    (metricsData?.totalUnrespondedPlaces ?? 0) > 0
                      ? "text-amber-700"
                      : "text-foreground"
                  }`}
                >
                  {formatNumber(metricsData?.totalUnrespondedPlaces ?? 0, language)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("overview.kpi.unrespondedMeta", {
                    parties: formatNumber(metricsData?.totalUnrespondedParties ?? 0, language),
                  })}
                </p>
              </div>
              <div className="p-4 sm:border-l sm:border-t sm:border-border/70 sm:p-5 lg:border-l-0 lg:border-t-0">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("overview.kpi.checkedInLabel")}
                </p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
                  {formatNumber(metricsData?.totalCheckedInRegistrations ?? 0, language)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("overview.kpi.checkedInMeta", {
                    count: formatNumber(receptionsList.length, language),
                  })}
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
      </section>

      {/* Tier 3: Unified Shared Wedding Workspace (3 balanced columns) */}
      {isOwner && (
        <section
          data-overview-shared-space
          className="space-y-4"
          aria-labelledby="overview-shared-space-heading"
        >
          <div>
            <h2
              id="overview-shared-space-heading"
              className="font-display text-2xl font-semibold text-foreground"
            >
              {t("overview.shared.title")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("overview.shared.subtitle")}</p>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <OverviewWebsiteCard
              key={weddingId}
              weddingId={weddingId}
              slug={data.slug}
              isOwner={isOwner}
            />

            <section className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5 shadow-2xs">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                    <Mail className="size-4" aria-hidden="true" />
                    {t("overview.shared.templateEyebrow")}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      templateStatus === "published"
                        ? "bg-emerald-50 text-emerald-700"
                        : templateStatus === "draft"
                          ? "bg-amber-50 text-amber-800"
                          : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {templateStatus === "published"
                      ? t("overview.shared.templatePublished")
                      : templateStatus === "draft"
                        ? t("overview.shared.templateDraft")
                        : t("overview.shared.templateEmpty")}
                  </span>
                </div>
                <h3 className="font-display text-lg font-semibold text-foreground">
                  {t("overview.shared.templateTitle")}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t("overview.shared.templateDescription")}
                </p>
              </div>
              <div className="mt-5 border-t border-border/60 pt-3.5">
                <Button asChild variant="outline" size="sm" className="rounded-xl gap-1">
                  <Link href={`/weddings/${encodeURIComponent(weddingId)}/invitations`}>
                    {t("overview.shared.openTemplates")}
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </section>

            <section className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5 shadow-2xs">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                    <BadgeDollarSign className="size-4" aria-hidden="true" />
                    {t("overview.shared.planEyebrow")}
                  </span>
                  {planQuery.data && (
                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                      {planQuery.data.legacy ? tPlans("manager.legacy") : planQuery.data.planName}
                    </span>
                  )}
                </div>
                <h3 className="font-display text-lg font-semibold text-foreground">
                  {t("overview.shared.planTitle")}
                </h3>
                {planQuery.data ? (
                  <div className="space-y-2.5 pt-0.5">
                    <PlanQuotaBar
                      label={t("overview.shared.planGuests")}
                      used={planQuery.data.usage.guestPlaces}
                      limit={planQuery.data.limits.guestPlaces}
                      unlimitedLabel={t("overview.shared.planUnlimited")}
                      language={language}
                    />
                    <PlanQuotaBar
                      label={t("overview.shared.planReceptions")}
                      used={receptionsList.length}
                      limit={planQuery.data.limits.receptions}
                      unlimitedLabel={t("overview.shared.planUnlimited")}
                      language={language}
                    />
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {t("overview.shared.planFallback")}
                  </p>
                )}
              </div>
              <div className="mt-5 border-t border-border/60 pt-3.5">
                <Button asChild variant="outline" size="sm" className="rounded-xl gap-1">
                  <Link href={`/weddings/${encodeURIComponent(weddingId)}/plan`}>
                    {t("overview.shared.managePlan")}
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </section>
          </div>
        </section>
      )}
    </section>
  );
}
