"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Layers,
  LoaderCircle,
  PartyPopper,
  Pencil,
  PenTool,
  Printer,
  Search,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";
import { ApiError } from "@/core/api/api-error";
import type { WeddingAccess } from "@/core/auth/auth.types";
import { useRuntime } from "@/core/config/runtime";
import { defaultLanguage, isLanguage, type Language } from "@/i18n/config";
import { setInvitationHandDelivery } from "@/shared/api/invitation-hand-delivery";
import { getReception, listReceptions, receptionKeys } from "@/shared/api/receptions";
import { usePermission } from "@/shared/components/permission-guard";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { groupKind } from "@/shared/lib/planning-groups";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import {
  invitationDeliveryPreferences,
  listReceptionInvitationTargets,
  setInvitationDeliveryPreference,
  type InvitationDeliveryPreference,
  type PrintedCardDeliveryFilter,
  type PrintedCardTarget,
} from "../api/printed-cards.api";
import {
  buildHandoverChecklistCsv,
  computePrintedProgress,
  groupPrintedCardTargets,
  resolveAdjacentPreviewId,
  resolveHandoverDefaultFilter,
  resolvePrimaryCardStatus,
} from "../lib/printed-card-workflow";
import { buildPaperStudioHref, formatCardSizeCm } from "../lib/template-hub";
import { sanitizeArchiveSegment } from "../utils/printed-card-zip";
import { PrintDesignExport, PrintDesignReadinessBanner } from "./print-design-export";
import { PrintDesignPreview, usePrintDesignState } from "./print-design-preview";

const MAX_PRINTED_CARD_BATCH = 500;

type GuestGroupId = z.infer<typeof groupKind>;

const ORDERED_GROUP_IDS: ReadonlyArray<GuestGroupId> = [
  "FAMILY",
  "VIP",
  "RELATIVES",
  "FRIENDS",
  "COLLEAGUES",
  "PARTNERS",
  "NEIGHBORS",
  "OTHER",
];

type ReceptionSummary = {
  id: string;
  name: string;
  invitationTitle?: string | null;
  startsAt: string | null;
  endsAt: string | null;
  timezone: string;
  venueName: string | null;
  venueAddress: string | null;
};

export type ReceptionDesignCheckResult = {
  status: "DRAFT" | "PUBLISHED";
  hasCustomDraft: boolean;
  effectivePublished?: boolean;
};

export function resolveEffectiveReceptionPublished(
  receptionDesign: ReceptionDesignCheckResult | null | undefined,
  isWeddingPublished: boolean,
): boolean {
  if (typeof receptionDesign?.effectivePublished === "boolean") {
    return receptionDesign.effectivePublished;
  }
  if (!receptionDesign) return isWeddingPublished;
  return (
    receptionDesign.status === "PUBLISHED" ||
    (!receptionDesign.hasCustomDraft && isWeddingPublished)
  );
}

export function resolveAllowedPrintedCardGroups(access: WeddingAccess | null): GuestGroupId[] {
  if (!access) return [];
  if (access.isOwner) return [...ORDERED_GROUP_IDS];

  const hasSend = access.permissions.includes("INVITATION_SEND");
  const hasView = access.permissions.includes("GUEST_VIEW");
  if (!hasSend || !hasView) return [];

  if (access.scopes === undefined) {
    return [...ORDERED_GROUP_IDS];
  }

  const groupsFor = (permission: "INVITATION_SEND" | "GUEST_VIEW"): Set<string> => {
    const match = access.scopes?.find((item) => item.permission === permission);
    if (!match) return new Set<string>();
    if (match.weddingWide) return new Set<string>(ORDERED_GROUP_IDS);
    return new Set(match.groups.map((g) => g.id));
  };

  const sendGroups = groupsFor("INVITATION_SEND");
  const viewGroups = groupsFor("GUEST_VIEW");
  return ORDERED_GROUP_IDS.filter((id) => sendGroups.has(id) && viewGroups.has(id));
}

function formatShortDate(value: string | null | undefined, language: Language): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const locale = language === "vi" ? "vi-VN" : "en-US";
  try {
    return new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "2-digit",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(parsed);
  } catch {
    return new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "2-digit",
      timeZone: "UTC",
    }).format(parsed);
  }
}

function guestInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  const first = parts[0]?.[0] ?? "";
  const last = parts[parts.length - 1]?.[0] ?? "";
  return `${first}${last}`.toUpperCase();
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function friendlyPrintedCardError(error: unknown, t: (key: string) => string): string {
  if (!(error instanceof ApiError)) return t("printedCards.errors.generic");
  if (error.backendCode === "INVITATION_NOT_PUBLISHED")
    return t("printedCards.errors.notPublished");
  if (error.backendCode === "NO_PRINTED_CARD_RECIPIENTS")
    return t("printedCards.errors.noRecipients");
  if (
    error.backendCode === "TOO_MANY_PRINT_CARDS" ||
    error.backendCode === "PRINTED_CARD_LIMIT_EXCEEDED"
  )
    return t("printedCards.errors.limitExceeded");
  if (error.backendCode === "GUEST_NOT_FOUND") return t("printedCards.errors.guestNotFound");
  if (error.status === 403 || error.backendCode === "WEDDING_ACCESS_DENIED")
    return t("printedCards.errors.forbidden");
  return t("printedCards.errors.generic");
}

export type PrintedQrCardsWorkflowStep = "export" | "handover";

