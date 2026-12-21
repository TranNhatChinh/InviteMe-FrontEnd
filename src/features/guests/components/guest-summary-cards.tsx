"use client";

import { CheckCircle2, Clock, HelpCircle, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { defaultLanguage, isLanguage } from "@/i18n/config";
import { formatNumber } from "@/i18n/format";
import type { WeddingGuestListPage } from "../api/planning.api";

type Summary = WeddingGuestListPage["summary"];

export function GuestSummaryCards({
  summary,
  receptionFilter,
  statusFilter,
  quotaUsed,
  quotaLimit,
  onToggleStatus,
}: {
  summary: Summary;
  receptionFilter: string;
  statusFilter: string;
  quotaUsed: number;
  quotaLimit: number | null;
  onToggleStatus: (status: string) => void;
}) {
  const { t, i18n } = useTranslation("guestPlanning");
  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : defaultLanguage;
  const fmt = (count: number) => formatNumber(count, language);
  const extra = Math.max(0, summary.totalSlots - summary.namedGuests);
  const cards = [
    {
      key: "ATTENDING",
      count: summary.attendingCount,
      label: t("guestStats.attending"),
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    },
    {
      key: "PENDING",
      count: summary.pendingCount,
      label: t("guestStats.pending"),
      icon: Clock,
      tone: "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
    },
    {
      key: "MAYBE",
      count: summary.maybeCount,
      label: t("guestStats.maybe"),
      icon: HelpCircle,
      tone: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
    },
    {
      key: "DECLINED",
      count: summary.declinedCount,
      label: t("guestStats.declined"),
      icon: XCircle,
      tone: "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
    },
  ];
  const capacityLabel = receptionFilter ? t("guestStats.capacity") : t("guestStats.plan");
  return (
    <section
      aria-label={t("guestStats.title")}
      className="rounded-2xl border border-border bg-card px-4 py-3 [font-family:system-ui,sans-serif] sm:px-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <h2 className="font-semibold text-foreground">
          {t("guestStats.total", { count: summary.namedGuests })}
          <span className="font-normal text-muted-foreground">
            {" "}
            · {t("guestStats.groups", { count: summary.totalGuests })}
          </span>
        </h2>
        {receptionFilter && extra > 0 && (
          <span className="text-xs text-muted-foreground">
            {t("guestStats.extra", { count: extra })}
          </span>
        )}
      </div>
      <div className="my-2 grid grid-cols-2 gap-1 lg:grid-cols-4">
        {cards.map(({ key, count, label, icon: Icon, tone }) => {
          const active = statusFilter === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => onToggleStatus(active ? "" : key)}
              className="flex min-w-0 items-center gap-2 rounded-xl px-1 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-primary/10 aria-pressed:ring-1 aria-pressed:ring-primary/50 sm:gap-3 sm:px-3"
            >
              <span
                className={
                  "hidden size-9 shrink-0 items-center justify-center rounded-full sm:flex " + tone
                }
              >
                <Icon aria-hidden="true" className="size-[18px]" />
              </span>
              <span>
                <span className="block text-xs font-medium text-muted-foreground sm:text-[13px]">
                  {label}
                </span>
                <span className="text-xl font-semibold tabular-nums text-foreground sm:text-2xl">
                  {fmt(count)}
                </span>{" "}
                <span className="text-xs text-muted-foreground">
                  {t("guestStats.person", { count })}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border/70 pt-3 text-xs text-muted-foreground sm:text-[13px]">
        <span>{capacityLabel}</span>
        <span className="font-medium tabular-nums text-foreground">
          {quotaLimit === null
            ? t(receptionFilter ? "guestStats.unset" : "guestStats.unlimited")
            : t("guestStats.used", { used: fmt(quotaUsed), limit: fmt(quotaLimit) })}
        </span>
        {quotaLimit !== null && quotaLimit > 0 && (
          <>
            <div
              aria-hidden="true"
              className="order-last h-1.5 w-full overflow-hidden rounded-full bg-primary/15 sm:order-none sm:w-auto sm:flex-1"
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.min(100, (quotaUsed / quotaLimit) * 100)}%` }}
              />
            </div>
            <span className="ml-auto">
              {t(quotaUsed > quotaLimit ? "guestStats.over" : "guestStats.left", {
                count: Math.abs(quotaLimit - quotaUsed),
              })}
            </span>
          </>
        )}
      </div>
    </section>
  );
}
