"use client";

import { CheckCircle2, Clock, HelpCircle, Ticket, XCircle } from "lucide-react";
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
  const attendingPct =
    summary.totalSlots > 0 ? Math.round((summary.totalConfirmed / summary.totalSlots) * 100) : 0;
  const quotaPct =
    quotaLimit !== null && quotaLimit > 0 ? Math.min(100, (quotaUsed / quotaLimit) * 100) : 0;

  const cards = [
    {
      key: "ATTENDING",
      title: "Xác nhận tham dự",
      value: `${summary.totalConfirmed} / ${summary.totalSlots}`,
      subtitle: `${attendingPct}% suất đã xác nhận đi`,
      icon: CheckCircle2,
      valueCls: "text-emerald-700",
      iconCls: "text-emerald-600",
      activeCls: "border-emerald-500 ring-1 ring-emerald-500 bg-emerald-50/30",
      progressPct: attendingPct,
    },
    {
      key: "INCOMPLETE_RSVP",
      title: "Chưa hoàn tất RSVP",
      value: `${summary.incompleteRsvpParties} nhóm`,
      subtitle: `${summary.incompleteRsvpSlots} suất thuộc các tiệc chưa phản hồi`,
      icon: Clock,
      valueCls: "text-sky-600",
      iconCls: "text-sky-600",
      activeCls: "border-sky-500 ring-1 ring-sky-500 bg-sky-50/30",
      progressPct: null as number | null,
    },
    {
      key: "MAYBE",
      title: "Phân vân",
      value: `${summary.maybeCount} người`,
      subtitle: "Chưa quyết định tham dự",
      icon: HelpCircle,
      valueCls: "text-amber-600",
      iconCls: "text-amber-600",
      activeCls: "border-amber-500 ring-1 ring-amber-500 bg-amber-50/30",
      progressPct: null as number | null,
    },
    {
      key: "DECLINED",
      title: "Không tham dự",
      value: `${summary.declinedCount} người`,
      subtitle: "Đã phản hồi không đi",
      icon: XCircle,
      valueCls: "text-rose-600",
      iconCls: "text-rose-600",
      activeCls: "border-rose-500 ring-1 ring-rose-500 bg-rose-50/30",
      progressPct: null as number | null,
    },
  ] as const;

  return (
    <section aria-label="Thống kê khách mời" className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {summary.totalGuests} nhóm khách · {summary.namedGuests} khách có tên · {summary.totalSlots}{" "}
        suất đã cấp
        {!receptionFilter && summary.totalConfirmed > 0 && (
          <>
            {" · "}
            <span className="font-medium text-foreground">
              {summary.totalConfirmed} lượt sẽ đi ({summary.uniqueAttendingGuests} cá nhân duy nhất)
            </span>
          </>
        )}
      </p>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {cards.map((card) => {
          const active = statusFilter === card.key;
          const Icon = card.icon;
          return (
            <button
              key={card.key}
              type="button"
              aria-pressed={active}
              onClick={() => onToggleStatus(active ? "" : card.key)}
              className={`rounded-2xl border bg-card p-3.5 text-left transition hover:border-primary/40 ${
                active ? card.activeCls : "border-border"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">{card.title}</span>
                <Icon className={`size-4 shrink-0 ${card.iconCls}`} aria-hidden="true" />
              </div>
              <p className={`mt-1.5 text-2xl font-bold tabular-nums ${card.valueCls}`}>
                {card.value}
              </p>
              {card.progressPct !== null && (
                <div
                  className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-emerald-100"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, card.progressPct))}%` }}
                  />
                </div>
              )}
              <p className="mt-1.5 text-xs text-muted-foreground">{card.subtitle}</p>
            </button>
          );
        })}
        <div role="status" className="rounded-2xl border border-border bg-card p-3.5 sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {t("inviteQuota.title")}
            </span>
            <Ticket className="size-4 shrink-0 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-primary">
            {formatNumber(quotaUsed, language)} /{" "}
            {quotaLimit === null ? t("inviteQuota.unlimited") : formatNumber(quotaLimit, language)}
          </p>
          {quotaLimit !== null && (
            <div
              className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-primary/15"
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          )}
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t(receptionFilter ? "inviteQuota.reception" : "inviteQuota.wedding")}
          </p>
        </div>
      </div>
    </section>
  );
}
