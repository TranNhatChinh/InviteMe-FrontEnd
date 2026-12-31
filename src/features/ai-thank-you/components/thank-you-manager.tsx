"use client";

import { planErrorMessage } from "@/shared/lib/plan-error";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, History, LoaderCircle, RefreshCw, Send } from "lucide-react";
import { useLocale } from "@/i18n/language-context";
import { formatNumber } from "@/i18n/format";
// eslint-disable-next-line architecture/boundaries -- AI generation quota is the shared wedding plan entitlement, separate from template workflows.
import { FeatureLimitNotice, planEntitlementState, useWeddingPlan } from "@/features/plans";
import { usePermission } from "@/shared/components/permission-guard";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/feedback/empty-state";
import { cn } from "@/shared/lib/utils";
import { MAX_MESSAGE_RECIPIENTS, missingRecipientContacts } from "@/shared/lib/message-recipients";
import {
  approveThankYouTemplate,
  copyThankYouTemplate,
  deleteThankYouTemplate,
  editThankYouTemplate,
  generateThankYouSms,
  generateThankYouTemplateOptions,
  getThankYouBatch,
  listAllThankYouGuests,
  listThankYouBatches,
  listThankYouReceptions,
  listThankYouTemplates,
  previewThankYouSms,
  previewThankYouTemplate,
  queueThankYouTemplateMessages,
  retryThankYouBatch,
  type ThankYouTemplate,
} from "../api/thank-you.api";
import {
  COUPLE_MARK,
  DEFAULT_THANK_YOU_SMS,
  forFriend,
  fromFixedWords,
  GUEST_MARK,
  guestDisplayName,
  hasBrokenMark,
  isNotFriend,
} from "../lib/thank-you-pronouns";
import {
  buildThankYouChecklist,
  groupDuplicateContacts,
  resolveEffectiveSendGuestIds,
  syncThankYouEditorChannel,
  type ThankYouChannel,
  type ThankYouStep,
  type ThankYouTone,
} from "../lib/thank-you-readiness";
import { ThankYouChannelSelector } from "./thank-you-channel-selector";
import { ThankYouComposeStep } from "./thank-you-compose-step";
import { ThankYouConfirmModal } from "./thank-you-confirm-modal";
import { ThankYouHistoryTab } from "./thank-you-history-tab";
import { ThankYouSendStep } from "./thank-you-send-step";

type SendAttempt = {
  templateId: string;
  guestIds: string[];
  channels: string[];
  key: string;
  smsContent?: string;
  receptionId?: string;
  confirmReceptionsEnded: boolean;
  allowSeparateDuplicates?: boolean;
};

type Preview = {
  templateId: string;
  version: number;
  guestId: string;
  content: string;
  kind: "saved" | "draft" | "sample";
};

export function ThankYouPermissionFallback() {
  const { t } = useTranslation("thankYou");
  return (
    <EmptyState title={t("permissionDeniedTitle")} description={t("permissionDeniedDescription")} />
  );
}

function niceError(error: unknown, t: (key: string) => string, language: "vi" | "en") {
  if (error instanceof ApiError && error.backendCode === "AI_NOT_CONFIGURED")
    return t("errors.aiUnavailable");
  if (error instanceof ApiError && error.status === 429) return t("errors.rateLimited");
  if (error instanceof ApiError && error.status === 409) return t("errors.conflict");
  if (error instanceof ApiError && error.backendCode === "THANK_YOU_CONTACT_REQUIRED")
    return t("errors.contactRequired");
  if (error instanceof ApiError && error.backendCode === "THANK_YOU_CHANNEL_NOT_CONFIGURED")
    return t("errors.channelUnavailable");
  const planError = planErrorMessage(error, language);
  if (planError) return planError;
  if (error instanceof ApiError && error.backendCode === "AI_SMS_COPY_INVALID")
    return t("smsAiInvalid");
  if (error instanceof ApiError && error.backendCode === "THANK_YOU_SMS_TOO_LONG")
    return t("smsTooLong");
  if (error instanceof ApiError && error.backendCode === "THANK_YOU_ALREADY_QUEUED")
    return t("alreadyQueued");
  if (error instanceof ApiError && error.backendCode === "THANK_YOU_DUPLICATE_RECIPIENT")
    return t("duplicateRecipient");
  if (
    error instanceof ApiError &&
    error.backendCode === "THANK_YOU_RECIPIENT_PROFILES_NOT_DUPLICATES"
  )
    return t("duplicateLinkValidationFailed");
  if (error instanceof ApiError && error.backendCode === "WEDDING_RECEPTIONS_NOT_ENDED")
    return t("receptionsNotEnded");
  if (
    error instanceof ApiError &&
    error.backendCode === "WEDDING_RECEPTIONS_END_CONFIRMATION_REQUIRED"
  )
    return t("receptionsEndConfirmationRequired");
  if (error instanceof ApiError && error.backendCode?.startsWith("AI_"))
    return t("smsAiUnavailable");
  return t("errors.generic");
}

