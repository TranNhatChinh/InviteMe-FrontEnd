"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Download,
  Eye,
  LoaderCircle,
  MapPin,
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
import {
  invitationDeliveryPreferences,
  listReceptionInvitationTargets,
  printedCardDeliveryFilters,
  setInvitationDeliveryPreference,
  type InvitationDeliveryPreference,
  type PrintedCardDeliveryFilter,
  type PrintedCardTarget,
} from "../api/printed-cards.api";
import { PrintDesignExport } from "./print-design-export";
import { PrintDesignPreview, useActivePrintDesign } from "./print-design-preview";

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

function formatScheduleSummary(
  startsAt: string | null,
  timezone: string,
  language: Language,
  fallback: string,
): string {
  const trimmed = startsAt?.trim() ?? "";
  if (!trimmed) return fallback;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return fallback;
  const locale = language === "vi" ? "vi-VN" : "en-US";
  const options: Intl.DateTimeFormatOptions = {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  };
  try {
    return new Intl.DateTimeFormat(locale, {
      ...options,
      timeZone: timezone.trim() || "Asia/Ho_Chi_Minh",
    }).format(parsed);
  } catch {
    return new Intl.DateTimeFormat(locale, {
      ...options,
      timeZone: "UTC",
    }).format(parsed);
  }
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
  const [workflowStep, setWorkflowStep] = useState<PrintedQrCardsWorkflowStep>(initialStep);
  const [deliveryFilter, setDeliveryFilter] =
    useState<PrintedCardDeliveryFilter>(initialDeliveryFilter);
  const [pinnedPreviewId, setPinnedPreviewId] = useState<string | null>(null);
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

  const pinnedPreviewTarget = pinnedPreviewId
    ? (targetByInvitationId.get(pinnedPreviewId) ?? null)
    : null;
  const previewCandidate = pinnedPreviewTarget ?? selectedTargets[0] ?? filteredTargets[0] ?? null;

  const targetCounts = useMemo(() => {
    let notExported = 0;
    let exported = 0;
    let exportedNotDelivered = 0;
    let handDelivered = 0;
    let notDelivered = 0;
    let notSentAny = 0;
    let preferPrinted = 0;

    for (const target of permittedTargets) {
      const isOnlineSent = target.invitationSent || Boolean(target.linkSharedAt);
      const isExported = Boolean(target.printedExportedAt);
      const pref = target.deliveryPreference ?? "UNASSIGNED";
      if (isExported) {
        exported += 1;
        if (!target.handDelivered) exportedNotDelivered += 1;
      } else {
        notExported += 1;
      }
      if (target.handDelivered) {
        handDelivered += 1;
      } else {
        notDelivered += 1;
      }
      if (!isOnlineSent && !target.handDelivered) notSentAny += 1;
      if (pref === "PRINTED" || pref === "BOTH") preferPrinted += 1;
    }

    return {
      total: permittedTargets.length,
      notExported,
      exported,
      exportedNotDelivered,
      handDelivered,
      notDelivered,
      notSentAny,
      preferPrinted,
    };
  }, [permittedTargets]);

  const activePrintDesign = useActivePrintDesign(
    weddingId,
    selectedReceptionId,
    Boolean(selectedReceptionId) && can("INVITATION_SEND"),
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

  const totalForProgress = Math.max(1, targetCounts.total);
  const deliveredPct = Math.min(
    100,
    Math.round((targetCounts.handDelivered / totalForProgress) * 100),
  );
  const exportedPendingPct = Math.min(
    100 - deliveredPct,
    Math.round((targetCounts.exportedNotDelivered / totalForProgress) * 100),
  );

  return (
    <section
      className="space-y-5 rounded-2xl border bg-card p-4 shadow-xs sm:p-6"
      aria-labelledby="printed-qr-cards-heading"
    >
      <header className="flex flex-col gap-3 border-b pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Printer className="size-5" aria-hidden="true" />
          </div>
          <div className="space-y-0.5">
            <h2
              id="printed-qr-cards-heading"
              className="font-display text-xl font-semibold sm:text-2xl"
            >
              {t("printedCards.title")}
            </h2>
            <p className="max-w-2xl text-xs text-muted-foreground sm:text-sm">
              {t("printedCards.description")}
            </p>
          </div>
        </div>

        {selectedReception && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border bg-muted/30 px-3.5 py-2 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{selectedReception.name}</span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
              {formatScheduleSummary(
                selectedReception.startsAt,
                selectedReception.timezone,
                language,
                t("receptionWorkspace.dateNotSet"),
              )}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
              {selectedReception.venueName?.trim() || t("receptionWorkspace.venueNotSet")}
            </span>
          </div>
        )}
      </header>

      {!canViewGuests ? (
        <p
          role="status"
          className="rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground"
        >
          {t("guestViewRequired")}
        </p>
      ) : loadingReceptions ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("printedCards.loadingReceptions")}
        </p>
      ) : receptionsError ? (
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
      ) : !selectedReception ? (
        <div role="status" className="rounded-xl border bg-muted/30 p-5">
          <p className="text-sm font-semibold">{t("printedCards.noReceptionsTitle")}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("printedCards.noReceptionsDescription")}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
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
                      setFeedback(null);
                    }}
                    className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${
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

          {activePrintDesign && missingScheduleDetails && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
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
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <p>{t("printedCards.unpublishedNotice")}</p>
              </div>
              {onGoToDesign && (
                <Button type="button" size="sm" variant="outline" onClick={onGoToDesign}>
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  {t("printedCards.goToDesignTab")}
                </Button>
              )}
            </div>
          )}

          {targetCounts.total > 0 && (
            <div className="rounded-xl border bg-muted/20 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  {t("printedCards.progressTitle")}
                </span>
                <span className="text-muted-foreground">
                  {t("printedCards.progressStats", {
                    delivered: targetCounts.handDelivered,
                    exported: targetCounts.exported,
                    pending: targetCounts.notExported,
                  })}
                </span>
              </div>
              <div
                className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
                aria-hidden="true"
              >
                {deliveredPct > 0 && (
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${deliveredPct}%` }}
                  />
                )}
                {exportedPendingPct > 0 && (
                  <div
                    className="h-full bg-amber-400 transition-all duration-300"
                    style={{ width: `${exportedPendingPct}%` }}
                  />
                )}
              </div>
            </div>
          )}

          <div
            role="tablist"
            aria-label={t("printedCards.title")}
            className="grid gap-3 sm:grid-cols-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workflowStep === "export"}
              onClick={() => {
                setWorkflowStep("export");
                if (deliveryFilter === "EXPORTED_NOT_DELIVERED") {
                  setDeliveryFilter("NOT_EXPORTED");
                }
              }}
              className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                workflowStep === "export"
                  ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                  : "border-border bg-background hover:bg-muted/40"
              }`}
            >
              <div
                className={`grid size-9 shrink-0 place-items-center rounded-xl ${
                  workflowStep === "export"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                <Download className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {t("printedCards.stepExport")}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t("printedCards.stepExportSub", { count: targetCounts.notExported })}
                </p>
              </div>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={workflowStep === "handover"}
              onClick={() => {
                setWorkflowStep("handover");
                if (deliveryFilter === "NOT_EXPORTED") {
                  setDeliveryFilter("EXPORTED_NOT_DELIVERED");
                }
              }}
              className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                workflowStep === "handover"
                  ? "border-emerald-500 bg-emerald-50/50 ring-1 ring-emerald-500/20"
                  : "border-border bg-background hover:bg-muted/40"
              }`}
            >
              <div
                className={`grid size-9 shrink-0 place-items-center rounded-xl ${
                  workflowStep === "handover"
                    ? "bg-emerald-600 text-white"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {t("printedCards.stepHandover")}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t("printedCards.stepHandoverSub", {
                    count: targetCounts.exportedNotDelivered,
                  })}
                </p>
              </div>
            </button>
          </div>

          {workflowStep === "export" && selectedReceptionId && can("INVITATION_SEND") && (
            <PrintDesignExport
              key={selectedReceptionId}
              weddingId={weddingId}
              receptionId={selectedReceptionId}
              selectedIds={selectedInvitationIds}
              availableIds={permittedTargets.map((target) => target.receptionInvitationId)}
              onSelect={(ids) => updateSelectedIds(() => ids)}
              onGoToDesign={onGoToDesign}
            />
          )}

          <div
            className={`grid min-w-0 items-start gap-5 ${
              activePrintDesign ? "xl:grid-cols-[minmax(0,1.25fr)_minmax(360px,0.95fr)]" : ""
            }`}
          >
            {/* LEFT COLUMN: Guest Selection, Quick Filters & Sticky Action Dock */}
            <div className="min-w-0 space-y-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(workflowStep === "export"
                  ? ([
                      ["ALL", t("printedCards.quickFilters.all"), targetCounts.total],
                      [
                        "NOT_EXPORTED",
                        t("printedCards.quickFilters.notExported"),
                        targetCounts.notExported,
                      ],
                      [
                        "PREFER_PRINTED",
                        t("printedCards.quickFilters.preferPrinted"),
                        targetCounts.preferPrinted,
                      ],
                      [
                        "NOT_SENT_ANY",
                        t("printedCards.quickFilters.notSentAny"),
                        targetCounts.notSentAny,
                      ],
                    ] as const)
                  : ([
                      [
                        "EXPORTED_NOT_DELIVERED",
                        t("printedCards.quickFilters.exportedPending"),
                        targetCounts.exportedNotDelivered,
                      ],
                      [
                        "NOT_DELIVERED",
                        t("printedCards.deliveryFilters.NOT_DELIVERED"),
                        targetCounts.notDelivered,
                      ],
                      [
                        "HAND_DELIVERED",
                        t("printedCards.quickFilters.handDelivered"),
                        targetCounts.handDelivered,
                      ],
                      ["ALL", t("printedCards.quickFilters.all"), targetCounts.total],
                    ] as const)
                ).map(([filterKey, label, count]) => (
                  <button
                    key={filterKey}
                    type="button"
                    onClick={() => setDeliveryFilter(filterKey)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                      deliveryFilter === filterKey
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:bg-muted/50"
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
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

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative min-w-[200px] flex-1">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label={t("printedCards.searchLabel")}
                    placeholder={t("printedCards.searchPlaceholder")}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    className="h-10 w-full rounded-xl border border-border bg-background pl-10 pr-4 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={t("printedCards.groupFilterLabel")}
                    value={groupFilter}
                    onChange={(event) => setGroupFilter(event.target.value)}
                    className="h-10 rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none transition focus:border-primary/50 sm:text-sm"
                  >
                    <option value="">{t("printedCards.allGroups")}</option>
                    {allowedGroups.map((groupId) => (
                      <option key={groupId} value={groupId}>
                        {t(`printedCards.groups.${groupId}`)}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={t("printedCards.deliveryFilterLabel")}
                    value={deliveryFilter}
                    onChange={(event) =>
                      setDeliveryFilter(event.target.value as PrintedCardDeliveryFilter)
                    }
                    className="h-10 rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none transition focus:border-primary/50 sm:text-sm"
                  >
                    {printedCardDeliveryFilters.map((filterKey) => (
                      <option key={filterKey} value={filterKey}>
                        {t(`printedCards.deliveryFilters.${filterKey}`)}
                      </option>
                    ))}
                  </select>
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
                  className="rounded-xl border bg-muted/20 p-5 text-sm text-muted-foreground"
                >
                  {t("printedCards.noInvitedGuests")}
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/25 px-3.5 py-2.5 text-xs text-muted-foreground">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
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
                      <span>
                        {t("printedCards.selectedSummary", {
                          selected: selectedInvitationIds.length,
                          total: permittedTargets.length,
                        })}
                      </span>
                      {selectedInvitationIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectionState({ receptionId: selectedReceptionId, ids: [] })
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                        >
                          <X className="size-3" aria-hidden="true" />
                          {t("printedCards.clearSelection")}
                        </button>
                      )}
                    </div>
                  </div>

                  {permittedTargets.length > MAX_PRINTED_CARD_BATCH && (
                    <p className="text-xs text-muted-foreground">
                      {t("printedCards.batchCapHint")}
                    </p>
                  )}

                  {filteredTargets.length === 0 ? (
                    <p
                      role="status"
                      className="rounded-xl border bg-muted/20 p-6 text-center text-sm text-muted-foreground"
                    >
                      {t("printedCards.noFilteredMatches")}
                    </p>
                  ) : (
                    <div className="max-h-[460px] overflow-y-auto rounded-2xl border bg-background">
                      <ul className="divide-y" role="list">
                        {filteredTargets.map((target) => {
                          const checked = selectedSet.has(target.receptionInvitationId);
                          const isPreviewing =
                            previewCandidate?.receptionInvitationId ===
                            target.receptionInvitationId;
                          const atCap =
                            !checked && selectedInvitationIds.length >= MAX_PRINTED_CARD_BATCH;
                          const displayName = target.honorific?.trim()
                            ? `${target.honorific.trim()} ${target.recipientName}`
                            : target.recipientName;
                          const exportedDate = formatShortDate(target.printedExportedAt, language);
                          const handedDate = formatShortDate(target.handDeliveredAt, language);

                          return (
                            <li
                              key={target.receptionInvitationId}
                              className={`flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-3 text-sm transition hover:bg-muted/35 ${
                                checked ? "bg-primary/[0.06]" : isPreviewing ? "bg-stone-50/80" : ""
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
                                  onChange={() =>
                                    toggleTargetSelection(target.receptionInvitationId)
                                  }
                                  className="size-4 shrink-0 rounded border-border accent-primary"
                                />
                                <div
                                  aria-hidden="true"
                                  className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                                    target.handDelivered
                                      ? "bg-emerald-100 text-emerald-800"
                                      : target.printedExportedAt
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-muted text-muted-foreground"
                                  }`}
                                >
                                  {guestInitials(target.recipientName)}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="truncate font-medium text-foreground">
                                      {displayName}
                                    </p>
                                    {pinnedPreviewId === target.receptionInvitationId && (
                                      <span className="rounded-full bg-primary/10 px-1.5 py-0.2 text-[10px] font-medium text-primary">
                                        {t("printedCards.previewingBadge")}
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-xs text-muted-foreground">
                                    {t(`printedCards.groups.${target.group}`)} ·{" "}
                                    {t("printedCards.expectedPlaces", {
                                      count: target.expectedPeople,
                                    })}
                                    {target.phone ? ` · ${target.phone}` : ""}
                                  </p>
                                </div>
                              </label>

                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                {target.deliveryPreference &&
                                  target.deliveryPreference !== "UNASSIGNED" && (
                                    <span className="inline-flex items-center rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-foreground">
                                      {t(`preferences.${target.deliveryPreference}`)}
                                    </span>
                                  )}
                                {target.printedExportedAt && (
                                  <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                    {exportedDate
                                      ? t("printedCards.exportedOn", { date: exportedDate })
                                      : t("printedCards.exportedBadge")}
                                  </span>
                                )}
                                {target.invitationSent && (
                                  <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                                    {t("printedCards.sentOnlineBadge")}
                                  </span>
                                )}
                                {target.linkSharedAt && (
                                  <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-800">
                                    {t("printedCards.linkSharedBadge")}
                                  </span>
                                )}
                                {target.handDelivered && (
                                  <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                                    {handedDate
                                      ? `${t("printedCards.handDeliveredBadge")} · ${handedDate}`
                                      : t("printedCards.handDeliveredBadge")}
                                  </span>
                                )}

                                {workflowStep === "handover" && (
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
                                    className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition disabled:opacity-50 ${
                                      target.handDelivered
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                        : "border-border bg-background text-foreground hover:border-emerald-400 hover:bg-emerald-50/50"
                                    }`}
                                  >
                                    <Check className="size-3" aria-hidden="true" />
                                    {target.handDelivered
                                      ? t("printedCards.quickHandoverDone")
                                      : t("printedCards.quickHandoverMark")}
                                  </button>
                                )}

                                {activePrintDesign && (
                                  <button
                                    type="button"
                                    title={t("printedCards.previewThisGuest")}
                                    aria-label={`${t("printedCards.previewThisGuest")} — ${displayName}`}
                                    onClick={() => setPinnedPreviewId(target.receptionInvitationId)}
                                    className={`grid size-7 place-items-center rounded-lg border transition ${
                                      pinnedPreviewId === target.receptionInvitationId
                                        ? "border-primary bg-primary/10 text-primary"
                                        : "border-transparent text-muted-foreground hover:border-border hover:bg-muted/60 hover:text-foreground"
                                    }`}
                                  >
                                    <Eye className="size-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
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

              {/* Sticky Action Dock */}
              <div className="sticky bottom-3 z-10 rounded-2xl border bg-card/95 p-3.5 shadow-md backdrop-blur-xs">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                    {t("printedCards.selectedCountPill", {
                      count: selectedInvitationIds.length,
                    })}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant={workflowStep === "handover" ? "default" : "outline"}
                      size="sm"
                      className="h-9"
                      disabled={
                        selectedInvitationIds.length === 0 || handDeliveryMutation.isPending
                      }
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
                      {handDeliveryMutation.isPending && handDeliveryMutation.variables?.delivered
                        ? t("printedCards.updatingHandDelivery")
                        : t("printedCards.markHandDeliveredButton")}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9"
                      disabled={!hasSelectedHandDelivered || handDeliveryMutation.isPending}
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
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Undo2 className="size-4" aria-hidden="true" />
                      )}
                      {handDeliveryMutation.isPending && !handDeliveryMutation.variables?.delivered
                        ? t("printedCards.updatingHandDelivery")
                        : t("printedCards.unmarkHandDeliveredButton")}
                    </Button>

                    <select
                      aria-label={t("assignPreferenceLabel")}
                      value=""
                      disabled={selectedInvitationIds.length === 0 || preferenceMutation.isPending}
                      onChange={(event) => {
                        const pref = event.target.value as InvitationDeliveryPreference | "";
                        if (!pref) return;
                        setFeedback(null);
                        preferenceMutation.mutate({
                          receptionId: selectedReception.id,
                          guestIds: selectedInvitationIds,
                          preference: pref,
                        });
                      }}
                      className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground disabled:opacity-50"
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
            </div>

            {/* RIGHT COLUMN: the paper card of the chosen guest */}
            {activePrintDesign && (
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
                />
              </aside>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
