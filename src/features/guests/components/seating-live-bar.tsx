"use client";

import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, Radio, Sparkles, UserCheck, X } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { formatNumber } from "@/i18n/format";
import { useLanguage } from "@/i18n/language-context";
import type { LiveArrivalItem, SeatingLiveSummary } from "../utils/seating-live-progress";

export function SeatingLiveBar({
  liveMode,
  onToggleLiveMode,
  summary,
  recentArrivals,
  onDismissTicker,
  onJumpArrivedUnseated,
  operationalAlertCount = 0,
  onOpenOperationalAlerts,
  inline = false,
}: {
  liveMode: boolean;
  onToggleLiveMode: () => void;
  summary: SeatingLiveSummary;
  recentArrivals: readonly LiveArrivalItem[];
  onDismissTicker: () => void;
  onJumpArrivedUnseated: () => void;
  operationalAlertCount?: number;
  onOpenOperationalAlerts?: () => void;
  inline?: boolean;
}) {
  const { t } = useTranslation("guestPlanning", { keyPrefix: "seating.live" });
  const { language } = useLanguage();
  const latest = recentArrivals[0];

  const controls = (
    <>
      <button
        type="button"
        aria-pressed={liveMode}
        onClick={onToggleLiveMode}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary",
          liveMode
            ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
            : "border-border bg-muted/40 text-muted-foreground hover:bg-muted",
        )}
      >
        <Radio
          className={cn("size-3.5", liveMode ? "text-emerald-600 animate-pulse" : "text-muted-foreground")}
          aria-hidden="true"
        />
        <span>{liveMode ? t("toggleOn") : t("toggleOff")}</span>
      </button>

      {liveMode && (
        <>
          <span className="inline-flex h-8 items-center gap-1 rounded-full bg-muted/60 px-2.5 text-xs font-medium text-foreground tabular-nums">
            <UserCheck className="size-3.5 text-sky-700" aria-hidden="true" />
            {t("arrivedSummary", {
              arrived: formatNumber(summary.totalArrived, language),
              assigned: formatNumber(summary.totalAssigned, language),
            })}
          </span>

          <span
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium tabular-nums",
              summary.readyTables > 0
                ? "bg-emerald-100/80 text-emerald-900"
                : "bg-muted/60 text-muted-foreground",
            )}
          >
            <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden="true" />
            {t("readyTables", {
              ready: formatNumber(summary.readyTables, language),
              total: formatNumber(summary.activeTables, language),
            })}
          </span>

          {summary.arrivedUnseated > 0 && (
            <button
              type="button"
              onClick={onJumpArrivedUnseated}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-primary"
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-rose-500 animate-pulse" />
              {t("unseatedAlert", { count: formatNumber(summary.arrivedUnseated, language) })}
            </button>
          )}

          {operationalAlertCount > 0 && onOpenOperationalAlerts && (
            <button
              type="button"
              onClick={onOpenOperationalAlerts}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-primary"
            >
              <AlertTriangle className="size-3.5 text-amber-600" aria-hidden="true" />
              {t("operationalAlertsButton", {
                count: formatNumber(operationalAlertCount, language),
              })}
            </button>
          )}

          {!inline && (
            <div
              aria-label={t("toggleOn")}
              className="hidden items-center gap-3 pl-1 text-[11px] text-muted-foreground xl:flex"
            >
              <span className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="size-2.5 rounded-full bg-emerald-500" />
                {t("legendReady")}
              </span>
              <span className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="size-2.5 rounded-full bg-amber-400" />
                {t("legendFilling")}
              </span>
              <span className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="size-2.5 rounded-full bg-stone-300" />
                {t("legendEmpty")}
              </span>
            </div>
          )}
        </>
      )}
    </>
  );

  if (inline) {
    return <div className="flex flex-wrap items-center gap-1.5">{controls}</div>;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-card px-3 py-2 text-xs">
      {controls}

      {latest && (
        <div
          role="status"
          aria-live="polite"
          className="ml-auto flex max-w-full items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 px-2.5 py-1 text-emerald-900"
        >
          <Sparkles className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
          <span className="truncate">
            <span className="font-semibold">{t("justArrived")}</span> {latest.guestName} ·{" "}
            <span className={latest.tableName ? "font-medium" : "font-semibold text-rose-700"}>
              {latest.tableName ?? t("noTableYet")}
            </span>
            {recentArrivals.length > 1 && (
              <span className="ml-1 text-emerald-700">
                (+{formatNumber(recentArrivals.length - 1, language)})
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={onDismissTicker}
            aria-label={t("dismissTicker")}
            className="shrink-0 rounded-full p-0.5 text-emerald-700 hover:bg-emerald-200/70"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export function SeatingArrivalTicker({
  recentArrivals,
  onDismiss,
}: {
  recentArrivals: readonly LiveArrivalItem[];
  onDismiss: () => void;
}) {
  const { t } = useTranslation("guestPlanning", { keyPrefix: "seating.live" });
  const { language } = useLanguage();
  const latest = recentArrivals[0];
  if (!latest) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto flex max-w-[calc(100%-2rem)] items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50/95 px-3 py-1.5 text-xs text-emerald-950 shadow-md backdrop-blur-xs"
    >
      <Sparkles className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
      <span className="truncate">
        <span className="font-semibold">{t("justArrived")}</span> {latest.guestName} ·{" "}
        <span className={latest.tableName ? "font-medium" : "font-semibold text-rose-700"}>
          {latest.tableName ?? t("noTableYet")}
        </span>
        {recentArrivals.length > 1 && (
          <span className="ml-1 text-emerald-700">
            (+{formatNumber(recentArrivals.length - 1, language)})
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t("dismissTicker")}
        className="shrink-0 rounded-full p-0.5 text-emerald-700 hover:bg-emerald-200/70"
      >
        <X className="size-3" aria-hidden="true" />
      </button>
    </div>
  );
}
