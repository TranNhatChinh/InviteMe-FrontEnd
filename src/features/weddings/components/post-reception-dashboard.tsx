"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  AlertTriangle,
  Armchair,
  CalendarHeart,
  CheckCircle2,
  Download,
  Gift,
  Info,
  Lock,
  MapPin,
  QrCode,
  Users,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import type { ApiClient } from "@/core/api/api-client";
import {
  getPostReceptionSummary,
  receptionKeys,
  receptionDisplayName,
  receptionLabels,
  type PostReceptionSummary,
} from "@/shared/api/receptions";
import { ErrorState } from "@/shared/feedback/error-state";
import { groupKind, groupLabels } from "@/shared/lib/planning-groups";
import { Button } from "@/shared/ui/button";
import { receptionPath } from "./reception-selector";

type DashboardTab = "overview" | "rsvp" | "arrivals" | "groups" | "seating" | "gifts";
type GroupSortKey =
  | "group"
  | "invitedPlaces"
  | "confirmedPlaces"
  | "checkedInInvited"
  | "checkInRate"
  | "varianceVsConfirmed";

const tabs: Array<{ id: DashboardTab; label: string }> = [
  { id: "overview", label: "Tổng quan" },
  { id: "rsvp", label: "Xác nhận tham dự" },
  { id: "arrivals", label: "Đón khách" },
  { id: "groups", label: "Nhóm khách" },
  { id: "seating", label: "Bàn tiệc" },
  { id: "gifts", label: "Quà mừng" },
];

const vndFormatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

function formatPercent(rate: number | null | undefined): string {
  if (rate == null || Number.isNaN(rate)) return "—";
  return `${Math.round(rate * 100)}%`;
}

