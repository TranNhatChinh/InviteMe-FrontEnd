"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/language-context";
import { formatDate, formatNumber } from "@/i18n/format";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FlaskConical,
  Info,
  Lock,
  Search,
  Settings2,
  Users,
  Utensils,
  X,
} from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import {
  exportRsvpGuests,
  getRsvpDashboard,
  getRsvpSettings,
  hostRsvpKeys,
  listRsvpGuests,
  saveRsvpSettings,
  type RsvpGuestRow,
  type RsvpListStatus,
  type RsvpSettings,
} from "../api/host-rsvp.api";
import {
  computeRsvpBreakdown,
  rsvpGuestInitials,
} from "../utils/host-rsvp-metrics";
import { HostRsvpDetailDrawer } from "./host-rsvp-detail-drawer";
import { DemoRsvpPanel } from "./demo-rsvp-panel";

type DashboardTab = "responses" | "rules";

const QUICK_STATUS_FILTERS: ReadonlyArray<RsvpListStatus | ""> = [
  "",
  "ATTENDING",
  "NOT_RESPONDED",
  "MAYBE",
  "DECLINED",
  "NEEDS_ACTION",
];

const SIDE_FILTERS = [
  { value: "", labelKey: "hostRsvp.sides.ALL" },
  { value: "GROOM", labelKey: "planning.sideValues.GROOM" },
  { value: "BRIDE", labelKey: "planning.sideValues.BRIDE" },
  { value: "MUTUAL", labelKey: "planning.sideValues.MUTUAL" },
] as const;

const PHASE_TONE: Record<string, string> = {
  NOT_OPEN: "border-border bg-muted text-muted-foreground",
  OPEN: "border-emerald-200 bg-emerald-50 text-emerald-800",
  LOCKED: "border-amber-200 bg-amber-50 text-amber-900",
  EXPIRED: "border-border bg-muted text-muted-foreground",
  CLOSED: "border-border bg-muted text-muted-foreground",
};

function message(error: unknown, t: (key: string) => string) {
  if (error instanceof ApiError) {
    if (error.backendCode === "CONCURRENCY_CONFLICT") return t("hostRsvp.errors.conflict");
    if (error.backendCode === "CHECKIN_POLICY_LOCKED")
      return t("hostRsvp.errors.checkinPolicyLocked");
    if (error.backendCode === "RSVP_NOT_ATTENDING") return t("hostRsvp.errors.notAttending");
    if (error.status === 403) return t("hostRsvp.errors.forbidden");
    return t("hostRsvp.errors.generic");
  }
  return t("hostRsvp.errors.generic");
}

function deliveryBadge(guest: RsvpGuestRow) {
  const onl = Boolean(guest.onlineSent);
  const paper = Boolean(guest.handDelivered);
  if (onl && paper) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-800 whitespace-nowrap">
        ✓ Onl · Trao tay
      </span>
    );
  }
  if (onl) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800 whitespace-nowrap">
        Đã gửi Onl
      </span>
    );
  }
  if (paper) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 whitespace-nowrap">
        Đã trao tay
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 whitespace-nowrap">
      <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
      Chưa gửi
    </span>
  );
}

function statusPillTone(rsvpStatus: string): string {
  if (rsvpStatus === "ATTENDING") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (rsvpStatus === "DECLINED") return "border-slate-200 bg-slate-100 text-slate-700";
  if (rsvpStatus === "MAYBE") return "border-amber-200 bg-amber-50 text-amber-900";
  return "border-sky-200 bg-sky-50 text-sky-900";
}

function avatarTone(rsvpStatus: string): string {
  if (rsvpStatus === "ATTENDING") return "bg-emerald-100 text-emerald-800";
  if (rsvpStatus === "MAYBE") return "bg-amber-100 text-amber-900";
  if (rsvpStatus === "DECLINED") return "bg-slate-200/80 text-slate-700";
  return "bg-sky-100/80 text-sky-800";
}

