"use client";

import { useDeferredValue, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Info,
  LoaderCircle,
  Mail,
  MessageSquareText,
  Phone,
  RefreshCw,
  Search,
  Send,
  Users,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";
import { MAX_MESSAGE_RECIPIENTS, toggleRecipientPage } from "@/shared/lib/message-recipients";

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

type RecipientFilter = "ALL" | "READY" | "MISSING" | "SENT";

function hasRequiredContacts(guest: ThankYouRecipientItem, channels: string[]) {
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

export function ThankYouRecipientPanel({
  recipients,
  selectedIds,
  onSelectedIdsChange,
  sendChannels,
  onToggleChannel,
  loading,
  failed,
  onRetry,
  disabled,
  missingContactIds,
  onRemoveMissingContacts,
  canSend,
  sending,
  hasActiveTemplate,
  hasUncertainSend,
  onRetryUncertainSend,
  retryingUncertainSend,
  smsIssueNames,
  smsChecking,
  onOpenConfirm,
  receptions,
  receptionFilter = "ALL",
  onReceptionFilterChange,
}: {
  recipients: ThankYouRecipientItem[];
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
  sendChannels: string[];
  onToggleChannel: (channel: "EMAIL" | "SMS") => void;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  disabled: boolean;
  missingContactIds: string[];
  onRemoveMissingContacts: () => void;
  canSend: boolean;
  sending: boolean;
  hasActiveTemplate: boolean;
  hasUncertainSend: boolean;
  onRetryUncertainSend: () => void;
  retryingUncertainSend: boolean;
  smsIssueNames: string[];
  smsChecking: boolean;
  onOpenConfirm: () => void;
  receptions?: Array<{ id: string; name: string; status: string }>;
  receptionFilter?: string;
  onReceptionFilterChange?: (value: string) => void;
}) {
  const { t } = useTranslation("thankYou");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<RecipientFilter>("ALL");
  const [groupFilter, setGroupFilter] = useState("ALL");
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
    let unsentEmail = 0;
    let unsentSms = 0;
    let ready = 0;
    let missing = 0;
    let sent = 0;
    for (const guest of recipients) {
      if (guest.thankYouSendStatus) {
        sent += 1;
        continue;
      }
      if (guest.email?.trim()) unsentEmail += 1;
      if (guest.phone?.trim()) unsentSms += 1;
      if (hasRequiredContacts(guest, sendChannels)) ready += 1;
      else missing += 1;
    }
    return { unsentEmail, unsentSms, ready, missing, sent };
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
  const hasActiveFilters =
    Boolean(search.trim()) || statusFilter !== "ALL" || groupFilter !== "ALL";

  const sendDisabledHint = !hasActiveTemplate
    ? wantsSms
      ? t("smsNeedsLetter")
      : t("approveBeforeSend")
    : !sendChannels.length
      ? t("recipientPanel.chooseChannelHint")
      : !selectedIds.length
        ? counts.ready === 0 && counts.sent > 0 && counts.missing === 0
          ? t("recipientPanel.allSentHint")
          : t("recipientPanel.chooseRecipientHint")
        : "";

  return (
    <section
      id="thank-you-recipients"
      className="scroll-mt-20 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm"
    >
      <div className="border-b border-border/70 bg-gradient-to-b from-primary/[0.06] to-transparent px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl text-foreground">{t("recipientsTitle")}</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {t("recipientsDescription")}
            </p>
          </div>
          <span
            aria-live="polite"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary-hover"
          >
            <Users className="size-3.5" aria-hidden="true" />
            {t("recipientPanel.selectedBadge", {
              count: selectedIds.length,
              total: recipients.length,
            })}
          </span>
        </div>

        <fieldset className="mt-4">
          <legend className="mb-2 text-xs font-medium text-muted-foreground">
            {t("recipientPanel.channelsStep")}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {(["EMAIL", "SMS"] as const).map((channel) => {
              const active = sendChannels.includes(channel);
              const channelCount = channel === "EMAIL" ? counts.unsentEmail : counts.unsentSms;
              return (
                <label
                  key={channel}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${active ? "border-primary bg-primary/10 text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.03)]" : "border-border bg-background text-muted-foreground hover:bg-muted/40"} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary-hover"
                    checked={active}
                    disabled={disabled}
                    onChange={() => {
                      onToggleChannel(channel);
                      setPage(1);
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                      {channel === "EMAIL" ? (
                        <Mail className="size-3.5 text-primary-hover" aria-hidden="true" />
                      ) : (
                        <MessageSquareText
                          className="size-3.5 text-primary-hover"
                          aria-hidden="true"
                        />
                      )}
                      {channel === "EMAIL" ? "Email" : "SMS"}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                      {channel === "EMAIL"
                        ? t("recipientPanel.emailReadyCount", { count: channelCount })
                        : t("recipientPanel.smsReadyCount", { count: channelCount })}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <p className="mt-2.5 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/[0.06] px-3 py-2 text-[11px] leading-relaxed text-foreground/85">
            <Info className="mt-0.5 size-3.5 shrink-0 text-primary-hover" aria-hidden="true" />
            <span>{t("recipientPanel.oncePerGuestRule")}</span>
          </p>
        </fieldset>

        <div className="mt-3.5 grid grid-cols-3 gap-2">
          {(
            [
              ["READY", t("recipientPanel.summaryReady"), counts.ready, "text-foreground"],
              [
                "MISSING",
                t("recipientPanel.summaryMissing"),
                counts.missing,
                counts.missing > 0 ? "text-amber-800" : "text-foreground",
              ],
              ["SENT", t("recipientPanel.summarySent"), counts.sent, "text-emerald-700"],
            ] as const
          ).map(([key, label, value, tone]) => {
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                disabled={loading || failed}
                onClick={() => {
                  setStatusFilter((current) => (current === key ? "ALL" : key));
                  setPage(1);
                }}
                className={`rounded-xl border px-3 py-2 text-left transition ${active ? "border-primary bg-primary/10 ring-1 ring-primary/25" : "border-border/70 bg-background/85 hover:border-primary/40 hover:bg-background"}`}
              >
                <p className="text-[11px] text-muted-foreground">{label}</p>
                <p className={`mt-0.5 text-base font-semibold tabular-nums ${tone}`}>{value}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3 p-5 sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative block min-w-0 flex-1">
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
              className="h-10 w-full rounded-xl border border-input bg-background pl-9 pr-8 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
            />
            {search && (
              <button
                type="button"
                aria-label={t("recipientPanel.clearSearch")}
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </label>
          {receptions && receptions.length > 0 && onReceptionFilterChange && (
            <select
              data-testid="thank-you-reception-filter"
              aria-label="Lọc ứng viên theo buổi tiệc"
              value={receptionFilter}
              disabled={loading || failed}
              onChange={(event) => {
                onReceptionFilterChange(event.target.value);
                setPage(1);
              }}
              className="h-10 rounded-xl border border-input bg-background px-3 text-xs font-medium text-foreground outline-none transition focus-visible:ring-2 focus-visible:ring-ring sm:max-w-[175px]"
            >
              <option value="ALL">Tất cả tiệc</option>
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
              className="h-10 rounded-xl border border-input bg-background px-3 text-xs font-medium text-foreground outline-none transition focus-visible:ring-2 focus-visible:ring-ring sm:max-w-[155px]"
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

        <div
          role="group"
          aria-label={t("recipientsTitle")}
          className="flex flex-wrap items-center gap-1.5"
        >
          {(
            [
              ["ALL", t("recipientPanel.filterAll"), recipients.length],
              ["READY", t("recipientPanel.filterReady"), counts.ready],
              ["MISSING", t("recipientPanel.filterMissing"), counts.missing],
              ["SENT", t("recipientPanel.filterSent"), counts.sent],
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
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${active ? "border-primary bg-primary/15 text-primary-hover" : "border-border/80 bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"}`}
              >
                <span>{label}</span>
                <span className="tabular-nums opacity-75">{count}</span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <p
            role="status"
            className="flex items-center justify-center gap-2 rounded-xl border border-dashed py-10 text-sm text-muted-foreground"
          >
            <LoaderCircle className="size-4 animate-spin" />
            {t("loadingGuests")}
          </p>
        ) : failed ? (
          <div
            role="alert"
            className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive"
          >
            <p>{t("guestsFailed")}</p>
            <Button type="button" className="mt-3" variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="size-3.5" />
              {t("reloadTemplate")}
            </Button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border/80 bg-background">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/40 px-3 py-2.5">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-primary-hover"
                  checked={pageSelectable.length > 0 && pageSelectedCount === pageSelectable.length}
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
                    className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary-hover transition hover:bg-primary/15 disabled:opacity-50"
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
                    className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
                  >
                    {t("recipientPanel.clearSelection")}
                  </button>
                )}
              </div>
            </div>

            {visible.length > 0 ? (
              <ul className="max-h-[340px] divide-y divide-border/60 overflow-y-auto">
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
                        className={`flex items-start gap-3 px-3 py-3 transition-colors ${rowDisabled ? "cursor-not-allowed opacity-65" : "cursor-pointer hover:bg-muted/35"} ${isChecked ? (!eligible ? "bg-amber-50/80" : "bg-primary/[0.08]") : ""}`}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 shrink-0 accent-primary-hover"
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
                                <span className="shrink-0 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary-hover">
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
                          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                            <span
                              className={`inline-flex min-w-0 max-w-full items-center gap-1 ${emailText ? "text-muted-foreground" : emailMissing ? "font-medium text-rose-700" : "text-muted-foreground/70"}`}
                            >
                              <Mail className="size-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">
                                {emailText
                                  ? emailText
                                  : emailMissing
                                    ? t("recipientPanel.missingEmail")
                                    : t("recipientPanel.noEmail")}
                              </span>
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 ${phoneText ? "text-muted-foreground" : phoneMissing ? "font-medium text-rose-700" : "text-muted-foreground/70"}`}
                            >
                              <Phone className="size-3 shrink-0" aria-hidden="true" />
                              <span>
                                {phoneText
                                  ? phoneText
                                  : phoneMissing
                                    ? t("recipientPanel.missingPhone")
                                    : t("recipientPanel.noPhone")}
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
              <div className="px-4 py-8 text-center">
                <p className="text-sm text-muted-foreground">
                  {hasActiveFilters
                    ? t("recipientPanel.emptyFiltered")
                    : t("recipientPanel.emptyGuests")}
                </p>
                {hasActiveFilters && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="mt-2"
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
              <div className="flex items-center justify-between gap-2 border-t border-border/70 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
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
      </div>

      <div className="space-y-3 border-t border-border/70 bg-muted/20 p-5 sm:p-6">
        {missingContactIds.length > 0 && (
          <div
            role="alert"
            className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
              <p>{t("missingContacts", { count: missingContactIds.length })}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              className="h-8 w-full border-amber-300 bg-white text-xs font-medium text-amber-950 hover:bg-amber-100"
              onClick={onRemoveMissingContacts}
            >
              {t("removeMissingContacts", { count: missingContactIds.length })}
            </Button>
          </div>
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
            className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs leading-relaxed text-destructive"
          >
            {t("smsInvalidGuests", { names: smsIssueNames.join(", ") })}
          </p>
        )}

        {selectedIds.length > MAX_MESSAGE_RECIPIENTS && (
          <p role="alert" className="text-xs text-destructive">
            {t("errors.generic")}
          </p>
        )}

        {hasUncertainSend && (
          <div
            role="status"
            className="space-y-2.5 rounded-xl border border-border bg-background p-3 text-xs leading-relaxed"
          >
            <p>{t("uncertainSend")}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={retryingUncertainSend}
              onClick={onRetryUncertainSend}
            >
              {retryingUncertainSend ? (
                <LoaderCircle className="size-3.5 animate-spin" />
              ) : (
                <RefreshCw className="size-3.5" />
              )}
              {t("retrySameRequest")}
            </Button>
          </div>
        )}

        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">{t("recipientSummary")}</span>
          <span className="font-semibold text-foreground">
            {t("audienceCount", { count: selectedIds.length })}
            {sendChannels.length > 0 ? ` · ${sendChannels.join(" + ")}` : ""}
          </span>
        </div>

        <Button type="button" className="w-full" disabled={!canSend} onClick={onOpenConfirm}>
          {sending ? <LoaderCircle className="animate-spin" /> : <Send />}
          {sending
            ? t("queueing")
            : t("recipientPanel.reviewAndSend", { count: selectedIds.length })}
        </Button>

        {sendDisabledHint && (
          <p className="text-center text-xs text-muted-foreground">{sendDisabledHint}</p>
        )}
      </div>
    </section>
  );
}
