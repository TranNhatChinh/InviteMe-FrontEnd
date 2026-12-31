"use client";

import { planErrorMessage } from "@/shared/lib/plan-error";
import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BellRing,
  CalendarClock,
  Clock3,
  History,
  Inbox,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { ConfirmDialog } from "@/shared/feedback/confirm-dialog";
import { EmptyState } from "@/shared/feedback/empty-state";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/ui/button";
import { useLocale } from "@/i18n/language-context";
// eslint-disable-next-line architecture/boundaries -- RSVP reminder limits use the shared wedding plan entitlement contract.
import {
  canSendManualReminder,
  FeatureLimitNotice,
  planEntitlementState,
  useWeddingPlan,
} from "@/features/plans";
import {
  getRsvpReminderSummary,
  listRsvpReminders,
  previewRsvpReminders,
  retryRsvpReminder,
  rsvpReminderKeys,
  saveRsvpReminderSettings,
  sendRsvpReminders,
  type RsvpReminderKind,
  type RsvpReminderPreview,
  type RsvpReminderStatus,
} from "../api/rsvp-reminders.api";
import { listRsvpGuests } from "../api/host-rsvp.api";

const fieldClass =
  "h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/15 sm:text-sm";

function formatDate(value: string | null, timezone: string, language: "vi" | "en", notSet: string) {
  if (!value) return notSet;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return notSet;
  return new Intl.DateTimeFormat(language === "en" ? "en-US" : "vi-VN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(date);
}

function guestInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  const first = parts[0]?.[0] ?? "";
  const last = parts[parts.length - 1]?.[0] ?? "";
  return `${first}${last}`.toUpperCase();
}

function errorMessage(error: unknown, t: (key: string) => string, language: "vi" | "en") {
  if (!(error instanceof ApiError)) return t("reminder.errors.generic");
  if (error.backendCode === "PLAN_LIMIT_REACHED")
    return planErrorMessage(error, language) ?? t("reminder.errors.planLimit");
  if (error.backendCode === "EMAIL_NOT_CONFIGURED") return t("reminder.errors.emailUnavailable");
  if (error.backendCode === "RSVP_REMINDER_NOT_FAILED")
    return t("reminder.errors.retryUnavailable");
  if (error.backendCode === "RSVP_REMINDER_NOT_ELIGIBLE")
    return t("reminder.errors.retryNotEligible");
  if (error.backendCode === "WEDDING_SCOPE_REQUIRED")
    return t("reminder.errors.weddingWideRequired");
  if (error.status === 403) return t("reminder.errors.forbidden");
  if (error.status === 422) return t("reminder.errors.invalidRequest");
  return t("reminder.errors.generic");
}

const HISTORY_STATUS_FILTERS: ReadonlyArray<RsvpReminderStatus | ""> = [
  "",
  "SENT",
  "PENDING",
  "FAILED",
  "CANCELLED",
];

export type ReminderWorkspaceView = "manage" | "history";

