"use client";

import { useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { z } from "zod";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  History,
  LoaderCircle,
  Mail,
  MessageSquareText,
  Pencil,
  RefreshCw,
  Send,
  SlidersHorizontal,
  UserMinus,
  Users,
  XCircle,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/language-context";
import { formatNumber } from "@/i18n/format";
import { MessageRecipientPicker } from "@/shared/components/message-recipient-picker";
import { MAX_MESSAGE_RECIPIENTS, type MessageRecipient } from "@/shared/lib/message-recipients";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { cn } from "@/shared/lib/utils";
import type {
  InvitationBatch,
  InvitationChannel,
  InvitationPreview,
  InvitationSmsPreflight,
} from "../api/invitation-messaging.api";
import {
  getActionableChecklistItems,
  type MessagingStep,
  type SendChecklistItem,
} from "../lib/messaging-readiness";
import {
  isRecipientEligibleForChannels,
  type InvitationRecipientRouting,
} from "../utils/recipient-routing";
import { MAX_SMS_SEGMENTS, PREFERRED_SMS_SEGMENTS } from "../utils/sms-segments";

export type OnlinePreferenceFilter = "ONLINE_PRIORITY" | "ALL" | "PREFER_ONLINE" | "PREFER_PRINTED";

export type MessagingRecipient = MessageRecipient & {
  groupId?: string | null;
  groupName?: string | null;
  deliveryPreference?: "UNASSIGNED" | "ONLINE" | "PRINTED" | "BOTH";
};

export function MessagingSendStep({
  weddingId,
  canViewGuests,
  channels,
  allRecipients,
  pickerRecipients,
  groups,
  selectedIds,
  onSelectedIdsChange,
  recipientMode,
  onRecipientModeChange,
  groupId,
  onGroupIdChange,
  recipientGroupFilter,
  onRecipientGroupFilterChange,
  recipientStatusFilter,
  onRecipientStatusFilterChange,
  recipientContactFilter,
  onRecipientContactFilterChange,
  recipientPreferenceFilter,
  onRecipientPreferenceFilterChange,
  hiddenPrintedCount,
  recipientsPending,
  recipientsError,
  recipientsErrorMessage,
  onReloadRecipients,
  routing,
  selectionCount,
  missingContactCount,
  missingContactsMessage,
  removeMissingContactsLabel,
  onRemoveMissingContacts,
  hasIntraBatchSharedContacts,
  onAddCurrentGroup,
  checklist,
  hasSmsTargets,
  smsPreflight,
  smsPreflightPending,
  smsPreflightError,
  preview,
  previewPending,
  savePending,
  canRefreshPreview,
  onRefreshPreview,
  planNotice,
  sendAllowed,
  sendPending,
  hasUncertainSend,
  sendError,
  sendErrorIsDefinitive,
  onOpenConfirmDialog,
  onRetryUncertain,
  onGoToStep,
  activeBatchId,
  batch,
  batchStatusLabel,
  batchStatusTone,
  batchPending,
  batchError,
  batchRefreshing,
  onRefreshBatch,
  retryPending,
  retryCount,
  retryError,
  onRetryFailed,
  onOpenHistory,
  formatBatchDate,
}: {
  weddingId: string;
  canViewGuests: boolean;
  channels: readonly InvitationChannel[];
  allRecipients: readonly MessagingRecipient[];
  pickerRecipients: readonly MessagingRecipient[];
  groups: readonly { id: string; name: string }[];
  selectedIds: string[];
  onSelectedIdsChange: Dispatch<SetStateAction<string[]>>;
  recipientMode: "GUESTS" | "GROUP";
  onRecipientModeChange: (mode: "GUESTS" | "GROUP") => void;
  groupId: string;
  onGroupIdChange: (id: string) => void;
  recipientGroupFilter: string;
  onRecipientGroupFilterChange: (id: string) => void;
  recipientStatusFilter: string;
  onRecipientStatusFilterChange: (status: string) => void;
  recipientContactFilter: "ALL" | "ELIGIBLE" | "MISSING";
  onRecipientContactFilterChange: (filter: "ALL" | "ELIGIBLE" | "MISSING") => void;
  recipientPreferenceFilter?: OnlinePreferenceFilter;
  onRecipientPreferenceFilterChange?: (filter: OnlinePreferenceFilter) => void;
  hiddenPrintedCount: number;
  recipientsPending: boolean;
  recipientsError: boolean;
  recipientsErrorMessage: string;
  onReloadRecipients: () => void;
  routing: InvitationRecipientRouting;
  selectionCount: number;
  missingContactCount: number;
  missingContactsMessage: string;
  removeMissingContactsLabel: string;
  onRemoveMissingContacts: () => void;
  hasIntraBatchSharedContacts: boolean;
  onAddCurrentGroup: () => void;
  checklist: readonly SendChecklistItem[];
  hasSmsTargets: boolean;
  smsPreflight: InvitationSmsPreflight | undefined;
  smsPreflightPending: boolean;
  smsPreflightError: string;
  preview: InvitationPreview | undefined;
  previewPending: boolean;
  savePending: boolean;
  canRefreshPreview: boolean;
  onRefreshPreview: () => void;
  planNotice: ReactNode;
  sendAllowed: boolean;
  sendPending: boolean;
  hasUncertainSend: boolean;
  sendError: string;
  sendErrorIsDefinitive: boolean;
  onOpenConfirmDialog: () => void;
  onRetryUncertain: () => void;
  onGoToStep: (step: MessagingStep) => void;
  activeBatchId: string;
  batch: InvitationBatch | undefined;
  batchStatusLabel: (status: string) => string;
  batchStatusTone: string;
  batchPending: boolean;
  batchError: string;
  batchRefreshing: boolean;
  onRefreshBatch: () => void;
  retryPending: boolean;
  retryCount: number | null;
  retryError: string;
  onRetryFailed: () => void;
  onOpenHistory: () => void;
  formatBatchDate: (value: string) => string;
}) {
  const { t } = useTranslation("invitations");
  const { language } = useLocale();
  const { api, queryClient } = useRuntime();
  const scope = useReceptionScope();
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<{
    guest: MessageRecipient;
    email: string;
    phone: string;
    saving: boolean;
    error: string;
  } | null>(null);

  async function saveQuickContact() {
    if (!editingContact || editingContact.saving) return;
    const { guest, email, phone } = editingContact;
    setEditingContact((prev) => (prev ? { ...prev, saving: true, error: "" } : null));
    const basePath = scope?.receptionId
      ? `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(scope.receptionId)}/guest-planning`
      : `/weddings/${encodeURIComponent(weddingId)}/guest-planning`;
    try {
      const detailSchema = z.object({
        version: z.number(),
        recipientName: z.string(),
        honorific: z.string().nullable(),
        side: z.string(),
        group: z.object({ id: z.string() }).nullable(),
        note: z.string().nullable().optional(),
      });
      const detail = await api.request(`${basePath}/guests/${encodeURIComponent(guest.id)}`, {
        schema: detailSchema,
      });
      await api.request(`${basePath}/guests/${encodeURIComponent(guest.id)}`, {
        method: "PUT",
        body: {
          expectedVersion: detail.version,
          recipientName: detail.recipientName,
          honorific: detail.honorific,
          side: detail.side,
          group: detail.group?.id ?? "OTHER",
          phone: phone.trim() || null,
          note: detail.note ?? null,
          email: email.trim() || null,
        },
        schema: z.unknown(),
      });
      setEditingContact(null);
      await queryClient.invalidateQueries({ queryKey: ["guest-planning", weddingId] });
      onReloadRecipients();
    } catch (cause) {
      const message =
        cause instanceof ApiError && cause.message
          ? cause.message
          : "Không thể lưu liên hệ. Vui lòng thử lại.";
      setEditingContact((prev) => (prev ? { ...prev, saving: false, error: message } : null));
    }
  }

  const disabled = sendPending || hasUncertainSend;
  const actionableItems = getActionableChecklistItems(checklist);
  const hasAdvancedFilterActive =
    recipientGroupFilter !== "ALL" ||
    (recipientStatusFilter !== "ALL" && recipientStatusFilter !== "NOT_IN_BATCH") ||
    recipientContactFilter === "MISSING" ||
    (recipientPreferenceFilter !== undefined && recipientPreferenceFilter !== "ONLINE_PRIORITY");

  const showSmsPreflightBox =
    hasSmsTargets &&
    Boolean(
      smsPreflightPending ||
      smsPreflightError ||
      smsPreflight?.unsendableCount ||
      smsPreflight?.shortenedCount ||
      (smsPreflight && smsPreflight.maximumSegments > PREFERRED_SMS_SEGMENTS),
    );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* LEFT (8/12): Clean Recipient List */}
        <section
          aria-label={t("stepRecipientsTitle")}
          className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5 lg:col-span-8"
        >
          {/* Single Compact Filter & Mode Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label={t("recipientMode")}
              className="inline-flex rounded-xl bg-muted/70 p-0.5"
            >
              {(
                [
                  ["GUESTS", t("chooseGuests")],
                  ["GROUP", t("chooseGroup")],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={recipientMode === mode}
                  className={cn(
                    "h-8 rounded-lg px-3 text-xs font-semibold transition",
                    recipientMode === mode
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  onClick={() => onRecipientModeChange(mode)}
                >
                  {label}
                </button>
              ))}
            </div>

            {recipientMode === "GUESTS" && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(() => {
                  const baseReady = allRecipients.filter((g) =>
                    isRecipientEligibleForChannels(g, [...channels]),
                  ).length;
                  const baseMissing = Math.max(0, allRecipients.length - baseReady);
                  return (
                    [
                      {
                        key: "ready",
                        label: `Sẵn sàng gửi (${formatNumber(baseReady, language)})`,
                        active:
                          recipientStatusFilter === "NOT_IN_BATCH" &&
                          recipientContactFilter === "ELIGIBLE",
                        onClick: () => {
                          const alreadyActive =
                            recipientStatusFilter === "NOT_IN_BATCH" &&
                            recipientContactFilter === "ELIGIBLE";
                          onRecipientStatusFilterChange(alreadyActive ? "ALL" : "NOT_IN_BATCH");
                          onRecipientContactFilterChange(alreadyActive ? "ALL" : "ELIGIBLE");
                        },
                      },
                      {
                        key: "missing",
                        label: `Thiếu liên hệ (${formatNumber(baseMissing, language)})`,
                        active:
                          recipientStatusFilter === "NOT_IN_BATCH" &&
                          recipientContactFilter === "MISSING",
                        onClick: () => {
                          const alreadyActive =
                            recipientStatusFilter === "NOT_IN_BATCH" &&
                            recipientContactFilter === "MISSING";
                          onRecipientStatusFilterChange(alreadyActive ? "ALL" : "NOT_IN_BATCH");
                          onRecipientContactFilterChange(alreadyActive ? "ALL" : "MISSING");
                        },
                      },
                      {
                        key: "unsent",
                        label: t("messagingUi.compact.quickFilterUnsent"),
                        active:
                          recipientStatusFilter === "NOT_IN_BATCH" &&
                          recipientContactFilter === "ALL",
                        onClick: () => {
                          const alreadyActive =
                            recipientStatusFilter === "NOT_IN_BATCH" &&
                            recipientContactFilter === "ALL";
                          onRecipientStatusFilterChange(alreadyActive ? "ALL" : "NOT_IN_BATCH");
                          onRecipientContactFilterChange("ALL");
                        },
                      },
                      {
                        key: "all",
                        label: `${t("messagingUi.compact.quickFilterAll")} (${formatNumber(allRecipients.length, language)})`,
                        active: recipientStatusFilter === "ALL" && recipientContactFilter === "ALL",
                        onClick: () => {
                          onRecipientStatusFilterChange("ALL");
                          onRecipientContactFilterChange("ALL");
                        },
                      },
                    ] as const
                  );
                })().map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.onClick}
                    className={cn(
                      "h-8 rounded-full border px-3 text-xs font-medium transition",
                      chip.active
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                    )}
                  >
                    {chip.label}
                  </button>
                ))}

                <button
                  type="button"
                  aria-expanded={moreFiltersOpen}
                  onClick={() => setMoreFiltersOpen((prev) => !prev)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition",
                    moreFiltersOpen || hasAdvancedFilterActive
                      ? "border-primary/50 bg-primary/5 text-primary"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  <span>{t("messagingUi.compact.moreFilters")}</span>
                  {hasAdvancedFilterActive && (
                    <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Collapsible Advanced Filters (hidden by default to reduce visual noise) */}
          {recipientMode === "GUESTS" && moreFiltersOpen && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/25 p-3">
              <select
                id={`guest-group-filter-${weddingId}`}
                aria-label={t("filterGroup")}
                className="h-8 max-w-full min-w-0 rounded-lg border bg-background px-2.5 text-xs"
                value={recipientGroupFilter}
                onChange={(event) => onRecipientGroupFilterChange(event.target.value)}
              >
                <option value="ALL">{t("filterAllGroups")}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>

              <select
                id={`guest-status-filter-${weddingId}`}
                aria-label={t("filterDeliveryStatus")}
                className="h-8 max-w-full min-w-0 rounded-lg border bg-background px-2.5 text-xs"
                value={recipientStatusFilter}
                onChange={(event) => onRecipientStatusFilterChange(event.target.value)}
              >
                <option value="ALL">{t("filterAllStatuses")}</option>
                <option value="NOT_IN_BATCH">{t("filterNotInLatestBatch")}</option>
                <option value="PENDING">{t("filterPending")}</option>
                <option value="ACCEPTED">{t("filterAccepted")}</option>
                <option value="DELIVERED">{t("filterDelivered")}</option>
                <option value="FAILED">{t("filterFailed")}</option>
              </select>

              <select
                id={`guest-contact-filter-${weddingId}`}
                aria-label={t("filterContact")}
                className="h-8 max-w-full min-w-0 rounded-lg border bg-background px-2.5 text-xs"
                value={recipientContactFilter}
                onChange={(event) =>
                  onRecipientContactFilterChange(
                    event.target.value as "ALL" | "ELIGIBLE" | "MISSING",
                  )
                }
              >
                <option value="ALL">{t("filterAllContacts")}</option>
                <option value="ELIGIBLE">{t("filterEligibleContacts")}</option>
                <option value="MISSING">{t("filterMissingContacts")}</option>
              </select>

              {recipientPreferenceFilter && onRecipientPreferenceFilterChange && (
                <select
                  id={`guest-preference-filter-${weddingId}`}
                  aria-label={t("filterPreference")}
                  className="h-8 max-w-full min-w-0 rounded-lg border bg-background px-2.5 text-xs"
                  value={recipientPreferenceFilter}
                  onChange={(event) =>
                    onRecipientPreferenceFilterChange(event.target.value as OnlinePreferenceFilter)
                  }
                >
                  <option value="ONLINE_PRIORITY">{t("filterPreferenceOnlineDefault")}</option>
                  <option value="ALL">{t("filterPreferenceAll")}</option>
                  <option value="PREFER_ONLINE">{t("filterPreferenceOnlineOnly")}</option>
                  <option value="PREFER_PRINTED">{t("filterPreferencePrintedOnly")}</option>
                </select>
              )}
            </div>
          )}

          {/* Mode: Add by Group */}
          {recipientMode === "GROUP" && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border bg-muted/20 p-3">
              <select
                aria-label={t("guestGroup")}
                className="h-9 w-full max-w-full min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm sm:min-w-[200px]"
                value={groupId}
                onChange={(event) => onGroupIdChange(event.target.value)}
              >
                <option value="">{t("selectGroup")}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
              {groupId && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 rounded-lg"
                  disabled={disabled}
                  onClick={onAddCurrentGroup}
                >
                  <Users className="mr-1.5 size-3.5" aria-hidden="true" />
                  {t("addWholeGroup")}
                </Button>
              )}
            </div>
          )}

          {/* Subtle 1-line printed-hidden note */}
          {recipientMode === "GUESTS" &&
            recipientPreferenceFilter === "ONLINE_PRIORITY" &&
            hiddenPrintedCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
                <span>{t("printedOnlyHiddenNotice", { count: hiddenPrintedCount })}</span>
                <button
                  type="button"
                  className="font-semibold text-foreground underline underline-offset-2 hover:text-primary"
                  onClick={() => onRecipientPreferenceFilterChange?.("ALL")}
                >
                  {t("showAllPreferences")}
                </button>
              </div>
            )}

          {/* 1-click Missing Contact Fix */}
          {missingContactCount > 0 && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
            >
              <span className="font-medium">{missingContactsMessage}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 shrink-0 gap-1.5 rounded-full border-amber-300 bg-white px-2.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                disabled={disabled}
                onClick={onRemoveMissingContacts}
              >
                <UserMinus className="size-3.5" aria-hidden="true" />
                {removeMissingContactsLabel}
              </Button>
            </div>
          )}

          {hasIntraBatchSharedContacts && (
            <p
              role="status"
              data-testid="intra-batch-shared-contact-warning"
              className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950"
            >
              {t("messagingUi.recipients.sharedContactsWarning")}
            </p>
          )}

          {recipientsError && (
            <div role="alert" className="rounded-xl bg-destructive/5 p-3.5 text-xs">
              <p>{t("guestListFailed", { error: recipientsErrorMessage })}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 h-8"
                onClick={onReloadRecipients}
              >
                {t("reload")}
              </Button>
            </div>
          )}

          {!canViewGuests && (
            <p role="note" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-950">
              {t("guestViewRequired")}
            </p>
          )}

          {!recipientsError && recipientMode === "GROUP" && !groupId && (
            <p className="rounded-xl bg-muted/40 p-4 text-center text-xs text-muted-foreground">
              {t("selectGroupToContinue")}
            </p>
          )}

          {canViewGuests && !recipientsError && (recipientMode === "GUESTS" || groupId) && (
            <MessageRecipientPicker
              recipients={[...pickerRecipients]}
              selectedIds={selectedIds}
              onChange={(ids) => onSelectedIdsChange(ids)}
              loading={recipientsPending}
              failed={false}
              onRetry={onReloadRecipients}
              disabled={disabled}
              totalRecipientCount={pickerRecipients.length}
              isRecipientEligible={(guest) => isRecipientEligibleForChannels(guest, [...channels])}
              renderRecipientActions={
                canViewGuests
                  ? (guest) => (
                      <button
                        type="button"
                        disabled={disabled}
                        aria-label={`Sửa email / SĐT của ${guest.recipientName}`}
                        title="Sửa email / SĐT"
                        onClick={() =>
                          setEditingContact({
                            guest,
                            email: guest.email ?? "",
                            phone: guest.phone ?? "",
                            saving: false,
                            error: "",
                          })
                        }
                        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-40"
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                      </button>
                    )
                  : undefined
              }
              renderRecipientMeta={(guest) => {
                const hasEmail = Boolean(guest.email?.trim());
                const hasPhone = Boolean(guest.phone?.trim());
                const wantsEmail = channels.includes("EMAIL");
                const wantsSms = channels.includes("SMS");
                const bothChannels = wantsEmail && wantsSms;
                const isEligibleSelf = isRecipientEligibleForChannels(guest, [...channels]);
                const householdHasContact =
                  !isEligibleSelf &&
                  Boolean(guest.partyId) &&
                  allRecipients.some(
                    (other) =>
                      other.id !== guest.id &&
                      other.partyId === guest.partyId &&
                      isRecipientEligibleForChannels(other, [...channels]),
                  );
                const missingChannelLabel =
                  wantsEmail && !wantsSms
                    ? t("missingEmail")
                    : wantsSms && !wantsEmail
                      ? t("missingPhone")
                      : t("messagingUi.recipients.noContact");
                return (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                    {guest.groupName && <span>{guest.groupName}</span>}
                    {isEligibleSelf ? (
                      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                        ✓ Sẵn sàng gửi
                      </span>
                    ) : householdHasContact ? (
                      <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                        ✓ Nhóm đã có liên hệ
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700">
                        {missingChannelLabel}
                      </span>
                    )}
                    {bothChannels && hasEmail && !hasPhone && (
                      <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-900">
                        {t("channelEmailOnlyBadge")}
                      </span>
                    )}
                    {bothChannels && !hasEmail && hasPhone && (
                      <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-900">
                        {t("channelSmsOnlyBadge")}
                      </span>
                    )}
                  </span>
                );
              }}
            />
          )}

          {selectionCount > MAX_MESSAGE_RECIPIENTS && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {t("maxRecipients")}
            </p>
          )}
        </section>

        {/* RIGHT (4/12): Sticky Send Summary Card */}
        <aside className="min-w-0 space-y-3.5 rounded-2xl border border-primary/20 bg-gradient-to-b from-primary/5 via-card to-card p-4 sm:p-5 lg:sticky lg:top-6 lg:col-span-4">
          {/* Compact Totals */}
          <div className="flex items-baseline justify-between border-b pb-3">
            <span className="text-xs font-medium text-muted-foreground">
              {t("messagingUi.compact.totalSelected")}
            </span>
            <span className="text-2xl font-bold tabular-nums text-foreground">
              {formatNumber(selectionCount, language)}
            </span>
          </div>

          {/* Compact Channel Split Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {channels.includes("EMAIL") && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 ring-1 ring-sky-200/80 tabular-nums">
                <Mail className="size-3.5" aria-hidden="true" />
                Email: {formatNumber(routing.emailIds.length, language)}
              </span>
            )}
            {channels.includes("SMS") && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200/80 tabular-nums">
                <MessageSquareText className="size-3.5" aria-hidden="true" />
                SMS: {formatNumber(routing.smsIds.length, language)}
              </span>
            )}
            {hasSmsTargets && preview?.smsSegments !== undefined && (
              <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                {t("smsSegmentsLabel", { count: preview.smsSegments })}
              </span>
            )}
          </div>

          {/* Ready Badge OR Only Active Blockers/Warnings */}
          {actionableItems.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50/80 px-3 py-2 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200/70">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>{t("messagingUi.compact.readyToSend")}</span>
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
                      <XCircle
                        className="mt-0.5 size-3.5 shrink-0 text-destructive"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        className="mt-0.5 size-3.5 shrink-0 text-amber-600"
                        aria-hidden="true"
                      />
                    )}
                    <span className="leading-snug">
                      {t(`messagingUi.checklist.${item.id}.reasons.${item.reasonKey}`)}
                    </span>
                  </div>

                  {item.id === "preview" && canRefreshPreview ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-full bg-background px-2.5 text-[11px]"
                      disabled={previewPending || savePending}
                      onClick={onRefreshPreview}
                    >
                      {previewPending || savePending ? (
                        <LoaderCircle className="mr-1 size-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="mr-1 size-3" aria-hidden="true" />
                      )}
                      {t("messagingUi.compact.refreshPreviewShort")}
                    </Button>
                  ) : item.id === "recipients" && missingContactCount > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-full bg-background px-2.5 text-[11px]"
                      disabled={disabled}
                      onClick={onRemoveMissingContacts}
                    >
                      {removeMissingContactsLabel}
                    </Button>
                  ) : item.fixStep === 1 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-full bg-background px-2.5 text-[11px]"
                      onClick={() => onGoToStep(1)}
                    >
                      {t("messagingUi.compact.fixInStep1")}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {planNotice}

          {/* SMS Preflight Issues (only rendered when pending, error, warning, or blocked) */}
          {showSmsPreflightBox && (
            <div
              role={smsPreflightError ? "alert" : "status"}
              aria-live="polite"
              className={cn(
                "rounded-xl border p-3 text-xs leading-relaxed",
                smsPreflight?.unsendableCount || smsPreflightError
                  ? "border-destructive/30 bg-rose-50 text-rose-900"
                  : "border-amber-200 bg-amber-50/70 text-amber-950",
              )}
            >
              {smsPreflightPending ? (
                <p className="flex items-center gap-2">
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  {t("smsPreflightPending")}
                </p>
              ) : smsPreflightError ? (
                <p>{smsPreflightError}</p>
              ) : smsPreflight ? (
                <>
                  {smsPreflight.shortenedCount > 0 && (
                    <p>{t("smsResolveShortened", { count: smsPreflight.shortenedCount })}</p>
                  )}
                  {smsPreflight.maximumSegments > PREFERRED_SMS_SEGMENTS &&
                    smsPreflight.maximumSegments <= MAX_SMS_SEGMENTS &&
                    smsPreflight.unsendableCount === 0 && <p>{t("smsPreferredLimit")}</p>}
                  {smsPreflight.unsendableCount > smsPreflight.shortenedCount && (
                    <p>
                      {t("smsUnsendableRecipients", {
                        count: smsPreflight.unsendableCount - smsPreflight.shortenedCount,
                      })}
                    </p>
                  )}
                  {smsPreflight.issues.slice(0, 3).map((issue) => (
                    <p key={issue.guestId} className="mt-1 truncate">
                      <span className="font-semibold">{issue.recipientName}</span>
                      {" — "}
                      {issue.code === "SMS_COPY_WILL_BE_SHORTENED"
                        ? t("smsCopyShortenedIssue")
                        : issue.code === "SMS_CONTACT_REQUIRED"
                          ? t("errors.invalidPhone")
                          : issue.code === "INVITATION_LINK_INVALID"
                            ? t("errors.invalidInvitationLink")
                            : issue.code === "SMS_RECIPIENT_DETAILS_TOO_LONG"
                              ? t("errors.smsRecipientDetailsTooLong")
                              : t("errors.smsTooLong")}
                    </p>
                  ))}
                  {(smsPreflight.issues.length > 3 || smsPreflight.additionalIssueCount > 0) && (
                    <p className="mt-1">
                      {t("smsMoreRecipientIssues", {
                        count: smsPreflight.issues.length - 3 + smsPreflight.additionalIssueCount,
                      })}
                    </p>
                  )}
                </>
              ) : null}
            </div>
          )}

          {sendError && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive"
            >
              <p>
                {hasUncertainSend && !sendErrorIsDefinitive ? t("uncertainSendDetails") : sendError}
              </p>
              {hasUncertainSend && !sendErrorIsDefinitive && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="mt-2 h-7 rounded-full text-xs"
                  disabled={sendPending}
                  onClick={onRetryUncertain}
                >
                  {sendPending ? (
                    <LoaderCircle className="mr-1.5 size-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="mr-1.5 size-3" aria-hidden="true" />
                  )}
                  {t("retrySameRequest")}
                </Button>
              )}
            </div>
          )}

          <Button
            type="button"
            className="h-11 w-full rounded-xl text-sm font-semibold shadow-sm"
            disabled={!sendAllowed}
            onClick={onOpenConfirmDialog}
          >
            {sendPending ? (
              <LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="mr-2 size-4" aria-hidden="true" />
            )}
            {sendPending ? t("queueingSend") : t("queueSend", { count: selectionCount })}
          </Button>

          <button
            type="button"
            onClick={() => onGoToStep(1)}
            className="inline-flex w-full items-center justify-center gap-1.5 py-1 text-xs font-medium text-muted-foreground transition hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>{t("messagingUi.compact.backToContent")}</span>
          </button>
        </aside>
      </div>

      {/* Compact Latest Batch Bar */}
      {activeBatchId && (
        <section className="rounded-2xl border bg-card px-4 py-3.5" aria-label={t("latestBatch")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-foreground">{t("latestBatch")}</span>
              {batch && (
                <span className={`rounded-full px-2 py-0.5 font-medium ${batchStatusTone}`}>
                  {batchStatusLabel(batch.status)}
                </span>
              )}
              {batch && (
                <span className="text-muted-foreground">
                  {formatBatchDate(batch.createdAt)} · {t("sent")} {batch.sentCount}/
                  {batch.totalCount}
                  {batch.failedCount > 0 ? ` · ${t("failed")} ${batch.failedCount}` : ""}
                </span>
              )}
              {batchPending && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 text-muted-foreground"
                >
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  {t("loadingStatus")}
                </span>
              )}
              {!batchPending && !batch && !batchError && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 text-muted-foreground"
                >
                  <Clock3 className="size-3.5" aria-hidden="true" />
                  {t("loadingStatus")}
                </span>
              )}
              {batchError && (
                <span role="alert" className="text-destructive">
                  {batchError}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 rounded-full px-2.5 text-xs"
                disabled={batchRefreshing}
                onClick={onRefreshBatch}
              >
                {batchRefreshing ? (
                  <LoaderCircle className="mr-1 size-3 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="mr-1 size-3" aria-hidden="true" />
                )}
                {t("refresh")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 rounded-full px-2.5 text-xs"
                onClick={onOpenHistory}
              >
                <History className="mr-1 size-3" aria-hidden="true" />
                {t("historyTab")}
              </Button>
              {batch?.jobs.some((job) => job.status === "FAILED") && (
                <Button
                  type="button"
                  size="sm"
                  className="h-7 rounded-full px-2.5 text-xs"
                  disabled={retryPending}
                  onClick={onRetryFailed}
                >
                  {retryPending ? (
                    <LoaderCircle className="mr-1 size-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="mr-1 size-3" aria-hidden="true" />
                  )}
                  {t("retryFailed")}
                </Button>
              )}
            </div>
          </div>

          {(retryCount !== null || retryError) && (
            <p
              role={retryError ? "alert" : "status"}
              className={`mt-2 text-xs ${retryError ? "text-destructive" : "text-muted-foreground"}`}
            >
              {retryError || t("retriedJobs", { count: retryCount })}
            </p>
          )}
        </section>
      )}

      {editingContact && (
        <Modal
          open
          size="small"
          title="Sửa liên hệ"
          description={editingContact.guest.recipientName}
          onClose={() => {
            if (!editingContact.saving) setEditingContact(null);
          }}
        >
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void saveQuickContact();
            }}
          >
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Email</span>
              <input
                type="email"
                value={editingContact.email}
                onChange={(event) =>
                  setEditingContact((prev) =>
                    prev ? { ...prev, email: event.target.value } : null,
                  )
                }
                placeholder="khach@example.com"
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Số điện thoại</span>
              <input
                type="tel"
                value={editingContact.phone}
                onChange={(event) =>
                  setEditingContact((prev) =>
                    prev ? { ...prev, phone: event.target.value } : null,
                  )
                }
                placeholder="0901234567"
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
              />
            </label>
            {editingContact.error && (
              <p role="alert" className="text-xs text-destructive">
                {editingContact.error}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={editingContact.saving}
                onClick={() => setEditingContact(null)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={editingContact.saving}>
                {editingContact.saving ? "Đang lưu…" : "Lưu liên hệ"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
