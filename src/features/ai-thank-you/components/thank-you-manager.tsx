"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  Eye,
  HeartHandshake,
  History,
  LoaderCircle,
  Mail,
  MessageSquareText,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
// eslint-disable-next-line architecture/boundaries -- AI generation quota is the shared wedding plan entitlement, separate from template workflows.
import { FeatureLimitNotice, planEntitlementState, useWeddingPlan } from "@/features/plans";
import { usePermission } from "@/shared/components/permission-guard";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { EmptyState } from "@/shared/feedback/empty-state";
import { resolveReceptionLabel } from "@/shared/api/receptions";
import { MAX_MESSAGE_RECIPIENTS, missingRecipientContacts } from "@/shared/lib/message-recipients";
import {
  approveThankYouTemplate,
  copyThankYouTemplate,
  editThankYouTemplate,
  generateThankYouTemplateOptions,
  generateThankYouSms,
  previewThankYouSms,
  getThankYouBatch,
  listAllThankYouGuests,
  listThankYouReceptions,
  listThankYouTemplates,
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
  fromMarks,
  GUEST_MARK,
  guestDisplayName,
  hasBrokenMark,
  isNotFriend,
  toMarks,
} from "../lib/thank-you-pronouns";
import { ThankYouRecipientPanel } from "./thank-you-recipient-panel";

type SendAttempt = {
  templateId: string;
  guestIds: string[];
  channels: string[];
  key: string;
  smsContent?: string;
  confirmReceptionsEnded: boolean;
  allowSeparateDuplicates?: boolean;
};