export function RsvpReminderCenter({
  weddingId,
  showHeader = true,
  initialView = "manage",
}: {
  weddingId: string;
  showHeader?: boolean;
  initialView?: ReminderWorkspaceView;
}) {
  const { t } = useTranslation("guests");
  const { language } = useLocale();
  const { api } = useRuntime();
  const cache = useQueryClient();
  const { can, isOwner, isWeddingWide } = usePermission();
  const { t: tPlans } = useTranslation("plans");
  const hasWeddingWideRsvp = can("RSVP_VIEW") && isWeddingWide("RSVP_VIEW");
  const canManage = can("INVITATION_SEND") && isWeddingWide("INVITATION_SEND");
  const plan = useWeddingPlan(weddingId, hasWeddingWideRsvp);
  const [activeView, setActiveView] = useState<ReminderWorkspaceView>(initialView);
  const [status, setStatus] = useState<RsvpReminderStatus | "">("");
  const [kind, setKind] = useState<RsvpReminderKind | "">("");
  const [guestSearch, setGuestSearch] = useState("");
  const [guestId, setGuestId] = useState("");
  const [selectedGuestLabel, setSelectedGuestLabel] = useState("");
  const [guestPopoverOpen, setGuestPopoverOpen] = useState(false);
  const [pageNumber, setPageNumber] = useState(1);
  const [preview, setPreview] = useState<RsvpReminderPreview | null>(null);
  const [previewSearch, setPreviewSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState<"settings" | "preview" | "send" | "retry" | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const filters = useMemo(
    () => ({
      status: status || undefined,
      kind: kind || undefined,
      guestId: guestId || undefined,
      page: pageNumber,
      pageSize: 25,
    }),
    [guestId, kind, pageNumber, status],
  );
  const summaryQuery = useQuery({
    queryKey: rsvpReminderKeys.summary(weddingId),
    queryFn: ({ signal }) => getRsvpReminderSummary(api, weddingId, signal),
    enabled: hasWeddingWideRsvp,
  });
  const historyQuery = useQuery({
    queryKey: rsvpReminderKeys.history(weddingId, filters),
    queryFn: ({ signal }) => listRsvpReminders(api, weddingId, filters, signal),
    enabled: hasWeddingWideRsvp,
  });
  const guestOptionsQuery = useQuery({
    queryKey: ["host-rsvp", weddingId, "reminder-guest-filter", guestSearch.trim()],
    queryFn: ({ signal }) =>
      listRsvpGuests(api, weddingId, { search: guestSearch.trim(), page: 1, pageSize: 20 }, signal),
    enabled: hasWeddingWideRsvp && guestSearch.trim().length >= 2 && !guestId,
  });
  const summary = summaryQuery.data;
  const history = historyQuery.data;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedCount = selectedIds.length;
  const filteredEligible = useMemo(() => {
    const eligible = preview?.eligible ?? [];
    const term = previewSearch.trim().toLowerCase();
    if (!term) return eligible;
    return eligible.filter(
      (guest) =>
        guest.recipientName.toLowerCase().includes(term) ||
        guest.email.toLowerCase().includes(term),
    );
  }, [preview?.eligible, previewSearch]);
  const allFilteredEligibleSelected =
    filteredEligible.length > 0 &&
    filteredEligible.every((guest) => selectedSet.has(guest.guestId));
  const someFilteredEligibleSelected =
    !allFilteredEligibleSelected &&
    filteredEligible.some((guest) => selectedSet.has(guest.guestId));

  const totalTrackedReminders = summary
    ? summary.counts.sent +
      summary.counts.pending +
      summary.counts.failed +
      summary.counts.cancelled
    : (history?.totalCount ?? 0);

  const planUnavailable = plan.isError || (!plan.isPending && !plan.data);
  const automaticGate =
    !planUnavailable && plan.data ? planEntitlementState(plan.data, "reminderRounds") : null;
  const manualAllowed =
    !planUnavailable && !plan.isPending && plan.data ? canSendManualReminder(plan.data) : false;
  const retryAllowed =
    canManage &&
    Boolean(summary?.emailConfigured) &&
    !planUnavailable &&
    !plan.isPending &&
    Boolean(plan.data) &&
    !automaticGate?.locked;
  const manualLimit = plan.data?.limits.reminderRounds;
  const manualUsage = plan.data?.usage.reminderRounds;
  const manualUsageText =
    !planUnavailable && plan.data && manualLimit === null
      ? t("reminder.unlimitedManualQuota")
      : !planUnavailable && plan.data && manualLimit !== undefined && manualLimit !== null
        ? t("reminder.manualQuota", { used: manualUsage, limit: manualLimit })
        : null;

  if (!hasWeddingWideRsvp)
    return (
      <EmptyState
        title={t("reminder.weddingWideTitle")}
        description={t("reminder.weddingWideDescription")}
      />
    );

  async function refreshAfterChange() {
    await Promise.all([
      cache.invalidateQueries({ queryKey: rsvpReminderKeys.all(weddingId) }),
      cache.invalidateQueries({ queryKey: ["host-rsvp", weddingId] }),
    ]);
  }

  async function toggleAutomatic() {
    if (!summary || !canManage || busy) return;
    if (!summary.autoEnabled && !summary.emailConfigured) return;
    if (
      !summary.autoEnabled &&
      (plan.isPending || planUnavailable || !plan.data || automaticGate?.locked)
    )
      return;
    setBusy("settings");
    setActionError("");
    setNotice("");
    try {
      const updated = await saveRsvpReminderSettings(api, weddingId, !summary.autoEnabled);
      cache.setQueryData(rsvpReminderKeys.summary(weddingId), updated);
      setNotice(updated.autoEnabled ? t("reminder.enabledNotice") : t("reminder.disabledNotice"));
      await refreshAfterChange();
    } catch (error) {
      setActionError(errorMessage(error, t, language));
      if (error instanceof ApiError && error.backendCode === "PLAN_LIMIT_REACHED")
        await cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    } finally {
      setBusy(null);
    }
  }

  async function loadPreview() {
    if (!canManage || busy) return;
    setBusy("preview");
    setActionError("");
    setNotice("");
    try {
      const result = await previewRsvpReminders(api, weddingId);
      setPreview(result);
      setPreviewSearch("");
      setSelectedIds([]);
    } catch (error) {
      setActionError(errorMessage(error, t, language));
      if (error instanceof ApiError && error.backendCode === "PLAN_LIMIT_REACHED")
        await cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    } finally {
      setBusy(null);
    }
  }

  async function sendSelected() {
    if (
      !canManage ||
      !manualAllowed ||
      !summary?.emailConfigured ||
      !preview ||
      selectedIds.length === 0 ||
      busy
    )
      return;
    setBusy("send");
    setActionError("");
    setNotice("");
    try {
      const result = await sendRsvpReminders(api, weddingId, selectedIds);
      setNotice(
        result.queued
          ? t("reminder.queuedNotice", {
              count: result.queued,
              date: formatDate(
                result.sendAt,
                summary?.timezone ?? "Asia/Ho_Chi_Minh",
                language,
                t("reminder.notSet"),
              ),
            })
          : t("reminder.noneQueuedNotice"),
      );
      setPreview({ sendAt: result.sendAt, eligible: [], skipped: result.skipped });
      setSelectedIds([]);
      await refreshAfterChange();
    } catch (error) {
      setActionError(errorMessage(error, t, language));
      if (error instanceof ApiError && error.backendCode === "PLAN_LIMIT_REACHED")
        await cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    } finally {
      setBusy(null);
    }
  }

  async function retryFailed(reminderId: string) {
    if (!canManage || !retryAllowed || busy) return;
    setBusy("retry");
    setRetryingId(reminderId);
    setActionError("");
    setNotice("");
    try {
      const result = await retryRsvpReminder(api, weddingId, reminderId);
      setNotice(
        t("reminder.retryQueuedNotice", {
          date: formatDate(
            result.sendAt,
            summary?.timezone ?? "Asia/Ho_Chi_Minh",
            language,
            t("reminder.notSet"),
          ),
        }),
      );
      await refreshAfterChange();
    } catch (error) {
      setActionError(errorMessage(error, t, language));
      if (error instanceof ApiError && error.backendCode === "PLAN_LIMIT_REACHED")
        await cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    } finally {
      setBusy(null);
      setRetryingId(null);
    }
  }

  function toggleGuest(targetGuestId: string, checked: boolean) {
    setSelectedIds((current) =>
      checked
        ? [...new Set([...current, targetGuestId])]
        : current.filter((id) => id !== targetGuestId),
    );
  }

  function toggleSelectAllFiltered() {
    if (allFilteredEligibleSelected) {
      const visibleIds = new Set(filteredEligible.map((guest) => guest.guestId));
      setSelectedIds((current) => current.filter((id) => !visibleIds.has(id)));
      return;
    }
    setSelectedIds((current) => [
      ...new Set([...current, ...filteredEligible.map((guest) => guest.guestId)]),
    ]);
  }

  function selectStatusFilter(nextStatus: RsvpReminderStatus | "") {
    setStatus(nextStatus);
    setPageNumber(1);
  }

  function openFailedHistory() {
    setStatus("FAILED");
    setPageNumber(1);
    setActiveView("history");
  }

  function changeKind(event: FormEvent<HTMLSelectElement>) {
    setKind(event.currentTarget.value as RsvpReminderKind | "");
    setPageNumber(1);
  }

  function changeGuestSearch(value: string) {
    setGuestSearch(value);
    setGuestId("");
    setSelectedGuestLabel("");
    setGuestPopoverOpen(true);
    setPageNumber(1);
  }

  function pickGuestFilter(id: string, label: string) {
    setGuestId(id);
    setSelectedGuestLabel(label);
    setGuestSearch("");
    setGuestPopoverOpen(false);
    setPageNumber(1);
  }

  function clearGuestFilter() {
    setGuestId("");
    setSelectedGuestLabel("");
    setGuestSearch("");
    setGuestPopoverOpen(false);
    setPageNumber(1);
  }

  return (
    <div
      className="space-y-4"
      data-reception-saving={busy !== null}
      data-reception-dirty={selectedCount > 0}
    >
      {showHeader && (
        <PageHeader title={t("reminder.title")} description={t("reminder.description")} />
      )}

      {actionError && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {actionError}
        </p>
      )}
      {notice && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {notice}
        </p>
      )}
      {planUnavailable && (
        <FeatureLimitNotice
          status="unavailable"
          title={t("reminder.planUnknownTitle")}
          description={t("reminder.planUnknownDescription")}
          retryLabel={tPlans("gate.retry")}
          onRetry={() => void plan.refetch()}
        />
      )}
      {summaryQuery.isPending && <LoadingState label={t("reminder.loadingSettings")} />}
      {summaryQuery.isError && (
        <ErrorState error={summaryQuery.error} retry={() => void summaryQuery.refetch()} />
      )}

      {summary && (
        <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xs">
          {/* Unified Top Command Bar: 2-Tab Segmented Switcher + Slim Inline Summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-muted/15 px-4 py-3 sm:px-5">
            <div
              role="tablist"
              aria-label={t("reminder.title")}
              className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted/70 p-1"
            >
              <button
                type="button"
                role="tab"
                data-testid="reminder-tab-manage"
                aria-selected={activeView === "manage"}
                onClick={() => setActiveView("manage")}
                className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition sm:text-sm ${
                  activeView === "manage"
                    ? "bg-background text-foreground shadow-xs ring-1 ring-border/70"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <BellRing className="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span>{t("reminder.tabManage")}</span>
              </button>

              <button
                type="button"
                role="tab"
                data-testid="reminder-tab-history"
                aria-selected={activeView === "history"}
                onClick={() => setActiveView("history")}
                className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition sm:text-sm ${
                  activeView === "history"
                    ? "bg-background text-foreground shadow-xs ring-1 ring-border/70"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <History className="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span>{t("reminder.tabHistory")}</span>
                {totalTrackedReminders > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                      summary.counts.failed > 0
                        ? "bg-rose-100 text-rose-800"
                        : "bg-background/80 text-muted-foreground"
                    }`}
                  >
                    {totalTrackedReminders}
                  </span>
                )}
              </button>
            </div>

            <div
              data-testid="rsvp-reminder-summary-bar"
              className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-muted-foreground"
            >
              <span>
                <strong className="font-semibold text-foreground tabular-nums">
                  {summary.notResponded}
                </strong>{" "}
                {t("reminder.inlineNotResponded")}
              </span>
              <span className="text-border" aria-hidden="true">
                ·
              </span>
              <span className={summary.canRemindNow > 0 ? "text-primary" : ""}>
                <strong className="font-semibold tabular-nums">{summary.canRemindNow}</strong>{" "}
                {t("reminder.inlineReady")}
              </span>
              <span className="text-border" aria-hidden="true">
                ·
              </span>
              <span className="text-emerald-700 dark:text-emerald-400">
                <strong className="font-semibold tabular-nums">{summary.counts.sent}</strong>{" "}
                {t("reminder.inlineSent")}
              </span>
              {summary.counts.failed > 0 && (
                <button
                  type="button"
                  onClick={openFailedHistory}
                  className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200/80 transition hover:bg-rose-100"
                >
                  <AlertCircle className="size-3" aria-hidden="true" />
                  <span className="tabular-nums">
                    {summary.counts.failed} {t("reminder.inlineFailed")}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Contextual Top Alerts (only shown when actually blocked/unconfigured) */}
          {(automaticGate?.locked || !summary.emailConfigured) && (
            <div className="space-y-2.5 border-b border-border/60 bg-muted/10 px-5 py-3.5 sm:px-6">
              {automaticGate?.locked && (
                <FeatureLimitNotice
                  title={t("reminder.autoPlanTitle")}
                  description={
                    isOwner
                      ? t("reminder.autoPlanOwnerDescription")
                      : t("reminder.autoPlanContactOwner")
                  }
                  variant="compact"
                  upgradeHref={
                    isOwner ? `/weddings/${encodeURIComponent(weddingId)}/plan` : undefined
                  }
                  upgradeLabel={isOwner ? tPlans("gate.viewPlans") : undefined}
                />
              )}
              {!summary.emailConfigured && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 sm:text-sm"
                >
                  <Mail className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <p>{t("reminder.emailNotConfigured")}</p>
                </div>
              )}
            </div>
          )}

          {activeView === "manage" ? (
            <div className="divide-y divide-border/70">
              {/* SECTION 1: Compact Automatic Schedule Strip */}
              <section
                className="space-y-3.5 px-5 py-5 sm:px-6"
                aria-labelledby="reminder-settings-heading"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2
                      id="reminder-settings-heading"
                      className="text-sm font-semibold sm:text-base"
                    >
                      {t("reminder.automaticTitle")}
                    </h2>
                    <span
                      data-testid="auto-reminder-status-badge"
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        summary.autoEnabled
                          ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      <span
                        className={`size-1.5 rounded-full ${
                          summary.autoEnabled ? "bg-emerald-500" : "bg-muted-foreground/50"
                        }`}
                        aria-hidden="true"
                      />
                      <span>
                        {summary.autoEnabled
                          ? t("reminder.autoOnBadge")
                          : t("reminder.autoOffBadge")}
                      </span>
                    </span>
                  </div>

                  {canManage ? (
                    <Button
                      type="button"
                      size="sm"
                      variant={summary.autoEnabled ? "outline" : "default"}
                      className="h-8 gap-1.5 rounded-full px-3.5 text-xs font-semibold"
                      onClick={() => void toggleAutomatic()}
                      disabled={
                        busy !== null ||
                        (!summary.autoEnabled &&
                          (!summary.emailConfigured ||
                            plan.isPending ||
                            planUnavailable ||
                            !plan.data ||
                            Boolean(automaticGate?.locked)))
                      }
                    >
                      <BellRing className="size-3.5" aria-hidden="true" />
                      <span>
                        {busy === "settings"
                          ? t("reminder.saving")
                          : summary.autoEnabled
                            ? t("reminder.disable")
                            : t("reminder.enable")}
                      </span>
                    </Button>
                  ) : (
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                      {t("reminder.readOnly")}
                    </span>
                  )}
                </div>

                {/* Single-line Rules Summary (replaces heavy nested rules box) */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock
                      className="size-3.5 text-muted-foreground/80"
                      aria-hidden="true"
                    />
                    <span>
                      {t("reminder.rsvpDeadline")}:{" "}
                      <strong className="font-medium text-foreground">
                        {formatDate(
                          summary.rsvpDeadline,
                          summary.timezone,
                          language,
                          t("reminder.notSet"),
                        )}
                      </strong>
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 className="size-3.5 text-muted-foreground/80" aria-hidden="true" />
                    <strong className="font-medium text-foreground">{summary.sendingHours}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="size-3.5 text-muted-foreground/80" aria-hidden="true" />
                    <span>
                      {t("reminder.maxPerGuestShort", { count: summary.maxRemindersPerGuest })}
                    </span>
                  </span>
                </div>

                {/* 2 Horizontal Milestone Pills */}
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {summary.autoRounds.map((round) => {
                    const dotColor =
                      round.state === "STARTED"
                        ? "bg-emerald-500"
                        : round.state === "UPCOMING"
                          ? "bg-amber-400"
                          : "bg-muted-foreground/40";
                    const stateLabel =
                      round.state === "STARTED"
                        ? t("reminder.roundStateStarted")
                        : round.state === "UPCOMING"
                          ? t("reminder.roundStateUpcoming")
                          : t("reminder.roundStateOff");
                    return (
                      <div
                        key={round.kind}
                        className="flex items-center justify-between gap-3 rounded-xl bg-muted/30 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`size-2 shrink-0 rounded-full ${dotColor}`}
                              aria-hidden="true"
                            />
                            <span className="font-semibold text-foreground">
                              {t(`reminder.kind.${round.kind}`)}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate pl-4 text-muted-foreground">
                            {round.state === "OFF"
                              ? t("reminder.noSchedule")
                              : t(
                                  round.state === "STARTED"
                                    ? "reminder.startedAt"
                                    : "reminder.scheduledAt",
                                  {
                                    date: formatDate(
                                      round.at,
                                      summary.timezone,
                                      language,
                                      t("reminder.notSet"),
                                    ),
                                  },
                                )}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border/70">
                          {stateLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* SECTION 2: Spacious Full-Width Manual Reminder Workspace */}
              {canManage && (
                <section
                  className="space-y-4 px-5 py-5 sm:px-6"
                  aria-labelledby="manual-reminder-heading"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="manual-reminder-heading" className="text-sm font-semibold sm:text-base">
                      {t("reminder.manualTitle")}
                    </h2>
                    {manualUsageText && (
                      <span
                        role="status"
                        className="text-xs font-medium text-muted-foreground tabular-nums"
                      >
                        {manualUsageText}
                      </span>
                    )}
                  </div>

                  {!manualAllowed &&
                    !planUnavailable &&
                    !plan.isPending &&
                    plan.data &&
                    automaticGate?.locked && (
                      <p role="status" className="text-xs text-muted-foreground sm:text-sm">
                        {t("reminder.manualQuotaNotIncludedDescription")}
                      </p>
                    )}
                  {!manualAllowed &&
                    !planUnavailable &&
                    !plan.isPending &&
                    plan.data &&
                    !automaticGate?.locked && (
                      <FeatureLimitNotice
                        title={t("reminder.manualQuotaReachedTitle")}
                        description={
                          isOwner
                            ? t("reminder.manualQuotaOwnerDescription")
                            : t("reminder.manualQuotaContactOwner")
                        }
                        usage={manualUsageText ?? undefined}
                        variant="compact"
                        upgradeHref={
                          isOwner ? `/weddings/${encodeURIComponent(weddingId)}/plan` : undefined
                        }
                        upgradeLabel={isOwner ? tPlans("gate.viewPlans") : undefined}
                      />
                    )}

                  {!preview ? (
                    <div className="flex flex-col items-center py-6 text-center">
                      <div className="grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
                        <Send className="size-4" aria-hidden="true" />
                      </div>
                      <p className="mt-3 text-sm font-semibold text-foreground sm:text-base">
                        {summary.canRemindNow > 0
                          ? t("reminder.readyCountTitle", { count: summary.canRemindNow })
                          : t("reminder.readyCountZeroTitle")}
                      </p>
                      <p className="mt-1 max-w-md text-xs text-muted-foreground sm:text-sm">
                        {summary.canRemindNow > 0
                          ? t("reminder.manualDescription")
                          : t("reminder.readyCountZeroHint")}
                      </p>
                      <Button
                        type="button"
                        variant={summary.canRemindNow > 0 ? "default" : "outline"}
                        className="mt-4 h-10 gap-2 rounded-full px-5 text-xs font-semibold sm:text-sm"
                        onClick={() => void loadPreview()}
                        disabled={busy !== null}
                      >
                        <CalendarClock className="size-4" aria-hidden="true" />
                        <span>
                          {busy === "preview"
                            ? t("reminder.checking")
                            : summary.canRemindNow > 0
                              ? t("reminder.checkEligible")
                              : t("reminder.inspectSkipped")}
                        </span>
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock3 className="size-3.5 text-primary" aria-hidden="true" />
                          {t("reminder.previewSendTime", {
                            date: formatDate(
                              preview.sendAt,
                              summary.timezone,
                              language,
                              t("reminder.notSet"),
                            ),
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={() => void loadPreview()}
                          disabled={busy !== null}
                          className="inline-flex items-center gap-1 font-medium text-muted-foreground transition hover:text-foreground disabled:opacity-50"
                        >
                          <RefreshCw className="size-3" aria-hidden="true" />
                          <span>{t("reminder.refreshPreview")}</span>
                        </button>
                      </div>

                      {preview.eligible.length > 0 ? (
                        <div className="space-y-2.5">
                          <div className="relative max-w-sm">
                            <Search
                              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <input
                              type="search"
                              value={previewSearch}
                              onChange={(event) => setPreviewSearch(event.target.value)}
                              placeholder={t("reminder.searchEligiblePlaceholder")}
                              aria-label={t("reminder.searchEligiblePlaceholder")}
                              className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-xs text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/15 sm:text-sm"
                            />
                          </div>

                          <div className="overflow-hidden rounded-xl border border-border/80 bg-background">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/25 px-3.5 py-2 text-xs text-muted-foreground">
                              <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-foreground">
                                <input
                                  type="checkbox"
                                  checked={allFilteredEligibleSelected}
                                  disabled={filteredEligible.length === 0}
                                  ref={(input) => {
                                    if (input) input.indeterminate = someFilteredEligibleSelected;
                                  }}
                                  onChange={toggleSelectAllFiltered}
                                  className="size-4 rounded border-border accent-primary"
                                />
                                <span>
                                  {t("reminder.selectAllCount", { count: filteredEligible.length })}
                                </span>
                              </label>
                              <div className="flex items-center gap-2">
                                <span className="tabular-nums">
                                  {t("reminder.selectedSummary", {
                                    selected: selectedCount,
                                    total: preview.eligible.length,
                                  })}
                                </span>
                                {selectedCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedIds([])}
                                    className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                                  >
                                    <X className="size-3" aria-hidden="true" />
                                    {t("reminder.clearSelection")}
                                  </button>
                                )}
                              </div>
                            </div>

                            {filteredEligible.length === 0 ? (
                              <p className="p-5 text-center text-xs text-muted-foreground">
                                {t("reminder.noSearchMatches")}
                              </p>
                            ) : (
                              <ul className="max-h-72 divide-y overflow-y-auto">
                                {filteredEligible.map((guest) => {
                                  const checked = selectedSet.has(guest.guestId);
                                  return (
                                    <li
                                      key={guest.guestId}
                                      className={`transition hover:bg-muted/35 ${
                                        checked ? "bg-primary/[0.05]" : ""
                                      }`}
                                    >
                                      <label className="flex cursor-pointer items-center gap-3 px-3.5 py-2.5 text-sm">
                                        <input
                                          type="checkbox"
                                          className="size-4 shrink-0 rounded border-border accent-primary"
                                          checked={checked}
                                          onChange={(event) =>
                                            toggleGuest(guest.guestId, event.target.checked)
                                          }
                                          aria-label={t("reminder.selectReminder", {
                                            name: guest.recipientName,
                                          })}
                                        />
                                        <span
                                          aria-hidden="true"
                                          className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground"
                                        >
                                          {guestInitials(guest.recipientName)}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                          <span className="block truncate text-sm font-medium text-foreground">
                                            {guest.recipientName}
                                          </span>
                                          <span className="block truncate text-xs text-muted-foreground">
                                            {guest.email}
                                          </span>
                                        </span>
                                        <span className="shrink-0 rounded-full bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                                          {t("reminder.remindersSent", {
                                            sent: guest.remindersSent,
                                            max: summary.maxRemindersPerGuest,
                                          })}
                                        </span>
                                      </label>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className="rounded-xl bg-muted/25 p-4 text-center text-xs text-muted-foreground sm:text-sm">
                          {t("reminder.noEligibleGuests")}
                        </p>
                      )}

                      {preview.skipped.length > 0 && (
                        <details className="rounded-xl bg-muted/25 px-3.5 py-2.5">
                          <summary className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground">
                            {t("reminder.skippedCount", { count: preview.skipped.length })}
                          </summary>
                          <ul className="mt-2.5 space-y-1.5 text-xs">
                            {preview.skipped.map((guest, index) => (
                              <li
                                key={`${guest.guestId}-${guest.reason}-${index}`}
                                className="flex flex-wrap justify-between gap-2 border-t border-border/50 pt-1.5"
                              >
                                <span className="font-medium text-foreground">
                                  {guest.recipientName || t("reminder.guestNotFound")}
                                </span>
                                <span className="text-muted-foreground">
                                  {t(`reminder.skipReasons.${guest.reason}`, {
                                    defaultValue: guest.reason,
                                  })}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}

                      <div className="flex justify-end pt-1">
                        <ConfirmDialog
                          trigger={
                            <Button
                              size="sm"
                              className="h-9 gap-1.5 rounded-full px-5 text-xs font-semibold"
                              disabled={
                                !summary.emailConfigured ||
                                !manualAllowed ||
                                selectedCount === 0 ||
                                busy !== null
                              }
                            >
                              <Send className="size-3.5" aria-hidden="true" />
                              <span>
                                {busy === "send"
                                  ? t("reminder.queueing")
                                  : t("reminder.sendSelected", { count: selectedCount })}
                              </span>
                            </Button>
                          }
                          title={t("reminder.confirmTitle")}
                          description={t("reminder.confirmDescription", { count: selectedCount })}
                          cancelLabel={t("reminder.goBack")}
                          confirmLabel={t("reminder.addToQueue")}
                          onConfirm={() => void sendSelected()}
                        />
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          ) : (
            /* VIEW 2: Clean Dedicated History Workspace */
            <section
              className="space-y-4 px-5 py-5 sm:px-6"
              aria-labelledby="reminder-history-heading"
            >
              <h2 id="reminder-history-heading" className="sr-only">
                {t("reminder.historyTitle")}
              </h2>

              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                {/* Status Filter Pills */}
                <div
                  role="group"
                  aria-label={t("reminder.filterStatus")}
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {HISTORY_STATUS_FILTERS.map((value) => {
                    const active = status === value;
                    const label =
                      value === "" ? t("reminder.allStatusShort") : t(`reminder.status.${value}`);
                    const badgeCount =
                      value === "FAILED" && summary.counts.failed > 0
                        ? summary.counts.failed
                        : null;
                    return (
                      <button
                        key={value || "ALL"}
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectStatusFilter(value)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border/80 bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                        }`}
                      >
                        <span>{label}</span>
                        {badgeCount !== null && (
                          <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 tabular-nums">
                            {badgeCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Kind + Single Unified Guest Search Combobox */}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="sr-only" htmlFor="reminder-kind-filter">
                    {t("reminder.filterKind")}
                  </label>
                  <select
                    id="reminder-kind-filter"
                    className={fieldClass}
                    value={kind}
                    onChange={changeKind}
                  >
                    <option value="">{t("reminder.allKinds")}</option>
                    {(["AUTO_3D", "AUTO_1D", "MANUAL"] as RsvpReminderKind[]).map((value) => (
                      <option key={value} value={value}>
                        {t(`reminder.kind.${value}`)}
                      </option>
                    ))}
                  </select>

                  {guestId ? (
                    <span className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 text-xs font-medium text-primary">
                      <span className="max-w-[180px] truncate">
                        {t("reminder.filteringByGuest", { name: selectedGuestLabel || guestId })}
                      </span>
                      <button
                        type="button"
                        onClick={clearGuestFilter}
                        aria-label={t("reminder.clearGuestFilter")}
                        className="grid size-4 place-items-center rounded-full hover:bg-primary/15"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </span>
                  ) : (
                    <div className="relative min-w-[200px] flex-1 sm:flex-none">
                      <label className="sr-only" htmlFor="reminder-guest-search">
                        {t("reminder.searchGuest")}
                      </label>
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <input
                        id="reminder-guest-search"
                        className={`${fieldClass} w-full pl-8 pr-3 sm:w-52`}
                        type="search"
                        value={guestSearch}
                        onFocus={() => setGuestPopoverOpen(true)}
                        onChange={(event) => changeGuestSearch(event.currentTarget.value)}
                        placeholder={t("reminder.searchGuest")}
                      />

                      {guestPopoverOpen && guestSearch.trim().length > 0 && (
                        <div
                          role="listbox"
                          aria-label={t("reminder.filterGuest")}
                          className="absolute right-0 z-20 mt-1.5 w-full min-w-[240px] overflow-hidden rounded-xl border border-border bg-card shadow-lg"
                        >
                          {guestSearch.trim().length < 2 ? (
                            <p className="px-3 py-2.5 text-xs text-muted-foreground">
                              {t("reminder.guestSearchHint")}
                            </p>
                          ) : guestOptionsQuery.isPending ? (
                            <p className="px-3 py-2.5 text-xs text-muted-foreground">
                              {t("reminder.checking")}
                            </p>
                          ) : guestOptionsQuery.isError ? (
                            <p className="px-3 py-2.5 text-xs text-muted-foreground">
                              {t("reminder.guestSearchUnavailable")}
                            </p>
                          ) : (guestOptionsQuery.data?.items.length ?? 0) === 0 ? (
                            <p className="px-3 py-2.5 text-xs text-muted-foreground">
                              {t("reminder.noGuestMatches")}
                            </p>
                          ) : (
                            <ul className="max-h-56 divide-y overflow-y-auto">
                              {guestOptionsQuery.data?.items.map((guest) => (
                                <li key={guest.guestId}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      pickGuestFilter(guest.guestId, guest.recipientName)
                                    }
                                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-muted/50"
                                  >
                                    <span className="truncate font-medium text-foreground">
                                      {guest.recipientName}
                                    </span>
                                    <span className="shrink-0 text-[11px] text-muted-foreground">
                                      {guest.groupName ?? guest.side}
                                    </span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {historyQuery.isPending && <LoadingState label={t("reminder.loadingHistory")} />}
              {historyQuery.isError && (
                <ErrorState error={historyQuery.error} retry={() => void historyQuery.refetch()} />
              )}
              {history && history.items.length === 0 && (
                <div className="flex flex-col items-center py-10 text-center">
                  <Inbox className="size-6 text-muted-foreground/60" aria-hidden="true" />
                  <p className="mt-2 text-sm text-muted-foreground">{t("reminder.emptyHistory")}</p>
                </div>
              )}
              {history && history.items.length > 0 && (
                <>
                  <div className="hidden overflow-x-auto rounded-xl border border-border/80 xl:block">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border/70 bg-muted/35 text-xs text-muted-foreground">
                        <tr>
                          <th className="px-3.5 py-2.5 font-medium">{t("reminder.guest")}</th>
                          <th className="px-3.5 py-2.5 font-medium">{t("reminder.kindLabel")}</th>
                          <th className="px-3.5 py-2.5 font-medium">{t("reminder.statusLabel")}</th>
                          <th className="px-3.5 py-2.5 font-medium">{t("reminder.time")}</th>
                          <th className="px-3.5 py-2.5 font-medium">{t("reminder.result")}</th>
                          {canManage && (
                            <th className="px-3.5 py-2.5 text-right font-medium">
                              {t("reminder.actions")}
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70 bg-background">
                        {history.items.map((item) => (
                          <tr key={item.id} className="transition hover:bg-muted/25">
                            <td className="px-3.5 py-3">
                              <span className="block font-medium text-foreground">
                                {item.recipientName}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {item.recipient ?? t("reminder.emailHidden")}
                              </span>
                            </td>
                            <td className="px-3.5 py-3 text-xs text-foreground">
                              {t(`reminder.kind.${item.kind}`)}
                            </td>
                            <td className="px-3.5 py-3">
                              <StatusPill
                                status={item.status}
                                label={t(`reminder.status.${item.status}`)}
                              />
                            </td>
                            <td className="px-3.5 py-3 text-xs text-muted-foreground tabular-nums">
                              {formatDate(
                                item.sentAt ?? item.nextAttemptAt,
                                summary.timezone,
                                language,
                                t("reminder.notSet"),
                              )}
                            </td>
                            <td className="px-3.5 py-3 text-xs text-muted-foreground">
                              {item.lastErrorCode ??
                                (item.sentAt
                                  ? t("reminder.sentAttempts", { count: item.attemptCount })
                                  : t("reminder.waitingWorker"))}
                            </td>
                            {canManage && (
                              <td className="px-3.5 py-3 text-right">
                                {item.status === "FAILED" && (
                                  <ConfirmDialog
                                    trigger={
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-8 rounded-full text-xs"
                                        disabled={!retryAllowed || busy !== null}
                                      >
                                        {retryingId === item.id
                                          ? t("reminder.retrying")
                                          : t("reminder.retry")}
                                      </Button>
                                    }
                                    title={t("reminder.retryConfirmTitle")}
                                    description={t("reminder.retryConfirmDescription", {
                                      name: item.recipientName,
                                    })}
                                    cancelLabel={t("reminder.goBack")}
                                    confirmLabel={t("reminder.retry")}
                                    onConfirm={() => void retryFailed(item.id)}
                                  />
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <ul className="space-y-2.5 xl:hidden">
                    {history.items.map((item) => (
                      <li
                        key={item.id}
                        className="space-y-2.5 rounded-xl border border-border/80 bg-background p-3.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {item.recipientName}
                            </p>
                            <p className="break-all text-xs text-muted-foreground">
                              {item.recipient ?? t("reminder.emailHidden")}
                            </p>
                          </div>
                          <StatusPill
                            status={item.status}
                            label={t(`reminder.status.${item.status}`)}
                          />
                        </div>
                        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border/60 pt-2.5 text-xs">
                          <div>
                            <dt className="text-muted-foreground">{t("reminder.kindLabel")}</dt>
                            <dd className="mt-0.5 font-medium text-foreground">
                              {t(`reminder.kind.${item.kind}`)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted-foreground">{t("reminder.time")}</dt>
                            <dd className="mt-0.5 tabular-nums text-foreground">
                              {formatDate(
                                item.sentAt ?? item.nextAttemptAt,
                                summary.timezone,
                                language,
                                t("reminder.notSet"),
                              )}
                            </dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-muted-foreground">{t("reminder.result")}</dt>
                            <dd className="mt-0.5 break-words text-muted-foreground">
                              {item.lastErrorCode ??
                                (item.sentAt
                                  ? t("reminder.sentAttempts", { count: item.attemptCount })
                                  : t("reminder.waitingWorker"))}
                            </dd>
                          </div>
                        </dl>
                        {canManage && item.status === "FAILED" && (
                          <ConfirmDialog
                            trigger={
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 rounded-full text-xs"
                                disabled={!retryAllowed || busy !== null}
                              >
                                {retryingId === item.id
                                  ? t("reminder.retrying")
                                  : t("reminder.retry")}
                              </Button>
                            }
                            title={t("reminder.retryConfirmTitle")}
                            description={t("reminder.retryConfirmDescription", {
                              name: item.recipientName,
                            })}
                            cancelLabel={t("reminder.goBack")}
                            confirmLabel={t("reminder.retry")}
                            onConfirm={() => void retryFailed(item.id)}
                          />
                        )}
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      {t("reminder.pageSummary", { page: history.page, count: history.totalCount })}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 rounded-full text-xs"
                        onClick={() => setPageNumber((current) => Math.max(1, current - 1))}
                        disabled={history.page <= 1}
                      >
                        {t("reminder.previous")}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 rounded-full text-xs"
                        onClick={() => setPageNumber((current) => current + 1)}
                        disabled={history.page * history.pageSize >= history.totalCount}
                      >
                        {t("reminder.next")}
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {/* Subtle Scope Footer */}
          <div className="border-t border-border/60 bg-muted/10 px-5 py-2.5 text-[11px] text-muted-foreground sm:px-6">
            {t("reminder.weddingScopeNote")}
          </div>
        </div>
      )}
    </div>
  );
}

function StatusPill({ status, label }: { status: RsvpReminderStatus; label: string }) {
  const color =
    status === "SENT"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : status === "FAILED"
        ? "border-rose-200 bg-rose-50 text-rose-800"
        : status === "CANCELLED"
          ? "border-border bg-muted text-muted-foreground"
          : "border-amber-200 bg-amber-50 text-amber-900";
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${color}`}
    >
      {label}
    </span>
  );
}
