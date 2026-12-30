"use client";

import { useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { Check, LoaderCircle, Send } from "lucide-react";
import { useTranslation } from "react-i18next";
// eslint-disable-next-line architecture/boundaries -- Invitation composition needs the wedding delivery quota gate.
import { FeatureLimitNotice, useWeddingPlan } from "@/features/plans";
import { useLocale } from "@/i18n/language-context";
import { formatNumber } from "@/i18n/format";
import { MAX_MESSAGE_RECIPIENTS } from "@/shared/lib/message-recipients";
import { Button, buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import type {
  InvitationBatch,
  InvitationChannel,
  InvitationDraft,
  InvitationPreview,
  InvitationSmsPreflight,
} from "../api/invitation-messaging.api";
import { buildSendChecklist, type MessagingStep } from "../lib/messaging-readiness";
import type { InvitationRecipientRouting } from "../utils/recipient-routing";
import { countSmsSegments, MAX_SMS_SEGMENTS, PREFERRED_SMS_SEGMENTS } from "../utils/sms-segments";
import { MessagingChannelSelector, type ChannelQuota } from "./messaging-channel-selector";
import { MessagingComposeStep } from "./messaging-compose-step";
import {
  MessagingSendStep,
  type MessagingRecipient,
  type OnlinePreferenceFilter,
} from "./messaging-send-step";

export type { OnlinePreferenceFilter };

type PlanQuery = ReturnType<typeof useWeddingPlan>;
type QuotaIssue =
  { channel: InvitationChannel; quota: ChannelQuota | null; requested: number } | undefined;
type Group = { id: string; name: string };
type FieldName = "subject" | "content" | "smsContent";

type Props = {
  weddingId: string;
  isPublished: boolean;
  canViewGuests: boolean;
  isOwner: boolean;
  plan: PlanQuery;
  planUnavailable: boolean;
  quotaIssue: QuotaIssue;
  quotaFor: (channel: InvitationChannel) => ChannelQuota | null;
  draft: InvitationDraft | null | undefined;
  subject: string;
  content: string;
  smsContent: string;
  dirty: boolean;
  emailFallback: boolean;
  smsFallback: boolean;
  smsPreflight: InvitationSmsPreflight | undefined;
  smsPreflightPending: boolean;
  smsPreflightError: string;
  emailInstructions: string;
  setEmailInstructions: (value: string) => void;
  smsInstructions: string;
  setSmsInstructions: (value: string) => void;
  saveMessage: string;
  templateErrors: string[];
  conflictDraft: InvitationDraft | null;
  onRestoreLatest: () => void;
  onRetryOnLatest: () => void;
  savePending: boolean;
  generatePending: boolean;
  generateSmsPending: boolean;
  testPending: boolean;
  generateError: string;
  generateSmsError: string;
  testError: string;
  onUpdateField: (key: FieldName, value: string) => void;
  onGenerateEmail: () => void;
  onGenerateSms: () => void;
  onSendTest: () => void;
  composeChannel: InvitationChannel;
  onComposeChannelChange: (channel: InvitationChannel) => void;
  allRecipients: MessagingRecipient[];
  groups: Group[];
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
  hiddenPrintedCount?: number;
  filteredRecipients: MessagingRecipient[];
  recipientsPending: boolean;
  recipientsError: boolean;
  recipientsErrorMessage: string;
  onReloadRecipients: () => void;
  channels: InvitationChannel[];
  onChannelsChange: (channels: InvitationChannel[]) => void;
  routing: InvitationRecipientRouting;
  missingContactCount: number;
  onRemoveMissingContacts: () => void;
  selectionCount: number;
  previewGuestId: string;
  onPreviewGuestIdChange: (id: string) => void;
  preview: InvitationPreview | undefined;
  previewPending: boolean;
  previewError: string;
  previewReviewed: boolean;
  onRefreshPreview: () => Promise<boolean>;
  canSend: boolean;
  sendPending: boolean;
  hasUncertainSend: boolean;
  sendError: string;
  sendErrorIsDefinitive: boolean;
  onConfirmSend: () => void;
  onRetryUncertain: () => void;
  activeBatchId: string;
  batch: InvitationBatch | undefined;
  batchStatusLabel: (status: string) => string;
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
};

export function InvitationWorkspaceView(props: Props) {
  const { t } = useTranslation("invitations");
  const { t: tPlans } = useTranslation("plans");
  const { language } = useLocale();
  const [step, setStep] = useState<MessagingStep>(2);
  const [advancing, setAdvancing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const selectedSet = useMemo(() => new Set(props.selectedIds), [props.selectedIds]);
  const selectedRecipients = useMemo(
    () => props.allRecipients.filter((recipient) => selectedSet.has(recipient.id)),
    [props.allRecipients, selectedSet],
  );
  const pickerRecipients = useMemo(
    () =>
      props.recipientMode === "GROUP"
        ? props.allRecipients.filter((recipient) => recipient.groupId === props.groupId)
        : props.filteredRecipients,
    [props.allRecipients, props.filteredRecipients, props.groupId, props.recipientMode],
  );
  const totalEmailContacts = useMemo(
    () => props.allRecipients.filter((guest) => Boolean(guest.email?.trim())).length,
    [props.allRecipients],
  );
  const totalSmsContacts = useMemo(
    () => props.allRecipients.filter((guest) => Boolean(guest.phone?.trim())).length,
    [props.allRecipients],
  );
  const hasIntraBatchSharedContacts = useMemo(() => {
    const wantsEmail = props.channels.includes("EMAIL");
    const wantsSms = props.channels.includes("SMS");
    const seenEmails = new Set<string>();
    const seenPhones = new Set<string>();
    for (const guest of selectedRecipients) {
      if (wantsEmail && guest.email?.trim()) {
        const key = guest.email.trim().toLowerCase();
        if (seenEmails.has(key)) return true;
        seenEmails.add(key);
      }
      if (wantsSms && guest.phone?.trim()) {
        const digits = guest.phone.replace(/\D/g, "");
        if (digits.length >= 7) {
          if (seenPhones.has(digits)) return true;
          seenPhones.add(digits);
        }
      }
    }
    return false;
  }, [props.channels, selectedRecipients]);

  const previewSmsSegments = props.preview
    ? (props.preview.smsSegments ?? countSmsSegments(props.preview.smsContent).segments)
    : undefined;
  const hasSmsOverLimit = previewSmsSegments !== undefined && previewSmsSegments > MAX_SMS_SEGMENTS;
  const hasSmsPreferredLimit =
    previewSmsSegments !== undefined &&
    previewSmsSegments > PREFERRED_SMS_SEGMENTS &&
    previewSmsSegments <= MAX_SMS_SEGMENTS;
  const hasSmsTargets = props.channels.includes("SMS") && props.routing.smsIds.length > 0;
  const sendAllowed = props.canSend && !(hasSmsTargets && hasSmsOverLimit);
  const activeChannelQuota = props.quotaIssue?.quota;
  const isEmailOnlyChannel = props.channels.length === 1 && props.channels[0] === "EMAIL";
  const isSmsOnlyChannel = props.channels.length === 1 && props.channels[0] === "SMS";
  const effectiveSendChannels: InvitationChannel[] = [
    ...(props.routing.emailIds.length > 0 ? (["EMAIL"] as const) : []),
    ...(props.routing.smsIds.length > 0 ? (["SMS"] as const) : []),
  ];
  const missingContactsMessage = isEmailOnlyChannel
    ? t("missingContactsEmail", { count: props.missingContactCount })
    : isSmsOnlyChannel
      ? t("missingContactsSms", { count: props.missingContactCount })
      : t("missingContactsBoth", { count: props.missingContactCount });
  const removeMissingContactsLabel = isEmailOnlyChannel
    ? t("removeMissingEmail", { count: props.missingContactCount })
    : isSmsOnlyChannel
      ? t("removeMissingSms", { count: props.missingContactCount })
      : t("removeMissingContacts", { count: props.missingContactCount });
  const batchStatusTone =
    props.batch?.status === "FAILED" || props.batch?.status === "PARTIAL_FAILED"
      ? "bg-destructive/10 text-destructive"
      : props.batch?.status === "PENDING" ||
          props.batch?.status === "ACCEPTED" ||
          props.batch?.status === "NEEDS_REVIEW" ||
          props.batch?.status === "SIMULATED"
        ? "bg-amber-50 text-amber-800"
        : "bg-emerald-50 text-emerald-800";

  const checklist = useMemo(
    () =>
      buildSendChecklist({
        isPublished: props.isPublished,
        hasDraft: Boolean(props.draft),
        dirty: props.dirty,
        hasConflict: Boolean(props.conflictDraft),
        templateErrorCount: props.templateErrors.length,
        previewReviewed: props.previewReviewed,
        canViewGuests: props.canViewGuests,
        channels: props.channels,
        selectionCount: props.selectionCount,
        maxRecipients: MAX_MESSAGE_RECIPIENTS,
        deliverableCount: props.routing.emailIds.length + props.routing.smsIds.length,
        missingContactCount: props.missingContactCount,
        planPending: props.plan.isPending,
        planUnavailable: props.planUnavailable,
        hasQuotaIssue: Boolean(props.quotaIssue),
        hasSmsTargets,
        smsPreflightPending: props.smsPreflightPending,
        smsPreflightError: Boolean(props.smsPreflightError),
        smsPreflight: props.smsPreflight,
        previewSmsOverLimit: hasSmsOverLimit,
      }),
    [
      hasSmsOverLimit,
      hasSmsTargets,
      props.canViewGuests,
      props.channels,
      props.conflictDraft,
      props.dirty,
      props.draft,
      props.isPublished,
      props.missingContactCount,
      props.plan.isPending,
      props.planUnavailable,
      props.previewReviewed,
      props.quotaIssue,
      props.routing.emailIds.length,
      props.routing.smsIds.length,
      props.selectionCount,
      props.smsPreflight,
      props.smsPreflightError,
      props.smsPreflightPending,
      props.templateErrors.length,
    ],
  );

  const step1Done =
    checklist.find((i) => i.id === "draft")?.status === "ok" &&
    checklist.find((i) => i.id === "preview")?.status === "ok";

  function toggleChannel(channel: InvitationChannel, checked: boolean) {
    props.onChannelsChange(
      checked
        ? [...new Set([...props.channels, channel])]
        : props.channels.filter((current) => current !== channel),
    );
  }

  function addCurrentGroup() {
    const groupGuestIds = props.allRecipients
      .filter((guest) => guest.groupId === props.groupId)
      .map((guest) => guest.id);
    props.onSelectedIdsChange((current) => [...new Set([...current, ...groupGuestIds])]);
  }

  async function handleSaveAndContinue() {
    if ((!props.dirty && props.previewReviewed) || !props.previewGuestId || !props.draft) {
      setStep(2);
      return;
    }
    setAdvancing(true);
    try {
      const ok = await props.onRefreshPreview();
      if (ok) setStep(2);
    } finally {
      setAdvancing(false);
    }
  }

  function renderPlanNotice() {
    if (props.plan.isPending)
      return (
        <p role="status" className="text-xs text-muted-foreground">
          {t("plan.checking")}
        </p>
      );
    if (props.planUnavailable)
      return (
        <FeatureLimitNotice
          status="unavailable"
          title={tPlans("gate.unknownTitle")}
          description={tPlans("gate.unknownDescription")}
          retryLabel={tPlans("gate.retry")}
          onRetry={() => void props.plan.refetch()}
          variant="compact"
        />
      );
    if (!activeChannelQuota || !props.plan.data || props.plan.isError) return null;
    const notIncluded = activeChannelQuota.limit === 0;
    return (
      <FeatureLimitNotice
        title={t(notIncluded ? "plan.channelNotIncludedTitle" : "plan.quotaInsufficientTitle", {
          channel: props.quotaIssue?.channel,
        })}
        description={
          notIncluded
            ? props.isOwner
              ? tPlans("gate.notIncludedOwnerDescription", {
                  feature: tPlans(`gate.features.${activeChannelQuota.feature}`),
                  planName: props.plan.data.planName,
                })
              : tPlans("gate.contactOwner", {
                  feature: tPlans(`gate.features.${activeChannelQuota.feature}`),
                  planName: props.plan.data.planName,
                })
            : t("plan.quotaInsufficientDescription", {
                remaining:
                  activeChannelQuota.remaining === null
                    ? t("plan.unlimited")
                    : formatNumber(activeChannelQuota.remaining, language),
                requested: formatNumber(
                  props.quotaIssue?.requested ?? props.selectionCount,
                  language,
                ),
              })
        }
        usage={t("plan.quotaUsage", {
          used: formatNumber(activeChannelQuota.used, language),
          limit:
            activeChannelQuota.limit === null
              ? t("plan.unlimited")
              : formatNumber(activeChannelQuota.limit, language),
        })}
        variant="compact"
        upgradeHref={
          props.isOwner ? `/weddings/${encodeURIComponent(props.weddingId)}/plan` : undefined
        }
        upgradeLabel={props.isOwner ? tPlans("gate.viewPlans") : undefined}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact 1-row bar: Channel Pills (left) + 2-Step Switcher (right) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/80 px-3.5 py-2.5">
        <MessagingChannelSelector
          channels={props.channels}
          onToggleChannel={toggleChannel}
          quotaFor={props.quotaFor}
          totalEmailContacts={totalEmailContacts}
          totalSmsContacts={totalSmsContacts}
          disabled={props.sendPending || props.hasUncertainSend || props.plan.isPending}
        />

      </div>

      {/* Phương án B: Full-width clear Stepper (1. Chọn người nhận -> 2. Soạn nội dung & Xem trước) */}
      <nav
        aria-label={t("workflowSteps")}
        className="grid grid-cols-1 gap-2 rounded-2xl border border-border bg-card p-1.5 sm:grid-cols-2"
      >
        <button
          type="button"
          data-testid="messaging-step-2"
          aria-current={step === 2 ? "step" : undefined}
          onClick={() => setStep(2)}
          className={cn(
            "flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition sm:text-sm",
            step === 2
              ? "bg-primary/10 text-primary ring-1 ring-primary/20"
              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <span
            className={cn(
              "grid size-5 place-items-center rounded-full text-[11px] font-bold",
              step === 2
                ? "bg-primary text-primary-foreground"
                : props.selectionCount > 0
                  ? "bg-emerald-600 text-white"
                  : "bg-muted text-muted-foreground",
            )}
          >
            {step !== 2 && props.selectionCount > 0 ? (
              <Check className="size-3" aria-hidden="true" />
            ) : (
              "1"
            )}
          </span>
          <span>Chọn người nhận</span>
          <span className="rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-semibold text-foreground tabular-nums shadow-2xs">
            {formatNumber(props.selectionCount, language)} đã chọn
          </span>
        </button>

        <button
          type="button"
          data-testid="messaging-step-1"
          aria-current={step === 1 ? "step" : undefined}
          onClick={() => setStep(1)}
          className={cn(
            "flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition sm:text-sm",
            step === 1
              ? "bg-primary/10 text-primary ring-1 ring-primary/20"
              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <span
            className={cn(
              "grid size-5 place-items-center rounded-full text-[11px] font-bold",
              step === 1
                ? "bg-primary text-primary-foreground"
                : step1Done
                  ? "bg-emerald-600 text-white"
                  : "bg-muted text-muted-foreground",
            )}
          >
            {step !== 1 && step1Done ? (
              <Check className="size-3" aria-hidden="true" />
            ) : (
              "2"
            )}
          </span>
          <span>Soạn nội dung &amp; Xem trước</span>
        </button>
      </nav>

      {/* Step 1: Compose & Live Preview */}
      {step === 1 && (
        <MessagingComposeStep
          channels={props.channels}
          composeChannel={props.composeChannel}
          onComposeChannelChange={props.onComposeChannelChange}
          draft={props.draft}
          subject={props.subject}
          content={props.content}
          smsContent={props.smsContent}
          dirty={props.dirty}
          canViewGuests={props.canViewGuests}
          isPublished={props.isPublished}
          emailFallback={props.emailFallback}
          smsFallback={props.smsFallback}
          smsPreflight={props.smsPreflight}
          emailInstructions={props.emailInstructions}
          setEmailInstructions={props.setEmailInstructions}
          smsInstructions={props.smsInstructions}
          setSmsInstructions={props.setSmsInstructions}
          saveMessage={props.saveMessage}
          templateErrors={props.templateErrors}
          conflictDraft={props.conflictDraft}
          onRestoreLatest={props.onRestoreLatest}
          onRetryOnLatest={props.onRetryOnLatest}
          savePending={props.savePending}
          generatePending={props.generatePending}
          generateSmsPending={props.generateSmsPending}
          testPending={props.testPending}
          generateError={props.generateError}
          generateSmsError={props.generateSmsError}
          testError={props.testError}
          onUpdateField={props.onUpdateField}
          onGenerateEmail={props.onGenerateEmail}
          onGenerateSms={props.onGenerateSms}
          onSendTest={props.onSendTest}
          allRecipients={props.allRecipients}
          recipientsPending={props.recipientsPending}
          recipientsError={props.recipientsError}
          previewGuestId={props.previewGuestId}
          onPreviewGuestIdChange={props.onPreviewGuestIdChange}
          preview={props.preview}
          previewPending={props.previewPending}
          previewError={props.previewError}
          onRefreshPreview={() => void props.onRefreshPreview()}
          advancing={advancing}
          onSaveAndContinue={() => void handleSaveAndContinue()}
        />
      )}

      {/* Step 2: Unified Select Guests & Send */}
      {step === 2 && (
        <MessagingSendStep
          weddingId={props.weddingId}
          canViewGuests={props.canViewGuests}
          channels={props.channels}
          allRecipients={props.allRecipients}
          pickerRecipients={pickerRecipients}
          groups={props.groups}
          selectedIds={props.selectedIds}
          onSelectedIdsChange={props.onSelectedIdsChange}
          recipientMode={props.recipientMode}
          onRecipientModeChange={props.onRecipientModeChange}
          groupId={props.groupId}
          onGroupIdChange={props.onGroupIdChange}
          recipientGroupFilter={props.recipientGroupFilter}
          onRecipientGroupFilterChange={props.onRecipientGroupFilterChange}
          recipientStatusFilter={props.recipientStatusFilter}
          onRecipientStatusFilterChange={props.onRecipientStatusFilterChange}
          recipientContactFilter={props.recipientContactFilter}
          onRecipientContactFilterChange={props.onRecipientContactFilterChange}
          recipientPreferenceFilter={props.recipientPreferenceFilter}
          onRecipientPreferenceFilterChange={props.onRecipientPreferenceFilterChange}
          hiddenPrintedCount={props.hiddenPrintedCount ?? 0}
          recipientsPending={props.recipientsPending}
          recipientsError={props.recipientsError}
          recipientsErrorMessage={props.recipientsErrorMessage}
          onReloadRecipients={props.onReloadRecipients}
          routing={props.routing}
          selectionCount={props.selectionCount}
          missingContactCount={props.missingContactCount}
          missingContactsMessage={missingContactsMessage}
          removeMissingContactsLabel={removeMissingContactsLabel}
          onRemoveMissingContacts={props.onRemoveMissingContacts}
          hasIntraBatchSharedContacts={hasIntraBatchSharedContacts}
          onAddCurrentGroup={addCurrentGroup}
          checklist={checklist}
          hasSmsTargets={hasSmsTargets}
          smsPreflight={props.smsPreflight}
          smsPreflightPending={props.smsPreflightPending}
          smsPreflightError={props.smsPreflightError}
          preview={props.preview}
          previewPending={props.previewPending}
          savePending={props.savePending}
          canRefreshPreview={Boolean(
            props.previewGuestId && props.draft && props.templateErrors.length === 0,
          )}
          onRefreshPreview={() => void props.onRefreshPreview()}
          planNotice={renderPlanNotice()}
          sendAllowed={sendAllowed}
          sendPending={props.sendPending}
          hasUncertainSend={props.hasUncertainSend}
          sendError={props.sendError}
          sendErrorIsDefinitive={props.sendErrorIsDefinitive}
          onOpenConfirmDialog={() => setConfirmOpen(true)}
          onRetryUncertain={props.onRetryUncertain}
          onGoToStep={setStep}
          activeBatchId={props.activeBatchId}
          batch={props.batch}
          batchStatusLabel={props.batchStatusLabel}
          batchStatusTone={batchStatusTone}
          batchPending={props.batchPending}
          batchError={props.batchError}
          batchRefreshing={props.batchRefreshing}
          onRefreshBatch={props.onRefreshBatch}
          retryPending={props.retryPending}
          retryCount={props.retryCount}
          retryError={props.retryError}
          onRetryFailed={props.onRetryFailed}
          onOpenHistory={props.onOpenHistory}
          formatBatchDate={props.formatBatchDate}
        />
      )}

      {/* Mobile Sticky Action Bar */}
      <div className="sticky bottom-0 z-20 -mx-3 flex items-center gap-3 border-t bg-background/95 px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:hidden">
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
          {t("recipientsSelectedCount", { count: props.selectionCount })}
        </span>
        {step === 1 ? (
          <Button
            type="button"
            size="sm"
            className="rounded-full"
            disabled={advancing || props.savePending || props.previewPending}
            onClick={() => void handleSaveAndContinue()}
          >
            {advancing ? <LoaderCircle className="mr-1.5 size-3.5 animate-spin" /> : null}
            {t("messagingUi.compact.continueToSend")}
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            className="rounded-full"
            disabled={!sendAllowed}
            onClick={() => setConfirmOpen(true)}
          >
            {props.sendPending ? (
              <LoaderCircle className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="mr-1.5 size-3.5" aria-hidden="true" />
            )}
            {props.sendPending ? t("queueingSend") : t("queueSendShort")}
          </Button>
        )}
      </div>

      {/* Final Confirmation AlertDialog */}
      <AlertDialog.Root open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border bg-card p-5 shadow-xl sm:p-6">
            <AlertDialog.Title className="text-lg font-semibold">
              {t("confirmSendTitle")}
            </AlertDialog.Title>
            <AlertDialog.Description className="mt-1 text-sm text-muted-foreground">
              {t("confirmSendSummary")}
            </AlertDialog.Description>
            <dl className="mt-5 divide-y rounded-xl bg-muted/50 px-4">
              <div className="flex justify-between gap-3 py-3 text-sm">
                <dt className="text-muted-foreground">{t("deliveryChannels")}</dt>
                <dd className="text-right font-medium">
                  {(effectiveSendChannels.length ? effectiveSendChannels : props.channels).join(
                    " + ",
                  ) || t("noneSelected")}
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-3 text-sm">
                <dt className="text-muted-foreground">{t("recipientsSummary")}</dt>
                <dd className="font-medium">{formatNumber(props.selectionCount, language)}</dd>
              </div>
              {props.channels.length > 1 && (
                <>
                  <div className="flex justify-between gap-3 py-3 text-sm">
                    <dt className="text-muted-foreground">{t("emailRecipientsReady")}</dt>
                    <dd className="font-medium">
                      {formatNumber(props.routing.emailIds.length, language)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-3 text-sm">
                    <dt className="text-muted-foreground">{t("smsRecipientsReady")}</dt>
                    <dd className="font-medium">
                      {formatNumber(props.routing.smsIds.length, language)}
                    </dd>
                  </div>
                </>
              )}
              <div className="flex justify-between gap-3 py-3 text-sm">
                <dt className="text-muted-foreground">{t("contactsReady")}</dt>
                <dd className="font-medium">
                  {formatNumber(props.selectionCount - props.missingContactCount, language)}
                </dd>
              </div>
              {hasSmsTargets && props.preview?.smsSegments !== undefined && (
                <div className="flex justify-between gap-3 py-3 text-sm">
                  <dt className="text-muted-foreground">{t("smsSegmentsPerGuest")}</dt>
                  <dd className="text-right font-medium">
                    {t("smsSegmentsLabel", { count: props.preview.smsSegments })}
                  </dd>
                </div>
              )}
            </dl>
            {hasSmsTargets && hasSmsOverLimit && (
              <p className="mt-3 rounded-lg bg-destructive/5 p-3 text-sm text-destructive">
                {t("smsOverLimit")}
              </p>
            )}
            {hasSmsTargets && hasSmsPreferredLimit && !hasSmsOverLimit && (
              <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                {t("smsPreferredLimit")}
              </p>
            )}
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Cancel className={buttonVariants({ variant: "outline" })}>
                {t("cancelSend")}
              </AlertDialog.Cancel>
              <AlertDialog.Action
                className={buttonVariants()}
                disabled={!sendAllowed || props.sendPending}
                onClick={(event) => {
                  event.preventDefault();
                  if (!sendAllowed || props.sendPending) return;
                  setConfirmOpen(false);
                  props.onConfirmSend();
                }}
              >
                {props.sendPending ? (
                  <LoaderCircle className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="mr-1.5 size-4" aria-hidden="true" />
                )}
                {t("confirmSendAction")}
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}