function deliveryStatusTone(status: string) {
  switch (status) {
    case "SENT":
    case "DELIVERED":
    case "COMPLETED":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "FAILED":
    case "PARTIAL_FAILED":
      return "border-rose-200 bg-rose-50 text-rose-800";
    case "PENDING":
    case "SENDING":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "ACCEPTED":
    case "UNKNOWN":
    case "NEEDS_REVIEW":
    case "REVIEW_REQUIRED":
    case "SIMULATED":
      return "border-amber-200 bg-amber-50 text-amber-900";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

const smsDraftKey = (weddingId: string) => `inviteme:thank-you-sms:${weddingId}`;
const smsDraftChangeEvent = "inviteme:thank-you-sms-change";
const thankYouBatchKey = (weddingId: string) => `inviteme:last-thank-you-batch:${weddingId}`;
const thankYouBatchChangeEvent = "inviteme:thank-you-batch-change";

function useStoredThankYouSms(weddingId: string) {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("storage", onChange);
      window.addEventListener(smsDraftChangeEvent, onChange);
      return () => {
        window.removeEventListener("storage", onChange);
        window.removeEventListener(smsDraftChangeEvent, onChange);
      };
    },
    () => {
      try {
        return window.localStorage.getItem(smsDraftKey(weddingId)) ?? DEFAULT_THANK_YOU_SMS;
      } catch {
        return DEFAULT_THANK_YOU_SMS;
      }
    },
    () => DEFAULT_THANK_YOU_SMS,
  );
}

function persistThankYouSms(weddingId: string, content: string): boolean {
  try {
    window.localStorage.setItem(smsDraftKey(weddingId), content);
    window.dispatchEvent(new Event(smsDraftChangeEvent));
    return true;
  } catch {
    return false;
  }
}

function useStoredThankYouBatchId(weddingId: string) {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("storage", onChange);
      window.addEventListener(thankYouBatchChangeEvent, onChange);
      return () => {
        window.removeEventListener("storage", onChange);
        window.removeEventListener(thankYouBatchChangeEvent, onChange);
      };
    },
    () => {
      try {
        return window.localStorage.getItem(thankYouBatchKey(weddingId)) ?? "";
      } catch {
        return "";
      }
    },
    () => "",
  );
}

function persistThankYouBatchId(weddingId: string, id: string): boolean {
  try {
    window.localStorage.setItem(thankYouBatchKey(weddingId), id);
    window.dispatchEvent(new Event(thankYouBatchChangeEvent));
    return true;
  } catch {
    return false;
  }
}

