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
  BellRing,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FlaskConical,
  Inbox,
  LayoutGrid,
  Lock,
  Search,
  Settings2,
  ShieldCheck,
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
  formatCapacityTone,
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
  remindersHref,
  overviewHref,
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
  const capacityTone = stats ? formatCapacityTone(stats.capacity) : "unlimited";
  const pendingChangeCount = stats?.needsAction.changeRequests ?? 0;
  const deadlineValue = settings.data?.rsvpDeadline ?? stats?.rsvpDeadline ?? null;
  const hasActiveFilters = Boolean(status || side || search.trim());

  return (
    <div className="space-y-6 pb-8">
      {/* Unified Warm Hero Header */}
      <header className="rounded-3xl border border-rose-200/60 bg-gradient-to-br from-rose-50/55 via-card to-card p-5 shadow-2xs sm:p-6 dark:border-rose-950/40 dark:from-rose-950/20">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <CalendarCheck2 className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  {t("hostRsvp.title")}
                </h1>
                {receptionName && (
                  <span className="inline-flex items-center rounded-full border border-border bg-background/90 px-3 py-0.5 text-xs font-semibold text-foreground">
                    {receptionName}
                  </span>
                )}
                {receptionPhase && (
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${PHASE_TONE[receptionPhase] ?? PHASE_TONE.NOT_OPEN}`}
                  >
                    {t(`hostRsvp.workspace.phase.${receptionPhase}`)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground sm:text-sm">
                <span>{t("hostRsvp.description")}</span>
                {deadlineValue && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground/80">
                    <CalendarClock className="size-3.5 text-primary" aria-hidden="true" />
                    {t("hostRsvp.deadlineLabel")}:{" "}
                    {formatDate(deadlineValue, language, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {receptionSwitcher}
            {overviewHref && (
              <Button asChild size="sm" variant="ghost" className="h-9 rounded-full text-xs">
                <Link href={overviewHref} onClick={onGuardNavigate}>
                  <LayoutGrid className="size-3.5" aria-hidden="true" />
                  <span>{t("hostRsvp.workspace.overview")}</span>
                </Link>
              </Button>
            )}
            {remindersHref && (
              <Button asChild size="sm" variant="outline" className="h-9 rounded-full text-xs">
                <Link href={remindersHref} onClick={onGuardNavigate}>
                  <BellRing className="size-3.5 text-primary" aria-hidden="true" />
                  <span>{t("hostRsvp.workspace.reminders")}</span>
                </Link>
              </Button>
            )}
            {requestsHref && (
              <Button
                asChild
                size="sm"
                variant={pendingChangeCount > 0 ? "default" : "outline"}
                className="h-9 gap-1.5 rounded-full text-xs"
              >
                <Link href={requestsHref} onClick={onGuardNavigate}>
                  <Inbox className="size-3.5" aria-hidden="true" />
                  <span>{t("hostRsvp.workspace.requests")}</span>
                  {pendingChangeCount > 0 && (
                    <span className="rounded-full bg-white/25 px-1.5 py-0.5 text-[11px] font-bold tabular-nums">
                      {formatNumber(pendingChangeCount, language)}
                    </span>
                  )}
                </Link>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={exporting}
              onClick={() => void download()}
              className="h-9 gap-1.5 rounded-full text-xs"
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span>{exporting ? t("hostRsvp.exporting") : t("hostRsvp.exportCsv")}</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Legacy external navigation slot (kept when passed directly by other callers) */}
      {navigation}

      {actionError && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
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

      {/* Interactive 4 KPI Cards + Segmented Response Progress Strip */}
      {stats && breakdown && (
        <section aria-label={t("hostRsvp.title")} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => applyQuickStatus("")}
              className={`rounded-2xl border bg-card p-4 text-left shadow-2xs transition hover:border-primary/40 hover:bg-muted/20 ${
                activeTab === "responses" && status === "" ? "ring-2 ring-primary/20" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>{t("hostRsvp.respondedInvitations")}</span>
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <strong className="text-2xl font-semibold tabular-nums text-foreground">
                  {formatNumber(breakdown.respondedCount, language)} /{" "}
                  {formatNumber(breakdown.totalInvited, language)}
                </strong>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                  {breakdown.respondedPct}%
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatNumber(stats.invitations.notResponded, language)}{" "}
                {t("hostRsvp.status.NOT_RESPONDED").toLocaleLowerCase()}
              </p>
            </button>

            <button
              type="button"
              onClick={() => applyQuickStatus("ATTENDING")}
              className={`rounded-2xl border bg-card p-4 text-left shadow-2xs transition hover:border-emerald-300 hover:bg-emerald-50/30 ${
                activeTab === "responses" && status === "ATTENDING"
                  ? "border-emerald-300 ring-2 ring-emerald-200"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>{t("hostRsvp.expectedGuests")}</span>
                <Users className="size-4 text-emerald-600" aria-hidden="true" />
              </div>
              <strong className="mt-2 block text-2xl font-semibold tabular-nums text-emerald-700">
                {formatNumber(stats.people.expected, language)}
              </strong>
              <p className="mt-1 text-xs text-muted-foreground">
                {stats.people.companions > 0
                  ? t("hostRsvp.companionsIncluded", {
                      count: stats.people.companions,
                    })
                  : `${formatNumber(stats.invitations.attending, language)} ${t("hostRsvp.status.ATTENDING").toLocaleLowerCase()}`}
              </p>
            </button>

            <div
              className={`rounded-2xl border bg-card p-4 shadow-2xs ${
                capacityTone === "over"
                  ? "border-rose-300 bg-rose-50/40"
                  : capacityTone === "warning"
                    ? "border-amber-300 bg-amber-50/40"
                    : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>{t("hostRsvp.capacityRemaining")}</span>
                <ShieldCheck
                  className={`size-4 ${
                    capacityTone === "over"
                      ? "text-rose-600"
                      : capacityTone === "warning"
                        ? "text-amber-600"
                        : "text-sky-600"
                  }`}
                  aria-hidden="true"
                />
              </div>
              <strong
                className={`mt-2 block text-2xl font-semibold tabular-nums ${
                  capacityTone === "over"
                    ? "text-rose-700"
                    : capacityTone === "warning"
                      ? "text-amber-800"
                      : "text-foreground"
                }`}
              >
                {(stats.capacity.allocationRemaining ?? stats.capacity.remaining) === null
                  ? t("hostRsvp.unlimited")
                  : formatNumber(
                      stats.capacity.allocationRemaining ?? stats.capacity.remaining ?? 0,
                      language,
                    )}
              </strong>
              <p className="mt-1 text-xs text-muted-foreground">
                {stats.people.maybe > 0
                  ? t("hostRsvp.maybeShort", { count: stats.people.maybe })
                  : stats.capacity.max !== null
                    ? `/ ${formatNumber(stats.capacity.max, language)}`
                    : t("hostRsvp.unlimited")}
              </p>
            </div>

            <button
              type="button"
              onClick={() => applyQuickStatus("NEEDS_ACTION")}
              className={`rounded-2xl border p-4 text-left shadow-2xs transition ${
                stats.needsAction.invitations > 0
                  ? "border-amber-200 bg-amber-50/45 hover:border-amber-300 hover:bg-amber-50/80"
                  : "bg-card hover:border-border hover:bg-muted/20"
              } ${activeTab === "responses" && status === "NEEDS_ACTION" ? "ring-2 ring-amber-300" : ""}`}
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
                className={`mt-2 block text-2xl font-semibold tabular-nums ${
                  stats.needsAction.invitations > 0 ? "text-amber-800" : "text-foreground"
                }`}
              >
                {formatNumber(stats.needsAction.invitations, language)}
              </strong>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatNumber(stats.needsAction.changeRequests, language)}{" "}
                {t("hostRsvp.pendingChange").toLocaleLowerCase()} ·{" "}
                {formatNumber(stats.needsAction.overLimit, language)}{" "}
                {t("hostRsvp.overLimitBadge").toLocaleLowerCase()}
              </p>
            </button>
          </div>

          {/* Multi-color Segmented Response Breakdown */}
          {breakdown.totalInvited > 0 && (
            <div className="rounded-2xl border bg-card/80 px-4 py-3.5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <span className="inline-flex items-center gap-1.5 text-emerald-800">
                    <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" />
                    <strong className="tabular-nums">
                      {formatNumber(stats.invitations.attending, language)}
                    </strong>{" "}
                    {t("hostRsvp.status.ATTENDING")}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-800">
                    <span className="size-2 rounded-full bg-amber-400" aria-hidden="true" />
                    <strong className="tabular-nums">
                      {formatNumber(stats.invitations.maybe, language)}
                    </strong>{" "}
                    {t("hostRsvp.status.MAYBE")}
                    {stats.people.maybe > 0 && (
                      <span className="text-muted-foreground">
                        ({formatNumber(stats.people.maybe, language)})
                      </span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <span className="size-2 rounded-full bg-slate-400" aria-hidden="true" />
                    <strong className="tabular-nums">
                      {formatNumber(stats.invitations.declined, language)}
                    </strong>{" "}
                    {t("hostRsvp.status.DECLINED")}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span className="size-2 rounded-full bg-muted-foreground/30" aria-hidden="true" />
                    <strong className="tabular-nums">
                      {formatNumber(stats.invitations.notResponded, language)}
                    </strong>{" "}
                    {t("hostRsvp.status.NOT_RESPONDED")}
                  </span>
                  {stats.lockedGuests > 0 && (
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <Lock className="size-3" aria-hidden="true" />
                      {formatNumber(stats.lockedGuests, language)} {t("hostRsvp.locked")}
                    </span>
                  )}
                </div>
                <span className="font-semibold text-foreground tabular-nums">
                  {t("hostRsvp.respondedRateLabel", { percent: breakdown.respondedPct })}
                </span>
              </div>
              <div
                className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-muted"
                aria-hidden="true"
              >
                {breakdown.attendingPct > 0 && (
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${breakdown.attendingPct}%` }}
                  />
                )}
                {breakdown.maybePct > 0 && (
                  <div
                    className="h-full bg-amber-400 transition-all duration-300"
                    style={{ width: `${breakdown.maybePct}%` }}
                  />
                )}
                {breakdown.declinedPct > 0 && (
                  <div
                    className="h-full bg-slate-400 transition-all duration-300"
                    style={{ width: `${breakdown.declinedPct}%` }}
                  />
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Clean 2-Tab Segmented Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div
          role="tablist"
          aria-label={t("hostRsvp.tabsLabel")}
          className="inline-flex flex-wrap gap-1 rounded-2xl bg-muted/65 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "responses"}
            onClick={() => setActiveTab("responses")}
            className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${
              activeTab === "responses"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Users className="size-4" aria-hidden="true" />
            <span>{t("hostRsvp.tabResponses")}</span>
            {breakdown && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary tabular-nums">
                {formatNumber(breakdown.totalInvited, language)}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "rules"}
            onClick={() => setActiveTab("rules")}
            className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${
              activeTab === "rules"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Settings2 className="size-4" aria-hidden="true" />
            <span>{t("hostRsvp.tabRules")}</span>
            {settings.data && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                {!settings.data.allowExtraSlotRequests
                  ? "Tắt xin thêm suất"
                  : settings.data.autoApproveExtraLimit > 0
                    ? t("hostRsvp.autoApproveBadge", { count: settings.data.autoApproveExtraLimit })
                    : t("hostRsvp.autoApproveManualBadge")}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* TAB 1: GUEST RESPONSES (Default) */}
      {activeTab === "responses" && (
        <section className="space-y-4" aria-label={t("hostRsvp.invitationList")}>
          {/* Quick Status Filter Pills with Live Counts */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("hostRsvp.filterStatus")}>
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
                      {t(item.labelKey)}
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
          {guests.isError && <ErrorState error={guests.error} retry={() => void guests.refetch()} />}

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
                  {/* Desktop Table */}
                  <div className="hidden overflow-hidden rounded-2xl border bg-card shadow-2xs md:block">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="px-4 py-3 font-semibold">{t("hostRsvp.columns.recipient")}</th>
                          <th className="px-4 py-3 font-semibold">{t("hostRsvp.columns.status")}</th>
                          <th className="px-4 py-3 font-semibold">{t("hostRsvp.columns.attending")}</th>
                          <th className="px-4 py-3 text-right font-semibold">
                            {t("hostRsvp.columns.actions")}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {guests.data.items.map((guest) => {
                          const isSelected = selected?.guestId === guest.guestId;
                          return (
                            <tr
                              key={guest.guestId}
                              data-selected={isSelected ? "true" : undefined}
                              onClick={() => setSelected(guest)}
                              className={`cursor-pointer transition-colors ${
                                isSelected ? "bg-primary/5" : "hover:bg-muted/35"
                              }`}
                            >
                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-3">
                                  <div
                                    aria-hidden="true"
                                    className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${avatarTone(guest.rsvpStatus)}`}
                                  >
                                    {rsvpGuestInitials(guest.recipientName)}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-foreground">
                                      {guest.recipientName}
                                    </p>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                      <span>
                                        {t(`planning.sideValues.${guest.side}`, {
                                          defaultValue: guest.side,
                                        })}
                                        {guest.groupName ? ` · ${guest.groupName}` : ""}
                                      </span>
                                      {guest.dietaryNote && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800">
                                          <Utensils className="size-2.5" aria-hidden="true" />
                                          {t("hostRsvp.dietaryShort")}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3.5">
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
                                  {guest.locked && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                                      <Lock className="size-2.5" aria-hidden="true" />
                                      {t("hostRsvp.locked")}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="space-y-0.5">
                                  <p
                                    className={`font-semibold tabular-nums ${
                                      guest.overLimit ? "text-amber-800" : "text-foreground"
                                    }`}
                                  >
                                    {t("hostRsvp.placesOfMax", {
                                      people: formatNumber(guest.people, language),
                                      max: formatNumber(guest.maxPeople, language),
                                    })}
                                  </p>
                                  {guest.maybePeople > 0 && (
                                    <p className="text-xs text-amber-800 tabular-nums">
                                      {t("hostRsvp.maybeShort", {
                                        count: guest.maybePeople,
                                      })}
                                    </p>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setSelected(guest);
                                  }}
                                  className="h-8 gap-1 rounded-full px-3 text-xs font-medium text-primary hover:bg-primary/10"
                                >
                                  <span>{t("hostRsvp.viewDetailsShort")}</span>
                                  <ChevronRight className="size-3.5" aria-hidden="true" />
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Friendly Card List */}
                  <ul className="space-y-2.5 md:hidden" role="list">
                    {guests.data.items.map((guest) => (
                      <li key={guest.guestId}>
                        <button
                          type="button"
                          onClick={() => setSelected(guest)}
                          className="w-full rounded-2xl border bg-card p-4 text-left shadow-2xs transition hover:border-primary/40"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <div
                                aria-hidden="true"
                                className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${avatarTone(guest.rsvpStatus)}`}
                              >
                                {rsvpGuestInitials(guest.recipientName)}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-foreground">
                                  {guest.recipientName}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {t(`planning.sideValues.${guest.side}`, {
                                    defaultValue: guest.side,
                                  })}
                                  {guest.groupName ? ` · ${guest.groupName}` : ""}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusPillTone(guest.rsvpStatus)}`}
                            >
                              {t(`hostRsvp.status.${guest.rsvpStatus}`, {
                                defaultValue: guest.rsvpStatus,
                              })}
                            </span>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs">
                            <span className="font-medium text-foreground tabular-nums">
                              {t("hostRsvp.placesOfMax", {
                                people: formatNumber(guest.people, language),
                                max: formatNumber(guest.maxPeople, language),
                              })}
                              {guest.maybePeople > 0
                                ? ` · ${t("hostRsvp.maybeShort", { count: guest.maybePeople })}`
                                : ""}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {guest.pendingRequest && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                  {t("hostRsvp.pendingChange")}
                                </span>
                              )}
                              {guest.overLimit && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                  {t("hostRsvp.overLimitBadge")}
                                </span>
                              )}
                              <ChevronRight
                                className="size-4 text-muted-foreground"
                                aria-hidden="true"
                              />
                            </div>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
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
  const [limit, setLimit] = useState(settings.autoApproveExtraLimit);
  const [checkInPolicy, setCheckInPolicy] = useState(settings.rsvpCheckInPolicy);
  const [allowWalkIns, setAllowWalkIns] = useState(settings.allowWalkIns);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const quickLimits = [0, 1, 2, 3, 5] as const;
  const hasChanges =
    limit !== settings.autoApproveExtraLimit ||
    checkInPolicy !== settings.rsvpCheckInPolicy ||
    allowWalkIns !== settings.allowWalkIns;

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
            settings.plusOneLimit,
            checkInPolicy,
            allowWalkIns,
            limit,
          )
            .then(() => cache.invalidateQueries({ queryKey: hostRsvpKeys.all(weddingId) }))
            .catch((cause) => setError(message(cause, t)))
            .finally(() => setSaving(false));
        }}
      >
        <fieldset
          className="space-y-3 rounded-2xl border bg-muted/20 p-4 sm:p-5"
          disabled={!editable || saving}
        >
          <legend className="px-1 text-sm font-semibold text-foreground">
            Ngưỡng tự động duyệt người đi cùng
          </legend>
          {!settings.allowExtraSlotRequests && (
            <p className="rounded-xl border border-amber-300/80 bg-amber-50/90 px-3 py-2 text-xs text-amber-900">
              Tiệc này đang tắt công tắc <strong>&ldquo;Cho phép khách xin thêm suất&rdquo;</strong>{" "}
              nên khách không thể tự thêm người đi cùng dù ngưỡng bên dưới lớn hơn 0. Hãy bật lại
              trong phần cài đặt tiệc nếu bạn muốn áp dụng.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {quickLimits.map((preset) => {
              const active = limit === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLimit(preset)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  }`}
                >
                  <span>
                    {preset === 0
                      ? "0 · Duyệt tay hết"
                      : preset === 2
                        ? "2 người · Khuyên dùng"
                        : `${preset} người`}
                  </span>
                </button>
              );
            })}
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Tùy chỉnh:</span>
              <input
                type="number"
                min={0}
                max={20}
                aria-label="Ngưỡng tự động duyệt người đi cùng"
                value={limit}
                onChange={(event) => {
                  const parsed = Number.parseInt(event.target.value, 10);
                  if (Number.isNaN(parsed)) {
                    setLimit(0);
                    return;
                  }
                  setLimit(Math.max(0, Math.min(20, parsed)));
                }}
                className="h-9 w-16 rounded-lg border border-border bg-background px-2 text-center text-sm font-semibold text-foreground tabular-nums"
              />
            </label>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {limit === 0
              ? "Mọi người đi cùng phát sinh ngoài suất đã mời đều chuyển về mục Cần duyệt kèm lời nhắn tinh tế để cô dâu chú rể xem và sắp xếp bàn."
              : `Khách thêm tối đa ${limit} người đi cùng sẽ được tự động duyệt ngay (nếu hội trường còn chỗ và tổng nhóm ≤ 12). Từ người thứ ${limit + 1} trở lên sẽ tự động báo cô dâu chú rể duyệt và gửi lời nhắn tinh tế cho khách.`}
          </p>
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
            <Button
              disabled={saving || !hasChanges}
              type="submit"
              className="rounded-full px-6"
            >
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
