"use client";
import { planErrorMessage } from "@/shared/lib/plan-error";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { invitationStorageScope } from "@/shared/lib/invitation-scope";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Clock3,
  Copy,
  History,
  Link2,
  LoaderCircle,
  RefreshCw,
  Search,
  Undo2,
} from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { usePermission } from "@/shared/components/permission-guard";
import {
  generateInvitationDraft,
  generateInvitationSmsDraft,
  getInvitationBatch,
  getInvitationDraft,
  listInvitationBatches,
  previewInvitation,
  preflightInvitationSms,
  queueInvitationBatch,
  retryInvitationBatch,
  saveInvitationDraft,
  sendTestInvitation,
  type InvitationChannel,
  type InvitationDraft,
  type InvitationSendBody,
} from "../api/invitation-messaging.api";
import {
  invitationDeliveryPreferences,
  listReceptionInvitationTargets,
  setInvitationDeliveryPreference,
  setInvitationLinkShared,
  type InvitationDeliveryPreference,
} from "../api/printed-cards.api";
import { loadAllMessageRecipients, MAX_MESSAGE_RECIPIENTS } from "@/shared/lib/message-recipients";
import {
  buildInvitationSendBodies,
  isRecipientEligibleForChannels,
  mergeInvitationBatches,
  parseStoredBatchIds,
  partitionInvitationRecipients,
} from "../utils/recipient-routing";
import { z } from "zod";
import { useTranslation } from "react-i18next";
import { MAX_SMS_UNICODE_UNITS } from "../utils/sms-segments";
import { hasSmsTemplateTokens, isValidSmsTemplate } from "../utils/sms-template";
// eslint-disable-next-line architecture/boundaries -- Invitation batch controls use the wedding plan's email and SMS quotas.
import { useWeddingPlan } from "@/features/plans";
import { useLocale } from "@/i18n/language-context";
import { groupKind, groupLabels } from "@/shared/lib/planning-groups";
import { syncComposeChannel } from "../lib/messaging-readiness";
import { InvitationWorkspaceView, type OnlinePreferenceFilter } from "./invitation-workspace-view";

const recipientSchema = z.object({
  id: z.string(),
  group: groupKind
    .nullable()
    .transform((group) => (group ? { id: group, name: groupLabels[group] } : null)),
  receptions: z
    .array(
      z.object({
        receptionId: z.string(),
        deliveryPreference: z.enum(invitationDeliveryPreferences).optional().default("UNASSIGNED"),
      }),
    )
    .optional()
    .default([]),
  members: z.array(
    z.object({
      key: z.string(),
      group: groupKind.nullish(),
      fullName: z.string(),
      honorific: z.string().nullish(),
      phone: z.string().nullish(),
      email: z.string().nullish(),
      statusByReception: z.record(z.string(), z.string()),
    }),
  ),
});
const guestPageSchema = z.object({
  items: z.array(recipientSchema),
  page: z.number(),
  pageSize: z.number(),
  totalItems: z.number(),
});
const batchKey = (weddingId: string) => `inviteme:last-invitation-batch:${weddingId}`;
const draftKey = (weddingId: string) => ["invitation-messaging", weddingId, "draft"] as const;
const batchQueryKey = (weddingId: string, id: string) =>
  ["invitation-messaging", weddingId, "batch", id] as const;
const batchChangeEvent = "inviteme:invitation-batch-change";

function useStoredBatchId(weddingId: string) {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("storage", onChange);
      window.addEventListener(batchChangeEvent, onChange);
      return () => {
        window.removeEventListener("storage", onChange);
        window.removeEventListener(batchChangeEvent, onChange);
      };
    },
    () => window.localStorage.getItem(batchKey(weddingId)) ?? "",
    () => "",
  );
}

function persistBatchId(weddingId: string, id: string) {
  window.localStorage.setItem(batchKey(weddingId), id);
  window.dispatchEvent(new Event(batchChangeEvent));
}

function friendlyError(
  error: unknown,
  t: (key: string) => string,
  language: "vi" | "en" = "vi",
): string {
  const planError = planErrorMessage(error, language);
  if (planError) return planError;
  if (!(error instanceof ApiError)) return t("errors.generic");
  if (error.backendCode === "INVITATION_DRAFT_NOT_FOUND") return t("errors.draftNotFound");
  if (error.backendCode === "GUEST_NOT_FOUND") return t("errors.guestNotFound");
  if (error.backendCode === "WEDDING_NOT_FOUND") return t("errors.weddingNotFound");
  if (error.backendCode === "INVITATION_BATCH_NOT_FOUND") return t("errors.batchNotFound");
  if (error.backendCode === "NO_INVITATION_RECIPIENTS") return t("errors.noRecipients");
  if (error.status === 503 || error.backendCode === "INVITATION_CHANNEL_NOT_CONFIGURED")
    return t("errors.channelNotConfigured");
  if (
    ["SMS_PHONE_INVALID", "GUEST_PHONE_INVALID", "TEXTBEE_RECIPIENT_INVALID"].includes(
      error.backendCode ?? "",
    )
  )
    return t("errors.invalidPhone");
  if (
    [
      "TEXTBEE_NOT_CONFIGURED",
      "TEXTBEE_AUTH_FAILED",
      "TEXTBEE_ACCESS_DENIED",
      "TEXTBEE_DEVICE_NOT_FOUND",
    ].includes(error.backendCode ?? "")
  )
    return t("errors.providerNotConfigured");
  if (error.backendCode === "SMS_CONTENT_TOO_LONG") return t("errors.smsTooLong");
  if (error.backendCode === "SMS_COPY_WILL_BE_SHORTENED") return t("errors.smsCopyRequiresEdit");
  if (error.backendCode === "SMS_RECIPIENT_DETAILS_TOO_LONG")
    return t("errors.smsRecipientDetailsTooLong");
  if (error.backendCode === "SMS_COPY_BUDGET_TOO_SMALL") return t("errors.smsCopyBudgetTooSmall");
  if (error.backendCode === "AI_SMS_COPY_INVALID") return t("errors.smsAiInvalidOutput");
  if (error.backendCode === "AI_SMS_COPY_TOO_LONG") return t("errors.smsAiTooLong");
  if (
    error.backendCode === "INVITATION_LINK_INVALID" ||
    error.backendCode === "GUEST_INVITATION_TOKEN_REQUIRED"
  )
    return t("errors.invalidInvitationLink");
  if (error.backendCode === "CONCURRENCY_CONFLICT" || error.status === 409)
    return t("errors.conflict");
  if (error.status === 429) return t("errors.rateLimited");
  if (error.status === 422) return t("errors.invalidRequest");
  if (error.status === 404) return t("errors.notFound");
  return t("errors.generic");
}

