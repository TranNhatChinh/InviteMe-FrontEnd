"use client";

import Link from "next/link";
import { CalendarDays, MapPin, Check, ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { Button } from "@/shared/ui/button";
import type { useDashboardReception } from "../hooks/use-dashboard-reception";
import type { Reception } from "../api/reception.api";

type Props = {
  reception: ReturnType<typeof useDashboardReception>;
  weddingId: string;
  canEdit: boolean;
};

function ReceptionDate({ row }: { row: Reception }) {
  const { t } = useTranslation("weddings");
  const { language } = useLocale();
  const valid = row.startsAt && Number.isFinite(Date.parse(row.startsAt));
  return (
    <span>
      {valid && row.startsAt
        ? formatDate(row.startsAt, language, {
            dateStyle: "long",
            timeStyle: "short",
            timeZone: row.timezone,
          })
        : t("overviewSchedule.missingStart")}
    </span>
  );
}

export function OverviewReceptionHeader({ reception, weddingId, canEdit }: Props) {
  const { t } = useTranslation("weddings");
  if (reception.isPending)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t("overviewSchedule.loading")}
      </p>
    );
  if (reception.isError)
    return (
      <div role="alert" className="space-y-2 text-sm">
        <p>{t("overviewSchedule.error")}</p>
        <Button variant="outline" onClick={reception.refetch}>
          {t("overviewSchedule.retry")}
        </Button>
      </div>
    );
  const row = reception.selected;
  if (!row)
    return (
      <div className="space-y-2 text-sm">
        <p>{t("overviewSchedule.empty")}</p>
        {canEdit && (
          <Link
            className="inline-flex min-h-10 items-center text-primary underline"
            href={`/weddings/${weddingId}/receptions`}
          >
            {t("overviewSchedule.setup")}
          </Link>
        )}
      </div>
    );
  return (
    <div className="space-y-3 rounded-2xl border border-border/80 bg-muted/25 p-4">
      {reception.active.length > 1 ? (
        <label className="grid max-w-sm gap-1.5 text-xs font-medium text-muted-foreground">
          {t("overviewSchedule.following")}
          <select
            className="min-h-10 min-w-0 rounded-xl border border-border/80 bg-card px-3 text-sm font-medium text-foreground shadow-2xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={row.id}
            onChange={(event) => reception.choose(event.target.value)}
          >
            {reception.active.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
            {row.name}
          </span>
        </div>
      )}
      <div className="space-y-2 text-sm text-foreground">
        <p className="flex items-start gap-2">
          <CalendarDays size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
          <ReceptionDate row={row} />
        </p>
        <p className="flex items-start gap-2">
          <MapPin size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="break-words">{row.venueName || t("overviewSchedule.missingVenue")}</span>
        </p>
        {row.venueAddress && (
          <p className="pl-6 text-xs leading-5 text-muted-foreground">{row.venueAddress}</p>
        )}
      </div>
    </div>
  );
}

export function OverviewReceptionSchedule({ reception, weddingId, canEdit }: Props) {
  const { t } = useTranslation("weddings");
  const { language } = useLocale();
  const manageHref = `/weddings/${weddingId}/receptions`;
  return (
    <section className="space-y-4" aria-labelledby="overview-reception-heading">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h2 id="overview-reception-heading" className="font-display text-2xl">
            {t("overviewSchedule.title")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("overviewSchedule.description")}</p>
        </div>
        {canEdit && (
          <Button asChild variant="outline">
            <Link href={manageHref}>{t("overviewSchedule.manage")}</Link>
          </Button>
        )}
      </div>
      {reception.isPending ? (
        <p role="status" className="rounded-xl border bg-card p-5 text-sm">
          {t("overviewSchedule.loading")}
        </p>
      ) : reception.isError ? (
        <div role="alert" className="rounded-xl border bg-card p-5 text-sm">
          <p>{t("overviewSchedule.error")}</p>
          <Button variant="outline" className="mt-3" onClick={reception.refetch}>
            {t("overviewSchedule.retry")}
          </Button>
        </div>
      ) : reception.active.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-5 text-sm">
          <p>{t("overviewSchedule.empty")}</p>
          {canEdit && (
            <Link
              className="mt-2 inline-flex min-h-10 items-center text-primary underline"
              href={manageHref}
            >
              {t("overviewSchedule.setup")}
            </Link>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {reception.active.map((row) => (
            <article
              key={row.id}
              className={`min-w-0 rounded-2xl border bg-card p-5 ${reception.selected?.id === row.id ? "border-primary/50" : ""}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-xl">{row.name}</h3>
                {reception.selected?.id === row.id && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-xs text-primary">
                    <Check size={12} />
                    {t("overviewSchedule.selected")}
                  </span>
                )}
              </div>
              <div className="mt-4 space-y-3 text-sm">
                <p className="flex items-start gap-2">
                  <CalendarDays size={16} className="mt-0.5 shrink-0 text-primary" />
                  <ReceptionDate row={row} />
                </p>
                {row.endsAt && Number.isFinite(Date.parse(row.endsAt)) && (
                  <p className="pl-6 text-xs text-muted-foreground">
                    {t("overviewSchedule.endsAt", {
                      time: formatDate(row.endsAt, language, {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: row.timezone,
                      }),
                    })}
                  </p>
                )}
                <p className="flex items-start gap-2">
                  <MapPin size={16} className="mt-0.5 shrink-0 text-primary" />
                  <span className="break-words">
                    {row.venueName || t("overviewSchedule.missingVenue")}
                  </span>
                </p>
                <p className="pl-6 break-words text-xs leading-5 text-muted-foreground">
                  {row.venueAddress || t("overviewSchedule.missingAddress")}
                </p>
              </div>
              <div className="mt-5 flex flex-wrap gap-2 border-t pt-3">
                <Button
                  variant="outline"
                  className="min-h-10"
                  onClick={() => reception.choose(row.id)}
                  disabled={reception.selected?.id === row.id}
                >
                  {t("overviewSchedule.follow")}
                </Button>
                <Button asChild variant="ghost">
                  <Link href={`/weddings/${weddingId}/receptions/${row.id}`}>
                    {t("overviewSchedule.open")}
                    <ArrowUpRight size={14} />
                  </Link>
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