export function ThankYouManager({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("thankYou");
  const { t: tPlans } = useTranslation("plans");
  const { language } = useLocale();
  const { api } = useRuntime();
  const { isOwner } = usePermission();
  const plan = useWeddingPlan(weddingId);
  const client = useQueryClient();

  const [workspaceTab, setWorkspaceTab] = useState<"COMPOSE" | "HISTORY">("COMPOSE");
  const [step, setStep] = useState<ThankYouStep>(1);
  const [rawSelectedGuestIds, setSelectedGuestIds] = useState<string[]>([]);
  const [confirmedReceptionsEnded, setConfirmedReceptionsEnded] = useState(false);
  const [includeGiftAmount, setIncludeGiftAmount] = useState(false);
  const [aiTone, setAiTone] = useState<ThankYouTone>("WARM");
  const [aiVariantCount, setAiVariantCount] = useState<1 | 3>(1);
  const [aiInstructions, setAiInstructions] = useState("");
  const [aiSmsInstructions, setAiSmsInstructions] = useState("");
  const [recentOptionIds, setRecentOptionIds] = useState<string[]>([]);
  const [sendChannels, setSendChannels] = useState<string[]>(["EMAIL"]);
  const [editorChannel, setEditorChannel] = useState<ThankYouChannel>("EMAIL");
  const storedSmsContent = useStoredThankYouSms(weddingId);
  const [fallbackSmsContent, setFallbackSmsContent] = useState<string | null>(null);
  const smsContent = fallbackSmsContent ?? storedSmsContent;
  function updateSmsContent(value: string) {
    if (persistThankYouSms(weddingId, value)) setFallbackSmsContent(null);
    else setFallbackSmsContent(value);
  }
  const [smsGuestId, setSmsGuestId] = useState("");
  const [smsShownPreview, setSmsShownPreview] = useState<{
    content: string;
    guestId: string;
    rendered?: { content: string; encoding: string; units: number; segments: number };
  } | null>(null);
  const [activeTemplateId, setActiveTemplateId] = useState("");
  const [edits, setEdits] = useState<{ id: string; content: string } | null>(null);
  const [previewGuestId, setPreviewGuestId] = useState("");
  const [previewContent, setPreviewContent] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const storedBatchId = useStoredThankYouBatchId(weddingId);
  const [selectedHistoryBatchId, setSelectedHistoryBatchId] = useState("");
  const [fallbackBatchId, setFallbackBatchId] = useState<string | null>(null);
  function updateBatchId(id: string) {
    setSelectedHistoryBatchId(id);
    if (persistThankYouBatchId(weddingId, id)) setFallbackBatchId(null);
    else setFallbackBatchId(id);
  }
  const [uncertainSend, setUncertainSend] = useState<SendAttempt | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [preparingSend, setPreparingSend] = useState(false);
  const [receptionFilter, setReceptionFilter] = useState("ALL");
  const [duplicateStrategy, setDuplicateStrategy] = useState<"SINGLE" | "SEPARATE">("SINGLE");
  const [duplicateSourceChoice, setDuplicateSourceChoice] = useState<Record<string, string>>({});
  const templateKey = ["thank-you-templates", weddingId] as const;

  const receptionsQuery = useQuery({
    queryKey: ["thank-you-receptions", weddingId],
    queryFn: ({ signal }) => listThankYouReceptions(api, weddingId, signal),
    staleTime: 60_000,
  });
  const receptionNameById = useMemo(
    () => new Map((receptionsQuery.data ?? []).map((r) => [r.id, r.name])),
    [receptionsQuery.data],
  );
  const activeReceptionId = receptionFilter === "ALL" ? undefined : receptionFilter;

  const guests = useQuery({
    queryKey: ["thank-you-guests", weddingId, receptionFilter],
    queryFn: ({ signal }) => listAllThankYouGuests(api, weddingId, signal, activeReceptionId),
    staleTime: 60_000,
  });
  const recipients = useMemo(
    () =>
      (guests.data ?? []).map((guest) => ({
        ...guest,
        plainName: guest.recipientName,
        recipientName: guestDisplayName(guest.honorific, guest.recipientName),
        groupName: guest.group?.name ?? null,
        receptionName: guest.receptionId
          ? (receptionNameById.get(guest.receptionId) ?? null)
          : null,
      })),
    [guests.data, receptionNameById],
  );
  const selectableRecipientIds = useMemo(
    () => new Set(recipients.filter((guest) => !guest.thankYouSendStatus).map((guest) => guest.id)),
    [recipients],
  );
  const selectedGuestIds = useMemo(
    () => rawSelectedGuestIds.filter((id) => selectableRecipientIds.has(id)),
    [selectableRecipientIds, rawSelectedGuestIds],
  );
  const selected = useMemo(() => new Set(selectedGuestIds), [selectedGuestIds]);
  const selectedGuests = useMemo(
    () => recipients.filter((guest) => selected.has(guest.id)),
    [recipients, selected],
  );
  const duplicateContactGroups = useMemo(
    () => groupDuplicateContacts(selectedGuests),
    [selectedGuests],
  );
  const effectiveSendGuestIds = useMemo(
    () =>
      resolveEffectiveSendGuestIds(
        selectedGuestIds,
        duplicateContactGroups,
        duplicateStrategy,
        duplicateSourceChoice,
      ),
    [duplicateContactGroups, duplicateSourceChoice, duplicateStrategy, selectedGuestIds],
  );

  const channelReadyCounts = useMemo(() => {
    let email = 0;
    let sms = 0;
    for (const guest of recipients) {
      if (guest.thankYouSendStatus) continue;
      if (guest.email?.trim()) email += 1;
      if (guest.phone?.trim()) sms += 1;
    }
    return { email, sms };
  }, [recipients]);

  const templates = useQuery({
    queryKey: templateKey,
    queryFn: ({ signal }) => listThankYouTemplates(api, weddingId, signal),
  });
  const activeTemplate =
    templates.data?.items.find((template) => template.id === activeTemplateId) ??
    templates.data?.items[0];
  const content =
    edits && edits.id === activeTemplate?.id ? edits.content : (activeTemplate?.content ?? "");
  const dirty = Boolean(activeTemplate && content !== activeTemplate.content);
  const brokenMark =
    hasBrokenMark(content) || (sendChannels.includes("SMS") && hasBrokenMark(smsContent));
  const fixedLetter =
    selectedGuests.some((guest) => isNotFriend(guest.honorific, guest.plainName)) &&
    fromFixedWords(content) !== content;
  const fixedSms =
    selectedGuests.some((guest) => isNotFriend(guest.honorific, guest.plainName)) &&
    fromFixedWords(smsContent) !== smsContent;
  const guestsWithoutHonorific = selectedGuests.filter((guest) => !guest.honorific?.trim()).length;
  const previewGuests = selectedGuests.length ? selectedGuests : recipients;
  const effectiveSmsGuest = previewGuests.some((guest) => guest.id === smsGuestId)
    ? smsGuestId
    : "";
  const recipientNameById = useMemo(
    () => new Map(recipients.map((guest) => [guest.id, guest.recipientName])),
    [recipients],
  );
  const effectivePreviewGuest = previewGuests.some((guest) => guest.id === previewGuestId)
    ? previewGuestId
    : "";
  const currentPreview =
    previewContent?.templateId === activeTemplate?.id &&
    previewContent?.version === activeTemplate?.version
      ? previewContent
      : null;

  const batchesListQuery = useQuery({
    queryKey: ["thank-you-batches", weddingId],
    queryFn: ({ signal }) => listThankYouBatches(api, weddingId, 20, signal),
    staleTime: 30_000,
    retry: false,
  });
  const batchId =
    selectedHistoryBatchId ||
    fallbackBatchId ||
    storedBatchId ||
    batchesListQuery.data?.[0]?.id ||
    "";
  const batch = useQuery({
    queryKey: ["thank-you-batch", weddingId, batchId],
    queryFn: ({ signal }) => getThankYouBatch(api, weddingId, batchId, signal),
    enabled: Boolean(batchId),
    refetchInterval: (query) => (query.state.data?.pendingCount ? 2500 : false),
  });

  const smsPreview = useQuery({
    queryKey: ["thank-you-sms-preview", weddingId, selectedGuestIds, smsContent, activeReceptionId],
    queryFn: ({ signal }) =>
      previewThankYouSms(api, weddingId, selectedGuestIds, smsContent, activeReceptionId, signal),
    enabled:
      (sendChannels.includes("SMS") || editorChannel === "SMS") &&
      selectedGuestIds.length > 0 &&
      smsContent.trim().length > 0,
    retry: false,
    staleTime: 0,
  });

  const refreshTemplates = () => client.invalidateQueries({ queryKey: templateKey });
  function showError(reason: unknown) {
    setError(niceError(reason, t, language));
    if (reason instanceof ApiError && reason.status === 409) setConflict(true);
  }

  const generate = useMutation({
    mutationFn: () =>
      generateThankYouTemplateOptions(api, weddingId, {
        guestIds: [...selectedGuestIds],
        includeGiftAmount,
        receptionId: activeReceptionId,
        tone: aiTone,
        variantCount: selectedGuestIds.length > 0 ? aiVariantCount : 1,
        additionalInstructions: aiInstructions,
      }),
    onSuccess: async (options) => {
      await Promise.all([
        refreshTemplates(),
        client.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
      ]);
      setRecentOptionIds(options.map((o) => o.id));
      setActiveTemplateId(options[0]?.id ?? "");
      setEdits(null);
      setPreviewContent(null);
      setError("");
      setConflict(false);
    },
    onError: async (reason) => {
      showError(reason);
      if (reason instanceof ApiError && reason.backendCode === "PLAN_LIMIT_REACHED")
        await client.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    },
  });

  const generateSms = useMutation({
    mutationFn: () =>
      generateThankYouSms(api, weddingId, selectedGuestIds, activeReceptionId, aiSmsInstructions),
    onSuccess: (result) => {
      updateSmsContent(result.content);
      setSmsShownPreview(null);
      setError("");
      void client.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    },
    onError: showError,
  });

  const previewSingleSms = useMutation({
    mutationFn: ({ guestId, content: smsText }: { guestId: string; content: string }) =>
      previewThankYouSms(api, weddingId, [guestId], smsText, activeReceptionId),
    onSuccess: (items, input) => {
      if (items[0])
        setSmsShownPreview({ content: input.content, guestId: input.guestId, rendered: items[0] });
      setError("");
    },
    onError: showError,
  });

  const save = useMutation({
    mutationFn: ({ template, value }: { template: ThankYouTemplate; value: string }) =>
      editThankYouTemplate(api, weddingId, template.id, {
        content: value,
        expectedVersion: template.version,
        includeGiftAmount: template.includesGiftAmount,
      }),
    onSuccess: async () => {
      await refreshTemplates();
      setEdits(null);
      setPreviewContent(null);
      setError("");
    },
    onError: showError,
  });

  const personalize = useMutation({
    mutationFn: (input: { template: ThankYouTemplate; value: string }) =>
      copyThankYouTemplate(api, weddingId, input.template.id, input.value),
    onSuccess: async (copy) => {
      await refreshTemplates();
      setActiveTemplateId(copy.id);
      setEdits(null);
      setPreviewContent(null);
      setError("");
    },
    onError: showError,
  });

  const removeTemplate = useMutation({
    mutationFn: (template: ThankYouTemplate) =>
      deleteThankYouTemplate(api, weddingId, template.id, template.version),
    onSuccess: async (_data, deleted) => {
      setRecentOptionIds((ids) => ids.filter((id) => id !== deleted.id));
      if (activeTemplateId === deleted.id) setActiveTemplateId("");
      setEdits(null);
      setPreviewContent(null);
      setError("");
      await refreshTemplates();
    },
    onError: showError,
  });

  const preview = useMutation({
    mutationFn: ({
      template,
      guestId,
      draft,
    }: {
      template: ThankYouTemplate;
      guestId: string;
      draft?: string;
    }) => previewThankYouTemplate(api, weddingId, template.id, guestId, draft),
    onSuccess: (result, input) => {
      setPreviewContent({
        templateId: input.template.id,
        version: input.template.version,
        guestId: input.guestId,
        content: result.renderedContent,
        kind: input.draft === undefined ? "saved" : "draft",
      });
      setError("");
    },
    onError: showError,
  });

  const send = useMutation({
    mutationFn: (attempt: SendAttempt) =>
      queueThankYouTemplateMessages(
        api,
        weddingId,
        attempt.templateId,
        attempt.guestIds,
        attempt.channels,
        attempt.key,
        attempt.smsContent,
        attempt.receptionId,
        attempt.confirmReceptionsEnded,
        Boolean(attempt.allowSeparateDuplicates),
      ),
    onSuccess: async (result) => {
      setError("");
      setUncertainSend(null);
      updateBatchId(result.id);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["thank-you-guests", weddingId] }),
        client.invalidateQueries({ queryKey: ["thank-you-batches", weddingId] }),
        client.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
      ]);
    },
    onError: (reason) => {
      if (!(reason instanceof ApiError) || reason.code === "network" || reason.status >= 500)
        setError(t("uncertainSend"));
      else {
        setUncertainSend(null);
        setError(`${t("approvedSendFailed")} ${niceError(reason, t, language)}`);
      }
    },
  });

  const retry = useMutation({
    mutationFn: () => retryThankYouBatch(api, weddingId, batchId),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["thank-you-batch", weddingId, batchId] }),
        client.invalidateQueries({ queryKey: ["thank-you-batches", weddingId] }),
      ]);
    },
    onError: showError,
  });

  const busy =
    generate.isPending ||
    generateSms.isPending ||
    save.isPending ||
    personalize.isPending ||
    removeTemplate.isPending ||
    preparingSend ||
    send.isPending;
  const locked = busy || Boolean(uncertainSend);
  const planUnavailable = plan.isError || (!plan.isPending && !plan.data);
  const generationGate =
    !planUnavailable && plan.data ? planEntitlementState(plan.data, "aiThankYouRuns") : null;
  const aiQuotaText =
    !planUnavailable && plan.data
      ? plan.data.legacy || plan.data.limits.aiThankYouRuns === null
        ? t("unlimitedAiQuota")
        : t("aiQuotaRemaining", {
            remaining: Math.max(
              0,
              plan.data.limits.aiThankYouRuns - plan.data.usage.aiThankYouRuns,
            ),
            limit: plan.data.limits.aiThankYouRuns,
          })
      : null;

  const missingContacts = missingRecipientContacts(recipients, selectedGuestIds, sendChannels);
  const smsIssueNames = useMemo(
    () =>
      (smsPreview.data ?? [])
        .filter((item) => item.segments > 3 || !item.hasPhone)
        .map((item) => item.guestName),
    [smsPreview.data],
  );
  const smsPreviewMaxSegments = useMemo(() => {
    if (!smsPreview.data?.length) return null;
    return Math.max(...smsPreview.data.map((item) => item.segments));
  }, [smsPreview.data]);

  const checklist = useMemo(
    () =>
      buildThankYouChecklist({
        hasActiveTemplate: Boolean(activeTemplate),
        hasConflict: conflict,
        hasBrokenMark: brokenMark,
        hasFixedPronounWarning: fixedLetter || (sendChannels.includes("SMS") && fixedSms),
        channels: sendChannels,
        selectedCount: selectedGuestIds.length,
        maxRecipients: MAX_MESSAGE_RECIPIENTS,
        missingContactCount: missingContacts.length,
        smsContentBlank: !smsContent.trim(),
        smsChecking: smsPreview.isFetching,
        smsPreviewFailed: smsPreview.isError,
        smsIssueCount: smsIssueNames.length,
      }),
    [
      activeTemplate,
      brokenMark,
      conflict,
      fixedLetter,
      fixedSms,
      missingContacts.length,
      selectedGuestIds.length,
      sendChannels,
      smsContent,
      smsIssueNames.length,
      smsPreview.isError,
      smsPreview.isFetching,
    ],
  );

  const canSend =
    Boolean(activeTemplate) &&
    !brokenMark &&
    !conflict &&
    !locked &&
    guests.isSuccess &&
    selectedGuestIds.length > 0 &&
    selectedGuestIds.length <= MAX_MESSAGE_RECIPIENTS &&
    sendChannels.length > 0 &&
    (!sendChannels.includes("SMS") ||
      (Boolean(smsContent.trim()) &&
        !smsPreview.isFetching &&
        smsPreview.isSuccess &&
        smsPreview.data.length === selectedGuestIds.length &&
        smsPreview.data.every((item) => item.hasPhone && item.segments <= 3))) &&
    !missingContacts.length;

  const step1Done =
    Boolean(activeTemplate) &&
    !conflict &&
    !brokenMark &&
    (!sendChannels.includes("SMS") || Boolean(smsContent.trim()));

  function selectTemplate(template: ThankYouTemplate) {
    if (dirty && !window.confirm(t("discardEdits"))) return;
    setActiveTemplateId(template.id);
    setEdits(null);
    setPreviewContent(null);
    setError("");
    setConflict(false);
  }

  function toggleSendChannel(channel: ThankYouChannel) {
    setSendChannels((current) => {
      const next = current.includes(channel)
        ? current.filter((item) => item !== channel)
        : [...current, channel];
      setEditorChannel((prev) => syncThankYouEditorChannel(prev, next));
      return next;
    });
  }

  function triggerGenerateEmail() {
    if (planUnavailable || !plan.data || generationGate?.locked) return;
    if (dirty && !window.confirm(t("discardEdits"))) return;
    generate.mutate();
  }

  function personalizeLetter() {
    if (!activeTemplate) return;
    const value = fromFixedWords(content);
    if (activeTemplate.status === "DRAFT") {
      setEdits({ id: activeTemplate.id, content: value });
      setPreviewContent(null);
    } else {
      personalize.mutate({ template: activeTemplate, value });
    }
  }

  function fixAllFixedPronouns() {
    if (fixedLetter) personalizeLetter();
    if (fixedSms) {
      updateSmsContent(fromFixedWords(smsContent));
      setSmsShownPreview(null);
    }
  }

  async function reloadTemplate() {
    if (dirty && !window.confirm(t("discardEdits"))) return;
    const result = await templates.refetch();
    if (!result.isError) {
      setEdits(null);
      setPreviewContent(null);
      setConflict(false);
      setError("");
    }
  }

  async function confirmAndSend() {
    if (!canSend || !activeTemplate || !confirmedReceptionsEnded) return;
    const allowSeparate = duplicateContactGroups.length > 0 && duplicateStrategy === "SEPARATE";
    const attempt: SendAttempt = {
      templateId: activeTemplate.id,
      guestIds: [...effectiveSendGuestIds],
      channels: [...sendChannels],
      key: crypto.randomUUID(),
      smsContent: sendChannels.includes("SMS") ? smsContent : undefined,
      receptionId: activeReceptionId,
      confirmReceptionsEnded: confirmedReceptionsEnded,
      allowSeparateDuplicates: allowSeparate,
    };
    setPreparingSend(true);
    setError("");
    try {
      let template = activeTemplate;
      if (dirty) {
        template = await editThankYouTemplate(api, weddingId, template.id, {
          content,
          expectedVersion: template.version,
          includeGiftAmount: template.includesGiftAmount,
        });
        setEdits(null);
      }
      if (template.status === "DRAFT") {
        await approveThankYouTemplate(api, weddingId, template.id, template.version);
      }
      await refreshTemplates();
      setConfirmOpen(false);
      setUncertainSend(attempt);
      send.mutate(attempt);
    } catch (reason) {
      await refreshTemplates();
      setConfirmOpen(false);
      if (!(reason instanceof ApiError) || reason.code === "network" || reason.status >= 500) {
        setError(t("approvalUncertain"));
      } else {
        showError(reason);
      }
    } finally {
      setPreparingSend(false);
    }
  }

  const pronounNotices = (
    <>
      {brokenMark && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs leading-relaxed text-destructive"
        >
          {t("pronouns.broken", { guest: GUEST_MARK, couple: COUPLE_MARK })}
        </p>
      )}
      {(fixedLetter || (sendChannels.includes("SMS") && fixedSms)) && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950">
          <p className="min-w-0 flex-1 basis-48 leading-relaxed">{t("pronouns.fixedWarning")}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 shrink-0 rounded-full border-amber-300 bg-white px-2.5 text-xs text-amber-950 hover:bg-amber-100"
            disabled={locked || conflict}
            onClick={fixAllFixedPronouns}
          >
            {personalize.isPending && <LoaderCircle className="mr-1 size-3 animate-spin" />}
            {t("pronouns.fix")}
          </Button>
        </div>
      )}
      {guestsWithoutHonorific > 0 && (
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {t("pronouns.missingHonorific", { count: guestsWithoutHonorific })}
        </p>
      )}
    </>
  );

  const confirmSmsSample = smsPreview.data?.length
    ? (smsPreview.data.find((x) => x.guestId === smsGuestId) ?? smsPreview.data[0])?.content
    : undefined;

  return (
    <div className="space-y-4">
      {/* Slim Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
            {t("title")}
          </h1>
        </div>

        <div
          role="tablist"
          aria-label={t("title")}
          className="inline-flex gap-1 rounded-xl bg-muted/60 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === "COMPOSE"}
            onClick={() => setWorkspaceTab("COMPOSE")}
            className={cn(
              "min-h-8 rounded-lg px-3 text-xs font-semibold transition",
              workspaceTab === "COMPOSE"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("compact.composeTab")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === "HISTORY"}
            onClick={() => setWorkspaceTab("HISTORY")}
            className={cn(
              "inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition",
              workspaceTab === "HISTORY"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <History className="size-3.5" aria-hidden="true" />
            <span>{t("compact.historyTab")}</span>
            {(batchesListQuery.data?.length ?? 0) > 0 && (
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary tabular-nums">
                {batchesListQuery.data?.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-xs text-destructive"
        >
          <span>{error}</span>
          {conflict && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 rounded-full text-xs"
              onClick={() => void reloadTemplate()}
            >
              <RefreshCw className="mr-1 size-3" />
              {t("reloadTemplate")}
            </Button>
          )}
        </div>
      )}

      {planUnavailable && (
        <FeatureLimitNotice
          status="unavailable"
          title={t("planUnknownTitle")}
          description={t("planUnknownDescription")}
          variant="compact"
          retryLabel={tPlans("gate.retry")}
          onRetry={() => void plan.refetch()}
        />
      )}

      {generationGate?.locked && (
        <FeatureLimitNotice
          title={t("aiQuotaReachedTitle")}
          description={
            isOwner ? t("aiQuotaReachedOwnerDescription") : t("aiQuotaReachedContactOwner")
          }
          usage={aiQuotaText ?? undefined}
          variant="compact"
          upgradeHref={isOwner ? `/weddings/${encodeURIComponent(weddingId)}/plan` : undefined}
          upgradeLabel={isOwner ? tPlans("gate.viewPlans") : undefined}
        />
      )}

      {workspaceTab === "COMPOSE" ? (
        <>
          {/* Compact 1-row Bar: Channel Pills (left) + 2-Step Switcher (right) */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/80 px-3.5 py-2.5">
            <ThankYouChannelSelector
              channels={sendChannels}
              onToggleChannel={toggleSendChannel}
              emailReadyCount={channelReadyCounts.email}
              smsReadyCount={channelReadyCounts.sms}
              disabled={locked}
            />

            <nav
              aria-label={t("title")}
              className="inline-flex items-center gap-1 rounded-full bg-muted/70 p-1"
            >
              <button
                type="button"
                data-testid="thank-you-step-1"
                aria-current={step === 1 ? "step" : undefined}
                onClick={() => setStep(1)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition",
                  step === 1
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {step1Done && <Check className="size-3.5 text-emerald-600" aria-hidden="true" />}
                <span>{t("compact.step1Label")}</span>
              </button>
              <button
                type="button"
                data-testid="thank-you-step-2"
                aria-current={step === 2 ? "step" : undefined}
                onClick={() => setStep(2)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition",
                  step === 2
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{t("compact.step2Label")}</span>
                <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary tabular-nums">
                  {formatNumber(selectedGuestIds.length, language)}
                </span>
              </button>
            </nav>
          </div>

          {step === 1 ? (
            <ThankYouComposeStep
              sendChannels={sendChannels}
              editorChannel={editorChannel}
              onEditorChannelChange={setEditorChannel}
              templates={templates.data?.items ?? []}
              templatesPending={templates.isPending}
              templatesError={templates.isError}
              onReloadTemplates={() => void templates.refetch()}
              activeTemplate={activeTemplate}
              recentOptionIds={recentOptionIds}
              onSelectTemplate={selectTemplate}
              content={content}
              dirty={dirty}
              onContentChange={(next) => {
                if (!activeTemplate) return;
                setEdits({ id: activeTemplate.id, content: next });
                setPreviewContent(null);
              }}
              onSaveTemplate={() => {
                if (activeTemplate) save.mutate({ template: activeTemplate, value: content });
              }}
              savePending={save.isPending}
              onDuplicateApproved={() => {
                if (activeTemplate)
                  personalize.mutate({ template: activeTemplate, value: content });
              }}
              duplicatePending={personalize.isPending}
              onDeleteTemplate={(tpl) => removeTemplate.mutate(tpl)}
              deletePending={removeTemplate.isPending}
              includeGiftAmount={includeGiftAmount}
              onIncludeGiftAmountChange={setIncludeGiftAmount}
              aiTone={aiTone}
              onAiToneChange={setAiTone}
              aiVariantCount={aiVariantCount}
              onAiVariantCountChange={setAiVariantCount}
              aiInstructions={aiInstructions}
              onAiInstructionsChange={setAiInstructions}
              aiSmsInstructions={aiSmsInstructions}
              onAiSmsInstructionsChange={setAiSmsInstructions}
              aiQuotaText={aiQuotaText}
              aiDisabled={
                locked ||
                conflict ||
                plan.isPending ||
                planUnavailable ||
                Boolean(generationGate?.locked)
              }
              generatePending={generate.isPending}
              onGenerateEmail={triggerGenerateEmail}
              smsContent={smsContent}
              onSmsContentChange={(next) => {
                updateSmsContent(next);
                setSmsShownPreview(null);
              }}
              generateSmsPending={generateSms.isPending}
              onGenerateSms={() => generateSms.mutate()}
              previewGuests={previewGuests}
              effectivePreviewGuest={effectivePreviewGuest}
              onPreviewGuestChange={(id) => {
                setPreviewGuestId(id);
                setPreviewContent(null);
                if (id && activeTemplate) {
                  preview.mutate({
                    template: activeTemplate,
                    guestId: id,
                    draft: dirty ? content : undefined,
                  });
                }
              }}
              currentPreview={currentPreview}
              previewPending={preview.isPending}
              onRefreshEmailPreview={() => {
                if (!activeTemplate) return;
                if (effectivePreviewGuest) {
                  preview.mutate({
                    template: activeTemplate,
                    guestId: effectivePreviewGuest,
                    draft: dirty ? content : undefined,
                  });
                } else {
                  setPreviewContent({
                    templateId: activeTemplate.id,
                    version: activeTemplate.version,
                    guestId: "",
                    kind: dirty ? "draft" : "sample",
                    content: forFriend(content)
                      .replaceAll("{{GuestName}}", t("illustrativeGuest"))
                      .replaceAll(
                        "{{GiftThanks}}",
                        activeTemplate.includesGiftAmount ? t("giftThanksPreview") : "",
                      ),
                  });
                }
              }}
              effectiveSmsGuest={effectiveSmsGuest}
              onSmsGuestChange={(id) => {
                setSmsGuestId(id);
                setSmsShownPreview(null);
                if (id && smsContent.trim()) {
                  previewSingleSms.mutate({ guestId: id, content: smsContent });
                }
              }}
              smsShownPreview={smsShownPreview}
              smsPreviewMaxSegments={smsPreviewMaxSegments}
              smsPreviewChecking={smsPreview.isFetching}
              smsPreviewError={smsPreview.isError}
              smsInvalidNames={smsIssueNames}
              previewSingleSmsPending={previewSingleSms.isPending}
              onRefreshSmsPreview={() => {
                if (effectiveSmsGuest) {
                  previewSingleSms.mutate({ guestId: effectiveSmsGuest, content: smsContent });
                } else {
                  setSmsShownPreview({ content: smsContent, guestId: "" });
                }
              }}
              pronounNotices={pronounNotices}
              locked={locked}
              conflict={conflict}
              onContinueToSend={() => setStep(2)}
            />
          ) : (
            <ThankYouSendStep
              recipients={recipients}
              selectedIds={selectedGuestIds}
              onSelectedIdsChange={setSelectedGuestIds}
              sendChannels={sendChannels}
              loading={guests.isPending}
              failed={guests.isError}
              onRetryRecipients={() => void guests.refetch()}
              disabled={locked}
              missingContactIds={missingContacts}
              onRemoveMissingContacts={() => {
                const missing = new Set(missingContacts);
                setSelectedGuestIds((ids) => ids.filter((id) => !missing.has(id)));
              }}
              checklist={checklist}
              duplicateGroupCount={duplicateContactGroups.length}
              receptions={receptionsQuery.data}
              receptionFilter={receptionFilter}
              onReceptionFilterChange={(next) => {
                setReceptionFilter(next);
                setSelectedGuestIds([]);
              }}
              canSend={canSend}
              sending={send.isPending || preparingSend}
              hasUncertainSend={Boolean(uncertainSend)}
              onRetryUncertainSend={() => {
                if (uncertainSend) send.mutate(uncertainSend);
              }}
              retryingUncertainSend={send.isPending}
              smsIssueNames={smsIssueNames}
              smsChecking={smsPreview.isFetching}
              onFixPronouns={fixAllFixedPronouns}
              onOpenConfirm={() => {
                setConfirmedReceptionsEnded(false);
                setConfirmOpen(true);
              }}
              onGoToStep={setStep}
              latestBatch={batch.data}
              latestBatchRefreshing={batch.isFetching}
              onRefreshLatestBatch={() => void batch.refetch()}
              onOpenHistory={() => setWorkspaceTab("HISTORY")}
              batchStatusTone={deliveryStatusTone}
            />
          )}

          {/* Mobile Sticky Bar */}
          <div className="sticky bottom-0 z-20 -mx-3 flex items-center gap-3 border-t bg-background/95 px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:hidden">
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
              {t("audienceCount", { count: selectedGuestIds.length })}
            </span>
            {step === 1 ? (
              <Button type="button" size="sm" className="rounded-full" onClick={() => setStep(2)}>
                {t("compact.continueToSend")}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                className="rounded-full"
                disabled={!canSend}
                onClick={() => {
                  setConfirmedReceptionsEnded(false);
                  setConfirmOpen(true);
                }}
              >
                <Send className="mr-1.5 size-3.5" aria-hidden="true" />
                {t("recipientPanel.reviewAndSend", { count: selectedGuestIds.length })}
              </Button>
            )}
          </div>
        </>
      ) : (
        <ThankYouHistoryTab
          batches={batchesListQuery.data ?? []}
          batchesLoading={batchesListQuery.isPending}
          activeBatchId={batchId}
          onSelectBatch={setSelectedHistoryBatchId}
          batch={batch.data}
          batchPending={batch.isPending}
          batchError={batch.isError ? niceError(batch.error, t, language) : ""}
          batchRefreshing={batch.isFetching || batchesListQuery.isFetching}
          onRefresh={() => {
            void batchesListQuery.refetch();
            if (batchId) void batch.refetch();
          }}
          retryPending={retry.isPending}
          onRetryFailed={() => retry.mutate()}
          recipientNameById={recipientNameById}
          onStartCompose={() => setWorkspaceTab("COMPOSE")}
          statusTone={deliveryStatusTone}
        />
      )}

      <ThankYouConfirmModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        preparingSend={preparingSend}
        effectiveRecipientCount={effectiveSendGuestIds.length}
        sendChannels={sendChannels}
        duplicateContactGroups={duplicateContactGroups}
        duplicateStrategy={duplicateStrategy}
        onDuplicateStrategyChange={setDuplicateStrategy}
        duplicateSourceChoice={duplicateSourceChoice}
        onDuplicateSourceChoiceChange={(groupKey, guestId) =>
          setDuplicateSourceChoice((prev) => ({ ...prev, [groupKey]: guestId }))
        }
        pronounNotices={pronounNotices}
        content={content}
        smsPreviewText={confirmSmsSample}
        smsPreviewMaxSegments={smsPreviewMaxSegments ?? undefined}
        selectedGuestNames={selectedGuests.map((guest) => guest.recipientName)}
        confirmedReceptionsEnded={confirmedReceptionsEnded}
        onConfirmedReceptionsEndedChange={setConfirmedReceptionsEnded}
        onConfirmAndSend={() => void confirmAndSend()}
      />
    </div>
  );
}