function validateTemplate(
  subject: string,
  content: string,
  smsContent: string,
  t: (key: string, options?: Record<string, unknown>) => string,
) {
  const errors: string[] = [];
  if (!subject.trim() || subject.length > 200 || /[\r\n]/.test(subject))
    errors.push(t("validation.subject"));
  if (!content.trim() || content.length > 10000) errors.push(t("validation.emailLength"));
  if (
    /\{\{|\}\}|https?:\/\/|<[^>]*>|\bQR\b|mã QR|(?:đường )?link\s+(?:ở\s*)?bên dưới/i.test(content)
  )
    errors.push(t("validation.emailCopyRules"));
  if (!smsContent.trim() || smsContent.length > 10000) errors.push(t("validation.smsLength"));
  if (hasSmsTemplateTokens(smsContent)) {
    if (!isValidSmsTemplate(smsContent)) errors.push(t("validation.smsTemplateRules"));
  } else if (/\{\{|\}\}|https?:\/\/|<[^>]*>|\bQR\b|mã QR/i.test(smsContent)) {
    errors.push(t("validation.smsCopyRules"));
  }
  return [...new Set(errors)];
}

function maskRecipient(value: string) {
  const at = value.indexOf("@");
  if (at > 0) return `${value.slice(0, 1)}***${value.slice(at)}`;
  return value.length > 4 ? `${value.slice(0, 2)}••••${value.slice(-2)}` : "••••";
}

function statusLabel(status: string, t: (key: string) => string) {
  const statusKeys: Record<string, string> = {
    PENDING: "status.pending",
    SENDING: "status.sending",
    SENT: "status.sent",
    FAILED: "status.failed",
    PARTIAL_FAILED: "status.partialFailed",
    ACCEPTED: "status.accepted",
    DELIVERED: "status.delivered",
    UNKNOWN: "status.unknown",
    REVIEW_REQUIRED: "status.reviewRequired",
    NEEDS_REVIEW: "status.reviewRequired",
    SIMULATED: "status.simulated",
    COMPLETED: "status.completed",
  };
  return statusKeys[status] ? t(statusKeys[status]) : status;
}

function statusTone(status: string) {
  if (status === "SENT" || status === "DELIVERED" || status === "COMPLETED") {
    return "border-emerald-200/80 bg-emerald-50 text-emerald-800";
  }
  if (status === "ACCEPTED") {
    return "border-sky-200/80 bg-sky-50 text-sky-800";
  }
  if (status === "FAILED" || status === "PARTIAL_FAILED") {
    return "border-destructive/20 bg-destructive/10 text-destructive";
  }
  if (
    status === "PENDING" ||
    status === "SENDING" ||
    status === "UNKNOWN" ||
    status === "REVIEW_REQUIRED" ||
    status === "NEEDS_REVIEW"
  ) {
    return "border-amber-200/80 bg-amber-50 text-amber-900";
  }
  return "border-border bg-muted text-muted-foreground";
}

function channelLabel(channel: InvitationChannel) {
  return channel === "EMAIL" ? "Email" : "SMS";
}

