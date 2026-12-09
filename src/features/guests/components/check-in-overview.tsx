"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { PageHeader } from "@/shared/components/page-header";
import { exportCheckInsExcel, getCheckInSummary } from "../api/check-in-summary.api";
import { useLocale } from "@/i18n/language-context";
import { formatNumber } from "@/i18n/format";

export function CheckInOverview({
  weddingId,
  receptionId,
  showHeader = true,
}: {
  weddingId: string;
  receptionId?: string;
  showHeader?: boolean;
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
      if (["GuestCheckedIn", "GuestCheckInVoided", "PlanningWalkInAdded"].includes(change.type))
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
  const stats = [
    { label: t("checkIn.checkedIn"), value: data.checkedIn },
    { label: t("checkIn.expectedPlaces"), value: data.expectedPlaces },
    { label: t("checkIn.confirmedRsvp"), value: data.checkedInConfirmed },
    { label: t("checkIn.arrivedWithoutRsvp"), value: data.checkedInWithoutRsvp },
    { label: t("checkIn.rsvpExceptions"), value: data.checkedInExceptions },
    { label: t("checkIn.walkIns"), value: data.checkedInWalkIns },
    { label: t("checkIn.counterVerified"), value: data.checkedInCounterVerified },
    { label: t("checkIn.invitedCompanions"), value: data.checkedInInvitedCompanions },
    { label: t("checkIn.unassigned"), value: data.checkedInUnassigned },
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
      setExportError(
        language === "vi"
          ? "Không thể xuất file Excel check-in. Vui lòng thử lại."
          : "Unable to export check-in Excel file. Please try again.",
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="space-y-6">
      {showHeader && (
        <PageHeader title={t("checkIn.title")} description={t("checkIn.description")} />
      )}
      {exportError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {exportError}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <p>{t("checkIn.metricsHint")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="min-h-10 rounded-lg border px-4"
            disabled={exporting}
            onClick={() => void handleExportExcel()}
          >
            {exporting ? (language === "vi" ? "Đang xuất..." : "Exporting...") : "Xuất Excel"}
          </button>
          <button
            type="button"
            className="min-h-10 rounded-lg border px-4"
            disabled={summary.isFetching}
            onClick={() => void refetch()}
          >
            {t("checkIn.refresh")}
          </button>
        </div>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats
          .filter((_, index) => [0, 1, 5, 8].includes(index))
          .map((item) => (
            <div key={item.label} className="rounded-xl border bg-card p-4">
              <dt className="text-sm text-muted-foreground">{item.label}</dt>
              <dd className="mt-2 text-3xl font-semibold tabular-nums">
                {formatNumber(item.value, language)}
              </dd>
            </div>
          ))}
      </dl>
      <details className="rounded-xl border bg-card p-4">
        <summary className="cursor-pointer font-medium">{t("checkIn.details")}</summary>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stats
            .filter((_, index) => [2, 3, 4, 6, 7].includes(index))
            .map((item) => (
              <div key={item.label}>
                <dt className="text-sm text-muted-foreground">{item.label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">
                  {formatNumber(item.value, language)}
                </dd>
              </div>
            ))}
        </dl>
      </details>
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">{t("checkIn.bySide")}</h2>
        {!data.bySide.length ? (
          <p className="text-sm text-muted-foreground">{t("checkIn.empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[360px] text-left text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="px-3 py-2 font-medium">{t("checkIn.side")}</th>
                  <th className="px-3 py-2 font-medium">{t("checkIn.arrived")}</th>
                  <th className="px-3 py-2 font-medium">{t("checkIn.expected")}</th>
                </tr>
              </thead>
              <tbody>
                {data.bySide.map((item) => (
                  <tr key={item.side} className="border-b last:border-0">
                    <th scope="row" className="px-3 py-3 font-medium">
                      {t(`planning.sideValues.${item.side}`, { defaultValue: item.side })}
                    </th>
                    <td className="px-3 py-3 tabular-nums">
                      {formatNumber(item.checkedIn, language)}
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      {formatNumber(item.expectedPlaces, language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