export function HostRsvpDashboard({
  weddingId,
  navigation,
  requestsHref,
  receptionName,
  receptionPhase,
  receptionSwitcher,
  onGuardNavigate,
}: {
  weddingId: string;
  navigation?: ReactNode;
  requestsHref?: string;
  remindersHref?: string;
  overviewHref?: string;
  receptionName?: string;
  receptionPhase?: string;
  receptionSwitcher?: ReactNode;
  onGuardNavigate?: (event: React.MouseEvent) => void;
}) {
  const { t } = useTranslation("guests");
  const { language } = useLocale();
  const { api } = useRuntime();
  const cache = useQueryClient();
  const { can, isWeddingWide } = usePermission();

  const [activeTab, setActiveTab] = useState<DashboardTab>("responses");
  const [demoExpanded, setDemoExpanded] = useState(false);
  const [status, setStatus] = useState<RsvpListStatus | "">("");
  const [search, setSearch] = useState("");
  const [side, setSide] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<RsvpGuestRow | null>(null);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState("");

  const filters = {
    status: status || undefined,
    search,
    side: side || undefined,
    page,
    pageSize: 25,
  };
  const summary = useQuery({
    queryKey: hostRsvpKeys.dashboard(weddingId, side || undefined),
    queryFn: ({ signal }) => getRsvpDashboard(api, weddingId, side || undefined, undefined, signal),
  });
  const guests = useQuery({
    queryKey: hostRsvpKeys.guests(weddingId, filters),
    queryFn: ({ signal }) => listRsvpGuests(api, weddingId, filters, signal),
  });
  const settings = useQuery({
    queryKey: hostRsvpKeys.settings(weddingId),
    queryFn: ({ signal }) => getRsvpSettings(api, weddingId, signal),
  });

  async function download() {
    setActionError("");
    setExporting(true);
    try {
      const blob = await exportRsvpGuests(api, weddingId, {
        status: status || undefined,
        search,
        side: side || undefined,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "rsvp.csv";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setActionError(message(error, t));
    } finally {
      setExporting(false);
    }
  }

  function applyQuickStatus(nextStatus: RsvpListStatus | "") {
    setActiveTab("responses");
    setStatus(nextStatus);
    setPage(1);
  }

  const stats = summary.data;
  const breakdown = useMemo(() => (stats ? computeRsvpBreakdown(stats) : null), [stats]);
  const seatStats = useMemo(() => {
    if (!stats) return null;
    const total = stats.seats?.invited ?? stats.invitations.invited;
    // Without guest-level totals, keep the numerator and denominator in invitations.
    const attending = stats.seats?.attending ?? stats.invitations.attending;
    const maybe = stats.seats?.maybe ?? stats.invitations.maybe;
    const declined = stats.seats?.declined ?? stats.invitations.declined;
    const pending = stats.seats?.pending ?? Math.max(0, total - attending - maybe - declined);
    const responded = attending + maybe + declined;
    const pct = (value: number) => (total > 0 ? Math.round((value / total) * 100) : 0);
    return {
      total,
      attending,
      maybe,
      declined,
      pending,
      responded,
      respondedPct: pct(responded),
      attendingPct: pct(attending),
      maybePct: pct(maybe),
      declinedPct: pct(declined),
    };
  }, [stats]);
  const pendingChangeCount = stats?.needsAction.changeRequests ?? 0;
  const hasActiveFilters = Boolean(status || side || search.trim());

  return (
    <div className="mx-auto w-full max-w-[1160px] space-y-6 pb-8">
      {/* Unified Warm Hero Header */}
      {receptionName && receptionPhase === "OPEN" && (
        <p className="text-sm text-muted-foreground">
          {receptionName} · {t("hostRsvp.workspace.phase.OPEN")}
        </p>
      )}
      {receptionPhase && receptionPhase !== "OPEN" && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs sm:text-sm ${PHASE_TONE[receptionPhase] ?? PHASE_TONE.NOT_OPEN}`}
        >
          <div className="flex items-center gap-2 font-medium">
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {t(`hostRsvp.workspace.phase.${receptionPhase}`)}
              {receptionPhase === "NOT_OPEN"
                ? " — Toàn bộ thiệp chưa nhận phản hồi từ khách. Không gắn nhãn khóa riêng lên từng dòng."
                : ""}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("rules")}
            className="text-xs font-semibold underline underline-offset-2"
          >
            Xem quy tắc RSVP →
          </button>
        </div>
      )}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {t("hostRsvp.title")}
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab(activeTab === "rules" ? "responses" : "rules")}
            aria-pressed={activeTab === "rules"}
            className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${
              activeTab === "rules"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-foreground hover:bg-muted/40"
            }`}
          >
            <Settings2 className="size-3.5" aria-hidden="true" />
            <span>{activeTab === "rules" ? "← Danh sách phản hồi" : t("hostRsvp.tabRules")}</span>
            {activeTab !== "rules" && settings.data && (
              <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {settings.data.defaultAdditionalGuestLimit > 0
                  ? settings.data.allowAdditionalGuestRequests
                    ? `Tự thêm +${settings.data.defaultAdditionalGuestLimit} · Vượt duyệt tay`
                    : `Tự thêm +${settings.data.defaultAdditionalGuestLimit} · Chặn vượt`
                  : settings.data.allowAdditionalGuestRequests
                    ? t("hostRsvp.autoApproveManualBadge")
                    : t("hostRsvp.extraRequestsDisabledBadge")}
              </span>
            )}
          </button>

          {receptionSwitcher}

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={exporting}
            onClick={() => void download()}
            className="h-9 gap-1.5 rounded-xl text-xs"
          >
            <Download className="size-3.5" aria-hidden="true" />
            <span>{exporting ? t("hostRsvp.exporting") : t("hostRsvp.exportCsv")}</span>
          </Button>
        </div>
      </header>

      {/* Legacy external navigation slot (kept when passed directly by other callers) */}
      {navigation}

      {actionError && (
        <p
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {actionError}
        </p>
      )}

      {/* Pending Requests & Capacity Smart Banners */}
      {stats && pendingChangeCount > 0 && requestsHref && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/90 bg-gradient-to-r from-amber-50 to-orange-50/50 px-4 py-3 text-sm text-amber-950"
        >
          <div className="flex items-center gap-2.5">
            <Clock className="size-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span className="font-medium">
              {t("hostRsvp.pendingRequestsBanner", {
                count: pendingChangeCount,
              })}
            </span>
          </div>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="h-8 gap-1 rounded-full border-amber-300 bg-background text-xs font-semibold text-amber-950 hover:bg-amber-100"
          >
            <Link href={requestsHref} onClick={onGuardNavigate}>
              <span>{t("hostRsvp.reviewNow")}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      )}

      {stats && (stats.capacity.overCapacity || stats.capacity.maybeMayExceed) && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            {stats.capacity.overCapacity
              ? t("hostRsvp.overCapacity", {
                  count: formatNumber(stats.capacity.overBy, language),
                })
              : t("hostRsvp.maybeMayExceed")}
          </span>
        </div>
      )}

      {summary.isPending && <LoadingState label={t("hostRsvp.loadingSummary")} />}
      {summary.isError && <ErrorState error={summary.error} retry={() => void summary.refetch()} />}

      {/* Streamlined 1-row 4-KPI Grid */}
      {stats && breakdown && seatStats && activeTab === "responses" && (
        <section aria-label={t("hostRsvp.title")}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => applyQuickStatus("")}
              className={`rounded-2xl border bg-card p-3.5 text-left shadow-2xs transition hover:border-amber-300 hover:bg-amber-50/30 ${
                status === "" ? "ring-1 ring-primary/15" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span>Thiệp đã gửi</span>
                  <span
                    title="Tính theo nhóm/khách lẻ: chỉ cần ≥ 1 người trong nhóm nhận được qua Email/SMS/Copy link/Giấy là tính đã gửi."
                    className="inline-flex text-muted-foreground/80"
                  >
                    <Info className="size-3.5" aria-hidden="true" />
                  </span>
                </span>
                <Clock className="size-4 text-amber-600" aria-hidden="true" />
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-1.5">
                <strong className="text-xl font-semibold tabular-nums text-foreground">
                  {stats.delivery
                    ? `${formatNumber(stats.delivery.sent, language)} / ${formatNumber(stats.invitations.invited, language)}`
                    : `— / ${formatNumber(stats.invitations.invited, language)}`}
                </strong>
                <span className="text-[11px] font-medium text-muted-foreground">lời mời</span>
                {stats.delivery && stats.invitations.invited > 0 && (
                  <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 tabular-nums">
                    {Math.round((stats.delivery.sent / stats.invitations.invited) * 100)}%
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {stats.delivery
                  ? `${formatNumber(stats.delivery.unsent, language)} lời mời chưa gửi`
                  : `${formatNumber(stats.invitations.invited, language)} lời mời`}
              </p>
            </button>

            <button
              type="button"
              onClick={() => applyQuickStatus("NOT_RESPONDED")}
              className={`rounded-2xl border bg-card p-3.5 text-left shadow-2xs transition hover:border-primary/40 hover:bg-muted/20 ${
                status === "NOT_RESPONDED" ? "border-primary/40 ring-1 ring-primary/20" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>Khách đã phản hồi</span>
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-1.5">
                <strong className="text-xl font-semibold tabular-nums text-foreground">
                  {formatNumber(seatStats.responded, language)} /{" "}
                  {formatNumber(seatStats.total, language)}
                </strong>
                <span className="text-[11px] font-medium text-muted-foreground">khách</span>
                <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary tabular-nums">
                  {t("hostRsvp.respondedRateLabel", { percent: seatStats.respondedPct })}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {formatNumber(seatStats.pending, language)} khách chưa trả lời
              </p>
            </button>

            <button
              type="button"
              onClick={() => applyQuickStatus("ATTENDING")}
              className={`rounded-2xl border bg-card p-3.5 text-left shadow-2xs transition hover:border-emerald-300 hover:bg-emerald-50/30 ${
                status === "ATTENDING" ? "border-emerald-300 ring-1 ring-emerald-200" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>{t("hostRsvp.expectedGuests")}</span>
                <Users className="size-4 text-emerald-600" aria-hidden="true" />
              </div>
              <strong className="mt-1.5 block text-xl font-semibold tabular-nums text-emerald-700">
                {formatNumber(stats.people.expected, language)} người
              </strong>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Từ {formatNumber(stats.people.confirmedInvitations ?? stats.invitations.attending, language)} thiệp ·{" "}
                {formatNumber(
                  stats.people.hostInvitedConfirmed || Math.max(0, stats.people.expected - stats.people.companions),
                  language,
                )}{" "}
                mời gốc · {formatNumber(stats.people.companions, language)} đi kèm
              </p>
            </button>

            <button
              type="button"
              onClick={() => applyQuickStatus("NEEDS_ACTION")}
              className={`rounded-2xl border p-3.5 text-left shadow-2xs transition ${
                stats.needsAction.invitations > 0
                  ? "border-amber-200 bg-amber-50/45 hover:border-amber-300 hover:bg-amber-50/80"
                  : "bg-card hover:border-border hover:bg-muted/20"
              } ${status === "NEEDS_ACTION" ? "ring-1 ring-amber-300" : ""}`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>{t("hostRsvp.needsAction")}</span>
                <AlertTriangle
                  className={`size-4 ${
                    stats.needsAction.invitations > 0 ? "text-amber-600" : "text-muted-foreground"
                  }`}
                  aria-hidden="true"
                />
              </div>
              <strong
                className={`mt-1.5 block text-xl font-semibold tabular-nums ${
                  stats.needsAction.invitations > 0 ? "text-amber-800" : "text-foreground"
                }`}
              >
                {formatNumber(stats.needsAction.invitations, language)}
              </strong>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {formatNumber(stats.needsAction.changeRequests, language)} yêu cầu sửa ·{" "}
                {formatNumber(stats.needsAction.overLimit, language)} vượt quyền thêm người
              </p>
            </button>
          </div>
        </section>
      )}

      {/* TAB 1: GUEST RESPONSES (Default) */}
      {activeTab === "responses" && (
        <section className="space-y-4" aria-label={t("hostRsvp.invitationList")}>
          {/* Quick Status Filter Pills with Live Counts */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label={t("hostRsvp.filterStatus")}
          >
            <span className="mr-1 text-xs font-medium text-muted-foreground">Lọc theo nhóm:</span>
            {QUICK_STATUS_FILTERS.map((value) => {
              const active = status === value;
              const pillCount = breakdown?.filterCounts[value];
              const isNeedsAction = value === "NEEDS_ACTION";
              return (
                <button
                  key={value || "ALL"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setStatus(value);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? isNeedsAction
                        ? "border-amber-400 bg-amber-100/80 text-amber-950"
                        : "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  }`}
                >
                  <span>{t(`hostRsvp.status.${value || "ALL"}`)}</span>
                  {pillCount !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        active
                          ? isNeedsAction
                            ? "bg-amber-200/80 text-amber-950"
                            : "bg-primary/15 text-primary"
                          : isNeedsAction && pillCount > 0
                            ? "bg-amber-100 text-amber-900"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {formatNumber(pillCount, language)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Search + Side Filter Pills Row */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative min-w-[220px] flex-1 lg:max-w-md">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label={t("hostRsvp.searchGuest")}
                placeholder={t("hostRsvp.searchPlaceholder")}
                value={search}
                maxLength={100}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                className="h-10 w-full rounded-xl border border-border bg-background pl-10 pr-4 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex flex-wrap items-center gap-1 rounded-xl border bg-muted/30 p-1"
                role="group"
                aria-label={t("hostRsvp.filterSide")}
              >
                {SIDE_FILTERS.map((item) => {
                  const active = side === item.value;
                  return (
                    <button
                      key={item.value || "ALL"}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSide(item.value);
                        setPage(1);
                      }}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? "bg-card text-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {item.value === "" ? "Tất cả" : t(item.labelKey)}
                    </button>
                  );
                })}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setStatus("");
                    setSide("");
                    setSearch("");
                    setPage(1);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3" aria-hidden="true" />
                  <span>{t("hostRsvp.clearFilters")}</span>
                </button>
              )}
            </div>
          </div>

          {guests.isPending && <LoadingState label={t("hostRsvp.loadingGuests")} />}
          {guests.isError && (
            <ErrorState error={guests.error} retry={() => void guests.refetch()} />
          )}

          {guests.data && (
            <>
              {guests.data.items.length === 0 ? (
                <div className="space-y-3 rounded-2xl border bg-card px-6 py-12 text-center shadow-2xs">
                  <p className="text-sm font-medium text-muted-foreground">
                    {t("hostRsvp.noInvitations")}
                  </p>
                  {hasActiveFilters && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-full"
                      onClick={() => {
                        setStatus("");
                        setSide("");
                        setSearch("");
                        setPage(1);
                      }}
                    >
                      {t("hostRsvp.clearFilters")}
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  {/* Grouped Household Card List (matching Guests UI) */}
                  <div className="space-y-3">
                    <div className="hidden grid-cols-[minmax(0,1fr)_140px_140px_120px_90px] gap-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid">
                      <span>Nhóm / Khách mời</span>
                      <span>Thiệp mời</span>
                      <span>Trạng thái</span>
                      <span>SL tham dự</span>
                      <span className="text-right">{t("hostRsvp.columns.actions")}</span>
                    </div>

                    {guests.data.items.map((guest) => {
                      const isSelected = selected?.guestId === guest.guestId;
                      const members = guest.members ?? [];
                      const isGroup = members.length >= 2;
                      const groupLabel = members[0]?.fullName
                        ? `Nhóm ${members[0].fullName}`
                        : guest.recipientName;
                      const countText = isGroup
                        ? `${formatNumber(guest.people, language)} / ${formatNumber(guest.maxAllowedGuests, language)} khách`
                        : `${formatNumber(guest.people, language)} / ${formatNumber(guest.maxAllowedGuests, language)}`;
                      const countColor = guest.overLimit
                        ? "text-amber-800"
                        : guest.people > 0
                          ? "text-emerald-700"
                          : "text-muted-foreground";
                      const sideGroupText = `${t(`planning.sideValues.${guest.side}`, {
                        defaultValue: guest.side,
                      })}${guest.groupName ? ` · ${guest.groupName}` : ""}`;

                      const memberStatusKey = (status: string) =>
                        status === "PENDING" ? "NOT_RESPONDED" : status;

                      return (
                        <div
                          key={guest.guestId}
                          data-selected={isSelected ? "true" : undefined}
                          onClick={() => setSelected(guest)}
                          className={`cursor-pointer overflow-hidden rounded-2xl border bg-card shadow-2xs transition ${
                            isSelected
                              ? "border-primary/40 ring-2 ring-primary/15"
                              : "hover:border-primary/35"
                          }`}
                        >
                          {isGroup ? (
                            <>
                              {/* Group Header */}
                              <div className="grid grid-cols-1 items-center gap-2 border-b bg-muted/25 px-4 py-2.5 text-xs md:grid-cols-[minmax(0,1fr)_140px_140px_120px_90px] md:gap-3">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <span className="font-semibold text-foreground">
                                    {groupLabel}
                                  </span>
                                  <span className="text-muted-foreground">
                                    · {formatNumber(members.length, language)} người
                                  </span>
                                  {guest.pendingRequest && (
                                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                      {t("hostRsvp.pendingChange")}
                                    </span>
                                  )}
                                  {guest.overLimit && (
                                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                      {t("hostRsvp.overLimitBadge")}
                                    </span>
                                  )}
                                  {guest.locked && receptionPhase !== "NOT_OPEN" && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                                      <Lock className="size-2.5" aria-hidden="true" />
                                      {t("hostRsvp.locked")}
                                    </span>
                                  )}
                                </div>
                                <div>{deliveryBadge(guest)}</div>
                                <div className="hidden md:block" />
                                <div>
                                  <span className={`font-semibold tabular-nums ${countColor}`}>
                                    {countText}
                                  </span>
                                </div>
                                <div className="flex md:justify-end">
                                  <span className="inline-flex items-center gap-0.5 font-medium text-primary">
                                    {t("hostRsvp.viewDetailsShort")}
                                    <ChevronRight className="size-3.5" aria-hidden="true" />
                                  </span>
                                </div>
                              </div>

                              {/* Individual Member Rows */}
                              <div className="divide-y divide-border/60">
                                {members.map((member, idx) => {
                                  const mStatus = memberStatusKey(member.attendanceStatus);
                                  return (
                                    <div
                                      key={member.personId ?? idx}
                                      className="grid grid-cols-1 items-center gap-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_140px_140px_120px_90px] md:gap-3"
                                    >
                                      <div className="flex min-w-0 items-center gap-3">
                                        <div
                                          aria-hidden="true"
                                          className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${avatarTone(mStatus)}`}
                                        >
                                          {rsvpGuestInitials(
                                            member.fullName || guest.recipientName,
                                          )}
                                        </div>
                                        <div className="min-w-0">
                                          <p className="truncate text-sm font-medium text-foreground">
                                            {member.fullName || guest.recipientName}
                                          </p>
                                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                            <span>{sideGroupText}</span>
                                            {member.dietaryNote && (
                                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800">
                                                <Utensils className="size-2.5" aria-hidden="true" />
                                                {member.dietaryNote}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="hidden md:block" />
                                      <div>
                                        <span
                                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusPillTone(mStatus)}`}
                                        >
                                          {t(`hostRsvp.status.${mStatus}`, {
                                            defaultValue: mStatus,
                                          })}
                                        </span>
                                      </div>
                                      <div className="hidden text-xs text-muted-foreground md:block">
                                        —
                                      </div>
                                      <div className="hidden md:block" />
                                    </div>
                                  );
                                })}
                              </div>
                            </>
                          ) : (
                            /* Solo guest row matching the exact same grid rhythm */
                            <div className="grid grid-cols-1 items-center gap-2 px-4 py-3.5 md:grid-cols-[minmax(0,1fr)_140px_140px_120px_90px] md:gap-3">
                              <div className="flex min-w-0 items-center gap-3">
                                <div
                                  aria-hidden="true"
                                  className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${avatarTone(guest.rsvpStatus)}`}
                                >
                                  {rsvpGuestInitials(guest.recipientName)}
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-foreground">
                                    {members[0]?.fullName || guest.recipientName}
                                  </p>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                    <span>{sideGroupText}</span>
                                    {(members[0]?.dietaryNote ?? guest.dietaryNote) && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800">
                                        <Utensils className="size-2.5" aria-hidden="true" />
                                        {members[0]?.dietaryNote ?? guest.dietaryNote}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div>{deliveryBadge(guest)}</div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusPillTone(guest.rsvpStatus)}`}
                                >
                                  {t(`hostRsvp.status.${guest.rsvpStatus}`, {
                                    defaultValue: guest.rsvpStatus,
                                  })}
                                </span>
                                {guest.pendingRequest && (
                                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                    {t("hostRsvp.pendingChange")}
                                  </span>
                                )}
                                {guest.overLimit && (
                                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                    {t("hostRsvp.overLimitBadge")}
                                  </span>
                                )}
                                {guest.locked && receptionPhase !== "NOT_OPEN" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                                    <Lock className="size-2.5" aria-hidden="true" />
                                    {t("hostRsvp.locked")}
                                  </span>
                                )}
                              </div>
                              <div>
                                <p className={`text-sm font-semibold tabular-nums ${countColor}`}>
                                  {countText}
                                </p>
                                {guest.maybePeople > 0 && (
                                  <p className="text-xs text-amber-800 tabular-nums">
                                    {t("hostRsvp.maybeShort", {
                                      count: guest.maybePeople,
                                    })}
                                  </p>
                                )}
                              </div>
                              <div className="flex md:justify-end">
                                <span className="inline-flex items-center gap-0.5 text-xs font-medium text-primary">
                                  {t("hostRsvp.viewDetailsShort")}
                                  <ChevronRight className="size-3.5" aria-hidden="true" />
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Clean Pagination Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground sm:text-sm">
                <span>
                  {t("hostRsvp.invitationCount", {
                    count: formatNumber(guests.data.totalCount, language),
                  })}
                </span>
                {guests.data.totalCount > 25 && (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 rounded-full px-3 text-xs"
                      disabled={page <= 1}
                      onClick={() => setPage(page - 1)}
                    >
                      {t("hostRsvp.previous")}
                    </Button>
                    <span className="px-1 font-medium text-foreground tabular-nums">
                      {t("hostRsvp.page", { page })}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 rounded-full px-3 text-xs"
                      disabled={page * 25 >= guests.data.totalCount}
                      onClick={() => setPage(page + 1)}
                    >
                      {t("hostRsvp.next")}
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 2: RULES & SETTINGS + COLLAPSIBLE DEMO SIMULATOR */}
      {activeTab === "rules" && (
        <div className="space-y-5">
          {settings.isPending && <LoadingState label={t("hostRsvp.loadingSummary")} />}
          {settings.isError && (
            <ErrorState error={settings.error} retry={() => void settings.refetch()} />
          )}
          {settings.data && (
            <SettingsEditor
              key={settings.data.version}
              weddingId={weddingId}
              settings={settings.data}
              editable={isWeddingWide("GUEST_EDIT")}
            />
          )}

          {/* Collapsible Demo Tool so it never clutters daily RSVP management */}
          <section className="overflow-hidden rounded-2xl border bg-card/80 shadow-2xs">
            <button
              type="button"
              aria-expanded={demoExpanded}
              onClick={() => setDemoExpanded((open) => !open)}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-muted/30"
            >
              <div className="flex items-center gap-3">
                <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                  <FlaskConical className="size-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {t("hostRsvp.demoToolsTitle")}
                  </p>
                  <p className="text-xs text-muted-foreground">{t("hostRsvp.demoToolsHint")}</p>
                </div>
              </div>
              <ChevronDown
                className={`size-4 shrink-0 text-muted-foreground transition-transform ${
                  demoExpanded ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>
            {demoExpanded && (
              <div className="border-t p-4 sm:p-5">
                <DemoRsvpPanel weddingId={weddingId} />
              </div>
            )}
          </section>
        </div>
      )}

      {selected && (
        <HostRsvpDetailDrawer
          requestsHref={requestsHref}
          key={selected.guestId}
          weddingId={weddingId}
          guest={selected}
          editable={can("GUEST_EDIT")}
          close={() => {
            setSelected(null);
            void cache.invalidateQueries({ queryKey: hostRsvpKeys.all(weddingId) });
          }}
        />
      )}
    </div>
  );
}

function SettingsEditor({
  weddingId,
  settings,
  editable,
}: {
  weddingId: string;
  settings: RsvpSettings;
  editable: boolean;
}) {
  const { t } = useTranslation("guests");
  const { language } = useLocale();
  const { api } = useRuntime();
  const cache = useQueryClient();
  const [defaultLimit, setDefaultLimit] = useState(settings.defaultAdditionalGuestLimit);
  const [allowRequests, setAllowRequests] = useState(settings.allowAdditionalGuestRequests);
  const [checkInPolicy, setCheckInPolicy] = useState(settings.rsvpCheckInPolicy);
  const [allowWalkIns, setAllowWalkIns] = useState(settings.allowWalkIns);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const hasChanges =
    defaultLimit !== settings.defaultAdditionalGuestLimit ||
    allowRequests !== settings.allowAdditionalGuestRequests ||
    checkInPolicy !== settings.rsvpCheckInPolicy ||
    allowWalkIns !== settings.allowWalkIns;

  const summaryText =
    defaultLimit === 0 && !allowRequests
      ? "Khách chỉ đi đúng danh sách đã mời (không nhận yêu cầu thêm người; trừ các thiệp được cấp hạn mức riêng)."
      : defaultLimit === 0 && allowRequests
        ? "Không tự thêm; mọi người đi cùng phát sinh ngoài danh sách đều chuyển về mục Chờ bạn duyệt."
        : allowRequests
          ? `Mỗi thiệp tự thêm tối đa ${defaultLimit} người (tổng nhóm tối đa 10 khách); từ người thứ ${defaultLimit + 1} chuyển sang Chờ bạn duyệt.`
          : `Mỗi thiệp tự thêm tối đa ${defaultLimit} người (tổng nhóm tối đa 10 khách) rồi dừng hẳn, không nhận yêu cầu xin thêm vượt mức.`;

  return (
    <section className="space-y-5 rounded-3xl border bg-card p-5 shadow-2xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-semibold text-foreground">
            {t("hostRsvp.rulesTitle")}
          </h2>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {t("hostRsvp.deadlineLabel")}:{" "}
            <strong className="font-semibold text-foreground">
              {settings.rsvpDeadline
                ? formatDate(settings.rsvpDeadline, language, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })
                : t("hostRsvp.notSet")}
            </strong>
            . {t(settings.receptionId ? "hostRsvp.deadlineReceptionHelp" : "hostRsvp.deadlineHelp")}
          </p>
        </div>
      </div>

      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          void saveRsvpSettings(
            api,
            weddingId,
            settings.version,
            checkInPolicy,
            allowWalkIns,
            defaultLimit,
            allowRequests,
          )
            .then(() => cache.invalidateQueries({ queryKey: hostRsvpKeys.all(weddingId) }))
            .catch((cause) => setError(message(cause, t)))
            .finally(() => setSaving(false));
        }}
      >
        <fieldset
          className="space-y-4 rounded-2xl border bg-muted/20 p-4 sm:p-5"
          disabled={!editable || saving}
        >
          <legend className="px-1 text-sm font-semibold text-foreground">
            Quy định người đi cùng (+1) của tiệc
          </legend>

          {/* Control A: Default self-add limit per invitation (0..9) */}
          <div className="space-y-2 rounded-xl border bg-background p-3.5">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-foreground">
                1. Mặc định mỗi thiệp được tự thêm tối đa (không cần duyệt)
              </p>
              <p className="text-xs text-muted-foreground">
                Áp dụng cho mọi thiệp không có thiết lập riêng. Tổng số khách trên một thiệp tối đa 10 người.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {([0, 1, 2, 3, 5] as const).map((preset) => {
                const active = defaultLimit === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDefaultLimit(preset)}
                    className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-semibold transition ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    {preset === 0 ? "0 · Không tự thêm" : `+${preset} người`}
                  </button>
                );
              })}
              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>Khác:</span>
                <input
                  type="number"
                  min={0}
                  max={9}
                  aria-label="Mặc định số người tự thêm mỗi thiệp"
                  value={defaultLimit}
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);
                    if (Number.isNaN(parsed)) {
                      setDefaultLimit(0);
                      return;
                    }
                    setDefaultLimit(Math.max(0, Math.min(9, parsed)));
                  }}
                  className="h-8 w-14 rounded-lg border border-border bg-background px-2 text-center text-xs font-semibold text-foreground tabular-nums"
                />
              </label>
            </div>
          </div>

          {/* Control B: Allow extra requests beyond limit */}
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-background p-3.5 text-sm transition hover:bg-muted/30">
            <input
              type="checkbox"
              checked={allowRequests}
              onChange={(event) => setAllowRequests(event.target.checked)}
              className="mt-1 size-4 accent-primary"
            />
            <span className="space-y-0.5">
              <span className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                <span>2. Cho phép khách gửi yêu cầu xin thêm vượt mức (chờ bạn duyệt)</span>
                {defaultLimit === 0 && allowRequests && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                    Mặc định an toàn cưới VN
                  </span>
                )}
              </span>
              <span className="block text-xs text-muted-foreground">
                Khi bật, khách muốn thêm vượt hạn mức sẽ gửi yêu cầu để bạn duyệt tay. Khi tắt, nút thêm người sẽ ẩn ngay khi thiệp hết suất.
              </span>
            </span>
          </label>

          {/* Live summary of active 2X combination */}
          <div className="rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs text-foreground">
            <strong className="font-semibold text-primary">Đang áp dụng: </strong>
            <span>{summaryText}</span>
          </div>

          {/* Rule 1A Override Warning Banner */}
          {(settings.overrideInvitationCount ?? 0) > 0 && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Lưu ý: Hiện có {settings.overrideInvitationCount} thiệp đang có hạn mức thêm người thiết lập riêng.
                </p>
                {settings.overrideSamples && settings.overrideSamples.length > 0 && (
                  <p className="text-amber-900">
                    Gồm:{" "}
                    {settings.overrideSamples
                      .map((s) => `${s.recipientName} (+${s.additionalGuestLimitOverride})`)
                      .join(", ")}
                    {settings.overrideInvitationCount > settings.overrideSamples.length
                      ? ` và ${settings.overrideInvitationCount - settings.overrideSamples.length} thiệp khác`
                      : ""}
                    . Các thiệp này vẫn giữ hạn mức riêng, không bị ghi đè khi bạn đổi cài đặt chung của tiệc.
                  </p>
                )}
              </div>
            </div>
          )}
        </fieldset>

        <fieldset className="space-y-3" disabled={!editable || saving}>
          <legend className="text-sm font-semibold text-foreground">
            {t("hostRsvp.checkInPolicy")}
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm transition ${
                checkInPolicy === "REQUIRED"
                  ? "border-primary bg-primary/5 ring-1 ring-primary/15"
                  : "border-border bg-background hover:bg-muted/30"
              }`}
            >
              <input
                type="radio"
                name="checkin-policy"
                value="REQUIRED"
                checked={checkInPolicy === "REQUIRED"}
                onChange={() => setCheckInPolicy("REQUIRED")}
                className="mt-1 accent-primary"
              />
              <span className="space-y-0.5">
                <span className="block font-semibold text-foreground">
                  {t("hostRsvp.checkInRequired")}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {t("hostRsvp.checkInRequiredHelp")}
                </span>
              </span>
            </label>
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm transition ${
                checkInPolicy === "OPTIONAL"
                  ? "border-primary bg-primary/5 ring-1 ring-primary/15"
                  : "border-border bg-background hover:bg-muted/30"
              }`}
            >
              <input
                type="radio"
                name="checkin-policy"
                value="OPTIONAL"
                checked={checkInPolicy === "OPTIONAL"}
                onChange={() => setCheckInPolicy("OPTIONAL")}
                className="mt-1 accent-primary"
              />
              <span className="space-y-0.5">
                <span className="block font-semibold text-foreground">
                  {t("hostRsvp.checkInOptional")}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {t("hostRsvp.checkInOptionalHelp")}
                </span>
              </span>
            </label>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border bg-background p-4 text-sm transition hover:bg-muted/30">
            <input
              type="checkbox"
              checked={allowWalkIns}
              onChange={(event) => setAllowWalkIns(event.target.checked)}
              className="mt-1 size-4 accent-primary"
            />
            <span className="space-y-0.5">
              <span className="block font-semibold text-foreground">
                {t("hostRsvp.allowWalkIns")}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t("hostRsvp.allowWalkInsHelp")}
              </span>
            </span>
          </label>
          <p className="text-xs text-muted-foreground">{t("hostRsvp.checkInPolicyLockedHelp")}</p>
        </fieldset>

        {editable && (
          <div className="flex items-center justify-end border-t pt-4">
            <Button disabled={saving || !hasChanges} type="submit" className="rounded-full px-6">
              {saving ? t("hostRsvp.saving") : t("hostRsvp.saveSettings")}
            </Button>
          </div>
        )}
      </form>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
          {error}
        </p>
      )}
    </section>
  );
}