export function PrintedQrCardsPanel({
  weddingId,
  isPublished,
  isDesignLoading = false,
  checkReceptionDesign,
  initialStep = "export",
  initialDeliveryFilter = "ALL",
  onGoToDesign,
}: {
  weddingId: string;
  isPublished: boolean;
  isDesignLoading?: boolean;
  checkReceptionDesign?: (
    receptionId: string,
    signal?: AbortSignal,
  ) => Promise<ReceptionDesignCheckResult>;
  initialStep?: PrintedQrCardsWorkflowStep;
  initialDeliveryFilter?: PrintedCardDeliveryFilter;
  onGoToDesign?: () => void;
}) {
  const { t, i18n } = useTranslation("invitations");
  const { t: tPrint } = useTranslation("printCard");
  const language: Language = isLanguage(i18n.resolvedLanguage)
    ? i18n.resolvedLanguage
    : defaultLanguage;
  const { api } = useRuntime();
  const queryClient = useQueryClient();
  const scope = useReceptionScope();
  const { access, can, isOwner } = usePermission();
  const canViewGuests = can("GUEST_VIEW");

  const [manualReceptionId, setManualReceptionId] = useState("");
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [groupByCategory, setGroupByCategory] = useState(false);
  const [workflowStep, setWorkflowStep] = useState<PrintedQrCardsWorkflowStep>(initialStep);
  const [deliveryFilter, setDeliveryFilter] =
    useState<PrintedCardDeliveryFilter>(initialDeliveryFilter);
  const [pinnedPreviewId, setPinnedPreviewId] = useState<string | null>(null);
  const [modalPreviewTargetId, setModalPreviewTargetId] = useState<string | null>(null);
  const [selectionState, setSelectionState] = useState<{
    receptionId: string;
    ids: string[];
  }>({ receptionId: "", ids: [] });
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
    null,
  );

  const scopedReceptionFromContext = useMemo<ReceptionSummary | null>(
    () =>
      scope && scope.name
        ? {
            id: scope.receptionId,
            name: scope.name,
            invitationTitle: scope.invitationTitle ?? null,
            startsAt: scope.startsAt ?? null,
            endsAt: null,
            timezone: scope.timezone ?? "Asia/Ho_Chi_Minh",
            venueName: scope.venueName ?? null,
            venueAddress: scope.venueAddress ?? null,
          }
        : null,
    [scope],
  );

  const scopedReceptionQuery = useQuery({
    queryKey: receptionKeys.detail(weddingId, scope?.receptionId ?? ""),
    queryFn: ({ signal }) => getReception(api, weddingId, scope?.receptionId ?? "", signal),
    enabled: Boolean(canViewGuests && scope?.receptionId && !scope.name),
  });

  const receptionsQuery = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: Boolean(canViewGuests && !scope),
  });

  const activeReceptions = useMemo<ReceptionSummary[]>(() => {
    if (scope) {
      if (scopedReceptionFromContext) return [scopedReceptionFromContext];
      if (scopedReceptionQuery.data && scopedReceptionQuery.data.status === "ACTIVE") {
        return [scopedReceptionQuery.data];
      }
      return [];
    }
    const allowedReceptionIds = access?.receptionIds ?? null;
    return (receptionsQuery.data ?? []).filter(
      (item) =>
        item.status === "ACTIVE" &&
        (isOwner || allowedReceptionIds === null || allowedReceptionIds.includes(item.id)),
    );
  }, [
    access,
    isOwner,
    receptionsQuery.data,
    scope,
    scopedReceptionFromContext,
    scopedReceptionQuery.data,
  ]);

  const selectedReception = useMemo<ReceptionSummary | null>(() => {
    if (activeReceptions.length === 0) return null;
    if (scope) return activeReceptions[0] ?? null;
    return (
      activeReceptions.find((item) => item.id === manualReceptionId) ?? activeReceptions[0] ?? null
    );
  }, [activeReceptions, manualReceptionId, scope]);

  const selectedReceptionId = selectedReception?.id ?? "";

  const receptionDesignQuery = useQuery({
    queryKey: ["printed-card-reception-design", weddingId, selectedReceptionId, isPublished],
    queryFn: ({ signal }) => {
      if (!checkReceptionDesign) {
        return Promise.resolve<ReceptionDesignCheckResult>({
          status: isPublished ? "PUBLISHED" : "DRAFT",
          hasCustomDraft: false,
        });
      }
      return checkReceptionDesign(selectedReceptionId, signal);
    },
    enabled: Boolean(canViewGuests && checkReceptionDesign && selectedReceptionId),
  });

  const isCheckingPublication = checkReceptionDesign
    ? isDesignLoading || (Boolean(selectedReceptionId) && receptionDesignQuery.isPending)
    : isDesignLoading;

  const effectiveIsPublished = useMemo(() => {
    if (!checkReceptionDesign) return isPublished;
    if (receptionDesignQuery.data) {
      return resolveEffectiveReceptionPublished(receptionDesignQuery.data, isPublished);
    }
    if (receptionDesignQuery.isError) return isPublished;
    return false;
  }, [checkReceptionDesign, isPublished, receptionDesignQuery.data, receptionDesignQuery.isError]);

  const allowedGroups = useMemo<GuestGroupId[]>(
    () => resolveAllowedPrintedCardGroups(access),
    [access],
  );

  const allowedGroupSet = useMemo(() => new Set<GuestGroupId>(allowedGroups), [allowedGroups]);

  const targetsQuery = useQuery({
    queryKey: ["printed-card-targets", weddingId, selectedReceptionId],
    queryFn: ({ signal }) =>
      listReceptionInvitationTargets(api, weddingId, selectedReceptionId, signal),
    enabled: Boolean(canViewGuests && selectedReceptionId),
  });

  const permittedTargets = useMemo<PrintedCardTarget[]>(
    () => (targetsQuery.data ?? []).filter((item) => allowedGroupSet.has(item.group)),
    [allowedGroupSet, targetsQuery.data],
  );

  const filteredTargets = useMemo<PrintedCardTarget[]>(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return permittedTargets.filter((target) => {
      if (groupFilter && target.group !== groupFilter) return false;
      const isOnlineSentOrShared = target.invitationSent || Boolean(target.linkSharedAt);
      const isPrintedExported = Boolean(target.printedExportedAt);
      const preference = target.deliveryPreference ?? "UNASSIGNED";
      if (deliveryFilter === "NOT_SENT_ANY" && (isOnlineSentOrShared || target.handDelivered))
        return false;
      if (deliveryFilter === "NOT_DELIVERED" && target.handDelivered) return false;
      if (deliveryFilter === "HAND_DELIVERED" && !target.handDelivered) return false;
      if (deliveryFilter === "NOT_EXPORTED" && isPrintedExported) return false;
      if (
        deliveryFilter === "EXPORTED_NOT_DELIVERED" &&
        (!isPrintedExported || target.handDelivered)
      )
        return false;
      if (deliveryFilter === "PREFER_PRINTED" && preference !== "PRINTED" && preference !== "BOTH")
        return false;
      if (deliveryFilter === "PREFER_ONLINE" && preference !== "ONLINE" && preference !== "BOTH")
        return false;
      if (!normalizedSearch) return true;

      const fullName = target.honorific
        ? `${target.honorific} ${target.recipientName}`.toLowerCase()
        : target.recipientName.toLowerCase();
      const phone = (target.phone ?? "").toLowerCase();
      return (
        fullName.includes(normalizedSearch) ||
        target.recipientName.toLowerCase().includes(normalizedSearch) ||
        phone.includes(normalizedSearch)
      );
    });
  }, [deliveryFilter, groupFilter, permittedTargets, search]);

  const groupedFilteredTargets = useMemo(
    () => groupPrintedCardTargets(filteredTargets, ORDERED_GROUP_IDS),
    [filteredTargets],
  );

  const targetByInvitationId = useMemo(() => {
    const map = new Map<string, PrintedCardTarget>();
    for (const target of permittedTargets) {
      map.set(target.receptionInvitationId, target);
    }
    return map;
  }, [permittedTargets]);

  const selectedInvitationIds = useMemo(() => {
    if (selectionState.receptionId !== selectedReceptionId) return [];
    return selectionState.ids.filter((id) => targetByInvitationId.has(id));
  }, [selectedReceptionId, selectionState, targetByInvitationId]);

  const selectedSet = useMemo(() => new Set(selectedInvitationIds), [selectedInvitationIds]);

  const selectedTargets = useMemo(
    () =>
      selectedInvitationIds
        .map((id) => targetByInvitationId.get(id))
        .filter((item): item is PrintedCardTarget => item !== undefined),
    [selectedInvitationIds, targetByInvitationId],
  );

  const hasSelectedHandDelivered = useMemo(
    () => selectedTargets.some((item) => item.handDelivered),
    [selectedTargets],
  );

  const selectableFilteredIds = useMemo(
    () =>
      filteredTargets.slice(0, MAX_PRINTED_CARD_BATCH).map((item) => item.receptionInvitationId),
    [filteredTargets],
  );

  const allFilteredSelected =
    selectableFilteredIds.length > 0 && selectableFilteredIds.every((id) => selectedSet.has(id));
  const someFilteredSelected =
    !allFilteredSelected && selectableFilteredIds.some((id) => selectedSet.has(id));

  const previewPool = filteredTargets.length > 0 ? filteredTargets : permittedTargets;
  const pinnedPreviewTarget = pinnedPreviewId
    ? (targetByInvitationId.get(pinnedPreviewId) ?? null)
    : null;
  const previewCandidate = pinnedPreviewTarget ?? selectedTargets[0] ?? previewPool[0] ?? null;
  const previewPosition = useMemo(() => {
    if (!previewCandidate) return undefined;
    const idx = previewPool.findIndex(
      (item) => item.receptionInvitationId === previewCandidate.receptionInvitationId,
    );
    return idx >= 0 ? idx + 1 : undefined;
  }, [previewCandidate, previewPool]);

  const modalPreviewTarget = modalPreviewTargetId
    ? (targetByInvitationId.get(modalPreviewTargetId) ?? null)
    : null;

  const progress = useMemo(() => computePrintedProgress(permittedTargets), [permittedTargets]);

  const printDesignState = usePrintDesignState(
    weddingId,
    selectedReceptionId,
    Boolean(selectedReceptionId) && can("INVITATION_SEND"),
  );
  const activePrintDesign = printDesignState.active;
  const showNoDesignGate = Boolean(
    workflowStep === "export" &&
    selectedReceptionId &&
    can("INVITATION_SEND") &&
    printDesignState.isLoaded &&
    !activePrintDesign,
  );

  const handDeliveryMutation = useMutation({
    mutationFn: ({
      receptionId,
      guestIds,
      delivered,
    }: {
      receptionId: string;
      guestIds: string[];
      delivered: boolean;
    }) => setInvitationHandDelivery(api, weddingId, receptionId, { guestIds, delivered }),
    onSuccess: async (result) => {
      setFeedback({
        tone: "success",
        text: t(
          result.delivered
            ? "printedCards.markedHandDeliveredSuccess"
            : "printedCards.unmarkedHandDeliveredSuccess",
          { count: result.updatedCount },
        ),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["printed-card-targets", weddingId] }),
        queryClient.invalidateQueries({ queryKey: ["invitation-delivery-summary", weddingId] }),
        queryClient.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
      ]);
    },
    onError: async (error) => {
      setFeedback({ tone: "error", text: friendlyPrintedCardError(error, t) });
      if (error instanceof ApiError && error.backendCode === "GUEST_NOT_FOUND") {
        await targetsQuery.refetch();
      }
    },
  });

  const preferenceMutation = useMutation({
    mutationFn: ({
      receptionId,
      guestIds,
      preference,
    }: {
      receptionId: string;
      guestIds: string[];
      preference: InvitationDeliveryPreference;
    }) => setInvitationDeliveryPreference(api, weddingId, receptionId, { guestIds, preference }),
    onSuccess: async (result) => {
      setFeedback({
        tone: "success",
        text: t("preferenceUpdatedSuccess", {
          count: result.updatedCount,
          preference: t(`preferences.${result.preference}`),
        }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["printed-card-targets", weddingId] }),
        queryClient.invalidateQueries({ queryKey: ["invitation-delivery-summary", weddingId] }),
        queryClient.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
      ]);
    },
    onError: (error) => {
      setFeedback({ tone: "error", text: friendlyPrintedCardError(error, t) });
    },
  });

  function updateSelectedIds(updater: (current: string[]) => string[]) {
    const next = updater(selectedInvitationIds).slice(0, MAX_PRINTED_CARD_BATCH);
    setSelectionState({
      receptionId: selectedReceptionId,
      ids: next,
    });
  }

  function clearSelection() {
    setSelectionState({ receptionId: selectedReceptionId, ids: [] });
  }

  function toggleSelectAllFiltered() {
    setFeedback(null);
    if (allFilteredSelected) {
      const filteredIdSet = new Set(selectableFilteredIds);
      updateSelectedIds((current) => current.filter((id) => !filteredIdSet.has(id)));
      return;
    }
    updateSelectedIds((current) => {
      const merged = new Set(current);
      for (const id of selectableFilteredIds) {
        if (merged.size >= MAX_PRINTED_CARD_BATCH) break;
        merged.add(id);
      }
      return [...merged];
    });
  }

  function toggleTargetSelection(receptionInvitationId: string) {
    setFeedback(null);
    updateSelectedIds((current) => {
      if (current.includes(receptionInvitationId)) {
        return current.filter((id) => id !== receptionInvitationId);
      }
      if (current.length >= MAX_PRINTED_CARD_BATCH) return current;
      return [...current, receptionInvitationId];
    });
  }

  function switchToStep(step: PrintedQrCardsWorkflowStep) {
    setFeedback(null);
    setWorkflowStep(step);
    if (step === "handover") {
      clearSelection();
      if (
        deliveryFilter === "NOT_EXPORTED" ||
        deliveryFilter === "PREFER_PRINTED" ||
        deliveryFilter === "NOT_SENT_ANY" ||
        deliveryFilter === "ALL"
      ) {
        setDeliveryFilter(resolveHandoverDefaultFilter(progress));
      }
    } else if (
      deliveryFilter === "EXPORTED_NOT_DELIVERED" ||
      deliveryFilter === "NOT_DELIVERED" ||
      deliveryFilter === "HAND_DELIVERED"
    ) {
      setDeliveryFilter(progress.notExported > 0 ? "NOT_EXPORTED" : "ALL");
    }
  }

  function handleNavigatePreview(direction: "prev" | "next") {
    const nextId = resolveAdjacentPreviewId(
      previewPool,
      previewCandidate?.receptionInvitationId ?? null,
      direction,
    );
    if (nextId) setPinnedPreviewId(nextId);
  }

  function handleDownloadHandoverCsv() {
    if (!selectedReception || filteredTargets.length === 0) return;
    const csv = buildHandoverChecklistCsv(filteredTargets, {
      headers: [
        t("printedCards.csv.index"),
        t("printedCards.csv.guest"),
        t("printedCards.csv.group"),
        t("printedCards.csv.places"),
        t("printedCards.csv.phone"),
        t("printedCards.csv.cardStatus"),
        t("printedCards.csv.onlineSent"),
        t("printedCards.csv.handed"),
      ],
      groupLabel: (group) => t(`printedCards.groups.${group}`),
      statusLabel: (status) => {
        if (status === "HAND_DELIVERED") return t("printedCards.handDeliveredBadge");
        if (status === "EXPORTED") return t("printedCards.exportedBadge");
        return t("printedCards.notExportedBadge");
      },
      yesLabel: t("printedCards.csv.yes"),
      noLabel: t("printedCards.csv.no"),
    });
    const safeName = sanitizeArchiveSegment(selectedReception.name, "checklist-trao-thiep");
    downloadTextFile(`${safeName}-checklist-trao-thiep.csv`, csv, "text/csv;charset=utf-8");
  }

  const loadingReceptions = scope
    ? !scopedReceptionFromContext && scopedReceptionQuery.isPending
    : receptionsQuery.isPending;
  const receptionsError = scope
    ? !scopedReceptionFromContext && scopedReceptionQuery.isError
    : receptionsQuery.isError;

  const missingScheduleDetails = Boolean(
    selectedReception &&
    (!selectedReception.startsAt?.trim() || !selectedReception.venueName?.trim()),
  );

  function renderGuestRow(target: PrintedCardTarget) {
    const checked = selectedSet.has(target.receptionInvitationId);
    const isPreviewing =
      workflowStep === "export" &&
      previewCandidate?.receptionInvitationId === target.receptionInvitationId;
    const atCap = !checked && selectedInvitationIds.length >= MAX_PRINTED_CARD_BATCH;
    const displayName = target.honorific?.trim()
      ? `${target.honorific.trim()} ${target.recipientName}`
      : target.recipientName;
    const primaryStatus = resolvePrimaryCardStatus(target);
    const exportedDate = formatShortDate(target.printedExportedAt, language);
    const handedDate = formatShortDate(target.handDeliveredAt, language);
    const hasOnline = target.invitationSent || Boolean(target.linkSharedAt);
    const isMutatingThisGuest =
      handDeliveryMutation.isPending &&
      handDeliveryMutation.variables?.guestIds.includes(target.receptionInvitationId);

    return (
      <li
        key={target.receptionInvitationId}
        className={`flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-3 text-sm transition hover:bg-muted/35 ${
          checked ? "bg-primary/[0.06]" : isPreviewing ? "bg-amber-50/50 dark:bg-amber-950/15" : ""
        } ${atCap ? "opacity-60" : ""}`}
      >
        <label
          className={`flex min-w-0 flex-1 cursor-pointer items-center gap-3 ${
            atCap ? "cursor-not-allowed" : ""
          }`}
        >
          <input
            type="checkbox"
            checked={checked}
            disabled={atCap}
            onChange={() => toggleTargetSelection(target.receptionInvitationId)}
            className="size-4 shrink-0 rounded border-border accent-primary"
          />
          <div
            aria-hidden="true"
            className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${
              primaryStatus === "HAND_DELIVERED"
                ? "bg-emerald-100 text-emerald-800"
                : primaryStatus === "EXPORTED"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-muted text-muted-foreground"
            }`}
          >
            {guestInitials(target.recipientName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate font-medium text-foreground">{displayName}</p>
              {workflowStep === "export" && pinnedPreviewId === target.receptionInvitationId && (
                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                  {t("printedCards.previewingBadge")}
                </span>
              )}
              {hasOnline && (
                <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 ring-1 ring-sky-200/80">
                  {t("printedCards.sentOnlineBadge")}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {t(`printedCards.groups.${target.group}`)} ·{" "}
              {t("printedCards.expectedPlaces", { count: target.expectedPeople })}
              {target.phone ? ` · ${target.phone}` : ""}
            </p>
          </div>
        </label>

        <div className="flex shrink-0 items-center gap-2">
          {/* Single clear primary status pill */}
          {primaryStatus === "HAND_DELIVERED" ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
              <Check className="size-3" aria-hidden="true" />
              <span>
                {handedDate
                  ? `${t("printedCards.handDeliveredBadge")} · ${handedDate}`
                  : t("printedCards.handDeliveredBadge")}
              </span>
            </span>
          ) : primaryStatus === "EXPORTED" ? (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
              {exportedDate
                ? t("printedCards.exportedOn", { date: exportedDate })
                : t("printedCards.exportedBadge")}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              {t("printedCards.notExportedBadge")}
            </span>
          )}

          {/* Step 2: Large 1-tap handover toggle */}
          {workflowStep === "handover" && selectedReception && (
            <button
              type="button"
              disabled={handDeliveryMutation.isPending}
              onClick={() => {
                setFeedback(null);
                handDeliveryMutation.mutate({
                  receptionId: selectedReception.id,
                  guestIds: [target.receptionInvitationId],
                  delivered: !target.handDelivered,
                });
              }}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition disabled:opacity-50 ${
                target.handDelivered
                  ? "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                  : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:border-emerald-500 hover:bg-emerald-600 hover:text-white"
              }`}
            >
              {isMutatingThisGuest ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              ) : target.handDelivered ? (
                <Undo2 className="size-3.5" aria-hidden="true" />
              ) : (
                <Check className="size-3.5" aria-hidden="true" />
              )}
              <span>
                {target.handDelivered
                  ? t("printedCards.quickHandoverUndo")
                  : t("printedCards.quickHandoverMark")}
              </span>
            </button>
          )}

          {/* Preview button (only when a finalized paper card exists) */}
          {activePrintDesign && (
            <button
              type="button"
              title={t("printedCards.previewThisGuest")}
              aria-label={`${t("printedCards.previewThisGuest")} — ${displayName}`}
              onClick={() => {
                if (workflowStep === "handover") {
                  setModalPreviewTargetId(target.receptionInvitationId);
                } else {
                  setPinnedPreviewId(target.receptionInvitationId);
                }
              }}
              className={`grid size-8 place-items-center rounded-full border transition ${
                isPreviewing
                  ? "border-amber-300 bg-amber-100/80 text-amber-900"
                  : "border-transparent text-muted-foreground hover:border-border hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              <Eye className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </li>
    );
  }

  const studioHref = selectedReception
    ? buildPaperStudioHref({ weddingId, receptionId: selectedReception.id })
    : "";

  return (
    <section
      className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xs"
      aria-labelledby="printed-qr-cards-heading"
    >
      <h2 id="printed-qr-cards-heading" className="sr-only">
        {t("printedCards.title")}
      </h2>

      {!canViewGuests ? (
        <div className="p-4 sm:p-5">
          <p
            role="status"
            className="rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground"
          >
            {t("guestViewRequired")}
          </p>
        </div>
      ) : loadingReceptions ? (
        <div className="p-4 sm:p-5">
          <p role="status" className="text-sm text-muted-foreground">
            {t("printedCards.loadingReceptions")}
          </p>
        </div>
      ) : receptionsError ? (
        <div className="p-4 sm:p-5">
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm"
          >
            <span>{t("printedCards.receptionsLoadFailed")}</span>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                void (scope ? scopedReceptionQuery.refetch() : receptionsQuery.refetch())
              }
            >
              {t("retry")}
            </Button>
          </div>
        </div>
      ) : !selectedReception ? (
        <div className="p-4 sm:p-5">
          <div role="status" className="rounded-xl border bg-muted/30 p-5">
            <p className="text-sm font-semibold">{t("printedCards.noReceptionsTitle")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("printedCards.noReceptionsDescription")}
            </p>
          </div>
        </div>
      ) : (
        <div>
          {/* Unified Command Bar: 2-mode Segmented Pill + Inline Progress + Edit Design */}
          <div className="border-b border-border/70 bg-muted/15">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <div
                role="tablist"
                aria-label={t("printedCards.title")}
                className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-muted/70 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={workflowStep === "export"}
                  onClick={() => switchToStep("export")}
                  className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition sm:text-sm ${
                    workflowStep === "export"
                      ? "bg-background text-foreground shadow-xs ring-1 ring-border/70"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Download className="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
                  <span>{t("printedCards.stepExport")}</span>
                  {progress.total > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                        workflowStep === "export"
                          ? "bg-primary/10 text-primary"
                          : "bg-background/70 text-muted-foreground"
                      }`}
                    >
                      {progress.notExported}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={workflowStep === "handover"}
                  onClick={() => switchToStep("handover")}
                  className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition sm:text-sm ${
                    workflowStep === "handover"
                      ? "bg-background text-foreground shadow-xs ring-1 ring-border/70"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <CheckCircle2
                    className={`size-3.5 shrink-0 ${
                      workflowStep === "handover" ? "text-emerald-600" : "opacity-80"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{t("printedCards.stepHandover")}</span>
                  {progress.total > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                        workflowStep === "handover"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-background/70 text-muted-foreground"
                      }`}
                    >
                      {progress.handDelivered}/{progress.total}
                    </span>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {progress.total > 0 && (
                  <div className="flex items-center gap-2.5 text-xs">
                    <div className="hidden items-center gap-3 text-muted-foreground lg:inline-flex">
                      <span className="inline-flex items-center gap-1.5 text-emerald-700">
                        <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                        <strong className="tabular-nums">{progress.handDelivered}</strong>{" "}
                        {t("printedCards.stageHanded")}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-amber-700">
                        <span className="size-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                        <strong className="tabular-nums">
                          {progress.exportedNotDelivered}
                        </strong>{" "}
                        {t("printedCards.stageExportedPending")}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="size-1.5 rounded-full bg-muted-foreground/40"
                          aria-hidden="true"
                        />
                        <strong className="tabular-nums">{progress.notExported}</strong>{" "}
                        {t("printedCards.stageNotExported")}
                      </span>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 tabular-nums">
                      {progress.deliveredPct}% {t("printedCards.handedPercentSuffix")}
                    </span>
                  </div>
                )}

                {activePrintDesign && can("WEDDING_EDIT") && (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 rounded-full bg-background px-3 text-xs font-medium"
                  >
                    <Link href={studioHref}>
                      <Pencil className="size-3 text-muted-foreground" aria-hidden="true" />
                      <span>
                        {tPrint(`types.${activePrintDesign.design.cardType}`)} ·{" "}
                        {formatCardSizeCm(activePrintDesign.design.size)}
                      </span>
                    </Link>
                  </Button>
                )}
              </div>
            </div>

            {progress.total > 0 && (
              <div className="flex h-[3px] w-full overflow-hidden bg-muted/60" aria-hidden="true">
                {progress.deliveredPct > 0 && (
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${progress.deliveredPct}%` }}
                  />
                )}
                {progress.exportedPendingPct > 0 && (
                  <div
                    className="h-full bg-amber-400 transition-all duration-300"
                    style={{ width: `${progress.exportedPendingPct}%` }}
                  />
                )}
              </div>
            )}
          </div>

          <div className="space-y-4 p-4 sm:p-5">
            {/* Multi-reception pills (only when not scoped) */}
            {!scope && activeReceptions.length > 1 && (
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label={t("printedCards.receptionSelectorLabel")}
              >
                {activeReceptions.map((reception) => {
                  const active = reception.id === selectedReception.id;
                  return (
                    <button
                      key={reception.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setManualReceptionId(reception.id);
                        setPinnedPreviewId(null);
                        setModalPreviewTargetId(null);
                        setFeedback(null);
                      }}
                      className={`rounded-full border px-3.5 py-1 text-xs font-medium transition sm:text-sm ${
                        active
                          ? "border-primary bg-primary/10 font-semibold text-primary"
                          : "border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      }`}
                    >
                      {reception.name}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Contextual warnings */}
            {activePrintDesign && missingScheduleDetails && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 sm:text-sm"
              >
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                  <p>{t("printedCards.missingScheduleNotice")}</p>
                  {selectedReceptionId && (
                    <Link
                      href={`/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(selectedReceptionId)}`}
                      className="font-semibold text-amber-900 underline underline-offset-4 hover:text-amber-950"
                    >
                      {t("printedCards.openReceptionSettings")}
                    </Link>
                  )}
                </div>
              </div>
            )}

            {!isCheckingPublication && !effectiveIsPublished && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 sm:text-sm"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 size-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <p>{t("printedCards.unpublishedNotice")}</p>
                </div>
                {onGoToDesign && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 rounded-full text-xs"
                    onClick={onGoToDesign}
                  >
                    <Sparkles className="size-3.5" aria-hidden="true" />
                    {t("printedCards.goToDesignTab")}
                  </Button>
                )}
              </div>
            )}

            {showNoDesignGate ? (
              <section
                data-testid="print-design-setup-gate"
                aria-labelledby="print-setup-gate-heading"
                className="mx-auto flex max-w-xl flex-col items-center rounded-2xl border border-dashed border-border bg-muted/15 px-6 py-10 text-center"
              >
                <div className="grid size-12 place-items-center rounded-2xl border border-border/80 bg-background text-primary shadow-2xs">
                  <Printer className="size-5" aria-hidden="true" />
                </div>

                <h3
                  id="print-setup-gate-heading"
                  className="mt-4 font-display text-lg font-semibold text-foreground sm:text-xl"
                >
                  {t("printedCards.setupGateTitle")}
                </h3>
                <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
                  {t("printedCards.setupGateDescription")}
                </p>

                <ol className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
                  {(
                    [
                      ["1", t("printedCards.setupGateStep1")],
                      ["2", t("printedCards.setupGateStep2")],
                      ["3", t("printedCards.setupGateStep3")],
                    ] as const
                  ).map(([num, label], index) => (
                    <li key={num} className="inline-flex items-center gap-1.5">
                      {index > 0 && (
                        <ArrowRight
                          className="size-3 text-muted-foreground/60"
                          aria-hidden="true"
                        />
                      )}
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background px-2.5 py-1 font-medium text-foreground">
                        <span className="grid size-4 place-items-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                          {num}
                        </span>
                        <span>{label}</span>
                      </span>
                    </li>
                  ))}
                </ol>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  {can("WEDDING_EDIT") ? (
                    <Button asChild className="gap-2 rounded-full px-5 shadow-xs">
                      <Link href={studioHref}>
                        <PenTool className="size-4" aria-hidden="true" />
                        <span>{tPrint("summary.create")}</span>
                      </Link>
                    </Button>
                  ) : (
                    onGoToDesign && (
                      <Button
                        type="button"
                        className="gap-2 rounded-full px-5 shadow-xs"
                        onClick={onGoToDesign}
                      >
                        <PenTool className="size-4" aria-hidden="true" />
                        <span>{tPrint("export.goDesign")}</span>
                      </Button>
                    )
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5 text-xs text-muted-foreground">
                  <span>{t("printedCards.setupGateHandoverHint")}</span>
                  <button
                    type="button"
                    onClick={() => switchToStep("handover")}
                    className="inline-flex items-center gap-1 font-semibold text-foreground underline-offset-4 transition hover:text-primary hover:underline"
                  >
                    <span>{t("printedCards.setupGateGoHandover")}</span>
                    <ArrowRight className="size-3" aria-hidden="true" />
                  </button>
                </div>
              </section>
            ) : (
              <>
                {/* Export readiness alerts (outdated / reprint / missing honorific / load error) */}
                {workflowStep === "export" && selectedReceptionId && can("INVITATION_SEND") && (
                  <PrintDesignReadinessBanner
                    weddingId={weddingId}
                    receptionId={selectedReceptionId}
                    selectedIds={selectedInvitationIds}
                    availableIds={permittedTargets.map((target) => target.receptionInvitationId)}
                    onSelect={(ids) => updateSelectedIds(() => ids)}
                    onGoToDesign={onGoToDesign}
                    hideWhenNoDesign
                  />
                )}

                {/* Handover 100% Celebration Banner */}
                {workflowStep === "handover" && progress.isAllDelivered && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-sm text-emerald-950">
                    <PartyPopper className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <p className="font-medium">
                      {t("printedCards.allDeliveredCelebration", { count: progress.total })}
                    </p>
                  </div>
                )}

                {/* Main Workspace Grid: 2 columns in Export (when finalized card exists), full-width in Handover */}
                <div
                  className={`grid min-w-0 items-start gap-5 ${
                    workflowStep === "export" && activePrintDesign
                      ? "xl:grid-cols-[minmax(0,1.3fr)_minmax(340px,0.9fr)]"
                      : ""
                  }`}
                >
                  {/* LEFT / MAIN COLUMN: Compact Filter Toolbar, Seamless Guest List & Action Dock */}
                  <div className="min-w-0 space-y-3">
                    {/* Unified Compact Filter Toolbar */}
                    <div className="space-y-2.5">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <div className="relative min-w-[200px] flex-1">
                          <Search
                            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <input
                            type="search"
                            aria-label={t("printedCards.searchLabel")}
                            placeholder={t("printedCards.searchPlaceholder")}
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3.5 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={t("printedCards.groupFilterLabel")}
                            value={groupFilter}
                            onChange={(event) => setGroupFilter(event.target.value)}
                            className="h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none transition focus:border-primary/50 sm:text-sm"
                          >
                            <option value="">{t("printedCards.allGroups")}</option>
                            {allowedGroups.map((groupId) => (
                              <option key={groupId} value={groupId}>
                                {t(`printedCards.groups.${groupId}`)}
                              </option>
                            ))}
                          </select>

                          {workflowStep === "handover" && (
                            <>
                              <button
                                type="button"
                                aria-pressed={groupByCategory}
                                onClick={() => setGroupByCategory((prev) => !prev)}
                                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition ${
                                  groupByCategory
                                    ? "border-primary bg-primary/10 text-primary"
                                    : "border-border bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                                }`}
                              >
                                <Layers className="size-3.5" aria-hidden="true" />
                                <span>{t("printedCards.groupByCategory")}</span>
                              </button>

                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={filteredTargets.length === 0}
                                onClick={handleDownloadHandoverCsv}
                                className="h-9 gap-1.5 rounded-xl text-xs"
                              >
                                <FileSpreadsheet className="size-3.5" aria-hidden="true" />
                                <span>{t("printedCards.exportChecklistCsv")}</span>
                              </Button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Slim Quick Filter Chips */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(workflowStep === "export"
                          ? ([
                              [
                                "NOT_EXPORTED",
                                t("printedCards.quickFilters.notExported"),
                                progress.notExported,
                              ],
                              [
                                "PREFER_PRINTED",
                                t("printedCards.quickFilters.preferPrinted"),
                                progress.preferPrinted,
                              ],
                              [
                                "NOT_SENT_ANY",
                                t("printedCards.quickFilters.notSentAny"),
                                progress.notSentAny,
                              ],
                              ["ALL", t("printedCards.quickFilters.all"), progress.total],
                            ] as const)
                          : ([
                              [
                                "EXPORTED_NOT_DELIVERED",
                                t("printedCards.quickFilters.exportedPending"),
                                progress.exportedNotDelivered,
                              ],
                              [
                                "NOT_DELIVERED",
                                t("printedCards.deliveryFilters.NOT_DELIVERED"),
                                progress.notDelivered,
                              ],
                              [
                                "HAND_DELIVERED",
                                t("printedCards.quickFilters.handDelivered"),
                                progress.handDelivered,
                              ],
                              ["ALL", t("printedCards.quickFilters.all"), progress.total],
                            ] as const)
                        ).map(([filterKey, label, count]) => (
                          <button
                            key={filterKey}
                            type="button"
                            onClick={() => setDeliveryFilter(filterKey)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                              deliveryFilter === filterKey
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border/80 bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                            }`}
                          >
                            <span>{label}</span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                                deliveryFilter === filterKey
                                  ? "bg-primary/15 text-primary"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {count}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {targetsQuery.isPending ? (
                      <p role="status" className="py-6 text-sm text-muted-foreground">
                        {t("printedCards.loadingTargets")}
                      </p>
                    ) : targetsQuery.isError ? (
                      <div
                        role="alert"
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm"
                      >
                        <span>{t("printedCards.targetsLoadFailed")}</span>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void targetsQuery.refetch()}
                        >
                          {t("retry")}
                        </Button>
                      </div>
                    ) : permittedTargets.length === 0 ? (
                      <p
                        role="status"
                        className="rounded-xl border bg-muted/20 p-6 text-center text-sm text-muted-foreground"
                      >
                        {t("printedCards.noInvitedGuests")}
                      </p>
                    ) : (
                      <>
                        {permittedTargets.length > MAX_PRINTED_CARD_BATCH && (
                          <p className="text-xs text-muted-foreground">
                            {t("printedCards.batchCapHint")}
                          </p>
                        )}

                        {filteredTargets.length === 0 ? (
                          <div
                            role="status"
                            className="space-y-2 rounded-xl border bg-muted/20 p-6 text-center text-sm text-muted-foreground"
                          >
                            <p>{t("printedCards.noFilteredMatches")}</p>
                            {(deliveryFilter !== "ALL" || groupFilter || search.trim()) && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="rounded-full text-xs"
                                onClick={() => {
                                  setDeliveryFilter("ALL");
                                  setGroupFilter("");
                                  setSearch("");
                                }}
                              >
                                {t("printedCards.resetFilters")}
                              </Button>
                            )}
                          </div>
                        ) : workflowStep === "handover" && groupByCategory ? (
                          <div className="space-y-3">
                            {/* Select-All Strip for grouped view */}
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/25 px-3.5 py-2 text-xs text-muted-foreground">
                              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground sm:text-sm">
                                <input
                                  type="checkbox"
                                  checked={allFilteredSelected}
                                  disabled={selectableFilteredIds.length === 0}
                                  ref={(input) => {
                                    if (input) input.indeterminate = someFilteredSelected;
                                  }}
                                  onChange={toggleSelectAllFiltered}
                                  className="size-4 rounded border-border accent-primary"
                                />
                                <span>
                                  {t("printedCards.selectAllFiltered", {
                                    count: selectableFilteredIds.length,
                                  })}
                                </span>
                              </label>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="tabular-nums">
                                  {t("printedCards.selectedSummary", {
                                    selected: selectedInvitationIds.length,
                                    total: permittedTargets.length,
                                  })}
                                </span>
                                {selectedInvitationIds.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={clearSelection}
                                    className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                                  >
                                    <X className="size-3" aria-hidden="true" />
                                    {t("printedCards.clearSelection")}
                                  </button>
                                )}
                              </div>
                            </div>

                            {groupedFilteredTargets.map((bucket) => (
                              <div
                                key={bucket.group}
                                className="overflow-hidden rounded-2xl border border-border/80 bg-background"
                              >
                                <div className="flex items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2 text-xs">
                                  <span className="font-semibold text-foreground">
                                    {t(`printedCards.groups.${bucket.group}`)}
                                  </span>
                                  <span className="rounded-full bg-background px-2.5 py-0.5 font-medium text-emerald-700 ring-1 ring-border tabular-nums">
                                    {t("printedCards.groupHandedSummary", {
                                      handed: bucket.handedCount,
                                      total: bucket.totalCount,
                                    })}
                                  </span>
                                </div>
                                <ul className="divide-y" role="list">
                                  {bucket.targets.map(renderGuestRow)}
                                </ul>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="overflow-hidden rounded-2xl border border-border/80 bg-background">
                            {/* Integrated Select-All Header */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/25 px-3.5 py-2 text-xs text-muted-foreground">
                              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground sm:text-sm">
                                <input
                                  type="checkbox"
                                  checked={allFilteredSelected}
                                  disabled={selectableFilteredIds.length === 0}
                                  ref={(input) => {
                                    if (input) input.indeterminate = someFilteredSelected;
                                  }}
                                  onChange={toggleSelectAllFiltered}
                                  className="size-4 rounded border-border accent-primary"
                                />
                                <span>
                                  {t("printedCards.selectAllFiltered", {
                                    count: selectableFilteredIds.length,
                                  })}
                                </span>
                              </label>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="tabular-nums">
                                  {t("printedCards.selectedSummary", {
                                    selected: selectedInvitationIds.length,
                                    total: permittedTargets.length,
                                  })}
                                </span>
                                {selectedInvitationIds.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={clearSelection}
                                    className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                                  >
                                    <X className="size-3" aria-hidden="true" />
                                    {t("printedCards.clearSelection")}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="max-h-[520px] overflow-y-auto">
                              <ul className="divide-y" role="list">
                                {filteredTargets.map(renderGuestRow)}
                              </ul>
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {feedback && (
                      <p
                        role={feedback.tone === "error" ? "alert" : "status"}
                        className={`rounded-xl px-4 py-3 text-sm ${
                          feedback.tone === "error"
                            ? "border border-destructive/30 bg-destructive/10 text-destructive"
                            : "border border-emerald-200 bg-emerald-50 text-emerald-900"
                        }`}
                      >
                        {feedback.text}
                      </p>
                    )}

                    {/* EXPORT STICKY ACTION DOCK */}
                    {workflowStep === "export" && selectedReceptionId && can("INVITATION_SEND") && (
                      <PrintDesignExport
                        key={selectedReceptionId}
                        weddingId={weddingId}
                        receptionId={selectedReceptionId}
                        selectedIds={selectedInvitationIds}
                        availableIds={permittedTargets.map(
                          (target) => target.receptionInvitationId,
                        )}
                        onClearSelection={clearSelection}
                        onGoToHandover={() => switchToStep("handover")}
                      />
                    )}

                    {/* HANDOVER CONTEXTUAL BULK DOCK: Appears cleanly only when guests are checked */}
                    {workflowStep === "handover" && selectedInvitationIds.length > 0 && (
                      <div className="sticky bottom-3 z-10 rounded-2xl border border-emerald-200/90 bg-card/95 p-3.5 shadow-lg backdrop-blur-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
                            {t("printedCards.selectedCountPill", {
                              count: selectedInvitationIds.length,
                            })}
                          </span>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              className="h-9 rounded-full bg-emerald-600 text-white hover:bg-emerald-700"
                              disabled={handDeliveryMutation.isPending}
                              onClick={() => {
                                setFeedback(null);
                                handDeliveryMutation.mutate({
                                  receptionId: selectedReception.id,
                                  guestIds: selectedInvitationIds,
                                  delivered: true,
                                });
                              }}
                            >
                              {handDeliveryMutation.isPending &&
                              handDeliveryMutation.variables?.delivered ? (
                                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <Check className="size-4" aria-hidden="true" />
                              )}
                              {handDeliveryMutation.isPending &&
                              handDeliveryMutation.variables?.delivered
                                ? t("printedCards.updatingHandDelivery")
                                : t("printedCards.markHandDeliveredButton")}
                            </Button>

                            {hasSelectedHandDelivered && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-9 rounded-full"
                                disabled={handDeliveryMutation.isPending}
                                onClick={() => {
                                  setFeedback(null);
                                  handDeliveryMutation.mutate({
                                    receptionId: selectedReception.id,
                                    guestIds: selectedInvitationIds,
                                    delivered: false,
                                  });
                                }}
                              >
                                {handDeliveryMutation.isPending &&
                                !handDeliveryMutation.variables?.delivered ? (
                                  <LoaderCircle
                                    className="size-4 animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Undo2 className="size-4" aria-hidden="true" />
                                )}
                                {handDeliveryMutation.isPending &&
                                !handDeliveryMutation.variables?.delivered
                                  ? t("printedCards.updatingHandDelivery")
                                  : t("printedCards.unmarkHandDeliveredButton")}
                              </Button>
                            )}

                            <select
                              aria-label={t("assignPreferenceLabel")}
                              value=""
                              disabled={preferenceMutation.isPending}
                              onChange={(event) => {
                                const pref = event.target.value as
                                  InvitationDeliveryPreference | "";
                                if (!pref) return;
                                setFeedback(null);
                                preferenceMutation.mutate({
                                  receptionId: selectedReception.id,
                                  guestIds: selectedInvitationIds,
                                  preference: pref,
                                });
                              }}
                              className="h-9 rounded-full border border-border bg-background px-3 text-xs text-foreground disabled:opacity-50"
                            >
                              <option value="">{t("assignPreferenceLabel")}…</option>
                              {invitationDeliveryPreferences.map((pref) => (
                                <option key={pref} value={pref}>
                                  {t(`preferences.${pref}`)}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* RIGHT COLUMN (Export only): Tactile live card preview with flip & guest stepper */}
                  {workflowStep === "export" && activePrintDesign && (
                    <aside className="xl:sticky xl:top-4">
                      <PrintDesignPreview
                        key={activePrintDesign.design.id}
                        active={activePrintDesign}
                        guest={
                          previewCandidate && {
                            id: previewCandidate.receptionInvitationId,
                            honorific: previewCandidate.honorific,
                            recipientName: previewCandidate.recipientName,
                          }
                        }
                        guestPosition={previewPosition}
                        totalGuests={previewPool.length}
                        onNavigateGuest={handleNavigatePreview}
                      />
                    </aside>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Quick Preview Modal when inspecting a guest from Step 2 checklist */}
      {activePrintDesign && modalPreviewTarget && (
        <Modal
          open={Boolean(modalPreviewTarget)}
          onClose={() => setModalPreviewTargetId(null)}
          size="default"
          title={tPrint("preview.title")}
        >
          <PrintDesignPreview
            active={activePrintDesign}
            guest={{
              id: modalPreviewTarget.receptionInvitationId,
              honorific: modalPreviewTarget.honorific,
              recipientName: modalPreviewTarget.recipientName,
            }}
            compact
          />
        </Modal>
      )}
    </section>
  );
}