function normalizeDuplicatePersonName(value: string): string {
  return value
    .trim()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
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

function niceError(error: unknown, t: (key: string) => string) {
  if (error instanceof ApiError && error.backendCode === "AI_NOT_CONFIGURED")
    return t("errors.aiUnavailable");
  if (error instanceof ApiError && error.status === 429) return t("errors.rateLimited");
  if (error instanceof ApiError && error.status === 409) return t("errors.conflict");
  if (error instanceof ApiError && error.backendCode === "THANK_YOU_CONTACT_REQUIRED")
    return t("errors.contactRequired");
  if (error instanceof ApiError && error.backendCode === "THANK_YOU_CHANNEL_NOT_CONFIGURED")
    return t("errors.channelUnavailable");
  if (error instanceof ApiError && error.backendCode === "PLAN_LIMIT_REACHED")
    return t("errors.planLimit");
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
  const [rawSelectedGuestIds, setSelectedGuestIds] = useState<string[]>([]);
  const [confirmedReceptionsEnded, setConfirmedReceptionsEnded] = useState(false);
  const [includeGiftAmount, setIncludeGiftAmount] = useState(false);
  const [sendChannels, setSendChannels] = useState<string[]>(["EMAIL"]);
  const [editorChannel, setEditorChannel] = useState<"EMAIL" | "SMS">("EMAIL");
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
  const [fallbackBatchId, setFallbackBatchId] = useState<string | null>(null);
  const batchId = fallbackBatchId ?? storedBatchId;
  function updateBatchId(id: string) {
    if (persistThankYouBatchId(weddingId, id)) setFallbackBatchId(null);
    else setFallbackBatchId(id);
  }
  const [showBatchJobs, setShowBatchJobs] = useState(false);
  const [visibleJobs, setVisibleJobs] = useState(50);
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

  const guests = useQuery({
    queryKey: ["thank-you-guests", weddingId, receptionFilter],
    queryFn: ({ signal }) =>
      listAllThankYouGuests(
        api,
        weddingId,
        signal,
        receptionFilter === "ALL" ? undefined : receptionFilter,
      ),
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
  const blockedRecipientIds = useMemo(
    () => new Set(recipients.filter((guest) => guest.thankYouSendStatus).map((guest) => guest.id)),
    [recipients],
  );
  const selectedGuestIds = useMemo(
    () => rawSelectedGuestIds.filter((id) => !blockedRecipientIds.has(id)),
    [blockedRecipientIds, rawSelectedGuestIds],
  );
  const selected = useMemo(() => new Set(selectedGuestIds), [selectedGuestIds]);
  const selectedGuests = useMemo(
    () => recipients.filter((guest) => selected.has(guest.id)),
    [recipients, selected],
  );
  const duplicateContactGroups = useMemo(() => {
    const parent = new Map<string, string>();
    const find = (id: string): string => {
      const p = parent.get(id) ?? id;
      if (p === id) return id;
      const root = find(p);
      parent.set(id, root);
      return root;
    };
    const union = (a: string, b: string) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(rb, ra);
    };
    const byKey = new Map<string, string>();
    for (const guest of selectedGuests) {
      parent.set(guest.id, guest.id);
      const nameKey = normalizeDuplicatePersonName(guest.plainName);
      const email = guest.email?.trim().toLowerCase() ?? "";
      const phone = (guest.phone ?? "").replace(/\D/g, "");
      const keys: string[] = [];
      if (email) keys.push(`EMAIL|${email}`);
      if (phone.length >= 7) keys.push(`PHONE|${phone}`);
      if (nameKey && email) keys.push(`NAME_EMAIL|${nameKey}|${email}`);
      if (nameKey && phone.length >= 7) keys.push(`NAME_PHONE|${nameKey}|${phone}`);
      for (const k of keys) {
        const prev = byKey.get(k);
        if (prev) union(prev, guest.id);
        else byKey.set(k, guest.id);
      }
    }
    const grouped = new Map<string, typeof selectedGuests>();
    for (const guest of selectedGuests) {
      const root = find(guest.id);
      const arr = grouped.get(root) ?? [];
      arr.push(guest);
      grouped.set(root, arr);
    }
    return [...grouped.entries()]
      .filter(([, members]) => members.length > 1)
      .map(([key, members]) => ({ key, members }));
  }, [selectedGuests]);

  const effectiveSendGuestIds = useMemo(() => {
    if (duplicateContactGroups.length === 0 || duplicateStrategy === "SEPARATE") {
      return [...selectedGuestIds];
    }
    const dropped = new Set<string>();
    for (const group of duplicateContactGroups) {
      const chosen =
        group.members.find((m) => m.id === duplicateSourceChoice[group.key])?.id ??
        group.members[0]?.id;
      for (const member of group.members) {
        if (member.id !== chosen) dropped.add(member.id);
      }
    }
    return selectedGuestIds.filter((id) => !dropped.has(id));
  }, [duplicateContactGroups, duplicateSourceChoice, duplicateStrategy, selectedGuestIds]);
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
  // A letter written with a fixed "bạn" reads wrongly once an older guest is on the list.
  const fixedLetter =
    selectedGuests.some((guest) => isNotFriend(guest.honorific)) &&
    fromFixedWords(content) !== content;
  const fixedSms =
    selectedGuests.some((guest) => isNotFriend(guest.honorific)) &&
    fromFixedWords(smsContent) !== smsContent;
  const guestsWithoutHonorific = selectedGuests.filter((guest) => !guest.honorific?.trim()).length;
  const previewGuests = selectedGuests.length ? selectedGuests : recipients;
  const effectiveSmsGuest = previewGuests.some((guest) => guest.id === smsGuestId)
    ? smsGuestId
    : "";
  const recipientById = useMemo(
    () => new Map(recipients.map((guest) => [guest.id, guest])),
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
  const batch = useQuery({
    queryKey: ["thank-you-batch", weddingId, batchId],
    queryFn: ({ signal }) => getThankYouBatch(api, weddingId, batchId, signal),
    enabled: Boolean(batchId),
    refetchInterval: (query) => (query.state.data?.pendingCount ? 2500 : false),
  });
  const smsPreview = useQuery({
    queryKey: ["thank-you-sms-preview", weddingId, selectedGuestIds, smsContent],
    queryFn: ({ signal }) =>
      previewThankYouSms(api, weddingId, selectedGuestIds, smsContent, undefined, signal),
    enabled:
      (sendChannels.includes("SMS") || editorChannel === "SMS") &&
      selectedGuestIds.length > 0 &&
      smsContent.trim().length > 0,
    retry: false,
    staleTime: 0,
  });
  const refreshTemplates = () => client.invalidateQueries({ queryKey: templateKey });
  function showError(reason: unknown) {
    setError(niceError(reason, t));
    if (reason instanceof ApiError && reason.status === 409) setConflict(true);
  }
  const generate = useMutation({
    mutationFn: (input: { guestIds: string[]; includeGiftAmount: boolean; receptionId?: string }) =>
      generateThankYouTemplateOptions(api, weddingId, input),
    onSuccess: async (options) => {
      await Promise.all([
        refreshTemplates(),
        client.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
      ]);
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
    mutationFn: () => generateThankYouSms(api, weddingId, selectedGuestIds),
    onSuccess: (result) => {
      updateSmsContent(result.content);
      setSmsShownPreview(null);
      setError("");
      void client.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    },
    onError: showError,
  });
  const previewSingleSms = useMutation({
    mutationFn: ({ guestId, content }: { guestId: string; content: string }) =>
      previewThankYouSms(api, weddingId, [guestId], content),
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
        undefined,
        attempt.confirmReceptionsEnded,
        Boolean(attempt.allowSeparateDuplicates),
      ),
    onSuccess: async (result) => {
      setError("");
      setUncertainSend(null);
      updateBatchId(result.id);
      setShowBatchJobs(false);
      setVisibleJobs(50);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["thank-you-guests", weddingId] }),
        client.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
      ]);
    },
    onError: (reason) => {
      if (!(reason instanceof ApiError) || reason.code === "network" || reason.status >= 500)
        setError(t("uncertainSend"));
      else {
        setUncertainSend(null);
        setError(`${t("approvedSendFailed")} ${niceError(reason, t)}`);
      }
    },
  });
  const retry = useMutation({
    mutationFn: () => retryThankYouBatch(api, weddingId, batchId),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["thank-you-batch", weddingId, batchId] }),
    onError: showError,
  });
  const busy =
    generate.isPending ||
    generateSms.isPending ||
    save.isPending ||
    personalize.isPending ||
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

  function selectTemplate(template: ThankYouTemplate) {
    if (dirty && !window.confirm(t("discardEdits"))) return;
    setActiveTemplateId(template.id);
    setEdits(null);
    setPreviewContent(null);
    setError("");
    setConflict(false);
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
  function personalizeLetter() {
    if (!activeTemplate) return;
    const value = fromFixedWords(content);
    if (activeTemplate.status === "DRAFT") {
      setEdits({ id: activeTemplate.id, content: value });
      setPreviewContent(null);
    } else personalize.mutate({ template: activeTemplate, value });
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
          <p className="min-w-0 flex-1 basis-56 leading-relaxed">{t("pronouns.fixedWarning")}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0 border-amber-300 bg-white text-amber-950 hover:bg-amber-100"
            disabled={locked || conflict}
            onClick={() => {
              if (fixedLetter) personalizeLetter();
              if (fixedSms) {
                updateSmsContent(fromFixedWords(smsContent));
                setSmsShownPreview(null);
              }
            }}
          >
            {personalize.isPending && <LoaderCircle className="animate-spin" />}
            {t("pronouns.fix")}
          </Button>
        </div>
      )}
      {guestsWithoutHonorific > 0 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t("pronouns.missingHonorific", { count: guestsWithoutHonorific })}
        </p>
      )}
    </>
  );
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

  const stepComposeReady =
    Boolean(activeTemplate) &&
    sendChannels.length > 0 &&
    (!sendChannels.includes("SMS") || Boolean(smsContent.trim()));
  const stepRecipientsReady = selectedGuestIds.length > 0 && missingContacts.length === 0;

  function toggleSendChannel(channel: "EMAIL" | "SMS") {
    setSendChannels((current) => {
      const next = current.includes(channel)
        ? current.filter((item) => item !== channel)
        : [...current, channel];
      if (!current.includes(channel) && next.length === 1) {
        setEditorChannel(channel);
      } else if (next.length === 1 && next[0] && next[0] !== editorChannel) {
        setEditorChannel(next[0] as "EMAIL" | "SMS");
      }
      return next;
    });
  }

  function triggerGenerateBaseTemplate() {
    if (planUnavailable || !plan.data || generationGate?.locked) return;
    if (dirty && !window.confirm(t("discardEdits"))) return;
    generate.mutate({
      guestIds: [...selectedGuestIds],
      includeGiftAmount,
    });
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <span className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/15 px-3 py-1 text-xs font-medium text-primary-hover">
            <HeartHandshake className="size-3.5" />
            {t("sharedBadge")}
          </span>
          <h1 className="font-display text-3xl sm:text-4xl">{t("title")}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("description")}</p>
        </div>
        <a
          href="#thank-you-recipients"
          className="flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm transition-colors hover:bg-muted xl:hidden"
        >
          <Users className="size-4 text-primary-hover" />
          <span>{t("recipientAction")}</span>
          <span className="border-l pl-2 font-medium">
            {t("audienceCount", { count: selectedGuestIds.length })}
          </span>
        </a>
      </header>

      <ol className="grid gap-2 rounded-2xl border border-border/80 bg-card/80 p-3 sm:grid-cols-3">
        {[
          { label: t("flow.stepCompose"), done: stepComposeReady },
          { label: t("flow.stepRecipients"), done: stepRecipientsReady },
          { label: t("flow.stepSend"), done: canSend },
        ].map((step) => (
          <li
            key={step.label}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${step.done ? "bg-primary/10 text-primary-hover" : "bg-muted/35 text-muted-foreground"}`}
          >
            <span
              className={`grid size-5 shrink-0 place-items-center rounded-full border ${step.done ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground"}`}
            >
              {step.done ? (
                <Check className="size-3" />
              ) : (
                <span className="size-1.5 rounded-full bg-current" />
              )}
            </span>
            <span className="truncate">{step.label}</span>
          </li>
        ))}
      </ol>
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive"
        >
          {error}
          {conflict && (
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              onClick={() => void reloadTemplate()}
            >
              <RefreshCw />
              {t("reloadTemplate")}
            </Button>
          )}
        </div>
      )}
      {plan.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("checkingPlan")}
        </p>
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
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(380px,1fr)]">
        <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 p-4 sm:px-6">
            <div
              role="group"
              aria-label={t("composeChannel")}
              className="inline-flex w-full rounded-xl bg-muted/50 p-1 sm:w-auto"
            >
              {(["EMAIL", "SMS"] as const).map((channel) => {
                const channelEnabled = sendChannels.includes(channel);
                const selectedTab = editorChannel === channel;
                return (
                  <button
                    key={channel}
                    type="button"
                    aria-pressed={selectedTab}
                    onClick={() => setEditorChannel(channel)}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors sm:flex-none ${selectedTab ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {channel === "EMAIL" ? (
                      <Mail className="size-4" />
                    ) : (
                      <MessageSquareText className="size-4" />
                    )}
                    <span>{channel === "EMAIL" ? "Email" : "SMS"}</span>
                    {channelEnabled && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${selectedTab ? "bg-white/20 text-primary-foreground" : "bg-primary/15 text-primary-hover"}`}
                      >
                        {t("flow.channelActive")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {!sendChannels.includes(editorChannel) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={locked}
                onClick={() => toggleSendChannel(editorChannel)}
              >
                {editorChannel === "SMS"
                  ? t("flow.enableSmsChannel")
                  : t("flow.enableEmailChannel")}
              </Button>
            )}
          </div>
          <div hidden={editorChannel !== "EMAIL"}>
            <div className="border-b border-border/70 bg-muted/25 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl">{t("composeTitle")}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{t("composeDescription")}</p>
                </div>
                <Button
                  type="button"
                  disabled={
                    locked ||
                    conflict ||
                    plan.isPending ||
                    planUnavailable ||
                    Boolean(generationGate?.locked)
                  }
                  onClick={triggerGenerateBaseTemplate}
                >
                  {generate.isPending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
                  {generate.isPending
                    ? t("generating")
                    : activeTemplate
                      ? t("generateAgain")
                      : t("generateButton")}
                </Button>
              </div>
              {aiQuotaText && (
                <p className="mt-3 text-xs text-muted-foreground" role="status">
                  {aiQuotaText}
                </p>
              )}
              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-border/70 bg-background/80 px-3.5 py-2.5 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-primary-hover"
                  checked={includeGiftAmount}
                  disabled={locked}
                  onChange={(event) => setIncludeGiftAmount(event.target.checked)}
                />
                <span className="text-xs leading-relaxed text-muted-foreground">
                  {t("includeGiftAmount")}
                </span>
              </label>
            </div>
            <div className="space-y-5 p-5 sm:p-6">
              {templates.isPending ? (
                <p role="status" className="py-12 text-center text-sm text-muted-foreground">
                  {t("loadingTemplates")}
                </p>
              ) : templates.isError ? (
                <div role="alert" className="text-sm text-destructive">
                  <p>{t("templatesFailed")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3"
                    onClick={() => void templates.refetch()}
                  >
                    {t("reloadTemplate")}
                  </Button>
                </div>
              ) : activeTemplate ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${activeTemplate.status === "APPROVED" ? "bg-primary/20 text-primary-hover" : "bg-muted text-muted-foreground"}`}
                      >
                        {activeTemplate.status === "APPROVED" && (
                          <ShieldCheck className="size-3.5" />
                        )}
                        {t(`statuses.${activeTemplate.status}`)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {t("version", { version: activeTemplate.version })}
                      </span>
                    </div>
                    {activeTemplate.usedFallback && (
                      <span className="text-xs text-muted-foreground">{t("fallback")}</span>
                    )}
                  </div>
                  <div
                    className="rounded-xl border bg-background/40 p-4 text-sm leading-8"
                    aria-label={t("templateContent")}
                  >
                    {content
                      .split(/(\{\{GuestName\}\}|\{\{GiftThanks\}\})/)
                      .map((part, index, parts) =>
                        part === "{{GuestName}}" || part === "{{GiftThanks}}" ? (
                          <span
                            key={index}
                            className="inline-block rounded-md bg-primary/15 px-2 text-xs font-medium text-primary-hover"
                          >
                            {t(part === "{{GuestName}}" ? "guestNameLabel" : "giftThanksLabel")}
                          </span>
                        ) : (
                          <textarea
                            key={index}
                            aria-label={t("letterPart", { number: Math.floor(index / 2) + 1 })}
                            className="block min-h-12 w-full resize-y border-0 bg-transparent p-0 text-sm leading-8 focus:outline-none focus:ring-0"
                            rows={Math.max(
                              1,
                              Math.min(12, part.split("\n").length + Math.floor(part.length / 90)),
                            )}
                            value={toMarks(part)}
                            readOnly={activeTemplate.status === "APPROVED" || locked}
                            onChange={(event) => {
                              const next = [...parts];
                              next[index] = fromMarks(event.target.value);
                              setEdits({ id: activeTemplate.id, content: next.join("") });
                              setPreviewContent(null);
                            }}
                          />
                        ),
                      )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{t("personalizationHint")}</span>
                    <span>{content.length}/3.000</span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {t("pronouns.hint", { guest: GUEST_MARK, couple: COUPLE_MARK })}
                  </p>
                  {pronounNotices}
                  {activeTemplate.includesGiftAmount && (
                    <p className="rounded-xl bg-muted p-3 text-xs leading-relaxed text-muted-foreground">
                      {t("giftPlaceholderHint")}
                    </p>
                  )}
                  {activeTemplate.status === "DRAFT" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!dirty || locked || conflict || hasBrokenMark(content)}
                        onClick={() => save.mutate({ template: activeTemplate, value: content })}
                      >
                        {save.isPending ? <LoaderCircle className="animate-spin" /> : <Save />}
                        {t("saveChanges")}
                      </Button>
                      <span className="text-xs text-muted-foreground">{t("approvalOnSend")}</span>
                    </div>
                  ) : (
                    <p className="flex items-center gap-2 rounded-xl bg-primary/10 p-3 text-sm text-primary-hover">
                      <Check className="size-4 shrink-0" />
                      {t("approvedReusable")}
                    </p>
                  )}
                  <div className="border-t pt-5">
                    <h3 className="flex items-center gap-2 text-sm font-medium">
                      <Eye className="size-4 text-primary-hover" />
                      {t("previewTitle")}
                    </h3>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <select
                        className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm"
                        aria-label={t("previewGuest")}
                        value={effectivePreviewGuest}
                        disabled={locked}
                        onChange={(event) => {
                          setPreviewGuestId(event.target.value);
                          setPreviewContent(null);
                        }}
                      >
                        <option value="">{t("illustrativeGuest")}</option>
                        {previewGuests.map((guest) => (
                          <option key={guest.id} value={guest.id}>
                            {guest.recipientName}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={
                          locked ||
                          preview.isPending ||
                          hasBrokenMark(content) ||
                          (!dirty && conflict)
                        }
                        onClick={() => {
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
                              guestId: effectivePreviewGuest,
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
                      >
                        {preview.isPending ? <LoaderCircle className="animate-spin" /> : <Eye />}
                        {t("preview")}
                      </Button>
                    </div>
                    {currentPreview && (
                      <div
                        aria-live="polite"
                        className="mt-4 whitespace-pre-wrap rounded-xl border border-primary/20 bg-muted/30 p-5 text-sm leading-8"
                      >
                        {currentPreview.kind !== "saved" && (
                          <p className="mb-2 text-xs font-medium text-primary-hover">
                            {t(
                              currentPreview.kind === "draft"
                                ? "draftPreview"
                                : "illustrativePreview",
                            )}
                          </p>
                        )}
                        {currentPreview.content}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex min-h-64 flex-col items-center justify-center rounded-xl bg-muted/20 px-6 py-10 text-center">
                  <HeartHandshake className="mb-4 size-10 text-primary-hover/60" />
                  <h3 className="font-display text-xl">{t("emptyTitle")}</h3>
                  <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                    {t("emptyTemplates")}
                  </p>
                </div>
              )}
              {templates.data && templates.data.items.length > 1 && (
                <details className="border-t pt-4">
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium">
                    <History className="size-4 text-muted-foreground" />
                    {t("savedTemplates", { count: templates.data.items.length })}
                    <ChevronDown className="ml-auto size-4" />
                  </summary>
                  <div className="mt-3 grid max-h-64 gap-2 overflow-auto sm:grid-cols-2">
                    {templates.data.items.map((template) => (
                      <button
                        type="button"
                        key={template.id}
                        disabled={locked}
                        onClick={() => selectTemplate(template)}
                        className={`rounded-xl border p-3 text-left transition-colors hover:bg-muted/40 ${template.id === activeTemplate?.id ? "border-primary bg-primary/10" : ""}`}
                      >
                        <span className="block text-xs font-medium text-primary-hover">
                          {t(`statuses.${template.status}`)} ·{" "}
                          {formatDate(template.createdAt, language, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </span>
                        <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-muted-foreground">
                          {toMarks(template.content)
                            .replaceAll("{{GuestName}}", t("guestNameLabel"))
                            .replaceAll("{{GiftThanks}}", t("giftThanksLabel"))}
                        </span>
                      </button>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </div>
          {editorChannel === "SMS" && (
            <div>
              <div className="border-b bg-muted/30 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl">{t("smsTitle")}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t("smsComposeDescription")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    disabled={
                      locked || plan.isPending || planUnavailable || Boolean(generationGate?.locked)
                    }
                    onClick={() => generateSms.mutate()}
                  >
                    {generateSms.isPending ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <Sparkles />
                    )}
                    {t("smsGenerate")}
                  </Button>
                </div>
                {aiQuotaText && <p className="mt-3 text-xs text-muted-foreground">{aiQuotaText}</p>}
              </div>
              <div className="space-y-4 p-5 sm:p-6">
                {!activeTemplate && !templates.isPending && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950">
                    <p className="min-w-0 flex-1 leading-relaxed">
                      {t("flow.smsBaseLetterNeeded")}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="shrink-0 border-amber-300 bg-white text-amber-950 hover:bg-amber-100"
                      disabled={
                        locked ||
                        conflict ||
                        plan.isPending ||
                        planUnavailable ||
                        Boolean(generationGate?.locked)
                      }
                      onClick={triggerGenerateBaseTemplate}
                    >
                      {generate.isPending ? (
                        <LoaderCircle className="size-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="size-3.5" />
                      )}
                      {t("flow.createBaseLetter")}
                    </Button>
                  </div>
                )}
                <label htmlFor="thank-you-sms" className="text-sm font-medium">
                  {t("smsTitle")}
                </label>
                <textarea
                  id="thank-you-sms"
                  value={toMarks(smsContent)}
                  maxLength={500}
                  disabled={locked}
                  onChange={(event) => {
                    updateSmsContent(fromMarks(event.target.value));
                    setSmsShownPreview(null);
                  }}
                  className="min-h-24 w-full rounded-xl border bg-background p-3 text-sm"
                />
                <p className="text-right text-xs text-muted-foreground">
                  {t("smsDraftLength", { count: toMarks(smsContent).length })}
                </p>
                <p className="text-xs text-muted-foreground">{t("smsHint")}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t("pronouns.hint", { guest: GUEST_MARK, couple: COUPLE_MARK })}
                </p>
                {pronounNotices}
                <div className="border-t pt-4">
                  <h3 className="flex items-center gap-2 text-sm font-medium">
                    <Eye className="size-4 text-primary-hover" />
                    {t("smsPreviewTitle")}
                  </h3>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <select
                      aria-label={t("smsPreviewGuest")}
                      className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm"
                      value={effectiveSmsGuest}
                      disabled={locked}
                      onChange={(event) => {
                        setSmsGuestId(event.target.value);
                        setSmsShownPreview(null);
                      }}
                    >
                      <option value="">{t("illustrativeGuest")}</option>
                      {previewGuests.map((guest) => (
                        <option key={guest.id} value={guest.id}>
                          {guest.recipientName}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={locked || !smsContent.trim() || previewSingleSms.isPending}
                      onClick={() => {
                        if (effectiveSmsGuest)
                          previewSingleSms.mutate({
                            guestId: effectiveSmsGuest,
                            content: smsContent,
                          });
                        else setSmsShownPreview({ content: smsContent, guestId: "" });
                      }}
                    >
                      {previewSingleSms.isPending ? (
                        <LoaderCircle className="animate-spin" />
                      ) : (
                        <Eye />
                      )}
                      {t("preview")}
                    </Button>
                  </div>
                  {smsPreview.isFetching && (
                    <p role="status" className="mt-2 text-xs">
                      {t("smsChecking")}
                    </p>
                  )}
                  {smsPreview.isError && (
                    <p role="alert" className="mt-2 text-xs text-destructive">
                      {t("smsPreviewError")}
                    </p>
                  )}
                  {smsShownPreview &&
                    smsShownPreview.content === smsContent &&
                    smsShownPreview.guestId === effectiveSmsGuest &&
                    (() => {
                      const item = smsShownPreview.rendered;
                      return (
                        <div className="mt-4 whitespace-pre-wrap break-words rounded-xl border border-primary/20 bg-muted/30 p-5 text-sm leading-7">
                          {!effectiveSmsGuest && (
                            <p className="mb-2 text-xs font-medium text-primary-hover">
                              {t("illustrativePreview")}
                            </p>
                          )}
                          {item?.content ??
                            `${t("illustrativeGuest")} ${t("smsIllustrativeGreeting")} ${forFriend(smsContent)}\n— ${t("smsWeddingTitle")}`}{" "}
                          {item && (
                            <p className="mt-2 text-xs">
                              {item.encoding} · {item.units} ·{" "}
                              {t("smsSegments", { count: item.segments })}
                            </p>
                          )}
                        </div>
                      );
                    })()}
                  {smsPreview.data?.some((item) => item.segments > 3 || !item.hasPhone) && (
                    <p role="alert" className="mt-2 text-xs text-destructive">
                      {t("smsInvalidGuests", {
                        names: smsPreview.data
                          .filter((item) => item.segments > 3 || !item.hasPhone)
                          .map((item) => item.guestName)
                          .join(", "),
                      })}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
        <aside className="space-y-5 xl:sticky xl:top-6">
          <ThankYouRecipientPanel
            recipients={recipients}
            selectedIds={selectedGuestIds}
            onSelectedIdsChange={setSelectedGuestIds}
            sendChannels={sendChannels}
            onToggleChannel={toggleSendChannel}
            loading={guests.isPending}
            failed={guests.isError}
            onRetry={() => void guests.refetch()}
            disabled={locked}
            missingContactIds={missingContacts}
            onRemoveMissingContacts={() => {
              const missing = new Set(missingContacts);
              setSelectedGuestIds((ids) => ids.filter((id) => !missing.has(id)));
            }}
            canSend={canSend}
            sending={send.isPending || preparingSend}
            hasActiveTemplate={Boolean(activeTemplate)}
            hasUncertainSend={Boolean(uncertainSend)}
            onRetryUncertainSend={() => {
              if (uncertainSend) send.mutate(uncertainSend);
            }}
            retryingUncertainSend={send.isPending}
            smsIssueNames={smsIssueNames}
            smsChecking={smsPreview.isFetching}
            receptions={receptionsQuery.data}
            receptionFilter={receptionFilter}
            onReceptionFilterChange={setReceptionFilter}
            onOpenConfirm={() => {
              setConfirmedReceptionsEnded(false);
              setConfirmOpen(true);
            }}
          />
        </aside>
      </div>
      <Modal
        open={confirmOpen}
        onClose={() => {
          if (!preparingSend) setConfirmOpen(false);
        }}
        title={t("reviewSendTitle")}
        description={t("reviewSendDescription")}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/80 bg-muted/30 p-3.5 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">{t("flow.confirmRecipientsLabel")}</p>
              <p className="mt-0.5 font-semibold text-foreground">
                {t("audienceCount", { count: effectiveSendGuestIds.length })}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("flow.confirmChannelsLabel")}</p>
              <p className="mt-0.5 font-semibold text-foreground">{sendChannels.join(" + ")}</p>
            </div>
          </div>
          {duplicateContactGroups.length > 0 && (
            <div
              data-testid="thank-you-duplicate-decision"
              className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950"
            >
              <p className="font-semibold">
                Phát hiện {duplicateContactGroups.length} nhóm người nhận trùng liên hệ trong đợt
                gửi này
              </p>
              <p className="leading-relaxed">
                Chọn cách gửi cho đợt này (không gộp hồ sơ khách vĩnh viễn và không âm thầm bỏ người
                nhận):
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${duplicateStrategy === "SINGLE" ? "border-primary bg-white font-medium" : "border-amber-200 bg-white/60"}`}
                >
                  <input
                    type="radio"
                    name="thank-you-duplicate-strategy"
                    checked={duplicateStrategy === "SINGLE"}
                    onChange={() => setDuplicateStrategy("SINGLE")}
                    className="mt-0.5 accent-primary-hover"
                  />
                  <span>Gửi một thư (chọn nguồn thông tin)</span>
                </label>
                <label
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${duplicateStrategy === "SEPARATE" ? "border-primary bg-white font-medium" : "border-amber-200 bg-white/60"}`}
                >
                  <input
                    type="radio"
                    name="thank-you-duplicate-strategy"
                    checked={duplicateStrategy === "SEPARATE"}
                    onChange={() => setDuplicateStrategy("SEPARATE")}
                    className="mt-0.5 accent-primary-hover"
                  />
                  <span>Gửi riêng từng lời mời</span>
                </label>
              </div>
              {duplicateStrategy === "SINGLE" && (
                <div className="space-y-2 pt-1">
                  {duplicateContactGroups.map((group) => {
                    const chosenId =
                      group.members.find((m) => m.id === duplicateSourceChoice[group.key])?.id ??
                      group.members[0]?.id ??
                      "";
                    return (
                      <div
                        key={group.key}
                        className="rounded-lg border border-amber-200 bg-white p-2.5 space-y-1.5"
                      >
                        <p className="font-medium text-foreground">
                          Chọn nguồn gửi cho:{" "}
                          {group.members.map((m) => m.recipientName).join(" / ")}
                        </p>
                        <select
                          aria-label="Chọn nguồn thông tin gửi thư cảm ơn"
                          value={chosenId}
                          onChange={(event) =>
                            setDuplicateSourceChoice((prev) => ({
                              ...prev,
                              [group.key]: event.target.value,
                            }))
                          }
                          className="h-9 w-full rounded-md border bg-background px-2.5 text-xs text-foreground"
                        >
                          {group.members.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.recipientName}
                              {member.receptionName ? ` — ${member.receptionName}` : ""}
                              {member.email ? ` (${member.email})` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950">
            {t("flow.confirmOnceWarning")}
          </p>
          {pronounNotices}
          {sendChannels.includes("EMAIL") && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {t("flow.confirmEmailPreview")}
              </p>
              <div className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-xl border bg-muted/25 p-4 text-sm leading-7">
                {toMarks(content)
                  .replaceAll("{{GuestName}}", t("illustrativeGuest"))
                  .replaceAll("{{GiftThanks}}", t("giftThanksPreview"))}
              </div>
              <p className="text-xs text-muted-foreground">{t("reviewPersonalization")}</p>
            </div>
          )}
          {sendChannels.includes("SMS") && smsPreview.data && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {t("flow.confirmSmsPreview")}
              </p>
              <div className="rounded-xl border bg-muted/25 p-3.5 text-sm">
                <p className="whitespace-pre-wrap break-words">
                  {
                    (smsPreview.data.find((x) => x.guestId === smsGuestId) ?? smsPreview.data[0])
                      ?.content
                  }
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {t("smsMaxSegments", {
                    count: Math.max(...smsPreview.data.map((x) => x.segments)),
                  })}
                </p>
              </div>
            </div>
          )}
          <div className="max-h-28 overflow-y-auto rounded-xl border bg-background p-3 text-xs leading-relaxed text-muted-foreground">
            {selectedGuests.map((guest) => guest.recipientName).join(", ")}
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-primary/25 bg-primary/[0.04] p-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary-hover"
              checked={confirmedReceptionsEnded}
              disabled={preparingSend}
              onChange={(event) => setConfirmedReceptionsEnded(event.target.checked)}
            />
            <span>{t("confirmReceptionsEnded")}</span>
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={preparingSend}
              onClick={() => setConfirmOpen(false)}
            >
              {t("cancelSend")}
            </Button>
            <Button
              type="button"
              disabled={preparingSend || !confirmedReceptionsEnded}
              onClick={() => void confirmAndSend()}
            >
              {preparingSend ? <LoaderCircle className="animate-spin" /> : <Send />}
              {t("confirmApproveAndSend")}
            </Button>
          </div>
        </div>
      </Modal>
      {batchId &&
        (() => {
          const data = batch.data;
          const acceptedCount = data?.acceptedCount ?? 0;
          const unknownCount = data?.unknownCount ?? 0;
          const simulatedCount = data?.simulatedCount ?? 0;
          const effectiveBatchStatus = data
            ? data.status === "PENDING" && data.pendingCount === 0 && acceptedCount > 0
              ? "ACCEPTED"
              : data.status
            : "PENDING";
          const batchChannels = data ? [...new Set(data.jobs.map((job) => job.channel))] : [];
          const hasEmailInBatch = batchChannels.includes("EMAIL");
          const summaryCards: Array<{ label: string; value: number; tone?: string }> = data
            ? [
                { label: t("deliveryCard.total"), value: data.totalCount },
                {
                  label: t("deliveryCard.sent"),
                  value: data.sentCount,
                  tone: data.sentCount > 0 ? "text-emerald-700" : undefined,
                },
                data.pendingCount === 0 && acceptedCount > 0
                  ? {
                      label: t("deliveryCard.accepted"),
                      value: acceptedCount,
                      tone: "text-amber-800",
                    }
                  : {
                      label: t("deliveryCard.inProgress"),
                      value: data.pendingCount,
                      tone: data.pendingCount > 0 ? "text-sky-700" : undefined,
                    },
                unknownCount > 0 && data.failedCount === 0
                  ? {
                      label: t("deliveryCard.needsReview"),
                      value: unknownCount,
                      tone: "text-amber-800",
                    }
                  : {
                      label: t("deliveryCard.failed"),
                      value: data.failedCount,
                      tone: data.failedCount > 0 ? "text-rose-700" : undefined,
                    },
              ]
            : [];

          return (
            <section
              aria-label={t("deliveryStatus")}
              className="space-y-4 rounded-2xl border border-border/80 bg-card p-5 shadow-sm sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-display text-xl text-foreground">{t("deliveryStatus")}</h2>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${deliveryStatusTone(effectiveBatchStatus)}`}
                    >
                      {data
                        ? t(`statuses.${effectiveBatchStatus}`, {
                            defaultValue: effectiveBatchStatus,
                          })
                        : t("queued")}
                    </span>
                  </div>
                  {data && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        {formatDate(data.createdAt, language, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                      {batchChannels.length > 0 && <span>· {batchChannels.join(" + ")}</span>}
                      {data.receptionTypeSnapshot && (
                        <span>
                          ·{" "}
                          {t("batchReception", {
                            reception: resolveReceptionLabel(data.receptionTypeSnapshot),
                          })}
                        </span>
                      )}
                      {simulatedCount > 0 && (
                        <span>
                          · {t("deliveryCard.simulated")}: {simulatedCount}
                        </span>
                      )}
                      {data.failedCount > 0 && unknownCount > 0 && (
                        <span className="font-medium text-amber-800">
                          · {t("deliveryCard.needsReview")}: {unknownCount}
                        </span>
                      )}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={batch.isFetching}
                    onClick={() => void batch.refetch()}
                  >
                    <RefreshCw className={batch.isFetching ? "animate-spin" : ""} />
                    {t("deliveryCard.refresh")}
                  </Button>
                  {Boolean(data?.failedCount) && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={retry.isPending}
                      onClick={() => retry.mutate()}
                    >
                      <RefreshCw className={retry.isPending ? "animate-spin" : ""} />
                      {t("retryFailed")}
                    </Button>
                  )}
                </div>
              </div>

              {batch.isPending ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <LoaderCircle className="size-4 animate-spin" />
                  {t("loadingProgress")}
                </p>
              ) : batch.isError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive"
                >
                  <p>{niceError(batch.error, t)}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-3"
                    onClick={() => void batch.refetch()}
                  >
                    {t("deliveryCard.refresh")}
                  </Button>
                </div>
              ) : (
                data && (
                  <>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {summaryCards.map((card) => (
                        <div
                          key={card.label}
                          className="rounded-xl border border-border/70 bg-muted/25 px-4 py-3"
                        >
                          <p className="text-xs text-muted-foreground">{card.label}</p>
                          <p
                            className={`mt-1 text-xl font-semibold tabular-nums ${card.tone ?? "text-foreground"}`}
                          >
                            {card.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    {unknownCount > 0 && (
                      <p
                        role="status"
                        className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950"
                      >
                        {t("deliveryCard.needsReviewHint")}
                      </p>
                    )}

                    {data.pendingCount === 0 && acceptedCount > 0 && unknownCount === 0 && (
                      <p
                        role="status"
                        className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950"
                      >
                        {t("deliveryCard.acceptedHint")}
                      </p>
                    )}

                    <div>
                      <button
                        type="button"
                        aria-expanded={showBatchJobs}
                        onClick={() => setShowBatchJobs((open) => !open)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-hover transition hover:underline underline-offset-4"
                      >
                        <ChevronDown
                          className={`size-4 transition-transform ${showBatchJobs ? "rotate-180" : ""}`}
                          aria-hidden="true"
                        />
                        {showBatchJobs
                          ? t("deliveryCard.hideRecipients")
                          : t("deliveryCard.showRecipients", { count: data.jobs.length })}
                      </button>

                      {showBatchJobs && (
                        <div className="mt-3">
                          <div className="max-h-80 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/80 bg-background">
                            {data.jobs.slice(0, visibleJobs).map((job) => (
                              <div
                                key={job.id}
                                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="truncate font-medium text-foreground">
                                    {recipientById.get(job.guestId)?.recipientName ?? job.recipient}
                                  </span>
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                    {job.channel === "EMAIL" ? (
                                      <Mail className="size-3" aria-hidden="true" />
                                    ) : (
                                      <MessageSquareText className="size-3" aria-hidden="true" />
                                    )}
                                    {job.channel === "EMAIL" ? "Email" : "SMS"}
                                  </span>
                                </div>
                                <span
                                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${deliveryStatusTone(job.status)}`}
                                >
                                  {t(`statuses.${job.status}`, { defaultValue: job.status })}
                                </span>
                              </div>
                            ))}
                          </div>
                          {data.jobs.length > visibleJobs && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="mt-2"
                              onClick={() => setVisibleJobs((count) => count + 50)}
                            >
                              {t("loadMore")}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>

                    {hasEmailInBatch && (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {t("deliveryHint")}
                      </p>
                    )}
                  </>
                )
              )}
            </section>
          );
        })()}
    </div>
  );
}
