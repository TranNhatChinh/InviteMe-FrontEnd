"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Armchair,
  ArrowRight,
  Clock,
  Download,
  LoaderCircle,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/ui/button";
import { exportCheckInsExcel, getCheckInSummary } from "../api/check-in-summary.api";
import { useLocale } from "@/i18n/language-context";
import { formatNumber } from "@/i18n/format";

const sideVisualStyles: Record<string, { badge: string; bar: string; track: string }> = {
  BRIDE: {
    badge: "bg-[#fae3e8] text-[#852848]",
    bar: "bg-[#c85a7c]",
    track: "bg-[#fae3e8]/70",
  },
  GROOM: {
    badge: "bg-[#e4edf8] text-[#194975]",
    bar: "bg-[#3b77b5]",
    track: "bg-[#e4edf8]/80",
  },
};

const defaultSideStyle = {
  badge: "bg-muted text-foreground",
  bar: "bg-primary",
  track: "bg-primary/15",
};

function computePercent(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((value / total) * 100);
}

export function CheckInOverview({
  weddingId,
  receptionId,
  showHeader = true,
  seatingHref,
}: {
  weddingId: string;
  receptionId?: string;
  showHeader?: boolean;
  seatingHref?: string;
}) {
  const { t } = useTranslation("guests");
  const { language } = useLocale();
  const { api, realtime } = useRuntime();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const summary = useQuery({
    queryKey: ["check-in-summary", weddingId],
    queryFn: ({ signal }) => getCheckInSummary(api, weddingId, signal),
  });
  const { refetch } = summary;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refetch(), 350);
    };
    const offChange = realtime.onPlanningChange((change) => {
      if (
        [
          "GuestCheckedIn",
          "GuestCheckInVoided",
          "PlanningWalkInAdded",
          "ReceptionArrivalChanged",
        ].includes(change.type)
      )
        refresh();
    });
    const offResync = realtime.onResync(refresh);
    return () => {
      clearTimeout(timer);
      offChange();
      offResync();
    };
  }, [realtime, refetch]);

  if (summary.isPending) return <LoadingState label={t("checkIn.loading")} />;
  if (summary.isError)
    return <ErrorState error={summary.error} retry={() => void summary.refetch()} />;

  const data = summary.data;
  const progressArrived = data.checkedInExpected ?? data.checkedIn;
  const arrivalPct = computePercent(progressArrived, data.expectedPlaces);
  const progressBarWidth = Math.min(100, Math.max(0, arrivalPct));
  const remainingPlaces = Math.max(0, data.expectedPlaces - progressArrived);
  const overExpectedPlaces = Math.max(0, progressArrived - data.expectedPlaces);
  const lastUpdatedLabel = summary.dataUpdatedAt
    ? new Intl.DateTimeFormat(language === "vi" ? "vi-VN" : "en-US", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(new Date(summary.dataUpdatedAt))
    : null;

  const progressSummaryText =
    data.expectedPlaces === 0
      ? t("checkIn.noExpectedSummary")
      : overExpectedPlaces > 0
        ? t("checkIn.overExpectedSummary", {
            count: formatNumber(overExpectedPlaces, language),
          })
        : remainingPlaces === 0
          ? t("checkIn.allArrivedSummary")
          : t("checkIn.remainingSummary", {
              count: formatNumber(remainingPlaces, language),
            });

  const breakdownItems = [
    {
      key: "walkIns",
      label: t("checkIn.walkIns"),
      value: data.checkedInWalkIns,
      dotCls: "bg-violet-500",
      valueCls: "text-foreground",
    },
    {
      key: "confirmedRsvp",
      label: t("checkIn.confirmedRsvp"),
      value: data.checkedInConfirmed,
      dotCls: "bg-emerald-500",
      valueCls: "text-emerald-700",
    },
    {
      key: "arrivedWithoutRsvp",
      label: t("checkIn.arrivedWithoutRsvp"),
      value: data.checkedInWithoutRsvp,
      dotCls: "bg-sky-500",
      valueCls: "text-foreground",
    },
    {
      key: "invitedCompanions",
      label: t("checkIn.invitedCompanions"),
      value: data.checkedInInvitedCompanions,
      dotCls: "bg-primary",
      valueCls: "text-foreground",
    },
    {
      key: "counterVerified",
      label: t("checkIn.counterVerified"),
      value: data.checkedInCounterVerified,
      dotCls: "bg-slate-400",
      valueCls: "text-foreground",
    },
    {
      key: "rsvpExceptions",
      label: t("checkIn.rsvpExceptions"),
      value: data.checkedInExceptions,
      dotCls: data.checkedInExceptions > 0 ? "bg-amber-500" : "bg-muted-foreground/40",
      valueCls: data.checkedInExceptions > 0 ? "text-amber-800" : "text-muted-foreground",
    },
  ];

  async function handleExportExcel() {
    setExporting(true);
    setExportError("");
    try {
      const blob = await exportCheckInsExcel(api, weddingId, receptionId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "DanhSachCheckIn.xlsx";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(t("checkIn.exportError"));
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="space-y-5" aria-label={t("checkIn.title")}>
      {showHeader && (
        <PageHeader title={t("checkIn.title")} description={t("checkIn.description")} />
      )}

      {exportError && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {exportError}
        </p>
      )}

      {/* Hero attendance progress & live toolbar */}
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-800">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              {t("checkIn.liveBadge")}
            </span>
            {lastUpdatedLabel && <span>{t("checkIn.updatedAt", { time: lastUpdatedLabel })}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={exporting}
              onClick={() => void handleExportExcel()}
            >
              {exporting ? <LoaderCircle className="animate-spin" /> : <Download />}
              {exporting ? t("checkIn.exportingExcel") : t("checkIn.exportExcel")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={summary.isFetching}
              onClick={() => void refetch()}
            >
              <RefreshCw className={summary.isFetching ? "animate-spin" : ""} />
              {t("checkIn.refresh")}
            </Button>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {t("checkIn.arrivalProgress")}
              </p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-3xl font-bold tracking-tight text-foreground tabular-nums sm:text-4xl">
                  {formatNumber(progressArrived, language)}
                </span>
                <span className="text-base font-medium text-muted-foreground tabular-nums sm:text-lg">
                  / {formatNumber(data.expectedPlaces, language)}{" "}
                  {t("checkIn.expectedPlaces").toLowerCase()}
                </span>
              </div>
            </div>
            <div className="text-right">
              <span className="inline-flex items-baseline rounded-full bg-primary/10 px-3 py-1 text-base font-semibold text-primary-hover tabular-nums">
                {t("checkIn.attendanceRate", { percent: formatNumber(arrivalPct, language) })}
              </span>
            </div>
          </div>

          <div
            role="progressbar"
            aria-label={t("checkIn.arrivalProgress")}
            aria-valuemin={0}
            aria-valuemax={Math.max(100, arrivalPct)}
            aria-valuenow={arrivalPct}
            className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progressBarWidth}%` }}
            />
          </div>

          <p className="text-sm text-muted-foreground">{progressSummaryText}</p>
        </div>
      </div>

      {/* Urgent operational callout when arrived guests still need a table */}
      {data.checkedInUnassigned > 0 && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-amber-950 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">
                {t("checkIn.unassignedAlertTitle", {
                  count: formatNumber(data.checkedInUnassigned, language),
                })}
              </p>
              <p className="mt-0.5 text-xs text-amber-900/90">
                {t("checkIn.unassignedAlertDescription")}
              </p>
            </div>
          </div>
          {seatingHref && (
            <Button
              asChild
              size="sm"
              variant="outline"
              className="shrink-0 border-amber-300 bg-white text-amber-950 hover:bg-amber-100"
            >
              <Link href={seatingHref}>
                {t("checkIn.openSeating")}
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          )}
        </div>
      )}

      {/* 4 Core KPI cards */}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-xs font-medium text-muted-foreground">{t("checkIn.checkedIn")}</dt>
            <UserCheck className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
          </div>
          <dd className="mt-2 text-3xl font-bold text-emerald-700 tabular-nums">
            {formatNumber(data.checkedIn, language)}
          </dd>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("checkIn.checkedInSub", {
              count: formatNumber(data.checkedInConfirmed, language),
            })}
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-xs font-medium text-muted-foreground">
              {t("checkIn.remainingLabel")}
            </dt>
            <Clock className="size-4 shrink-0 text-sky-600" aria-hidden="true" />
          </div>
          <dd className="mt-2 text-3xl font-bold text-sky-700 tabular-nums">
            {formatNumber(remainingPlaces, language)}
          </dd>
          <p className="mt-1 text-xs text-muted-foreground">
            {overExpectedPlaces > 0
              ? t("checkIn.overExpectedSub", {
                  count: formatNumber(overExpectedPlaces, language),
                })
              : t("checkIn.remainingSub", {
                  expected: formatNumber(data.expectedPlaces, language),
                })}
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-xs font-medium text-muted-foreground">{t("checkIn.walkIns")}</dt>
            <UserPlus className="size-4 shrink-0 text-primary" aria-hidden="true" />
          </div>
          <dd className="mt-2 text-3xl font-bold text-foreground tabular-nums">
            {formatNumber(data.checkedInWalkIns, language)}
          </dd>
          <p className="mt-1 text-xs text-muted-foreground">
            {data.checkedInInvitedCompanions > 0
              ? t("checkIn.walkInsWithCompanionsSub", {
                  count: formatNumber(data.checkedInInvitedCompanions, language),
                })
              : t("checkIn.walkInsSub")}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-xs ${
            data.checkedInUnassigned > 0
              ? "border-amber-200 bg-amber-50/40"
              : "border-border bg-card"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <dt className="text-xs font-medium text-muted-foreground">{t("checkIn.unassigned")}</dt>
            <Armchair
              className={`size-4 shrink-0 ${
                data.checkedInUnassigned > 0 ? "text-amber-600" : "text-emerald-600"
              }`}
              aria-hidden="true"
            />
          </div>
          <dd
            className={`mt-2 text-3xl font-bold tabular-nums ${
              data.checkedInUnassigned > 0 ? "text-amber-800" : "text-foreground"
            }`}
          >
            {formatNumber(data.checkedInUnassigned, language)}
          </dd>
          <p className="mt-1 text-xs text-muted-foreground">
            {data.checkedInUnassigned > 0
              ? t("checkIn.unassignedNeedsAction")
              : t("checkIn.unassignedAllClear")}
          </p>
        </div>
      </dl>

      {/* Two-column detailed view: By side + Arrival breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="rounded-2xl border bg-card p-5 shadow-xs lg:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b pb-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">{t("checkIn.bySide")}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("checkIn.bySideHint")}</p>
            </div>
            <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </div>

          {!data.bySide.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("checkIn.empty")}</p>
          ) : (
            <ul className="mt-4 space-y-4">
              {data.bySide.map((item) => {
                const sidePct = computePercent(item.checkedIn, item.expectedPlaces);
                const sideRemaining = Math.max(0, item.expectedPlaces - item.checkedIn);
                const sideOver = Math.max(0, item.checkedIn - item.expectedPlaces);
                const style = sideVisualStyles[item.side] ?? defaultSideStyle;
                const sideStatus =
                  sideOver > 0
                    ? t("checkIn.sideOver", { count: formatNumber(sideOver, language) })
                    : sideRemaining === 0 && item.expectedPlaces > 0
                      ? t("checkIn.sideComplete")
                      : t("checkIn.sideRemaining", {
                          count: formatNumber(sideRemaining, language),
                        });

                return (
                  <li key={item.side} className="space-y-2 rounded-xl bg-muted/25 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${style.badge}`}
                      >
                        {t(`planning.sideValues.${item.side}`, { defaultValue: item.side })}
                      </span>
                      <div className="flex items-baseline gap-2 text-sm">
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatNumber(item.checkedIn, language)}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          / {formatNumber(item.expectedPlaces, language)}
                        </span>
                        <span className="min-w-[3ch] text-right text-xs font-semibold text-muted-foreground tabular-nums">
                          ({formatNumber(sidePct, language)}%)
                        </span>
                      </div>
                    </div>
                    <div
                      className={`h-2 w-full overflow-hidden rounded-full ${style.track}`}
                      aria-hidden="true"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${style.bar}`}
                        style={{ width: `${Math.min(100, Math.max(0, sidePct))}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">{sideStatus}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border bg-card p-5 shadow-xs lg:col-span-5">
          <div className="border-b pb-3">
            <h2 className="text-base font-semibold text-foreground">{t("checkIn.details")}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{t("checkIn.metricsHint")}</p>
          </div>
          <dl className="mt-3 divide-y">
            {breakdownItems.map((item) => {
              const share = computePercent(item.value, data.checkedIn);
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                >
                  <dt className="flex min-w-0 items-center gap-2.5 text-sm text-foreground">
                    <span
                      className={`size-2 shrink-0 rounded-full ${item.dotCls}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </dt>
                  <dd className="flex shrink-0 items-baseline gap-2">
                    <span className={`text-base font-semibold tabular-nums ${item.valueCls}`}>
                      {formatNumber(item.value, language)}
                    </span>
                    {data.checkedIn > 0 && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        ({formatNumber(share, language)}%)
                      </span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      </div>
    </section>
  );
}
