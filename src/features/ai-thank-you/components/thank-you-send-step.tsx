"use client";

import { useDeferredValue, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  History,
  LoaderCircle,
  Mail,
  MessageSquareText,
  Phone,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  UserMinus,
  X,
  XCircle,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/language-context";
import { formatDate, formatNumber } from "@/i18n/format";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { MAX_MESSAGE_RECIPIENTS, toggleRecipientPage } from "@/shared/lib/message-recipients";
import type { ThankYouBatch } from "../api/thank-you.api";
import {
  getActionableThankYouChecklist,
  type ThankYouChecklistItem,
  type ThankYouStep,
} from "../lib/thank-you-readiness";

const PAGE_SIZE = 15;

export type ThankYouRecipientItem = {
  id: string;
  recipientName: string;
  groupName?: string | null;
  receptionId?: string | null;
  receptionName?: string | null;
  email?: string | null;
  phone?: string | null;
  thankYouSendStatus?: string | null;
};

type RecipientFilter = "READY" | "MISSING" | "SENT" | "ALL";

function hasRequiredContacts(guest: ThankYouRecipientItem, channels: readonly string[]) {
  if (!channels.length) return false;
  if (channels.includes("EMAIL") && !guest.email?.trim()) return false;
  if (channels.includes("SMS") && !guest.phone?.trim()) return false;
  return true;
}

function statusPillClasses(status: string) {
  switch (status) {
    case "SENT":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "QUEUED":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "FAILED":
      return "border-rose-200 bg-rose-50 text-rose-800";
    case "REVIEW_REQUIRED":
      return "border-amber-200 bg-amber-50 text-amber-900";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

export function ThankYouSendStep({
  recipients,
  selectedIds,
  onSelectedIdsChange,
  sendChannels,
  loading,
  failed,
  onRetryRecipients,
  disabled,
  missingContactIds,
  onRemoveMissingContacts,
  checklist,
  duplicateGroupCount,
  receptions,
  receptionFilter,
  onReceptionFilterChange,
  canSend,
  sending,
  hasUncertainSend,
  onRetryUncertainSend,
  retryingUncertainSend,
  smsIssueNames,
  smsChecking,
  onFixPronouns,
  onOpenConfirm,
  onGoToStep,
  latestBatch,
  latestBatchRefreshing,
  onRefreshLatestBatch,
  onOpenHistory,
  batchStatusTone,
}: {
  recipients: readonly ThankYouRecipientItem[];
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
  sendChannels: readonly string[];
  loading: boolean;
  failed: boolean;
  onRetryRecipients: () => void;
  disabled: boolean;
  missingContactIds: readonly string[];
  onRemoveMissingContacts: () => void;
  checklist: readonly ThankYouChecklistItem[];
  duplicateGroupCount: number;
  receptions?: Array<{ id: string; name: string; status: string }>;
  receptionFilter: string;
  onReceptionFilterChange: (value: string) => void;
  canSend: boolean;
  sending: boolean;
  hasUncertainSend: boolean;
  onRetryUncertainSend: () => void;
  retryingUncertainSend: boolean;
  smsIssueNames: readonly string[];
  smsChecking: boolean;
  onFixPronouns: () => void;
  onOpenConfirm: () => void;
  onGoToStep: (step: ThankYouStep) => void;
  latestBatch: ThankYouBatch | undefined;
  latestBatchRefreshing: boolean;
  onRefreshLatestBatch: () => void;
  onOpenHistory: () => void;
  batchStatusTone: (status: string) => string;
}) {
  const { t } = useTranslation("thankYou");
  const { language } = useLocale();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<RecipientFilter>("READY");
  const [groupFilter, setGroupFilter] = useState("ALL");
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);

  const deferredSearch = useDeferredValue(search.trim().toLocaleLowerCase());
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const wantsEmail = sendChannels.includes("EMAIL");
  const wantsSms = sendChannels.includes("SMS");

  const groups = useMemo(() => {
    const names = new Set<string>();
    for (const guest of recipients) {
      const name = guest.groupName?.trim();
      if (name) names.add(name);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [recipients]);

  const counts = useMemo(() => {
    let ready = 0;
    let missing = 0;
    let sent = 0;
    for (const guest of recipients) {
      if (guest.thankYouSendStatus) {
        sent += 1;
        continue;
      }
      if (hasRequiredContacts(guest, sendChannels)) ready += 1;
      else missing += 1;
    }
    return { ready, missing, sent };
  }, [recipients, sendChannels]);

  const filtered = useMemo(() => {
    return recipients.filter((guest) => {
      if (groupFilter !== "ALL" && (guest.groupName?.trim() ?? "") !== groupFilter) return false;
      const isSent = Boolean(guest.thankYouSendStatus);
      const isReady = !isSent && hasRequiredContacts(guest, sendChannels);
      if (statusFilter === "READY" && !isReady) return false;
      if (statusFilter === "MISSING" && (isSent || isReady)) return false;
      if (statusFilter === "SENT" && !isSent) return false;
      if (!deferredSearch) return true;
      return [guest.recipientName, guest.groupName, guest.email, guest.phone].some((value) =>
        value?.toLocaleLowerCase().includes(deferredSearch),
      );
    });
  }, [recipients, groupFilter, statusFilter, sendChannels, deferredSearch]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const selectableMatching = useMemo(
    () =>
      filtered.filter(
        (guest) => !guest.thankYouSendStatus && hasRequiredContacts(guest, sendChannels),
      ),
    [filtered, sendChannels],
  );
  const pageSelectable = useMemo(
    () =>
      visible.filter(
        (guest) => !guest.thankYouSendStatus && hasRequiredContacts(guest, sendChannels),
      ),
    [visible, sendChannels],
  );
  const pageSelectedCount = pageSelectable.filter((guest) => selected.has(guest.id)).length;
  const allMatchingSelected =
    selectableMatching.length > 0 && selectableMatching.every((guest) => selected.has(guest.id));
  const unavailable = disabled || loading || failed;
  const hasAdvancedFilter = receptionFilter !== "ALL" || groupFilter !== "ALL";
  const actionableItems = getActionableThankYouChecklist(checklist);

  const selectedEmailCount = useMemo(
    () => recipients.filter((g) => selected.has(g.id) && Boolean(g.email?.trim())).length,
    [recipients, selected],
  );
  const selectedSmsCount = useMemo(
    () => recipients.filter((g) => selected.has(g.id) && Boolean(g.phone?.trim())).length,
    [recipients, selected],
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* LEFT (8/12): Clean Recipient Picker */}
        <section
          aria-label={t("recipientsTitle")}
          className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5 lg:col-span-8"
        >
          {/* Search + Quick Chips + Collapsible More Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[200px] flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                disabled={loading || failed}
                aria-label={t("recipientPanel.searchPlaceholder")}
                placeholder={t("recipientPanel.searchPlaceholder")}
                className="h-9 w-full rounded-full border border-input bg-background pl-9 pr-8 text-xs outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
              />
              {search && (
                <button
                  type="button"
                  aria-label={t("recipientPanel.clearSearch")}
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                >
                  <X className="size-3" />
                </button>
              )}
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["READY", t("recipientPanel.filterReady"), counts.ready],
                  ["MISSING", t("recipientPanel.filterMissing"), counts.missing],
                  ["SENT", t("recipientPanel.filterSent"), counts.sent],
                  ["ALL", t("recipientPanel.filterAll"), recipients.length],
                ] as const
              ).map(([key, label, count]) => {
                const active = statusFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    disabled={loading || failed}
                    onClick={() => {
                      setStatusFilter(key);
                      setPage(1);
                    }}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition",
                      active
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                    )}
                  >
                    <span>{label}</span>
                    <span className="tabular-nums opacity-75">{count}</span>
                  </button>
                );
              })}

              {((receptions && receptions.length > 0) || groups.length > 0) && (
                <button
                  type="button"
                  aria-expanded={moreFiltersOpen}
                  onClick={() => setMoreFiltersOpen((prev) => !prev)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition",
                    moreFiltersOpen || hasAdvancedFilter
                      ? "border-primary/50 bg-primary/5 text-primary"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  <span>{t("compact.moreFilters")}</span>
                  {hasAdvancedFilter && (
                    <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          </div>

          {moreFiltersOpen && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/25 p-3">
              {receptions && receptions.length > 0 && (
                <select
                  data-testid="thank-you-reception-filter"
                  aria-label={t("receptionFilter")}
                  value={receptionFilter}
                  disabled={loading || failed}
                  onChange={(event) => {
                    onReceptionFilterChange(event.target.value);
                    setPage(1);
                  }}
                  className="h-8 rounded-lg border bg-background px-2.5 text-xs"
                >
                  <option value="ALL">{t("compact.allReceptionsShort")}</option>
                  {receptions
                    .filter((r) => r.status !== "DELETING")
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>
              )}
              {groups.length > 0 && (
                <select
                  aria-label={t("recipientPanel.groupFilterLabel")}
                  value={groupFilter}
                  disabled={loading || failed}
                  onChange={(event) => {
                    setGroupFilter(event.target.value);
                    setPage(1);
                  }}
                  className="h-8 rounded-lg border bg-background px-2.5 text-xs"
                >
                  <option value="ALL">{t("recipientPanel.allGroups")}</option>
                  {groups.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {missingContactIds.length > 0 && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
            >
              <span className="font-medium">
                {t("missingContacts", { count: missingContactIds.length })}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled}
                className="h-7 shrink-0 gap-1.5 rounded-full border-amber-300 bg-white px-2.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                onClick={onRemoveMissingContacts}
              >
                <UserMinus className="size-3.5" aria-hidden="true" />
                {t("removeMissingContacts", { count: missingContactIds.length })}
              </Button>
            </div>
          )}

          {loading ? (
            <p
              role="status"
              className="flex items-center justify-center gap-2 rounded-xl border border-dashed py-10 text-xs text-muted-foreground"
            >
              <LoaderCircle className="size-4 animate-spin" />
              {t("loadingGuests")}
            </p>
          ) : failed ? (
            <div
              role="alert"
              className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-xs text-destructive"
            >
              <p>{t("guestsFailed")}</p>
              <Button
                type="button"
                className="mt-2 h-8"
                variant="outline"
                size="sm"
                onClick={onRetryRecipients}
              >
                <RefreshCw className="mr-1.5 size-3.5" />
                {t("reloadTemplate")}
              </Button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border/80 bg-background">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/40 px-3 py-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={
                      pageSelectable.length > 0 && pageSelectedCount === pageSelectable.length
                    }
                    ref={(element) => {
                      if (element) {
                        element.indeterminate =
                          pageSelectedCount > 0 && pageSelectedCount < pageSelectable.length;
                      }
                    }}
                    disabled={unavailable || !pageSelectable.length}
                    onChange={(event) =>
                      onSelectedIdsChange(
                        toggleRecipientPage(
                          selectedIds,
                          pageSelectable.map((guest) => guest.id),
                          event.target.checked,
                        ),
                      )
                    }
                  />
                  <span>{t("recipientPanel.selectPage")}</span>
                </label>

                <div className="flex items-center gap-2">
                  {selectableMatching.length > 0 && (
                    <button
                      type="button"
                      disabled={unavailable}
                      onClick={() =>
                        onSelectedIdsChange(
                          toggleRecipientPage(
                            selectedIds,
                            selectableMatching.map((guest) => guest.id),
                            !allMatchingSelected,
                          ),
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary-hover transition hover:bg-primary/15 disabled:opacity-50"
                    >
                      <CheckCheck className="size-3.5" aria-hidden="true" />
                      {allMatchingSelected
                        ? t("recipientPanel.deselectAllReady", {
                            count: selectableMatching.length,
                          })
                        : t("recipientPanel.selectAllReady", {
                            count: selectableMatching.length,
                          })}
                    </button>
                  )}
                  {selectedIds.length > 0 && (
                    <button
                      type="button"
                      disabled={unavailable}
                      onClick={() => onSelectedIdsChange([])}
                      className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                    >
                      {t("recipientPanel.clearSelection")}
                    </button>
                  )}
                </div>
              </div>

              {visible.length > 0 ? (
                <ul className="max-h-[420px] divide-y divide-border/60 overflow-y-auto">
                  {visible.map((guest) => {
                    const isChecked = selected.has(guest.id);
                    const isSent = Boolean(guest.thankYouSendStatus);
                    const eligible = !isSent && hasRequiredContacts(guest, sendChannels);
                    const rowDisabled = disabled || isSent || (!eligible && !isChecked);
                    const emailText = guest.email?.trim() ?? "";
                    const phoneText = guest.phone?.trim() ?? "";
                    const emailMissing = wantsEmail && !emailText;
                    const phoneMissing = wantsSms && !phoneText;

                    return (
                      <li key={guest.id}>
                        <label
                          title={isSent ? t("recipientPanel.alreadySentTooltip") : undefined}
                          className={cn(
                            "flex items-center gap-3 px-3 py-2.5 transition-colors",
                            rowDisabled
                              ? "cursor-not-allowed opacity-60"
                              : "cursor-pointer hover:bg-muted/35",
                            isChecked && (!eligible ? "bg-amber-50/80" : "bg-primary/[0.06]"),
                          )}
                        >
                          <input
                            type="checkbox"
                            className="size-4 shrink-0 accent-primary"
                            checked={isChecked}
                            disabled={rowDisabled}
                            aria-label={t("selectGuest", { name: guest.recipientName })}
                            onChange={(event) =>
                              onSelectedIdsChange(
                                toggleRecipientPage(selectedIds, [guest.id], event.target.checked),
                              )
                            }
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate text-sm font-medium text-foreground">
                                  {guest.recipientName}
                                </span>
                                {guest.receptionName && (
                                  <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary-hover">
                                    {guest.receptionName}
                                  </span>
                                )}
                                {guest.groupName && (
                                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                    {guest.groupName}
                                  </span>
                                )}
                              </span>
                              {guest.thankYouSendStatus && (
                                <span
                                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusPillClasses(guest.thankYouSendStatus)}`}
                                >
                                  {t(`recipientStatus.${guest.thankYouSendStatus}`, {
                                    defaultValue: guest.thankYouSendStatus,
                                  })}
                                </span>
                              )}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 truncate",
                                  emailText
                                    ? "text-muted-foreground"
                                    : emailMissing
                                      ? "font-medium text-rose-700"
                                      : "text-muted-foreground/60",
                                )}
                              >
                                <Mail className="size-3 shrink-0" aria-hidden="true" />
                                <span className="truncate">
                                  {emailText ||
                                    (emailMissing
                                      ? t("recipientPanel.missingEmail")
                                      : t("recipientPanel.noEmail"))}
                                </span>
                              </span>
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1",
                                  phoneText
                                    ? "text-muted-foreground"
                                    : phoneMissing
                                      ? "font-medium text-rose-700"
                                      : "text-muted-foreground/60",
                                )}
                              >
                                <Phone className="size-3 shrink-0" aria-hidden="true" />
                                <span>
                                  {phoneText ||
                                    (phoneMissing
                                      ? t("recipientPanel.missingPhone")
                                      : t("recipientPanel.noPhone"))}
                                </span>
                              </span>
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                  <p>
                    {search || statusFilter !== "ALL" || groupFilter !== "ALL"
                      ? t("recipientPanel.emptyFiltered")
                      : t("recipientPanel.emptyGuests")}
                  </p>
                  {(search || statusFilter !== "ALL" || groupFilter !== "ALL") && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="mt-2 h-7 text-xs"
                      onClick={() => {
                        setSearch("");
                        setStatusFilter("ALL");
                        setGroupFilter("ALL");
                        setPage(1);
                      }}
                    >
                      {t("recipientPanel.resetFilters")}
                    </Button>
                  )}
                </div>
              )}

              {filtered.length > 0 && (
                <div className="flex items-center justify-between gap-2 border-t border-border/70 bg-muted/20 px-3 py-1.5 text-xs text-muted-foreground">
                  <span>
                    {t("recipientPanel.pageSummary", {
                      page: currentPage,
                      pages,
                      count: filtered.length,
                    })}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={currentPage <= 1}
                      aria-label={t("previous")}
                      onClick={() => setPage(currentPage - 1)}
                    >
                      <ChevronLeft className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={currentPage >= pages}
                      aria-label={t("next")}
                      onClick={() => setPage(currentPage + 1)}
                    >
                      <ChevronRight className="size-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {selectedIds.length > MAX_MESSAGE_RECIPIENTS && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {t("errors.generic")}
            </p>
          )}
        </section>

        {/* RIGHT (4/12): Sticky Send Summary Card */}
        <aside className="space-y-3.5 rounded-2xl border border-primary/20 bg-gradient-to-b from-primary/5 via-card to-card p-4 sm:p-5 lg:sticky lg:top-6 lg:col-span-4">
          <div className="flex items-baseline justify-between border-b pb-3">
            <span className="text-xs font-medium text-muted-foreground">
              {t("recipientSummary")}
            </span>
            <span className="text-2xl font-bold tabular-nums text-foreground">
              {formatNumber(selectedIds.length, language)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {wantsEmail && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 ring-1 ring-sky-200/80 tabular-nums">
                <Mail className="size-3.5" aria-hidden="true" />
                Email: {formatNumber(selectedEmailCount, language)}
              </span>
            )}
            {wantsSms && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200/80 tabular-nums">
                <MessageSquareText className="size-3.5" aria-hidden="true" />
                SMS: {formatNumber(selectedSmsCount, language)}
              </span>
            )}
          </div>

          {/* Ready pill OR only active blockers/warnings */}
          {actionableItems.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50/80 px-3 py-2 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200/70">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>{t("compact.readyToSend")}</span>
            </div>
          ) : (
            <ul className="space-y-2">
              {actionableItems.map((item) => (
                <li
                  key={item.id}
                  data-checklist-item={item.id}
                  data-checklist-status={item.status}
                  className={cn(
                    "space-y-2 rounded-xl border px-3 py-2.5 text-xs",
                    item.status === "blocked"
                      ? "border-destructive/25 bg-destructive/5 text-foreground"
                      : "border-amber-200 bg-amber-50/70 text-amber-950",
                  )}
                >
                  <div className="flex items-start gap-2">
                    {item.status === "blocked" ? (
                      <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                    ) : (
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                    )}
                    <span className="leading-snug">
                      {t(`compact.checklist.${item.id}.${item.reasonKey}`)}
                    </span>
                  </div>

                  {item.id === "pronouns" && item.reasonKey === "fixedPronouns" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-full bg-background px-2.5 text-[11px]"
                      onClick={onFixPronouns}
                    >
                      {t("pronouns.fix")}
                    </Button>
                  ) : item.id === "recipients" && missingContactIds.length > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-full bg-background px-2.5 text-[11px]"
                      disabled={disabled}
                      onClick={onRemoveMissingContacts}
                    >
                      {t("removeMissingContacts", { count: missingContactIds.length })}
                    </Button>
                  ) : item.fixStep === 1 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-full bg-background px-2.5 text-[11px]"
                      onClick={() => onGoToStep(1)}
                    >
                      {t("compact.fixInStep1")}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {duplicateGroupCount > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
              {t("compact.duplicateNoticeShort", { count: duplicateGroupCount })}
            </p>
          )}

          {wantsSms && selectedIds.length > 0 && smsChecking && (
            <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
              <LoaderCircle className="size-3.5 animate-spin" />
              {t("smsChecking")}
            </p>
          )}

          {wantsSms && smsIssueNames.length > 0 && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/20 bg-destructive/5 p-2.5 text-xs text-destructive"
            >
              {t("smsInvalidGuests", { names: smsIssueNames.join(", ") })}
            </p>
          )}

          {hasUncertainSend && (
            <div role="status" className="space-y-2 rounded-xl border bg-background p-3 text-xs">
              <p>{t("uncertainSend")}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 rounded-full text-xs"
                disabled={retryingUncertainSend}
                onClick={onRetryUncertainSend}
              >
                {retryingUncertainSend ? (
                  <LoaderCircle className="mr-1.5 size-3 animate-spin" />
                ) : (
                  <RefreshCw className="mr-1.5 size-3" />
                )}
                {t("retrySameRequest")}
              </Button>
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {t("recipientPanel.oncePerGuestRule")}
          </p>

          <Button
            type="button"
            className="h-11 w-full rounded-xl text-sm font-semibold shadow-sm"
            disabled={!canSend}
            onClick={onOpenConfirm}
          >
            {sending ? (
              <LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="mr-2 size-4" aria-hidden="true" />
            )}
            {sending
              ? t("queueing")
              : t("recipientPanel.reviewAndSend", { count: selectedIds.length })}
          </Button>

          <button
            type="button"
            onClick={() => onGoToStep(1)}
            className="inline-flex w-full items-center justify-center gap-1.5 py-1 text-xs font-medium text-muted-foreground transition hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>{t("compact.backToContent")}</span>
          </button>
        </aside>
      </div>

      {/* Compact Latest Batch Bar */}
      {latestBatch && (
        <section
          aria-label={t("deliveryStatus")}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-foreground">{t("deliveryStatus")}</span>
            <span
              className={`rounded-full border px-2 py-0.5 font-medium ${batchStatusTone(latestBatch.status)}`}
            >
              {t(`statuses.${latestBatch.status}`, { defaultValue: latestBatch.status })}
            </span>
            <span className="text-muted-foreground">
              {formatDate(latestBatch.createdAt, language, {
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              · {t("deliveryCard.sent")} {latestBatch.sentCount}/{latestBatch.totalCount}
              {latestBatch.failedCount > 0
                ? ` · ${t("deliveryCard.failed")} ${latestBatch.failedCount}`
                : ""}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 rounded-full px-2.5 text-xs"
              disabled={latestBatchRefreshing}
              onClick={onRefreshLatestBatch}
            >
              <RefreshCw className={`mr-1 size-3 ${latestBatchRefreshing ? "animate-spin" : ""}`} />
              {t("deliveryCard.refresh")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 rounded-full px-2.5 text-xs"
              onClick={onOpenHistory}
            >
              <History className="mr-1 size-3" aria-hidden="true" />
              {t("compact.historyTab")}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