export function InvitationMessaging({
  weddingId,
  isPublished,
  storageUserId,
}: {
  weddingId: string;
  isPublished: boolean;
  storageUserId?: string;
}) {
  const { t } = useTranslation("invitations");
  const { api } = useRuntime();
  const { can, isOwner } = usePermission();
  const { language } = useLocale();
  const canViewGuests = can("GUEST_VIEW");
  const plan = useWeddingPlan(weddingId, can("INVITATION_SEND"));
  const queryClient = useQueryClient();
  const draftQuery = useQuery({
    queryKey: draftKey(weddingId),
    queryFn: ({ signal }) => getInvitationDraft(api, weddingId, signal),
  });
  const [edits, setEdits] = useState<{
    subject: string;
    content: string;
    smsContent: string;
    version: number;
  } | null>(null);
  const [emailInstructions, setEmailInstructions] = useState("");
  const [smsInstructions, setSmsInstructions] = useState("");
  const [conflictDraft, setConflictDraft] = useState<InvitationDraft | null>(null);
  const [saveMessage, setSaveMessage] = useState("");
  const [selectedPreviewGuestId, setPreviewGuestId] = useState("");
  const [composeChannel, setComposeChannel] = useState<InvitationChannel>("EMAIL");
  const [recipientMode, setRecipientMode] = useState<"GUESTS" | "GROUP">("GUESTS");
  const [groupId, setGroupId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [channels, setChannels] = useState<InvitationChannel[]>(["EMAIL"]);
  const [workspaceTab, setWorkspaceTab] = useState<"COMPOSE" | "LINK_SHARE" | "HISTORY">("COMPOSE");
  const [recipientGroupFilter, setRecipientGroupFilter] = useState("ALL");
  const [recipientStatusFilter, setRecipientStatusFilter] = useState("NOT_IN_BATCH");
  const [recipientContactFilter, setRecipientContactFilter] = useState<
    "ALL" | "ELIGIBLE" | "MISSING"
  >("ALL");
  const [recipientPreferenceFilter, setRecipientPreferenceFilter] =
    useState<OnlinePreferenceFilter>("ONLINE_PRIORITY");
  const [selectedHistoryBatchId, setSelectedHistoryBatchId] = useState("");
  const [linkSearch, setLinkSearch] = useState("");
  const [linkOnlyUnshared, setLinkOnlyUnshared] = useState(false);
  const [linkSelectedIds, setLinkSelectedIds] = useState<string[]>([]);
  const [linkFeedback, setLinkFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [reviewedPreview, setReviewedPreview] = useState<{
    guestId: string;
    version: number;
  } | null>(null);
  const scope = useReceptionScope();
  const storageId = scope
    ? invitationStorageScope(storageUserId ?? "session", weddingId, scope)
    : weddingId;
  const storedBatchId = useStoredBatchId(storageId);
  const batchesQuery = useQuery({
    queryKey: ["invitation-messaging", weddingId, scope?.receptionId ?? "wedding", "batches"],
    queryFn: ({ signal }) => listInvitationBatches(api, weddingId, 20, signal),
    staleTime: 30_000,
    retry: false,
  });
  const activeBatchId = selectedHistoryBatchId || storedBatchId || batchesQuery.data?.[0]?.id || "";
  const activeBatchIds = useMemo(() => parseStoredBatchIds(activeBatchId), [activeBatchId]);
  const linkTargetsQuery = useQuery({
    queryKey: ["printed-card-targets", weddingId, scope?.receptionId ?? ""],
    queryFn: ({ signal }) =>
      listReceptionInvitationTargets(api, weddingId, scope?.receptionId ?? "", signal),
    enabled: Boolean(canViewGuests && scope?.receptionId && workspaceTab === "LINK_SHARE"),
  });
  const [showRecipients, setShowRecipients] = useState(false);
  const [visibleJobs, setVisibleJobs] = useState(50);
  const [uncertainSend, setUncertainSend] = useState<{
    requests: { body: InvitationSendBody; key: string; batchId?: string }[];
  } | null>(null);

  const form = edits ??
    draftQuery.data ?? {
      subject: "",
      content: "",
      smsContent: "",
      version: 0,
      weddingId,
      usedFallback: false,
      smsUsedFallback: false,
    };
  const dirty = edits !== null;

  const recipientsPath =
    "/weddings/" +
    encodeURIComponent(weddingId) +
    (scope ? "/receptions/" + scope.receptionId : "") +
    "/guest-planning/wedding-guests";
  const recipientsQuery = useQuery({
    queryKey: [
      "invitation-messaging",
      weddingId,
      scope?.receptionId ?? "wedding",
      "all-recipients",
    ],
    queryFn: ({ signal }) =>
      (async () => {
        const parties = await loadAllMessageRecipients((page) =>
          api.request(
            `${recipientsPath}?${new URLSearchParams({ page: String(page), pageSize: "100", archivedOnly: "false" })}`,
            { signal, schema: guestPageSchema },
          ),
        );
        return parties.flatMap((party) => {
          const scopedRec = scope
            ? party.receptions.find((r) => r.receptionId === scope.receptionId)
            : party.receptions[0];
          const deliveryPreference: InvitationDeliveryPreference =
            scopedRec?.deliveryPreference ?? "UNASSIGNED";
          return party.members
            .filter((m) =>
              scope
                ? Object.hasOwn(m.statusByReception, scope.receptionId)
                : Object.keys(m.statusByReception).length > 0,
            )
            .map((member) => ({
              id: member.key,
              partyId: party.id,
              recipientName: [member.honorific, member.fullName].filter(Boolean).join(" "),
              phone: member.phone ?? null,
              email: member.email ?? null,
              group: member.group ? { id: member.group, name: groupLabels[member.group] } : null,
              deliveryPreference,
            }));
        });
      })(),
    staleTime: 60_000,
    enabled: canViewGuests,
  });
  const allRecipients = useMemo(
    () =>
      (recipientsQuery.data ?? []).map((guest) => ({
        ...guest,
        groupId: guest.group?.id,
        groupName: guest.group?.name,
      })),
    [recipientsQuery.data],
  );
  const hiddenPrintedCount = useMemo(
    () => allRecipients.filter((g) => g.deliveryPreference === "PRINTED").length,
    [allRecipients],
  );
  const selectedRecipientIds = useMemo(() => [...selectedIds].sort(), [selectedIds]);
  const recipientNameById = useMemo(
    () => new Map(allRecipients.map((recipient) => [recipient.id, recipient.recipientName])),
    [allRecipients],
  );
  const previewGuestId = useMemo(() => {
    if (!canViewGuests || !recipientsQuery.isSuccess) return selectedPreviewGuestId;
    if (
      selectedPreviewGuestId &&
      allRecipients.some((recipient) => recipient.id === selectedPreviewGuestId)
    ) {
      return selectedPreviewGuestId;
    }
    const sampleRecipient =
      allRecipients.find((recipient) => recipient.email?.trim()) ?? allRecipients[0];
    return sampleRecipient?.id ?? "";
  }, [allRecipients, canViewGuests, recipientsQuery.isSuccess, selectedPreviewGuestId]);
  const routing = useMemo(
    () => partitionInvitationRecipients(allRecipients, selectedIds, channels),
    [allRecipients, selectedIds, channels],
  );
  const smsTargetIds = useMemo(() => [...routing.smsIds].sort(), [routing.smsIds]);
  const smsPreflightQuery = useQuery({
    queryKey: ["invitation-messaging", weddingId, "sms-preflight", smsTargetIds, form.version],
    queryFn: ({ signal }) => preflightInvitationSms(api, weddingId, smsTargetIds, signal),
    enabled: Boolean(
      channels.includes("SMS") &&
      smsTargetIds.length > 0 &&
      smsTargetIds.length <= MAX_MESSAGE_RECIPIENTS &&
      draftQuery.data &&
      !dirty &&
      recipientsQuery.isSuccess,
    ),
    retry: false,
  });
  const groups = useMemo(() => {
    const unique = new Map<string, string>();
    for (const guest of recipientsQuery.data ?? [])
      if (guest.group?.id) unique.set(guest.group.id, guest.group.name);
    return [...unique].map(([id, name]) => ({ id, name }));
  }, [recipientsQuery.data]);

  const previewQuery = useQuery({
    queryKey: ["invitation-messaging", weddingId, "preview", previewGuestId],
    queryFn: () => previewInvitation(api, weddingId, previewGuestId),
    enabled: Boolean(canViewGuests && previewGuestId && draftQuery.data),
    retry: false,
  });
  const generateMutation = useMutation({
    mutationFn: () =>
      generateInvitationDraft(api, weddingId, {
        ...(emailInstructions.trim() ? { additionalInstructions: emailInstructions.trim() } : {}),
      }),
    onSuccess: (next) => {
      queryClient.setQueryData(draftKey(weddingId), next);
      setEdits(null);
      setConflictDraft(null);
      setSaveMessage(t("emailGeneratedSmsUnchanged"));
      setReviewedPreview(null);
    },
  });
  const generateSmsMutation = useMutation({
    mutationFn: () => {
      const targetIds = smsTargetIds.length ? smsTargetIds : selectedRecipientIds;
      return generateInvitationSmsDraft(api, weddingId, {
        expectedVersion: form.version,
        ...(targetIds.length ? { guestIds: targetIds } : {}),
        ...(smsInstructions.trim() ? { additionalInstructions: smsInstructions.trim() } : {}),
      });
    },
    onSuccess: (next) => {
      queryClient.setQueryData(draftKey(weddingId), next);
      setEdits((current) =>
        current ? { ...current, smsContent: next.smsContent, version: next.version } : null,
      );
      setConflictDraft(null);
      setComposeChannel("SMS");
      setReviewedPreview(null);
      setSaveMessage(
        next.smsCopyWasShortened
          ? t("smsGeneratedShortened", { limit: next.smsCopyLimit ?? MAX_SMS_UNICODE_UNITS })
          : t("smsGeneratedEmailUnchanged"),
      );
      void queryClient.invalidateQueries({
        queryKey: ["invitation-messaging", weddingId, "preview"],
      });
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        const latest = await queryClient.fetchQuery({
          queryKey: draftKey(weddingId),
          queryFn: ({ signal }) => getInvitationDraft(api, weddingId, signal),
        });
        if (latest) setConflictDraft(latest);
      }
    },
  });
  const saveMutation = useMutation({
    mutationFn: (input: {
      subject: string;
      content: string;
      smsContent: string;
      version: number;
    }) =>
      saveInvitationDraft(api, weddingId, {
        subject: input.subject,
        content: input.content,
        smsContent: input.smsContent,
        expectedVersion: input.version,
      }),
    onSuccess: (next) => {
      queryClient.setQueryData(draftKey(weddingId), next);
      setEdits(null);
      setConflictDraft(null);
      setSaveMessage(t("draftSaved"));
      setReviewedPreview(null);
      void queryClient.invalidateQueries({
        queryKey: ["invitation-messaging", weddingId, "preview"],
      });
    },
    onError: async (error) => {
      setSaveMessage(friendlyError(error, t, language));
      if (error instanceof ApiError && error.status === 409) {
        const latest = await queryClient.fetchQuery({
          queryKey: draftKey(weddingId),
          queryFn: ({ signal }) => getInvitationDraft(api, weddingId, signal),
        });
        if (latest) setConflictDraft(latest);
      }
    },
  });
  const testMutation = useMutation({
    mutationFn: () => sendTestInvitation(api, weddingId, previewGuestId),
  });
  const sendMutation = useMutation({
    mutationFn: async (attempt: {
      requests: { body: InvitationSendBody; key: string; batchId?: string }[];
    }) => {
      const completedIds: string[] = [];
      for (const req of attempt.requests) {
        if (req.batchId) {
          completedIds.push(req.batchId);
          continue;
        }
        const batch = await queueInvitationBatch(api, weddingId, req.body, req.key);
        req.batchId = batch.id;
        completedIds.push(batch.id);
      }
      return completedIds;
    },
    onSuccess: (batchIds) => {
      const storedBatchId = batchIds.join(",");
      setUncertainSend(null);
      setSelectedHistoryBatchId("");
      persistBatchId(storageId, storedBatchId);
      setVisibleJobs(50);
      void queryClient.invalidateQueries({ queryKey: batchQueryKey(weddingId, storedBatchId) });
      void queryClient.invalidateQueries({
        queryKey: ["invitation-messaging", weddingId, scope?.receptionId ?? "wedding", "batches"],
      });
      void queryClient.invalidateQueries({ queryKey: ["invitation-delivery-summary", weddingId] });
      void queryClient.invalidateQueries({ queryKey: ["printed-card-targets", weddingId] });
      void queryClient.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
      void queryClient.invalidateQueries({ queryKey: ["guest-planning", weddingId] });
      void queryClient.invalidateQueries({
        queryKey: ["guest-planning", weddingId, "wedding-guests"],
      });
    },
    onError: async (error, attempt) => {
      if (planErrorMessage(error)) void plan.refetch();
      const completedIds = attempt.requests.flatMap((req) => (req.batchId ? [req.batchId] : []));
      if (completedIds.length) {
        persistBatchId(storageId, completedIds.join(","));
      }
      if (!(error instanceof ApiError) || error.code === "network") {
        setSaveMessage(t("uncertainSend"));
      } else {
        setUncertainSend(null);
        setSaveMessage(friendlyError(error, t, language));
        if (
          error.backendCode === "GUEST_NOT_FOUND" ||
          error.backendCode === "NO_INVITATION_RECIPIENTS"
        ) {
          const refreshedRecipients = await recipientsQuery.refetch();
          if (refreshedRecipients.data) {
            const availableIds = new Set(refreshedRecipients.data.map((recipient) => recipient.id));
            setSelectedIds((current) => current.filter((id) => availableIds.has(id)));
            setPreviewGuestId((current) =>
              availableIds.has(current) ? current : (refreshedRecipients.data[0]?.id ?? ""),
            );
          }
        } else if (error.backendCode === "INVITATION_DRAFT_NOT_FOUND") {
          await draftQuery.refetch();
        }
      }
    },
  });
  const batchQuery = useQuery({
    queryKey: batchQueryKey(weddingId, activeBatchId),
    queryFn: async ({ signal }) => {
      const batches = await Promise.all(
        activeBatchIds.map((id) => getInvitationBatch(api, weddingId, id, signal)),
      );
      return mergeInvitationBatches(batches);
    },
    enabled: activeBatchIds.length > 0,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      if (data.pendingCount > 0) return 3000;
      if ((data.acceptedCount ?? 0) > 0) {
        const latestActivityMs = Math.max(
          Date.parse(data.createdAt) || 0,
          ...data.jobs.map((job) =>
            job.providerAcceptedAt ? Date.parse(job.providerAcceptedAt) || 0 : 0,
          ),
        );
        return Date.now() - latestActivityMs < 2 * 60 * 1000 ? 5000 : false;
      }
      return false;
    },
    retry: false,
  });
  const retryMutation = useMutation({
    mutationFn: async () => {
      const results = await Promise.all(
        activeBatchIds.map((id) => retryInvitationBatch(api, weddingId, id)),
      );
      return { retried: results.reduce((sum, item) => sum + item.retried, 0) };
    },
    onSuccess: () => {
      void batchQuery.refetch();
      void batchesQuery.refetch();
    },
  });

  const linkSharedMutation = useMutation({
    mutationFn: ({ guestIds, shared }: { guestIds: string[]; shared: boolean }) =>
      setInvitationLinkShared(api, weddingId, scope?.receptionId ?? "", { guestIds, shared }),
    onSuccess: async (result) => {
      setLinkFeedback({
        tone: "success",
        text: t(result.shared ? "markedLinkSharedSuccess" : "unmarkedLinkSharedSuccess", {
          count: result.updatedCount,
        }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["printed-card-targets", weddingId] }),
        queryClient.invalidateQueries({ queryKey: ["invitation-delivery-summary", weddingId] }),
        queryClient.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
      ]);
    },
    onError: (error) => {
      setLinkFeedback({ tone: "error", text: friendlyError(error, t, language) });
    },
  });

  const linkPreferenceMutation = useMutation({
    mutationFn: ({
      guestIds,
      preference,
    }: {
      guestIds: string[];
      preference: InvitationDeliveryPreference;
    }) =>
      setInvitationDeliveryPreference(api, weddingId, scope?.receptionId ?? "", {
        guestIds,
        preference,
      }),
    onSuccess: async (result) => {
      setLinkFeedback({
        tone: "success",
        text: t("preferenceUpdatedSuccess", {
          count: result.updatedCount,
          preference: t(`preferences.${result.preference}`),
        }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["printed-card-targets", weddingId] }),
        queryClient.invalidateQueries({ queryKey: ["invitation-delivery-summary", weddingId] }),
        queryClient.invalidateQueries({
          queryKey: ["invitation-messaging", weddingId, scope?.receptionId ?? "wedding"],
        }),
      ]);
    },
    onError: (error) => {
      setLinkFeedback({ tone: "error", text: friendlyError(error, t, language) });
    },
  });

  const filteredLinkTargets = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    return (linkTargetsQuery.data ?? []).filter((target) => {
      if (linkOnlyUnshared && (target.invitationSent || Boolean(target.linkSharedAt))) return false;
      if (!q) return true;
      const fullName = target.honorific
        ? `${target.honorific} ${target.recipientName}`.toLowerCase()
        : target.recipientName.toLowerCase();
      return fullName.includes(q) || (target.phone ?? "").toLowerCase().includes(q);
    });
  }, [linkOnlyUnshared, linkSearch, linkTargetsQuery.data]);

  const linkSelectedSet = useMemo(() => new Set(linkSelectedIds), [linkSelectedIds]);

  async function handleCopyPersonalLink(name: string, path: string, receptionInvitationId: string) {
    try {
      const fullUrl =
        typeof window !== "undefined" ? new URL(path, window.location.origin).toString() : path;
      await navigator.clipboard.writeText(fullUrl);
      setLinkFeedback({ tone: "success", text: t("copiedPersonalLink", { name }) });
      if (scope?.receptionId) {
        linkSharedMutation.mutate({ guestIds: [receptionInvitationId], shared: true });
      }
    } catch {
      setLinkFeedback({ tone: "error", text: t("copyLinkFailed") });
    }
  }

  const latestStatusesByGuest = useMemo(() => {
    const statuses = new Map<string, Set<string>>();
    for (const job of batchQuery.data?.jobs ?? []) {
      const guestStatuses = statuses.get(job.guestId) ?? new Set<string>();
      guestStatuses.add(job.status);
      statuses.set(job.guestId, guestStatuses);
    }
    return statuses;
  }, [batchQuery.data?.jobs]);
  const filteredRecipients = useMemo(
    () =>
      allRecipients.filter((guest) => {
        if (recipientGroupFilter !== "ALL" && guest.groupId !== recipientGroupFilter) return false;
        if (
          recipientPreferenceFilter === "ONLINE_PRIORITY" &&
          guest.deliveryPreference === "PRINTED"
        )
          return false;
        if (
          recipientPreferenceFilter === "PREFER_ONLINE" &&
          guest.deliveryPreference !== "ONLINE" &&
          guest.deliveryPreference !== "BOTH"
        )
          return false;
        if (
          recipientPreferenceFilter === "PREFER_PRINTED" &&
          guest.deliveryPreference !== "PRINTED" &&
          guest.deliveryPreference !== "BOTH"
        )
          return false;
        if (
          recipientContactFilter === "ELIGIBLE" &&
          !isRecipientEligibleForChannels(guest, channels)
        )
          return false;
        if (recipientContactFilter === "MISSING" && isRecipientEligibleForChannels(guest, channels))
          return false;
        if (recipientStatusFilter === "ALL") return true;
        const statuses = latestStatusesByGuest.get(guest.id);
        if (recipientStatusFilter === "NOT_IN_BATCH") return !statuses?.size;
        if (!statuses?.size) return false;
        if (recipientStatusFilter === "PENDING")
          return statuses.has("PENDING") || statuses.has("SENDING");
        if (recipientStatusFilter === "ACCEPTED")
          return statuses.has("ACCEPTED") || statuses.has("SENT");
        if (recipientStatusFilter === "DELIVERED") return statuses.has("DELIVERED");
        if (recipientStatusFilter === "FAILED") return statuses.has("FAILED");
        return true;
      }),
    [
      allRecipients,
      channels,
      latestStatusesByGuest,
      recipientContactFilter,
      recipientGroupFilter,
      recipientPreferenceFilter,
      recipientStatusFilter,
    ],
  );

  const { subject, content, smsContent } = form;
  const templateErrors = validateTemplate(subject, content, smsContent, t);
  const recipientIds = selectedIds;
  const missingContacts = routing.missingIds;
  const selectionCount = recipientIds.length;
  const hasDeliverableTargets = routing.emailIds.length > 0 || routing.smsIds.length > 0;
  const quotaFor = (channel: InvitationChannel) => {
    if (!plan.data) return null;
    const isEmail = channel === "EMAIL";
    const limit = isEmail ? plan.data.limits.emailInvites : plan.data.limits.smsInvites;
    const used = isEmail ? plan.data.usage.emailInvites : plan.data.usage.smsInvites;
    return {
      limit,
      used,
      remaining: limit === null ? null : Math.max(0, limit - used),
      feature: isEmail ? "emailInvites" : "smsInvites",
    };
  };
  const quotaIssue =
    plan.data && !plan.isError
      ? channels
          .map((channel) => ({
            channel,
            quota: quotaFor(channel),
            requested: channel === "EMAIL" ? routing.emailIds.length : routing.smsIds.length,
          }))
          .find(
            ({ quota, requested }) =>
              quota &&
              quota.remaining !== null &&
              (quota.limit === 0 || (requested > 0 && quota.remaining < requested)),
          )
      : undefined;
  const planUnavailable = plan.isError || (!plan.isPending && !plan.data);
  const canSend = Boolean(
    draftQuery.data &&
    isPublished &&
    canViewGuests &&
    selectionCount > 0 &&
    hasDeliverableTargets &&
    selectionCount <= MAX_MESSAGE_RECIPIENTS &&
    recipientsQuery.isSuccess &&
    templateErrors.length === 0 &&
    channels.length &&
    !plan.isPending &&
    (!plan.data || !quotaIssue) &&
    !dirty &&
    !generateMutation.isPending &&
    !saveMutation.isPending &&
    !conflictDraft &&
    !missingContacts.length &&
    (!channels.includes("SMS") ||
      smsTargetIds.length === 0 ||
      (smsPreflightQuery.isSuccess &&
        !smsPreflightQuery.isFetching &&
        smsPreflightQuery.data.unsendableCount === 0 &&
        smsPreflightQuery.data.shortenedCount === 0)) &&
    reviewedPreview?.guestId === previewGuestId &&
    reviewedPreview?.version === form.version &&
    !uncertainSend &&
    !sendMutation.isPending,
  );

  function updateField<K extends "subject" | "content" | "smsContent">(
    key: K,
    value: (typeof form)[K],
  ) {
    setEdits((current) => ({
      subject: current?.subject ?? form.subject,
      content: current?.content ?? form.content,
      smsContent: current?.smsContent ?? form.smsContent,
      version: current?.version ?? form.version,
      [key]: value,
    }));
    setSaveMessage("");
    setReviewedPreview(null);
  }

  async function saveAndRefreshPreview(): Promise<boolean> {
    if (!previewGuestId) return false;
    let previewVersion = form.version;
    if (dirty) {
      try {
        const saved = await saveMutation.mutateAsync({
          subject,
          content,
          smsContent,
          version: form.version,
        });
        previewVersion = saved.version;
      } catch {
        return false;
      }
    }
    const queryKey = ["invitation-messaging", weddingId, "preview", previewGuestId] as const;
    try {
      const nextPreview = await queryClient.fetchQuery({
        queryKey,
        queryFn: () => previewInvitation(api, weddingId, previewGuestId),
        staleTime: 0,
      });
      queryClient.setQueryData(queryKey, nextPreview);
      setReviewedPreview({ guestId: previewGuestId, version: previewVersion });
      setSaveMessage("");
      return true;
    } catch {
      await previewQuery.refetch();
      return false;
    }
  }

  function formatBatchDate(value: string) {
    return new Intl.DateTimeFormat(language === "vi" ? "vi-VN" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(new Date(value));
  }
  function removeMissingContacts() {
    if (!missingContacts.length) return;
    const missing = new Set(missingContacts);
    setSelectedIds(selectedIds.filter((id) => !missing.has(id)));
  }

  function confirmSend() {
    if (!canSend) return;
    const isCompleteSingleGroupSelection = false;
    const bodies = buildInvitationSendBodies({
      routing,
      selectedIds,
      channels,
      groupId,
      isCompleteSingleGroupSelection,
    });
    if (!bodies.length) return;
    const attempt = {
      requests: bodies.map((body) => ({ body, key: window.crypto.randomUUID() })),
    };
    setUncertainSend(attempt);
    sendMutation.mutate(attempt);
  }
  function restoreLatest() {
    if (!conflictDraft) return;
    queryClient.setQueryData(draftKey(weddingId), conflictDraft);
    setEdits(null);
    setConflictDraft(null);
    setSaveMessage(t("latestLoaded"));
  }
  function retryOnLatest() {
    if (!conflictDraft) return;
    queryClient.setQueryData(draftKey(weddingId), conflictDraft);
    setEdits((current) => ({
      subject: current?.subject ?? subject,
      content: current?.content ?? content,
      smsContent: current?.smsContent ?? smsContent,
      version: conflictDraft.version,
    }));
    setConflictDraft(null);
    setSaveMessage(t("keepEditsOnNewVersion"));
  }

  if (draftQuery.isPending)
    return <div className="p-8 text-sm text-muted-foreground">{t("loadingDraft")}</div>;
  if (draftQuery.isError)
    return (
      <section role="alert" className="rounded-xl border p-5">
        <p>{friendlyError(draftQuery.error, t, language)}</p>
        <Button className="mt-3" variant="outline" onClick={() => void draftQuery.refetch()}>
          {t("reload")}
        </Button>
      </section>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label={t("workspaceTabs")}
          className="inline-flex flex-wrap gap-1 rounded-xl bg-muted/60 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === "COMPOSE"}
            onClick={() => setWorkspaceTab("COMPOSE")}
            className={`min-h-8 rounded-lg px-3 text-xs font-semibold transition ${
              workspaceTab === "COMPOSE"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("composeTab")}
          </button>
          {scope && (
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === "LINK_SHARE"}
              onClick={() => setWorkspaceTab("LINK_SHARE")}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                workspaceTab === "LINK_SHARE"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Link2 className="size-3.5" aria-hidden="true" />
              {t("linkShareTab")}
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === "HISTORY"}
            onClick={() => setWorkspaceTab("HISTORY")}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
              workspaceTab === "HISTORY"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <History className="size-3.5" aria-hidden="true" />
            {t("historyTab")}
          </button>
        </div>

        {workspaceTab === "COMPOSE" && (
          <div className="flex items-center gap-2">
            <span
              role="status"
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${dirty ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}
            >
              <span
                className={`size-1.5 rounded-full ${dirty ? "bg-amber-500" : "bg-emerald-500"}`}
                aria-hidden="true"
              />
              {dirty
                ? t("messagingUi.compact.unsavedShort")
                : draftQuery.data
                  ? t("messagingUi.compact.savedShort")
                  : t("noDraft")}
            </span>
            {dirty && (
              <Button
                type="button"
                size="sm"
                className="h-8 rounded-full px-3 text-xs"
                disabled={
                  templateErrors.length > 0 || saveMutation.isPending || Boolean(conflictDraft)
                }
                onClick={() =>
                  saveMutation.mutate({ subject, content, smsContent, version: form.version })
                }
              >
                {saveMutation.isPending ? (
                  <LoaderCircle className="mr-1 size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="mr-1 size-3.5" aria-hidden="true" />
                )}
                {saveMutation.isPending ? t("savingDraft") : t("messagingUi.compact.saveShort")}
              </Button>
            )}
          </div>
        )}
      </div>
      {workspaceTab === "COMPOSE" ? (
        <InvitationWorkspaceView
          weddingId={weddingId}
          isPublished={isPublished}
          canViewGuests={canViewGuests}
          isOwner={isOwner}
          plan={plan}
          planUnavailable={planUnavailable}
          quotaIssue={quotaIssue}
          quotaFor={quotaFor}
          draft={draftQuery.data}
          subject={subject}
          content={content}
          smsContent={smsContent}
          dirty={dirty}
          emailFallback={draftQuery.data?.usedFallback ?? false}
          smsFallback={draftQuery.data?.smsUsedFallback ?? false}
          smsPreflight={smsPreflightQuery.data}
          smsPreflightPending={smsPreflightQuery.isFetching}
          smsPreflightError={
            smsPreflightQuery.error ? friendlyError(smsPreflightQuery.error, t, language) : ""
          }
          emailInstructions={emailInstructions}
          setEmailInstructions={setEmailInstructions}
          smsInstructions={smsInstructions}
          setSmsInstructions={setSmsInstructions}
          saveMessage={saveMessage}
          templateErrors={templateErrors}
          conflictDraft={conflictDraft}
          onRestoreLatest={restoreLatest}
          onRetryOnLatest={retryOnLatest}
          savePending={saveMutation.isPending}
          generatePending={generateMutation.isPending}
          generateSmsPending={generateSmsMutation.isPending}
          testPending={testMutation.isPending}
          generateError={
            generateMutation.error ? friendlyError(generateMutation.error, t, language) : ""
          }
          generateSmsError={
            generateSmsMutation.error ? friendlyError(generateSmsMutation.error, t, language) : ""
          }
          testError={testMutation.error ? friendlyError(testMutation.error, t, language) : ""}
          onUpdateField={updateField}
          onGenerateEmail={() => generateMutation.mutate()}
          onGenerateSms={() => {
            setSaveMessage("");
            generateSmsMutation.mutate();
          }}
          onSendTest={() => testMutation.mutate()}
          composeChannel={composeChannel}
          onComposeChannelChange={setComposeChannel}
          allRecipients={allRecipients}
          groups={groups}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          recipientMode={recipientMode}
          onRecipientModeChange={setRecipientMode}
          groupId={groupId}
          onGroupIdChange={setGroupId}
          recipientGroupFilter={recipientGroupFilter}
          onRecipientGroupFilterChange={setRecipientGroupFilter}
          recipientStatusFilter={recipientStatusFilter}
          onRecipientStatusFilterChange={setRecipientStatusFilter}
          recipientContactFilter={recipientContactFilter}
          onRecipientContactFilterChange={setRecipientContactFilter}
          recipientPreferenceFilter={recipientPreferenceFilter}
          onRecipientPreferenceFilterChange={setRecipientPreferenceFilter}
          hiddenPrintedCount={hiddenPrintedCount}
          filteredRecipients={filteredRecipients}
          recipientsPending={recipientsQuery.isPending}
          recipientsError={recipientsQuery.isError}
          recipientsErrorMessage={
            recipientsQuery.error ? friendlyError(recipientsQuery.error, t, language) : ""
          }
          onReloadRecipients={() => void recipientsQuery.refetch()}
          channels={channels}
          onChannelsChange={(nextChannels) => {
            setChannels(nextChannels);
            setComposeChannel((current) => syncComposeChannel(current, nextChannels));
          }}
          routing={routing}
          missingContactCount={missingContacts.length}
          onRemoveMissingContacts={removeMissingContacts}
          selectionCount={selectionCount}
          previewGuestId={previewGuestId}
          onPreviewGuestIdChange={(id) => {
            setPreviewGuestId(id);
            setReviewedPreview(null);
          }}
          preview={previewQuery.data}
          previewPending={previewQuery.isFetching}
          previewError={previewQuery.error ? friendlyError(previewQuery.error, t, language) : ""}
          previewReviewed={
            reviewedPreview?.guestId === previewGuestId && reviewedPreview.version === form.version
          }
          onRefreshPreview={saveAndRefreshPreview}
          canSend={canSend}
          sendPending={sendMutation.isPending}
          hasUncertainSend={Boolean(uncertainSend)}
          sendError={sendMutation.error ? friendlyError(sendMutation.error, t, language) : ""}
          sendErrorIsDefinitive={
            sendMutation.error instanceof ApiError && sendMutation.error.code !== "network"
          }
          onConfirmSend={confirmSend}
          onRetryUncertain={() => {
            if (uncertainSend) sendMutation.mutate(uncertainSend);
          }}
          activeBatchId={activeBatchId}
          batch={batchQuery.data}
          batchStatusLabel={(status) => statusLabel(status, t)}
          batchPending={batchQuery.isPending}
          batchError={batchQuery.error ? friendlyError(batchQuery.error, t, language) : ""}
          batchRefreshing={batchQuery.isFetching}
          onRefreshBatch={() => void batchQuery.refetch()}
          retryPending={retryMutation.isPending}
          retryCount={retryMutation.data?.retried ?? null}
          retryError={retryMutation.error ? friendlyError(retryMutation.error, t, language) : ""}
          onRetryFailed={() => retryMutation.mutate()}
          onOpenHistory={() => setWorkspaceTab("HISTORY")}
          formatBatchDate={formatBatchDate}
        />
      ) : workspaceTab === "LINK_SHARE" && scope ? (
        <section className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <div className="space-y-1 border-b pb-4">
            <h3 className="font-display text-xl font-semibold">{t("linkShareTitle")}</h3>
            <p className="max-w-2xl text-sm text-muted-foreground">{t("linkShareDescription")}</p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative min-w-0 flex-1 sm:min-w-[220px]">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label={t("linkShareSearchPlaceholder")}
                value={linkSearch}
                onChange={(event) => setLinkSearch(event.target.value)}
                placeholder={t("linkShareSearchPlaceholder")}
                className="h-10 w-full rounded-full border border-border bg-background pl-10 pr-4 text-sm outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={linkOnlyUnshared}
                onChange={(event) => setLinkOnlyUnshared(event.target.checked)}
                className="size-4 accent-primary"
              />
              <span>{t("linkShareOnlyUnshared")}</span>
            </label>
          </div>

          {linkFeedback && (
            <p
              role={linkFeedback.tone === "error" ? "alert" : "status"}
              className={`rounded-xl px-4 py-3 text-sm ${
                linkFeedback.tone === "error"
                  ? "border border-destructive/30 bg-destructive/10 text-destructive"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-900"
              }`}
            >
              {linkFeedback.text}
            </p>
          )}

          {linkTargetsQuery.isPending ? (
            <p role="status" className="py-6 text-sm text-muted-foreground">
              {t("loadingGuests")}
            </p>
          ) : filteredLinkTargets.length === 0 ? (
            <p
              role="status"
              className="rounded-xl border bg-muted/20 p-4 text-sm text-muted-foreground"
            >
              {t("noGuestsFound")}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={linkSelectedIds.length === 0 || linkSharedMutation.isPending}
                  onClick={() =>
                    linkSharedMutation.mutate({ guestIds: linkSelectedIds, shared: true })
                  }
                >
                  <Check className="size-4" aria-hidden="true" />
                  {t("markLinkShared")} ({linkSelectedIds.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={linkSelectedIds.length === 0 || linkSharedMutation.isPending}
                  onClick={() =>
                    linkSharedMutation.mutate({ guestIds: linkSelectedIds, shared: false })
                  }
                >
                  <Undo2 className="size-4" aria-hidden="true" />
                  {t("unmarkLinkShared")}
                </Button>
                <select
                  aria-label={t("assignPreferenceLabel")}
                  value=""
                  disabled={linkSelectedIds.length === 0 || linkPreferenceMutation.isPending}
                  onChange={(event) => {
                    const pref = event.target.value as InvitationDeliveryPreference | "";
                    if (!pref) return;
                    linkPreferenceMutation.mutate({
                      guestIds: linkSelectedIds,
                      preference: pref,
                    });
                  }}
                  className="h-9 max-w-full min-w-0 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground disabled:opacity-50"
                >
                  <option value="">{t("assignPreferenceLabel")}…</option>
                  {invitationDeliveryPreferences.map((pref) => (
                    <option key={pref} value={pref}>
                      {t(`preferences.${pref}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="max-h-96 overflow-y-auto rounded-xl border bg-background">
                <ul className="divide-y" role="list">
                  {filteredLinkTargets.map((target) => {
                    const checked = linkSelectedSet.has(target.receptionInvitationId);
                    const displayName = target.honorific?.trim()
                      ? `${target.honorific.trim()} ${target.recipientName}`
                      : target.recipientName;
                    return (
                      <li
                        key={target.receptionInvitationId}
                        className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm ${
                          checked ? "bg-primary/5" : ""
                        }`}
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setLinkSelectedIds((prev) =>
                                prev.includes(target.receptionInvitationId)
                                  ? prev.filter((id) => id !== target.receptionInvitationId)
                                  : [...prev, target.receptionInvitationId],
                              )
                            }
                            className="size-4 shrink-0 accent-primary"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">{displayName}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {t(`printedCards.groups.${target.group}`)}
                              {target.phone ? ` · ${target.phone}` : ""}
                              {target.email ? ` · ${target.email}` : ""}
                            </p>
                          </div>
                        </label>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {target.deliveryPreference &&
                            target.deliveryPreference !== "UNASSIGNED" && (
                              <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-foreground">
                                {t(`preferences.${target.deliveryPreference}`)}
                              </span>
                            )}
                          {target.invitationSent && (
                            <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                              {t("printedCards.sentOnlineBadge")}
                            </span>
                          )}
                          {target.linkSharedAt && (
                            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-800">
                              {t("linkSharedBadge")}
                            </span>
                          )}
                          {target.handDelivered && (
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                              {t("printedCards.handDeliveredBadge")}
                            </span>
                          )}

                          {target.invitationPath ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1.5 text-xs"
                              onClick={() => {
                                const invitePath = target.invitationPath;
                                if (!invitePath) return;
                                void handleCopyPersonalLink(
                                  displayName,
                                  invitePath,
                                  target.receptionInvitationId,
                                );
                              }}
                            >
                              <Copy className="size-3.5" aria-hidden="true" />
                              {t("copyPersonalLink")}
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {t("linkShareNoLink")}
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary-hover">
                {t("historyTab")}
              </p>
              <h3 className="mt-1 font-display text-xl">{t("latestBatch")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t("historyScope")}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void batchesQuery.refetch();
                if (activeBatchId) void batchQuery.refetch();
              }}
            >
              <RefreshCw
                className={batchQuery.isFetching || batchesQuery.isFetching ? "animate-spin" : ""}
              />
              {t("refresh")}
            </Button>
          </div>

          {batchesQuery.data && batchesQuery.data.length > 0 && (
            <div className="mt-4 space-y-2 border-b pb-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">
                  {t("serverBatchListTitle", { count: batchesQuery.data.length })}
                </p>
                <p className="text-xs text-muted-foreground">{t("selectBatchToInspect")}</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {batchesQuery.data.map((item) => {
                  const selected = activeBatchIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedHistoryBatchId(item.id);
                        setVisibleJobs(50);
                      }}
                      className={`rounded-xl border p-3 text-left text-xs transition ${
                        selected
                          ? "border-primary bg-primary/5 ring-1 ring-primary/25"
                          : "border-border bg-muted/20 hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusTone(item.status)}`}
                        >
                          {statusLabel(item.status, t)}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {item.channels.map(channelLabel).join(" + ")}
                        </span>
                      </div>
                      <p className="mt-1.5 font-medium text-foreground">
                        {formatBatchDate(item.createdAt)}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        {t("sent")}: {item.sentCount}/{item.totalCount}
                        {item.failedCount > 0 ? ` · ${t("failed")}: ${item.failedCount}` : ""}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {!activeBatchId ? (
            <div className="py-12 text-center">
              <Clock3 className="mx-auto size-8 text-muted-foreground" />
              <p className="mt-3 font-medium">{t("noBatchHistory")}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("noBatchHistoryHelp")}</p>
              <Button
                type="button"
                className="mt-4"
                onClick={() => {
                  setWorkspaceTab("COMPOSE");
                }}
              >
                {t("startCompose")}
              </Button>
            </div>
          ) : batchQuery.isPending ? (
            <p role="status" className="py-8 text-sm text-muted-foreground">
              {t("loadingStatus")}
            </p>
          ) : batchQuery.isError ? (
            <div role="alert" className="py-6">
              <p className="text-sm">{friendlyError(batchQuery.error, t, language)}</p>
              <Button
                type="button"
                className="mt-3"
                variant="outline"
                onClick={() => void batchQuery.refetch()}
              >
                {t("retry")}
              </Button>
            </div>
          ) : !batchQuery.data ? (
            <p role="status" className="py-8 text-sm text-muted-foreground">
              {t("loadingStatus")}
            </p>
          ) : (
            (() => {
              const batch = batchQuery.data;
              const batchChannels = [...new Set(batch.jobs.map((job) => job.channel))];
              const acceptedCount = batch.acceptedCount ?? 0;
              const pendingCount = batch.pendingCount;
              const showAcceptedMetric = acceptedCount > 0 && pendingCount === 0;
              const extraNotes = [
                acceptedCount > 0 && pendingCount > 0
                  ? `${t("acceptedShort")}: ${acceptedCount}`
                  : null,
                (batch.unknownCount ?? 0) > 0 ? `${t("unknown")}: ${batch.unknownCount}` : null,
                (batch.simulatedCount ?? 0) > 0
                  ? `${t("simulated")}: ${batch.simulatedCount}`
                  : null,
              ].filter((note): note is string => Boolean(note));
              const hasFailedJobs = batch.jobs.some((job) => job.status === "FAILED");

              return (
                <>
                  <div className="mt-5 flex flex-col gap-3 rounded-xl border bg-muted/35 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusTone(batch.status)}`}
                      >
                        {statusLabel(batch.status, t)}
                      </span>
                      <span className="text-sm font-medium text-foreground">
                        {formatBatchDate(batch.createdAt)}
                      </span>
                      {batchChannels.map((channel) => (
                        <span
                          key={channel}
                          className="rounded-md bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground ring-1 ring-border"
                        >
                          {channelLabel(channel)}
                        </span>
                      ))}
                    </div>
                    {hasFailedJobs && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={retryMutation.isPending}
                        onClick={() => retryMutation.mutate()}
                      >
                        {retryMutation.isPending ? (
                          <LoaderCircle className="animate-spin" />
                        ) : (
                          <RefreshCw />
                        )}
                        {t("retryFailed")}
                      </Button>
                    )}
                  </div>

                  {(retryMutation.data || retryMutation.isError) && (
                    <p
                      role={retryMutation.isError ? "alert" : "status"}
                      className={`mt-3 text-sm ${retryMutation.isError ? "text-destructive" : "text-muted-foreground"}`}
                    >
                      {retryMutation.isError
                        ? friendlyError(retryMutation.error, t, language)
                        : t("retriedJobs", { count: retryMutation.data?.retried ?? 0 })}
                    </p>
                  )}

                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border bg-muted/25 p-3.5">
                      <p className="text-xs text-muted-foreground">{t("total")}</p>
                      <p className="mt-1 text-xl font-semibold tabular-nums">{batch.totalCount}</p>
                    </div>
                    <div className="rounded-xl border bg-muted/25 p-3.5">
                      <p className="text-xs text-muted-foreground">{t("sent")}</p>
                      <p
                        className={`mt-1 text-xl font-semibold tabular-nums ${batch.sentCount > 0 ? "text-emerald-700" : ""}`}
                      >
                        {batch.sentCount}
                      </p>
                    </div>
                    {showAcceptedMetric ? (
                      <div className="rounded-xl border bg-muted/25 p-3.5">
                        <p className="text-xs text-muted-foreground">{t("acceptedShort")}</p>
                        <p className="mt-1 text-xl font-semibold tabular-nums text-sky-700">
                          {acceptedCount}
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border bg-muted/25 p-3.5">
                        <p className="text-xs text-muted-foreground">{t("inProgress")}</p>
                        <p
                          className={`mt-1 text-xl font-semibold tabular-nums ${pendingCount > 0 ? "text-amber-700" : ""}`}
                        >
                          {pendingCount}
                        </p>
                      </div>
                    )}
                    <div className="rounded-xl border bg-muted/25 p-3.5">
                      <p className="text-xs text-muted-foreground">{t("failed")}</p>
                      <p
                        className={`mt-1 text-xl font-semibold tabular-nums ${batch.failedCount > 0 ? "text-destructive" : ""}`}
                      >
                        {batch.failedCount}
                      </p>
                    </div>
                  </div>

                  {acceptedCount > 0 && (
                    <p className="mt-3 text-xs text-muted-foreground">
                      {t("smsAcceptedWaitingConfirm")}
                    </p>
                  )}

                  {extraNotes.length > 0 && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t("batchExtraNote", { details: extraNotes.join(" · ") })}
                    </p>
                  )}

                  <div className="mt-5 flex items-center justify-between gap-3">
                    <h4 className="text-sm font-medium text-foreground">
                      {t("recipientsListTitle", { count: batch.jobs.length })}
                    </h4>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs text-muted-foreground"
                      onClick={() => setShowRecipients((v) => !v)}
                    >
                      {showRecipients ? t("hideRecipients") : t("showRecipients")}
                    </Button>
                  </div>

                  <div className="mt-2 divide-y rounded-xl border">
                    {batch.jobs.slice(0, visibleJobs).map((job) => {
                      const guestName = recipientNameById.get(job.guestId);
                      return (
                        <div
                          key={job.id}
                          className="flex flex-col gap-2 p-3.5 text-sm sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                                {channelLabel(job.channel)}
                              </span>
                              {guestName && (
                                <span className="font-medium text-foreground">{guestName}</span>
                              )}
                              <span className="break-all text-muted-foreground">
                                {showRecipients ? job.recipient : maskRecipient(job.recipient)}
                              </span>
                            </div>
                            {job.errorCode && (
                              <p className="mt-1 text-xs text-destructive">
                                {friendlyError(
                                  new ApiError(422, "business-rule", "", {}, job.errorCode),
                                  t,
                                  language,
                                )}
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {job.attemptCount > 1 && (
                              <span className="text-xs text-muted-foreground">
                                {t("attempt", { count: job.attemptCount })}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusTone(job.status)}`}
                            >
                              {statusLabel(job.status, t)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {batch.jobs.length > visibleJobs && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="mt-3"
                      onClick={() => setVisibleJobs((n) => n + 50)}
                    >
                      {t("loadMore")}
                    </Button>
                  )}
                </>
              );
            })()
          )}
        </section>
      )}
    </div>
  );
}