function formatDateTime(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "Chưa cập nhật";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  }).format(new Date(iso));
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function PostReceptionDashboard({
  weddingId,
  receptionId,
  exportCheckInsExcel,
  exportGiftsExcel,
}: {
  weddingId: string;
  receptionId: string;
  exportCheckInsExcel: (api: ApiClient, weddingId: string, receptionId: string) => Promise<Blob>;
  exportGiftsExcel: (api: ApiClient, weddingId: string) => Promise<Blob>;
}) {
  const { api } = useRuntime();
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [exporting, setExporting] = useState<"checkin" | "gifts" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const summary = useQuery({
    queryKey: receptionKeys.summary(weddingId, receptionId),
    queryFn: ({ signal }) => getPostReceptionSummary(api, weddingId, receptionId, signal),
  });

  async function handleExportCheckIn() {
    setExporting("checkin");
    setExportError(null);
    try {
      const blob = await exportCheckInsExcel(api, weddingId, receptionId);
      triggerDownload(blob, `tong-ket-check-in-${receptionId.slice(0, 8)}.xlsx`);
    } catch {
      setExportError("Không thể xuất báo cáo check-in lúc này. Vui lòng thử lại.");
    } finally {
      setExporting(null);
    }
  }

  async function handleExportGifts() {
    setExporting("gifts");
    setExportError(null);
    try {
      const blob = await exportGiftsExcel(api, weddingId);
      triggerDownload(blob, `tong-ket-qua-mung-${weddingId.slice(0, 8)}.xlsx`);
    } catch {
      setExportError("Không thể xuất báo cáo quà mừng lúc này. Vui lòng thử lại.");
    } finally {
      setExporting(null);
    }
  }

  if (summary.isPending) {
    return (
      <div className="space-y-4 py-8" aria-busy="true">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-muted" />
        <div className="grid gap-4 md:grid-cols-3">
          <div className="h-28 animate-pulse rounded-2xl bg-muted" />
          <div className="h-28 animate-pulse rounded-2xl bg-muted" />
          <div className="h-28 animate-pulse rounded-2xl bg-muted" />
        </div>
      </div>
    );
  }

  if (summary.isError) {
    return <ErrorState error={summary.error} retry={() => void summary.refetch()} />;
  }

  const data = summary.data;
  const label = receptionDisplayName(data.reception);
  const visibleTabs = data.giftSummary ? tabs : tabs.filter((tab) => tab.id !== "gifts");

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <Link
            href={receptionPath(weddingId)}
            className="inline-flex items-center gap-1.5 text-primary-hover hover:underline"
          >
            <ArrowLeft className="size-4" />
            Quản lý tiệc cưới
          </Link>
          <span>/</span>
          <Link href={receptionPath(weddingId, receptionId)} className="hover:underline">
            {label}
          </Link>
          <span>/</span>
          <span className="font-medium text-foreground">Tổng kết</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={exporting !== null}
            onClick={() => void handleExportCheckIn()}
          >
            <Download />
            {exporting === "checkin" ? "Đang xuất..." : "Xuất check-in (.xlsx)"}
          </Button>
          {data.giftSummary && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exporting !== null}
              onClick={() => void handleExportGifts()}
            >
              <Download />
              {exporting === "gifts" ? "Đang xuất..." : "Xuất quà mừng (.xlsx)"}
            </Button>
          )}
        </div>
      </div>

      {exportError && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2 text-xs text-destructive"
        >
          {exportError}
        </p>
      )}

      {/* Header */}
      <header className="rounded-3xl border border-border/80 bg-card p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl font-semibold tracking-tight">
                Tổng kết: {label}
              </h1>
              {data.reception.status === "FINALIZED" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-slate-800">
                  <Lock className="size-3.5" />
                  Đã kết thúc
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                  Đang hoạt động
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CalendarHeart className="size-4 text-primary/80" />
                {formatDateTime(data.reception.startsAt, data.reception.timezone)}
                {data.reception.endsAt
                  ? ` — ${formatDateTime(data.reception.endsAt, data.reception.timezone)}`
                  : ""}
              </span>
              {data.reception.venueName && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4 text-primary/80" />
                  {[data.reception.venueName, data.reception.venueAddress]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
              {data.reception.finalizedAt && (
                <span>
                  Chốt tiệc lúc{" "}
                  {formatDateTime(data.reception.finalizedAt, data.reception.timezone)}
                  {data.reception.finalizedByName ? ` bởi ${data.reception.finalizedByName}` : ""}
                </span>
              )}
            </div>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href={receptionPath(weddingId, receptionId)}>Xem thông tin tiệc</Link>
          </Button>
        </div>

        {/* Navigation tabs */}
        <nav
          aria-label="Danh mục báo cáo tổng kết"
          className="mt-6 flex flex-wrap gap-2 border-t pt-4"
        >
          {visibleTabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                  selected
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {activeTab === "overview" && (
        <OverviewTab data={data} weddingId={weddingId} receptionId={receptionId} />
      )}
      {activeTab === "rsvp" && <RsvpTab data={data} />}
      {activeTab === "arrivals" && <ArrivalsTab data={data} />}
      {activeTab === "groups" && <GroupsTab data={data} />}
      {activeTab === "seating" && <SeatingTab data={data} />}
      {activeTab === "gifts" && data.giftSummary && (
        <GiftsTab gifts={data.giftSummary} weddingId={weddingId} />
      )}
    </section>
  );
}

function MetricTooltip({ text }: { text: string }) {
  return (
    <span
      title={text}
      className="inline-flex cursor-help items-center text-muted-foreground hover:text-foreground"
    >
      <Info className="size-3.5" />
      <span className="sr-only">{text}</span>
    </span>
  );
}

function RingGauge({
  value,
  sublabel,
  title,
  colorClass,
}: {
  value: number | null;
  sublabel: string;
  title: string;
  colorClass: string;
}) {
  const pct = value != null ? Math.max(0, Math.min(100, Math.round(value * 100))) : 0;
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border bg-card p-5 text-center">
      <div className="relative flex size-28 items-center justify-center">
        <svg viewBox="0 0 100 100" className="size-28 -rotate-90">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            className="text-muted/40"
          />
          {value != null && (
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className={colorClass}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold">{formatPercent(value)}</span>
          <span className="text-[11px] text-muted-foreground">{sublabel}</span>
        </div>
      </div>
      <p className="mt-3 text-sm font-medium">{title}</p>
    </div>
  );
}

function OverviewTab({
  data,
  weddingId,
  receptionId,
}: {
  data: PostReceptionSummary;
  weddingId: string;
  receptionId: string;
}) {
  const { overview, rsvpAnalysis, checkInAndArrival } = data;
  const maxBar = Math.max(
    1,
    overview.maxCapacity ?? 0,
    overview.invitedPlaces,
    overview.rsvpConfirmedPlaces,
    overview.actualEnteredTotal,
  );
  const confirmedRatioOfInvited =
    overview.invitedPlaces > 0 ? overview.rsvpConfirmedPlaces / overview.invitedPlaces : null;

  const varianceItems = [
    {
      label: "Đã xác nhận và check-in",
      value: rsvpAnalysis.confirmedAndCheckedIn,
      tone: "bg-emerald-500",
    },
    {
      label: "Đã xác nhận nhưng chưa check-in",
      value: rsvpAnalysis.confirmedWithoutCheckIn,
      tone: "bg-amber-400",
    },
    {
      label: "Phân vân nhưng đến",
      value: rsvpAnalysis.unplannedArrivalsFromMaybe,
      tone: "bg-sky-500",
    },
    {
      label: "Chưa phản hồi nhưng đến",
      value: rsvpAnalysis.unplannedArrivalsFromNotResponded,
      tone: "bg-indigo-500",
    },
    {
      label: "Từ chối nhưng đến",
      value: rsvpAnalysis.unplannedArrivalsFromDeclined,
      tone: "bg-rose-400",
    },
    { label: "Khách vãng lai", value: checkInAndArrival.walkIn, tone: "bg-teal-500" },
    {
      label: "Ngoại lệ đã xác minh vào tiệc",
      value: checkInAndArrival.exceptionEntryPeople,
      tone: "bg-purple-500",
    },
  ];

  const hasPendingOps =
    rsvpAnalysis.pendingChangeRequests > 0 || checkInAndArrival.waitingRecords > 0;

  return (
    <div className="space-y-6">
      {/* Top KPI cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Link
          href={`/weddings/${weddingId}/receptions/${receptionId}/guests`}
          className="group block rounded-2xl border bg-card p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/[0.02] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Users className="size-4 text-primary" />
              Suất khách đã mời
            </span>
            <MetricTooltip text="Tổng số người được mời, kể cả suất chưa có tên." />
          </div>
          <p className="mt-2 text-3xl font-bold">{overview.invitedPlaces}</p>
          <div className="mt-1 flex items-end justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {overview.invitedParties} nhóm khách · {overview.namedInvitedPlaces} có tên ·{" "}
              {overview.unnamedInvitedPlaces} chưa có tên
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100">
              Chi tiết <ArrowRight className="size-3.5" />
            </span>
          </div>
        </Link>

        <Link
          href={`/weddings/${weddingId}/receptions/${receptionId}/rsvp`}
          className="group block rounded-2xl border bg-card p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-500/40 hover:bg-emerald-500/[0.02] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="size-4 text-emerald-600" />
              Xác nhận tham dự (RSVP)
            </span>
            <MetricTooltip text="Số người đã trả lời sẽ đến." />
          </div>
          <p className="mt-2 text-3xl font-bold">{overview.rsvpConfirmedPlaces}</p>
          <div className="mt-1 flex items-end justify-between gap-2 text-xs text-muted-foreground">
            <span>Chiếm {formatPercent(confirmedRatioOfInvited)} số suất đã mời</span>
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-emerald-700 opacity-0 transition-opacity group-hover:opacity-100">
              Chi tiết <ArrowRight className="size-3.5" />
            </span>
          </div>
        </Link>

        <Link
          href={`/weddings/${weddingId}/receptions/${receptionId}/check-in`}
          className="group block rounded-2xl border bg-card p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-500/40 hover:bg-sky-500/[0.02] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <QrCode className="size-4 text-sky-600" />
              Khách đã vào
            </span>
            <MetricTooltip text="Tất cả người đã vào tiệc, gồm cả khách vãng lai. Mỗi người chỉ tính một lần." />
          </div>
          <p className="mt-2 text-3xl font-bold">{overview.actualEnteredTotal}</p>
          <div className="mt-1 flex items-end justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Gồm {data.checkInAndArrival.walkIn + (data.checkInAndArrival.arrivalOnlyPeople ?? 0)}{" "}
              khách vãng lai
              {overview.exceptionAdmittedPeople > 0 &&
                `, ${overview.exceptionAdmittedPeople} ngoại lệ`}{" "}
              · Chênh lệch so với xác nhận:{" "}
              <strong
                className={
                  overview.varianceVsConfirmed >= 0 ? "text-emerald-700" : "text-amber-700"
                }
              >
                {overview.varianceVsConfirmed >= 0
                  ? `+${overview.varianceVsConfirmed}`
                  : overview.varianceVsConfirmed}
              </strong>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-sky-700 opacity-0 transition-opacity group-hover:opacity-100">
              Chi tiết <ArrowRight className="size-3.5" />
            </span>
          </div>
        </Link>
      </div>

      {/* Charts + Variance + Gauges */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border bg-card p-5 lg:col-span-5">
          <h2 className="mb-4 text-base font-semibold">Kế hoạch và kết quả thực tế</h2>
          <div className="space-y-4">
            {[
              {
                label: "Sức chứa tối đa",
                val: overview.maxCapacity ?? 0,
                hint: overview.maxCapacity == null ? "Không giới hạn" : undefined,
                color: "bg-slate-400",
              },
              { label: "Suất khách đã mời", val: overview.invitedPlaces, color: "bg-rose-400" },
              { label: "Xác nhận tham dự", val: overview.rsvpConfirmedPlaces, color: "bg-sky-500" },
              {
                label: "Khách đã vào",
                val: overview.actualEnteredTotal,
                color: "bg-emerald-500",
              },
            ].map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{bar.label}</span>
                  <span className="font-semibold">{bar.hint ?? bar.val}</span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-muted/60">
                  <div
                    className={`h-full rounded-full ${bar.color}`}
                    style={{ width: `${Math.min(100, (bar.val / maxBar) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-5 lg:col-span-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold">Vì sao số khách đến khác xác nhận?</h2>
            <MetricTooltip text="So người đã trả lời sẽ đến với người thực tế đến." />
          </div>
          <dl className="divide-y divide-border/50 text-xs">
            {varianceItems.map((item) => (
              <div key={item.label} className="flex items-center justify-between py-2">
                <dt className="flex items-center gap-2 text-muted-foreground">
                  <span className={`size-2 rounded-full ${item.tone}`} />
                  {item.label}
                </dt>
                <dd className="font-semibold text-foreground">{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-3 lg:grid-cols-1">
          <RingGauge
            value={overview.capacityUtilizationRate}
            sublabel={
              overview.maxCapacity != null
                ? `${overview.actualEnteredTotal} / ${overview.maxCapacity}`
                : `${overview.actualEnteredTotal} khách`
            }
            title="Tỷ lệ khách đến so với sức chứa"
            colorClass="text-emerald-600"
          />
          <RingGauge
            value={overview.confirmedCheckInRate}
            sublabel={`${rsvpAnalysis.confirmedAndCheckedIn} / ${rsvpAnalysis.attendingPlaces}`}
            title="Tỷ lệ check-in sau xác nhận"
            colorClass="text-sky-600"
          />
        </div>
      </div>

      {hasPendingOps && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/70 px-5 py-3.5 text-xs text-amber-950">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="size-4 shrink-0 text-amber-700" />
            <span>
              Còn nghiệp vụ chưa xử lý trước khi chốt:{" "}
              {rsvpAnalysis.pendingChangeRequests > 0
                ? `${rsvpAnalysis.pendingChangeRequests} yêu cầu RSVP chờ duyệt`
                : ""}
              {rsvpAnalysis.pendingChangeRequests > 0 && checkInAndArrival.waitingRecords > 0
                ? " · "
                : ""}
              {checkInAndArrival.waitingRecords > 0
                ? `${checkInAndArrival.waitingRecords} lượt khách tại quầy đang chờ`
                : ""}
              .
            </span>
          </div>
          <div className="flex gap-3 font-medium">
            {rsvpAnalysis.pendingChangeRequests > 0 && (
              <Link
                href={`/weddings/${weddingId}/receptions/${receptionId}/rsvp`}
                className="text-primary-hover underline"
              >
                Xem RSVP
              </Link>
            )}
            {checkInAndArrival.waitingRecords > 0 && (
              <Link
                href={`/weddings/${weddingId}/receptions/${receptionId}/check-in`}
                className="text-primary-hover underline"
              >
                Xem Check-in
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function RsvpTab({ data }: { data: PostReceptionSummary }) {
  const { rsvpAnalysis } = data;
  const totalRsvpPlaces =
    rsvpAnalysis.attendingPlaces +
    rsvpAnalysis.maybePlaces +
    rsvpAnalysis.declinedPlaces +
    rsvpAnalysis.notRespondedPlaces;

  const pct = (n: number) =>
    totalRsvpPlaces > 0 ? `${Math.round((n / totalRsvpPlaces) * 100)}%` : "0%";

  const crossRows = [
    {
      status: "Tham dự",
      places: rsvpAnalysis.attendingPlaces,
      checkedIn: rsvpAnalysis.confirmedAndCheckedIn,
      notCheckedIn: rsvpAnalysis.confirmedWithoutCheckIn,
    },
    {
      status: "Phân vân",
      places: rsvpAnalysis.maybePlaces,
      checkedIn: rsvpAnalysis.unplannedArrivalsFromMaybe,
      notCheckedIn: Math.max(0, rsvpAnalysis.maybePlaces - rsvpAnalysis.unplannedArrivalsFromMaybe),
    },
    {
      status: "Từ chối",
      places: rsvpAnalysis.declinedPlaces,
      checkedIn: rsvpAnalysis.unplannedArrivalsFromDeclined,
      notCheckedIn: Math.max(
        0,
        rsvpAnalysis.declinedPlaces - rsvpAnalysis.unplannedArrivalsFromDeclined,
      ),
    },
    {
      status: "Chưa phản hồi",
      places: rsvpAnalysis.notRespondedPlaces,
      checkedIn: rsvpAnalysis.unplannedArrivalsFromNotResponded,
      notCheckedIn: Math.max(
        0,
        rsvpAnalysis.notRespondedPlaces - rsvpAnalysis.unplannedArrivalsFromNotResponded,
      ),
    },
  ];

  const sourceTotal = Math.max(
    1,
    rsvpAnalysis.onlinePlaces + rsvpAnalysis.manualPlaces + rsvpAnalysis.notRespondedSourcePlaces,
  );

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 rounded-2xl border bg-card p-5 lg:col-span-5">
        <h2 className="text-base font-semibold">Phân bố phản hồi (theo suất)</h2>
        <div className="flex h-4 w-full overflow-hidden rounded-full bg-muted">
          {totalRsvpPlaces > 0 && (
            <>
              <div
                className="bg-emerald-500"
                style={{ width: `${(rsvpAnalysis.attendingPlaces / totalRsvpPlaces) * 100}%` }}
                title="Tham dự"
              />
              <div
                className="bg-amber-400"
                style={{ width: `${(rsvpAnalysis.maybePlaces / totalRsvpPlaces) * 100}%` }}
                title="Phân vân"
              />
              <div
                className="bg-rose-400"
                style={{ width: `${(rsvpAnalysis.declinedPlaces / totalRsvpPlaces) * 100}%` }}
                title="Từ chối"
              />
              <div
                className="bg-slate-300"
                style={{ width: `${(rsvpAnalysis.notRespondedPlaces / totalRsvpPlaces) * 100}%` }}
                title="Chưa phản hồi"
              />
            </>
          )}
        </div>
        <dl className="divide-y divide-border/50 text-sm">
          {[
            {
              label: "Tham dự",
              places: rsvpAnalysis.attendingPlaces,
              parties: rsvpAnalysis.attendingParties,
              dot: "bg-emerald-500",
            },
            {
              label: "Phân vân",
              places: rsvpAnalysis.maybePlaces,
              parties: rsvpAnalysis.maybeParties,
              dot: "bg-amber-400",
            },
            {
              label: "Từ chối",
              places: rsvpAnalysis.declinedPlaces,
              parties: rsvpAnalysis.declinedParties,
              dot: "bg-rose-400",
            },
            {
              label: "Chưa phản hồi",
              places: rsvpAnalysis.notRespondedPlaces,
              parties: rsvpAnalysis.notRespondedParties,
              dot: "bg-slate-300",
            },
          ].map((item) => (
            <div key={item.label} className="flex items-center justify-between py-2.5">
              <dt className="flex items-center gap-2 text-muted-foreground">
                <span className={`size-2.5 rounded-full ${item.dot}`} />
                {item.label}
              </dt>
              <dd className="font-medium">
                {item.places} suất ({pct(item.places)}) · {item.parties} nhóm
              </dd>
            </div>
          ))}
        </dl>

        <div className="border-t pt-4">
          <h3 className="mb-3 text-sm font-semibold">Nguồn xác nhận</h3>
          <div className="space-y-2.5 text-xs">
            {[
              {
                label: "Khách tự xác nhận online",
                val: rsvpAnalysis.onlinePlaces,
                parties: rsvpAnalysis.onlineParties,
                color: "bg-emerald-500",
              },
              {
                label: "Host cập nhật thủ công",
                val: rsvpAnalysis.manualPlaces,
                parties: rsvpAnalysis.manualParties,
                color: "bg-sky-500",
              },
              {
                label: "Chưa phản hồi",
                val: rsvpAnalysis.notRespondedSourcePlaces,
                parties: rsvpAnalysis.notRespondedSourceParties,
                color: "bg-slate-300",
              },
            ].map((s) => (
              <div key={s.label} className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{s.label}</span>
                  <span className="font-medium">
                    {s.val} suất ({s.parties} nhóm)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${s.color}`}
                    style={{ width: `${(s.val / sourceTotal) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border bg-card p-5 lg:col-span-7">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Đối chiếu RSVP và Check-in thực tế</h2>
          <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-medium text-sky-900">
            Tỷ lệ check-in sau xác nhận: {formatPercent(rsvpAnalysis.confirmedCheckInRate)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Trạng thái RSVP</th>
                <th className="py-2 px-3 text-right font-medium">Số suất</th>
                <th className="py-2 px-3 text-right font-medium">Đã check-in</th>
                <th className="py-2 pl-3 text-right font-medium">Chưa check-in</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {crossRows.map((r) => (
                <tr key={r.status}>
                  <td className="py-2.5 pr-4 font-medium">{r.status}</td>
                  <td className="py-2.5 px-3 text-right">{r.places}</td>
                  <td className="py-2.5 px-3 text-right font-semibold text-emerald-700">
                    {r.checkedIn}
                  </td>
                  <td className="py-2.5 pl-3 text-right text-muted-foreground">{r.notCheckedIn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="rounded-xl bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
          Lưu ý: Khách chưa ghi nhận check-in không đồng nghĩa chắc chắn vắng mặt (có thể khách vào
          tiệc không qua quầy quét mã).
        </p>
        {rsvpAnalysis.pendingChangeRequests > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
            Có {rsvpAnalysis.pendingChangeRequests} yêu cầu thay đổi RSVP chưa duyệt
            {rsvpAnalysis.pendingExtraPlaces > 0
              ? ` (đề nghị thêm ${rsvpAnalysis.pendingExtraPlaces} suất)`
              : ""}
            .
          </div>
        )}
      </div>
    </div>
  );
}

function ArrivalsTab({ data }: { data: PostReceptionSummary }) {
  const c = data.checkInAndArrival;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Vãng lai tiếp nhận tại quầy", value: c.arrivalOnlyPeople ?? 0 },
          {
            label: "Tổng check-in chính thức",
            value: c.officialCheckInsTotal,
            sub: `${c.methodNormal} thường · ${c.methodCounterVerified} xác minh quầy`,
          },
          { label: "Khách mời chính", value: c.invitedPrimary, sub: "Có suất mời chính" },
          { label: "Người đi kèm", value: c.invitedCompanion, sub: "Check-in theo nhóm" },
          { label: "Khách vãng lai", value: c.walkIn, sub: "Tiếp nhận trực tiếp tại tiệc" },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border bg-card p-5">
            <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
            <p className="mt-2 text-3xl font-bold">{card.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{card.sub}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border bg-card p-5">
        <h2 className="mb-3 text-base font-semibold">Chi tiết kiểm soát quầy & Ngoại lệ</h2>
        <dl className="divide-y divide-border/50 text-sm">
          <div className="flex justify-between py-2.5">
            <dt className="text-muted-foreground">Khách ngoài hạn mức được xác minh vào tiệc</dt>
            <dd className="font-semibold">
              {c.exceptionEntryPeople} người ({c.exceptionEntryRecords} lượt)
            </dd>
          </div>
          <div className="flex justify-between py-2.5">
            <dt className="text-muted-foreground">Lượt khách tại quầy chưa xử lý</dt>
            <dd className="font-semibold text-amber-700">
              {c.waitingPeople} người ({c.waitingRecords} lượt)
            </dd>
          </div>
          <div className="flex justify-between py-2.5">
            <dt className="text-muted-foreground">Lượt đến quầy nhưng không tiếp nhận</dt>
            <dd className="font-semibold">
              {c.notAdmittedPeople} người ({c.notAdmittedRecords} lượt)
            </dd>
          </div>
          <div className="flex justify-between py-2.5">
            <dt className="text-muted-foreground">Check-in trên suất chưa gắn tên cụ thể</dt>
            <dd className="font-semibold">{c.unassignedSlotCheckIns} người</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function guestGroupLabel(code: string) {
  const group = groupKind.safeParse(code);
  return group.success ? groupLabels[group.data] : "Chưa xác định";
}

function GroupsTab({ data }: { data: PostReceptionSummary }) {
  const [sortKey, setSortKey] = useState<GroupSortKey>("invitedPlaces");
  const [asc, setAsc] = useState(false);

  const sorted = useMemo(() => {
    const copy = [...data.guestGroups];
    copy.sort((a, b) => {
      const av = sortKey === "group" ? guestGroupLabel(a.group) : (a[sortKey] ?? -1);
      const bv = sortKey === "group" ? guestGroupLabel(b.group) : (b[sortKey] ?? -1);
      if (typeof av === "string" && typeof bv === "string") {
        return asc ? av.localeCompare(bv, "vi") : bv.localeCompare(av, "vi");
      }
      return asc ? Number(av) - Number(bv) : Number(bv) - Number(av);
    });
    return copy;
  }, [data.guestGroups, sortKey, asc]);

  function toggleSort(key: GroupSortKey) {
    if (sortKey === key) setAsc((v) => !v);
    else {
      setSortKey(key);
      setAsc(false);
    }
  }

  const totals = useMemo(() => {
    return data.guestGroups.reduce(
      (acc, g) => ({
        invited: acc.invited + g.invitedPlaces,
        confirmed: acc.confirmed + g.confirmedPlaces,
        checkedIn: acc.checkedIn + g.checkedInInvited,
        variance: acc.variance + g.varianceVsConfirmed,
      }),
      { invited: 0, confirmed: 0, checkedIn: 0, variance: 0 },
    );
  }, [data.guestGroups]);

  return (
    <div className="rounded-2xl border bg-card p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Phân tích theo nhóm khách</h2>
        <span className="text-xs text-muted-foreground">Bấm tiêu đề cột để sắp xếp</span>
      </div>
      {sorted.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Chưa có dữ liệu nhóm khách.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                {(
                  [
                    ["group", "Nhóm khách", false],
                    ["invitedPlaces", "Đã mời", true],
                    ["confirmedPlaces", "Xác nhận", true],
                    ["checkedInInvited", "Check-in", true],
                    ["checkInRate", "Tỷ lệ check-in", true],
                    ["varianceVsConfirmed", "Chênh lệch", true],
                  ] as Array<[GroupSortKey, string, boolean]>
                ).map(([key, label, right]) => (
                  <th key={key} className={`py-2.5 px-2 font-medium ${right ? "text-right" : ""}`}>
                    <button
                      type="button"
                      onClick={() => toggleSort(key)}
                      className="inline-flex items-center gap-1 hover:text-foreground"
                    >
                      {label}
                      <ArrowUpDown className="size-3" />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {sorted.map((g) => (
                <tr key={g.group}>
                  <td className="py-2.5 px-2 font-medium">{guestGroupLabel(g.group)}</td>
                  <td className="py-2.5 px-2 text-right">{g.invitedPlaces}</td>
                  <td className="py-2.5 px-2 text-right">{g.confirmedPlaces}</td>
                  <td className="py-2.5 px-2 text-right font-semibold text-emerald-700">
                    {g.checkedInInvited}
                  </td>
                  <td className="py-2.5 px-2 text-right">{formatPercent(g.checkInRate)}</td>
                  <td className="py-2.5 px-2 text-right">
                    {g.varianceVsConfirmed >= 0
                      ? `+${g.varianceVsConfirmed}`
                      : g.varianceVsConfirmed}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 font-semibold">
                <td className="py-2.5 px-2">Tổng</td>
                <td className="py-2.5 px-2 text-right">{totals.invited}</td>
                <td className="py-2.5 px-2 text-right">{totals.confirmed}</td>
                <td className="py-2.5 px-2 text-right">{totals.checkedIn}</td>
                <td className="py-2.5 px-2 text-right">
                  {totals.confirmed > 0 ? formatPercent(totals.checkedIn / totals.confirmed) : "—"}
                </td>
                <td className="py-2.5 px-2 text-right">
                  {totals.variance >= 0 ? `+${totals.variance}` : totals.variance}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

function SeatingTab({ data }: { data: PostReceptionSummary }) {
  const s = data.seatingAndCapacity;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Bàn đã cấu hình", value: s.configuredTables },
          { label: "Tổng chỗ ngồi cấu hình", value: s.configuredSeats },
          { label: "Chỗ đã phân bổ", value: s.allocatedSeats },
          { label: "Chỗ chưa phân bổ", value: s.unallocatedSeats },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border bg-card p-5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Armchair className="size-4 text-primary" />
              {k.label}
            </p>
            <p className="mt-2 text-3xl font-bold">{k.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border bg-card p-5 text-sm">
          <h2 className="mb-3 text-base font-semibold">Đối chiếu chỗ ngồi & Check-in</h2>
          <dl className="divide-y divide-border/50">
            <div className="flex justify-between py-2.5">
              <dt className="text-muted-foreground">Khách đã vào và có ghế</dt>
              <dd className="font-semibold text-emerald-700">{s.checkedInWithAssignedSeat}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-muted-foreground">Khách đã vào và chưa xếp ghế</dt>
              <dd className="font-semibold text-amber-700">{s.checkedInWithoutSeat}</dd>
            </div>
            {s.gapCapacityVsAllocated != null && (
              <div className="flex justify-between py-2.5">
                <dt className="text-muted-foreground">Sức chứa còn dư so với số chỗ đã xếp</dt>
                <dd className="font-semibold">{s.gapCapacityVsAllocated}</dd>
              </div>
            )}
            <div className="flex justify-between py-2.5">
              <dt className="text-muted-foreground">
                Chênh lệch chỗ đã xếp so với khách vào thực tế
              </dt>
              <dd className="font-semibold">{s.gapAllocatedVsActualEntered}</dd>
            </div>
          </dl>
        </div>

        <div className="space-y-3 rounded-2xl border bg-card p-5">
          <h2 className="text-base font-semibold">Đối soát bàn với nhà hàng</h2>
          <dl className="divide-y text-sm">
            <div className="flex justify-between py-2">
              <dt className="text-muted-foreground">Bàn chính</dt>
              <dd className="font-semibold tabular-nums">
                {s.tables.filter((t) => !t.isReserve).length} bàn
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-muted-foreground">Dự phòng đã chốt (đã mở)</dt>
              <dd className="font-semibold tabular-nums">
                {s.openReserveTables ?? 0}/{s.reserveTables ?? 0} bàn
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-muted-foreground">Phát sinh ngoài dự phòng</dt>
              <dd
                className={`font-semibold tabular-nums ${
                  (s.extraEmergencyReserveTables ?? 0) > 0 ? "text-amber-700" : ""
                }`}
              >
                {s.extraEmergencyReserveTables ?? 0} bàn
              </dd>
            </div>
          </dl>
          {s.tables.some((t) => t.isExtraEmergency) && (
            <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-950">
              {s.tables
                .filter((t) => t.isExtraEmergency)
                .map((t) => (
                  <li key={t.tableId}>
                    <strong>{t.name}</strong> ({t.capacity} ghế)
                    {t.emergencyReserveReason ? ` — ${t.emergencyReserveReason}` : ""}
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>

      {s.baselineComparison?.hasBaseline && (
        <div className="rounded-2xl border border-primary/20 bg-card p-5 text-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              Đối chiếu Sơ đồ Dự kiến (Gợi ý) ↔ Chính thức
            </h2>
            {s.baselineComparison.adherenceRate != null && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 tabular-nums">
                Ngồi đúng dự kiến: {s.baselineComparison.adherenceRate}%
              </span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-stone-50 p-3">
              <p className="text-xs text-muted-foreground">Giữ nguyên bàn dự kiến</p>
              <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                {s.baselineComparison.stayedAtPlannedTableCount}/
                {s.baselineComparison.plannedSeatedCount}
              </p>
            </div>
            <div className="rounded-xl bg-stone-50 p-3">
              <p className="text-xs text-muted-foreground">Đổi bàn thực tế</p>
              <p className="mt-1 text-xl font-bold text-sky-700 tabular-nums">
                {s.baselineComparison.movedTableCount} khách
              </p>
            </div>
            <div className="rounded-xl bg-stone-50 p-3">
              <p className="text-xs text-muted-foreground">Phát sinh / Xếp thêm mới</p>
              <p className="mt-1 text-xl font-bold text-amber-700 tabular-nums">
                +{s.baselineComparison.newlySeatedCount} khách
              </p>
            </div>
            <div className="rounded-xl bg-stone-50 p-3">
              <p className="text-xs text-muted-foreground">Bàn dự phòng mở / Gộp trống</p>
              <p className="mt-1 text-xl font-bold text-foreground tabular-nums">
                +{s.baselineComparison.openedReserveTables} / -
                {s.baselineComparison.mergedEmptyTables} bàn
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border bg-card p-5">
        <h2 className="mb-4 text-base font-semibold">Khách theo bàn</h2>
        {s.tables.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Chưa cấu hình bàn tiệc nào.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Tên bàn</th>
                  <th className="py-2 px-3 font-medium">Phía / Nhóm</th>
                  <th className="py-2 px-3 text-right font-medium">Sức chứa</th>
                  <th className="py-2 px-3 text-right font-medium">Đã phân bổ</th>
                  <th className="py-2 pl-3 text-right font-medium">Đã check-in</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {s.tables.map((t) => (
                  <tr key={t.tableId}>
                    <td className="py-2.5 pr-4 font-medium">
                      {t.name}
                      {t.isReserve && (
                        <span className="block text-xs text-violet-800">
                          {t.isOpen ? "Dự phòng đã mở" : "Dự phòng chưa mở"} · {t.walkInSeats ?? 0}{" "}
                          ghế vãng lai
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground">
                      {[
                        t.side === "GROOM" || t.side === "BRIDE" ? receptionLabels[t.side] : null,
                        t.group ? guestGroupLabel(t.group) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                    <td className="py-2.5 px-3 text-right">{t.capacity}</td>
                    <td className="py-2.5 px-3 text-right">{t.allocated}</td>
                    <td className="py-2.5 pl-3 text-right font-semibold text-emerald-700">
                      {t.checkedIn}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function GiftsTab({
  gifts: g,
  weddingId,
}: {
  gifts: NonNullable<PostReceptionSummary["giftSummary"]>;
  weddingId: string;
}) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border bg-card p-5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Gift className="size-4 text-primary" />
            Tổng giá trị quà mừng đã xác nhận
          </p>
          <p className="mt-2 text-3xl font-bold text-primary">
            {vndFormatter.format(g.confirmedAmountVnd)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Chỉ tính các giao dịch gắn với tiệc này
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">Tổng giao dịch thuộc tiệc</p>
          <p className="mt-2 text-3xl font-bold">{g.receptionTransactions}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {g.cashAndTransferCount} tiền mặt / chuyển khoản · {g.physicalItemCount} hiện vật
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">Chờ đối soát tại tiệc</p>
          <p className="mt-2 text-3xl font-bold text-amber-700">{g.pendingReconciliationCount}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Giá trị dự kiến: {vndFormatter.format(g.pendingAmountVnd)}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300/70 bg-amber-50/70 px-5 py-4 text-sm text-amber-950">
        <div className="space-y-1">
          <p className="font-semibold">Giao dịch cấp toàn đám cưới chưa gắn tiệc / người gửi</p>
          <p className="text-xs">
            Hiện có <strong>{g.weddingLevelUnmatchedCount}</strong> giao dịch ngân hàng chưa đối
            soát ({vndFormatter.format(g.weddingLevelUnmatchedAmountVnd)}). Các khoản này không tự
            động cộng vào tiệc này — bạn vẫn có thể tiếp tục đối soát quà mừng ngay cả khi tiệc đã
            kết thúc.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`/weddings/${weddingId}/gifts`}>Mở quản lý Quà mừng</Link>
        </Button>
      </div>
    </div>
  );
}
