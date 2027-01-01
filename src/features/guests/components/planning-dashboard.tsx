"use client";
import {
  MAX_WEDDING_GUESTS,
  systemGuestLimitMessage,
  planErrorMessage,
  planLimitMessage,
} from "@/shared/lib/plan-error";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, type ApiLocalDuplicateConflict } from "@/core/api/api-error";
import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { ChevronDown, Download, Search, SlidersHorizontal, X } from "lucide-react";
// eslint-disable-next-line architecture/boundaries -- The guest dashboard uses the shared plan quota query.
import { useWeddingPlan } from "@/features/plans";
import { PlanningImportTasks } from "./planning-import-tasks";
import { CoupleImport } from "./couple-import";
import {
  setWeddingGuestReceptions,
  setPartyRsvpLock,
  toggleMemberReception,
  archivePlanningGuest,
  createPlanningGuest,
  exportPlanningGuestsCsv,
  restorePlanningGuest,
  revokePlanningGuestToken,
  checkImportGuests,
  importGuests,
  listPlanningGuests,
  listWeddingGuests,
  getParty,
  removePartyMember,
  type WeddingGuestRow,
  getPlanningCapacity,
  getManualGuestCapacity,
  getPlanningGuest,
  listPlanningGroups,
  updatePlanningGuest,
  sideLabels,
  type PlanningGuestUpdate,
  type PlanningImportCommit,
} from "../api/planning.api";
import { ReceptionPreference } from "@/shared/components/reception-preference";
import { ReceptionRsvpControl } from "@/shared/components/reception-rsvp-control";
import { PartyManagementDrawer } from "./party-management-drawer";
import { WeddingGuestTable, rsvpGuestsOnPage } from "./wedding-guest-table";
import { GuestSummaryCards } from "./guest-summary-cards";
import { useWorkspaceContext } from "@/shared/layout/workspace-context";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { Copy, ExternalLink, Pencil } from "lucide-react";
import { PlanningGuestCreateForm, type ManualGuestDraft } from "./planning-guest-create-form";
import { ExistingGroupMemberForm } from "./existing-group-member-form";
import manualGuestStyle from "./planning-guest-drawer.module.css";
import { GuestDetailDrawer } from "./guest-detail-drawer";
import { listReceptions, receptionKeys } from "@/shared/api/receptions";
import { setInvitationHandDelivery } from "@/shared/api/invitation-hand-delivery";
import { useTranslation } from "react-i18next";
import { formatNumber } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";

const sideBadgeStyles: Record<string, string> = {
  BRIDE: "bg-[#fae3e8] text-[#852848]",
  GROOM: "bg-[#e4edf8] text-[#194975]",
};
const groupBadgeStyles: Record<string, string> = {
  RELATIVES: "bg-[#ffeed8] text-[#774000]",
  FRIENDS: "bg-[#e0f0e6] text-[#20563a]",
};
const badgeStyle = "inline-flex rounded-full px-3 py-1 text-sm font-medium";
const neutralBadgeStyle = "bg-muted text-foreground";

export function PlanningDashboard({
  weddingId,
  initialReceptionId,
}: {
  weddingId: string;
  initialReceptionId?: string;
}) {
  const receptionScope = useReceptionScope();
  return (
    <PlanningDashboardContent
      key={`${weddingId}:${receptionScope?.receptionId ?? "all"}`}
      weddingId={weddingId}
      initialReceptionId={initialReceptionId}
    />
  );
}

function PlanningDashboardContent({
  weddingId,
  initialReceptionId,
}: {
  weddingId: string;
  initialReceptionId?: string;
}) {
  const { t } = useTranslation("guestPlanning");

  const { language } = useLocale();
  const { api } = useRuntime();
  const { wedding } = useWorkspaceContext();
  const receptionScope = useReceptionScope();
  const receptionId = receptionScope?.receptionId;
  const { access, can, isOwner, isWeddingWide } = usePermission();
  const canEditParty =
    (!receptionId || env.multiReception) &&
    (isOwner ||
      (access?.receptionIds == null && isWeddingWide("GUEST_EDIT") && isWeddingWide("GUEST_VIEW")));
  const canManageLocalParty = receptionId ? can("GUEST_EDIT") : canEditParty;
  const canEditReception = receptionId ? can("GUEST_EDIT") : isWeddingWide("GUEST_EDIT");
  async function refreshGuestRows() {
    await Promise.all(
      ["guest-planning", "guest-planning-detail", "guest-planning-party", "wedding-plan"].map(
        (key) => cache.invalidateQueries({ queryKey: [key, weddingId] }),
      ),
    );
  }
  const canImportReception = receptionId ? can("GUEST_EDIT") : canEditParty;
  const cache = useQueryClient();
  const [importing, setImporting] = useState(false);
  const [showReceptionRequired, setShowReceptionRequired] = useState(false);
  const [creatingGuest, setCreatingGuest] = useState(false);
  const [createMode, setCreateMode] = useState<"new" | "existing">("new");
  const [createResetCounter, setCreateResetCounter] = useState(0);
  const [lastCreatedDefaults, setLastCreatedDefaults] = useState<{
    side?: ManualGuestDraft["profile"]["side"];
    groupId?: string | null;
  }>({});
  const [createError, setCreateError] = useState("");
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string[]> | undefined>(
    undefined,
  );
  const [createDuplicateConflict, setCreateDuplicateConflict] =
    useState<ApiLocalDuplicateConflict | null>(null);
  const [pendingDuplicateAction, setPendingDuplicateAction] = useState<{
    conflict: ApiLocalDuplicateConflict;
    label: string;
    onConfirm: () => void;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  function setSearch(value: string) {
    setSearchInput(value);
    if (!value.trim()) setDebouncedSearch("");
  }
  useEffect(() => {
    if (!search.trim()) return;
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  const [side, setSide] = useState("");
  const [groupId, setGroupId] = useState("");
  const [selectedReceptionFilter, setReceptionFilter] = useState(initialReceptionId ?? "");
  const receptionFilter = receptionId ?? selectedReceptionFilter;
  const [statusFilter, setStatusFilter] = useState("");
  const [deliveryFilter, setDeliveryFilter] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    | {
        mode: "ARCHIVE_PARTY";
        guestId: string;
        expectedVersion: number;
        targetReceptionId: string;
        label: string;
        memberCount: number;
      }
    | {
        mode: "REMOVE_MEMBER";
        partyId: string;
        memberId: string;
        expectedVersion: number;
        targetReceptionId: string;
        label: string;
        remainingCount: number;
      }
    | null
  >(null);
  const [justArchived, setJustArchived] = useState(false);
  const activeFilterCount = [side, groupId, statusFilter, deliveryFilter].filter(Boolean).length;
  const [editingMemberId, setEditingMemberId] = useState<string>();
  const [managing, setManaging] = useState<WeddingGuestRow | null>(null);
  const [managingReceptionId, setManagingReceptionId] = useState<string | undefined>();
  const [selected, setSelected] = useState<string | null>(null);
  const [editingGuest, setEditingGuest] = useState(false);
  const [notice, setNotice] = useState("");
  async function copyInvitation(path: string) {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
      setNotice(t("copied"));
    } catch {
      setNotice(t("copyFailed"));
    }
  }
  const attempt = useRef<{ serialized: string; key: string } | null>(null);
  const createAttempt = useRef<{ serialized: string; key: string } | null>(null);
  const receptionsQuery = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    refetchInterval: 10000,
  });
  const weddingPlan = useWeddingPlan(weddingId, !archivedOnly);
  const guestLimit = weddingPlan.data?.limits.guestPlaces;
  const usedGuests = weddingPlan.data?.usage.guestPlaces ?? 0;
  const atSystemLimit = usedGuests >= MAX_WEDDING_GUESTS;
  const newGuestBlock = atSystemLimit
    ? systemGuestLimitMessage(language)
    : guestLimit != null && usedGuests >= guestLimit
      ? planLimitMessage(
          { feature: "guestPlaces", used: usedGuests, limit: guestLimit, requested: 1 },
          language,
        )
      : null;
  const viewableReceptions = (receptionsQuery.data ?? []).filter(
    (r) => r.status !== "DELETING" && (!receptionId || r.id === receptionId),
  );
  const activeReceptions = viewableReceptions.filter((r) => r.status === "ACTIVE");
  const singleActiveReception = activeReceptions.length === 1 ? activeReceptions[0] : undefined;
  const selectedReception = receptionFilter
    ? viewableReceptions.find((r) => r.id === receptionFilter)
    : undefined;
  const archiveReceptionId =
    receptionId ??
    activeReceptions.find((r) => r.id === receptionFilter)?.id ??
    (activeReceptions.length === 1 ? activeReceptions[0]?.id : undefined);
  const needsArchiveReception = activeReceptions.length > 1 && !archiveReceptionId;
  const list = useQuery({
    queryKey: [
      "guest-planning",
      weddingId,
      page,
      debouncedSearch,
      archivedOnly,
      side,
      groupId,
      archiveReceptionId,
    ],
    queryFn: ({ signal }) =>
      listPlanningGuests(api, weddingId, page, debouncedSearch, signal, archivedOnly, {
        side,
        groupId,
        receptionId: archiveReceptionId,
      }),
    placeholderData: keepPreviousData,
    enabled:
      can("GUEST_VIEW") &&
      !importing &&
      archivedOnly &&
      !needsArchiveReception &&
      !receptionsQuery.isPending,
  });
  const weddingGuestsKey = [
    "guest-planning",
    weddingId,
    "wedding-guests",
    receptionId ?? "all",
  ] as const;
  const weddingList = useQuery({
    queryKey: [
      ...weddingGuestsKey,
      page,
      debouncedSearch,
      side,
      groupId,
      receptionFilter,
      statusFilter,
      deliveryFilter,
    ],
    queryFn: ({ signal }) =>
      listWeddingGuests(api, weddingId, page, debouncedSearch, signal, {
        side,
        groupId,
        receptionId: receptionFilter || undefined,
        scopedReceptionId: receptionId,
        status: statusFilter || undefined,
        delivery: deliveryFilter || undefined,
      }),
    placeholderData: keepPreviousData,
    enabled: can("GUEST_VIEW") && !archivedOnly,
  });
  const partyDetail = useQuery({
    queryKey: ["guest-planning-party", weddingId, receptionId ?? "all", managing?.id],
    queryFn: ({ signal }) => getParty(api, weddingId, managing?.id ?? "", signal, receptionId),
    enabled: Boolean(managing),
    refetchInterval: 10000,
  });
  const detail = useQuery({
    queryKey: ["guest-planning-detail", weddingId, selected, archivedOnly, archiveReceptionId],
    queryFn: ({ signal }) =>
      getPlanningGuest(api, weddingId, selected ?? "", signal, archivedOnly, archiveReceptionId),
    enabled: !!selected && can("GUEST_VIEW"),
  });
  const groups = useQuery({
    queryKey: ["guest-planning-groups", weddingId, receptionId ?? "all"],
    queryFn: ({ signal }) => listPlanningGroups(api, weddingId, signal, receptionId),
    enabled: can("GUEST_VIEW"),
  });
  const receptionCapacity = useQuery({
    queryKey: ["guest-planning", weddingId, "capacity", receptionFilter],
    queryFn: ({ signal }) => getPlanningCapacity(api, weddingId, signal, receptionFilter),
    enabled: Boolean(receptionFilter) && can("GUEST_VIEW") && !archivedOnly,
  });
  const selectedCreateReception =
    activeReceptions.find((r) => r.id === receptionFilter) ??
    (activeReceptions.length === 1 ? activeReceptions[0] : undefined);
  const manualCapacity = useQuery({
    queryKey: ["guest-planning", weddingId, "manual-capacity", receptionId],
    queryFn: ({ signal }) => getManualGuestCapacity(api, weddingId, signal, receptionId),
    enabled: can("GUEST_EDIT") && creatingGuest,
    staleTime: 0,
  });
  const createGuest = useMutation({
    mutationFn: ({
      profile,
      key,
      receptionId: draftRecId,
      invitations,
      companions,
      memberDetails,
      confirmDuplicate,
    }: ManualGuestDraft & { key: string; keepOpen?: boolean }) =>
      createPlanningGuest(api, weddingId, profile, key, draftRecId, invitations, {
        companions,
        memberDetails,
        confirmDuplicate,
      }),
    onSuccess: async (guest, variables) => {
      setManagingReceptionId(guest.receptionId ?? variables.receptionId);
      createAttempt.current = null;
      setCreateDuplicateConflict(null);
      if (variables.keepOpen) {
        setLastCreatedDefaults({
          side: variables.profile.side,
          groupId: variables.profile.groupId,
        });
        setCreateResetCounter((c) => c + 1);
        void manualCapacity.refetch();
      } else {
        setCreatingGuest(false);
        setCreateMode("new");
        if (guest.partyId)
          void getParty(api, weddingId, guest.partyId, undefined, receptionId)
            .then(setManaging)
            .catch(() => setNotice("Đã tạo nhóm. Tải lại danh sách để mở thông tin nhóm."));
      }
      setEditingGuest(false);
      setNotice(guest.possibleDuplicate ? t("createdWithDuplicateWarning") : t("created"));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-groups", weddingId] }),
      ]);
    },
    onError: (error, variables) => {
      if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.backendCode === "LOCAL_DUPLICATE_CONFIRMATION_REQUIRED" &&
        error.duplicateConflict
      ) {
        setCreateDuplicateConflict(error.duplicateConflict);
        setCreateError("");
        return;
      }
      const planError = planErrorMessage(error, language);
      if (planError) {
        setCreateError(planError);
        void weddingPlan.refetch();
        void manualCapacity.refetch();
        return;
      }
      if (error instanceof ApiError && error.backendCode === "RECEPTION_CAPACITY_EXCEEDED") {
        const usage = error.entitlement;
        const target = usage?.receptionId ?? variables.receptionId;
        const reception = activeReceptions.find((item) => item.id === target);
        const reason =
          usage?.feature === "weddingCapacity"
            ? "sức chứa toàn đám cưới"
            : reception
              ? `sức chứa riêng của ${reception.name}`
              : "sức chứa riêng của tiệc";
        const details =
          usage?.limit != null
            ? ` Hiện còn ${Math.max(0, usage.limit - usage.used)} chỗ, bản nháp cần ${usage.requested} khách.`
            : "";
        setCreateError(`Không thể lưu vì vượt ${reason}.${details}`);
        void manualCapacity.refetch();
        return;
      }
      if (error instanceof ApiError && error.status === 422) {
        if (error.backendCode === "GUEST_CONTACT_IN_USE") {
          setCreateError(t(canEditParty ? "errors.contactInUse" : "errors.contactInUseScoped"));
          return;
        }
        if (error.backendCode === "RECEPTION_CLOSED") {
          setCreateError(t("errors.receptionClosed"));
          void receptionsQuery.refetch();
          void manualCapacity.refetch();
          return;
        }
        if (error.backendCode === "PARTY_MEMBER_LIMIT_REACHED") {
          setCreateError("Một nhóm khách tối đa 50 thành viên.");
          return;
        }
      }
      if (
        error instanceof ApiError &&
        (error.status === 404 || error.backendCode === "RECEPTION_DELETING")
      ) {
        void receptionsQuery.refetch();
        void manualCapacity.refetch();
      }
      if (error instanceof ApiError && error.status === 400 && error.fieldErrors) {
        setCreateFieldErrors(error.fieldErrors);
      } else {
        setCreateFieldErrors(undefined);
      }
      setCreateError(
        error instanceof ApiError &&
          error.status === 400 &&
          Object.keys(error.fieldErrors).some((field) => field.toLowerCase() === "groupid")
          ? t("errors.groupRequired")
          : error instanceof ApiError && error.status === 403
            ? t("errors.createForbidden")
            : error instanceof ApiError && error.status === 404
              ? t("errors.scopeChanged")
              : error instanceof ApiError && error.status === 409
                ? t("errors.createConflict")
                : error instanceof ApiError && error.code === "network"
                  ? t("errors.networkCreate")
                  : t("errors.createFailed"),
      );
    },
  });
  const updateGuest = useMutation({
    mutationFn: ({
      guestId,
      input,
    }: {
      guestId: string;
      input: PlanningGuestUpdate & { confirmDuplicate?: boolean };
    }) => updatePlanningGuest(api, weddingId, guestId, input, archiveReceptionId),
    onSuccess: async () => {
      setPendingDuplicateAction(null);
      setEditingGuest(false);
      setNotice(t("updated"));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId, selected] }),
      ]);
    },
    onError: async (error, variables) => {
      if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.backendCode === "LOCAL_DUPLICATE_CONFIRMATION_REQUIRED" &&
        error.duplicateConflict
      ) {
        setPendingDuplicateAction({
          conflict: error.duplicateConflict,
          label: "Vẫn lưu riêng",
          onConfirm: () => {
            setPendingDuplicateAction(null);
            updateGuest.mutate({
              guestId: variables.guestId,
              input: { ...variables.input, confirmDuplicate: true },
            });
          },
        });
        return;
      }
      const quota = sharedGuestQuotaError(error, language);
      if (quota) {
        setNotice(quota);
        return;
      }
      if (error instanceof ApiError && error.status === 409) {
        setNotice(t("updatedElsewhere"));
        await Promise.all([
          cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId, selected] }),
          cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        ]);
        return;
      }
      setNotice(
        error instanceof ApiError && error.status === 403
          ? t("errors.editForbidden")
          : error instanceof ApiError && error.code === "network"
            ? t("errors.networkSave")
            : t("errors.saveFailed"),
      );
    },
  });
  const archivedBadgeCount = archivedOnly
    ? (list.data?.totalItems ?? weddingList.data?.summary.archivedParties ?? 0)
    : (weddingList.data?.summary.archivedParties ?? 0);
  const archiveGuest = useMutation({
    mutationFn: ({
      guestId,
      expectedVersion,
      targetReceptionId,
    }: {
      guestId: string;
      expectedVersion: number;
      targetReceptionId?: string;
    }) =>
      archivePlanningGuest(
        api,
        weddingId,
        guestId,
        expectedVersion,
        targetReceptionId ?? archiveReceptionId,
      ),
    onSuccess: async () => {
      if (!archivedOnly && page > 1 && (weddingList.data?.items.length ?? 0) <= 1) {
        setPage((current) => Math.max(1, current - 1));
      }
      setSelected(null);
      setManaging(null);
      setEditingMemberId(undefined);
      setEditingGuest(false);
      setJustArchived(true);
      setNotice(t("archivedSuccessfully"));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-party", weddingId] }),
      ]);
    },
    onError: async (error) => {
      setJustArchived(false);
      if (error instanceof ApiError && error.status === 409) {
        setNotice(t("archivedElsewhere"));
        await cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId, selected] });
        return;
      }
      setNotice(
        error instanceof ApiError && error.status === 403
          ? t("errors.archiveForbidden")
          : error instanceof ApiError && error.backendCode === "GUEST_ALREADY_CHECKED_IN"
            ? t("errors.archiveCheckedIn")
            : error instanceof ApiError && error.status === 404
              ? t("errors.archiveOutOfScope")
              : t("errors.archiveFailed"),
      );
    },
  });
  const removeMember = useMutation({
    mutationFn: ({
      partyId,
      memberId,
      expectedVersion,
      targetReceptionId,
    }: {
      partyId: string;
      memberId: string;
      expectedVersion: number;
      targetReceptionId: string;
      label: string;
    }) =>
      removePartyMember(api, weddingId, partyId, memberId, expectedVersion, targetReceptionId),
    onSuccess: async (_, variables) => {
      setJustArchived(false);
      setNotice(`Đã gỡ ${variables.label} khỏi nhóm.`);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-party", weddingId] }),
      ]);
    },
    onError: async (error) => {
      setJustArchived(false);
      if (error instanceof ApiError && error.status === 409) {
        setNotice(t("updatedElsewhere"));
        await cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] });
        return;
      }
      if (
        error instanceof ApiError &&
        (error.backendCode === "MEMBER_ALREADY_RESPONDED" ||
          error.backendCode === "MEMBER_HAS_SLOTS")
      ) {
        setNotice(
          "Thành viên đã phản hồi RSVP. Hãy mở quản lý nhóm để bỏ mời trước khi xóa.",
        );
        return;
      }
      if (error instanceof ApiError && error.backendCode === "SEATED_PLACE_LOCKED") {
        setNotice("Thành viên đang được xếp ghế. Hãy gỡ ghế trên sơ đồ trước khi xóa.");
        return;
      }
      if (error instanceof ApiError && error.backendCode === "RECEPTION_CLOSED") {
        setNotice("Tiệc đã kết thúc, không thể xóa thành viên khỏi nhóm.");
        return;
      }
      setNotice(
        error instanceof ApiError && error.message
          ? error.message
          : "Không thể gỡ thành viên. Vui lòng thử lại.",
      );
    },
  });
  const revokeGuestToken = useMutation({
    mutationFn: ({
      guestId,
      expectedVersion,
      targetReceptionId,
    }: {
      guestId: string;
      expectedVersion: number;
      targetReceptionId?: string;
    }) =>
      revokePlanningGuestToken(
        api,
        weddingId,
        guestId,
        expectedVersion,
        targetReceptionId ?? archiveReceptionId,
      ),
    onSuccess: async (result) => {
      setNotice(
        result.hadPrintedCard
          ? "Đã thu hồi link cũ và cấp đường dẫn thiệp mới. Lưu ý: khách này đã từng xuất/trao thiệp giấy nên mã QR cũ đã vô hiệu — vui lòng vào tab Thiệp Giấy để xuất in lại."
          : "Đã thu hồi link cũ và cấp đường dẫn thiệp mới cho buổi tiệc này.",
      );
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-party", weddingId] }),
        cache.invalidateQueries({ queryKey: ["printed-card-targets", weddingId] }),
        cache.invalidateQueries({ queryKey: ["invitation-delivery-summary", weddingId] }),
      ]);
    },
    onError: () => {
      setNotice("Không thể cấp lại đường dẫn thiệp lúc này. Vui lòng tải lại và thử lại.");
    },
  });
  const restoreGuest = useMutation({
    mutationFn: ({
      guestId,
      expectedVersion,
      confirmDuplicate = false,
    }: {
      guestId: string;
      expectedVersion: number;
      confirmDuplicate?: boolean;
    }) =>
      (async () => {
        const latest = await getPlanningCapacity(api, weddingId, undefined, archiveReceptionId);
        const guest = await getPlanningGuest(
          api,
          weddingId,
          guestId,
          undefined,
          true,
          archiveReceptionId,
        );
        const required = Math.max(
          guest.expectedPeople,
          guest.places.filter((p) => p.person?.attendanceStatus === "ATTENDING").length,
        );
        if (latest.remaining != null && required > latest.remaining)
          throw new ApiError(
            422,
            "business-rule",
            `Không đủ sức chứa để khôi phục: cần ${required} chỗ, còn ${Math.max(0, latest.remaining)} chỗ.`,
            {},
            "RECEPTION_CAPACITY_EXCEEDED",
          );
        return restorePlanningGuest(
          api,
          weddingId,
          guestId,
          expectedVersion,
          archiveReceptionId,
          confirmDuplicate,
        );
      })(),
    onSuccess: async (guest) => {
      setPendingDuplicateAction(null);
      setArchivedOnly(false);
      setSelected(null);
      setEditingGuest(false);
      setPage(1);
      setNotice(t("restoredSuccessfully"));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] }),
      ]);
      void getParty(api, weddingId, guest.id, undefined, archiveReceptionId)
        .then(setManaging)
        .catch(() => {});
    },
    onError: async (error, variables) => {
      if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.backendCode === "LOCAL_DUPLICATE_CONFIRMATION_REQUIRED" &&
        error.duplicateConflict
      ) {
        setPendingDuplicateAction({
          conflict: error.duplicateConflict,
          label: "Vẫn khôi phục riêng",
          onConfirm: () => {
            setPendingDuplicateAction(null);
            restoreGuest.mutate({ ...variables, confirmDuplicate: true });
          },
        });
        return;
      }
      const quota = sharedGuestQuotaError(error, language);
      if (quota) {
        setNotice(quota);
        return;
      }
      setNotice(
        error instanceof ApiError && error.status === 409
          ? t("restoredElsewhere")
          : error instanceof ApiError && error.status === 403
            ? t("errors.restoreForbidden")
            : t("errors.restoreFailed"),
      );
      await cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] });
    },
  });
  function saveManualGuest(draft: ManualGuestDraft, keepOpen = false) {
    setCreateError("");
    setCreateFieldErrors(undefined);
    const serialized = JSON.stringify(draft);
    if (createAttempt.current?.serialized !== serialized)
      createAttempt.current = { serialized, key: crypto.randomUUID() };
    createGuest.mutate({ ...draft, key: createAttempt.current.key, keepOpen });
  }

  function closeCreateGuest() {
    if (createGuest.isPending) return;
    setCreatingGuest(false);
    setCreateMode("new");
    setCreateDuplicateConflict(null);
    createAttempt.current = null;
  }
  async function handleExportCsv() {
    if (!archiveReceptionId || exporting) return;
    setExporting(true);
    try {
      const blob = await exportPlanningGuestsCsv(api, weddingId, archiveReceptionId, {
        search,
        side,
        groupId,
        archivedOnly,
        status: statusFilter || undefined,
        delivery: deliveryFilter || undefined,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const recSlug = (selectedReception?.name ?? receptionScope?.name ?? "tiec")
        .trim()
        .replace(/\s+/g, "-")
        .toLowerCase();
      link.href = url;
      link.download = `khach-moi-${recSlug}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice("Đã xuất danh sách khách mời trong phạm vi hiện tại.");
    } catch {
      setNotice("Không thể xuất danh sách khách mời. Vui lòng thử lại.");
    } finally {
      setExporting(false);
    }
  }
  async function save(body: PlanningImportCommit) {
    const serialized = JSON.stringify(body);
    if (attempt.current?.serialized !== serialized)
      attempt.current = { serialized, key: crypto.randomUUID() };
    const result = await importGuests(api, weddingId, body, attempt.current.key, receptionId);
    void cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] });
    void cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    void cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] });
    void cache.invalidateQueries({ queryKey: ["guest-import-tasks", weddingId] });
    await cache.prefetchQuery({
      queryKey: [...weddingGuestsKey, 1, "", "", "", "", "", ""],
      queryFn: ({ signal }) =>
        listWeddingGuests(api, weddingId, 1, "", signal, { scopedReceptionId: receptionId }),
    });
    setNotice(
      receptionId
        ? `${t("imported", { guests: formatNumber(result.createdGuestCount, language), people: formatNumber(result.createdPlaceCount, language) })}${result.skippedCount ? ` Bỏ qua ${result.skippedCount} nhóm.` : ""}`
        : `${t("imported", { guests: formatNumber(result.createdGuestCount, language), people: formatNumber(result.createdPlaceCount, language) })} · Cập nhật ${result.updatedGuestCount} khách · Không thay đổi ${result.noChangeCount} dòng · Bỏ qua ${result.skippedCount} dòng · ${result.tasks.length} việc cần xử lý.`,
    );
    setPage(1);
    setSearch("");
    setSide("");
    setGroupId("");
    setReceptionFilter("");
    setStatusFilter("");
    setDeliveryFilter("");
    attempt.current = null;
    return result;
  }
  const toggleHandDelivery = useMutation({
    mutationFn: ({
      targetReceptionId,
      receptionInvitationId,
      delivered,
    }: {
      targetReceptionId: string;
      receptionInvitationId: string;
      delivered: boolean;
    }) =>
      setInvitationHandDelivery(api, weddingId, targetReceptionId, {
        guestIds: [receptionInvitationId],
        delivered,
      }),
    onSuccess: async (_result, variables) => {
      setNotice(t(variables.delivered ? "delivery.markedSuccess" : "delivery.unmarkedSuccess"));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["printed-card-targets", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-party", weddingId] }),
      ]);
    },
    onError: (error) => {
      setNotice(
        error instanceof ApiError && error.status === 403
          ? t("delivery.updateForbidden")
          : t("delivery.updateFailed"),
      );
    },
  });
  function canToggleHandDelivery(
    guestGroup: WeddingGuestRow["group"],
    targetReceptionId: string,
  ): boolean {
    if (isOwner) return true;
    if (receptionId && receptionId !== targetReceptionId) return false;
    if (access?.receptionIds != null && !access.receptionIds.includes(targetReceptionId))
      return false;

    const coversPermission = (permission: "GUEST_EDIT" | "INVITATION_SEND") => {
      if (!can(permission)) return false;
      if (isWeddingWide(permission)) return true;
      if (access?.scopes === undefined) return true;
      const match = access.scopes.find((item) => item.permission === permission);
      return Boolean(
        match && (match.weddingWide || match.groups.some((group) => group.id === guestGroup)),
      );
    };

    return coversPermission("GUEST_EDIT") || coversPermission("INVITATION_SEND");
  }
  if (importing && canImportReception)
    return (
      <CoupleImport
        receptions={activeReceptions}
        initialReceptionId={receptionFilter}
        fixedReceptionId={receptionId}
        upgradeHref={`/weddings/${encodeURIComponent(weddingId)}/plan`}
        weddingTitle={wedding?.id === weddingId ? wedding.name : undefined}
        onClose={() => setImporting(false)}
        onImport={save}
        onCheck={(rows, decisions, rowAllocations, defaultReceptionIds) =>
          checkImportGuests(
            api,
            weddingId,
            rows,
            decisions,
            receptionId ? undefined : rowAllocations,
            receptionId ? undefined : defaultReceptionIds,
            receptionId,
          )
        }
      />
    );
  const filteredGuestCount = rsvpGuestsOnPage(
    weddingList.data?.items ?? [],
    statusFilter,
    receptionFilter,
  )?.length;
  const guestControls = (
    <>
      {!archivedOnly && !receptionId && isOwner && singleActiveReception && (
        <ReceptionPreference
          key={singleActiveReception.id + ":" + singleActiveReception.version}
          row={singleActiveReception}
          field="defaultPartySlots"
        />
      )}
      {!archivedOnly && activeReceptions.length > 0 && (
        <ReceptionRsvpControl
          weddingId={weddingId}
          receptions={viewableReceptions}
          editable={isOwner}
          compact
          onChanged={() => {
            void cache.invalidateQueries({ queryKey: ["guest-planning"] });
            void cache.invalidateQueries({ queryKey: ["guest-planning-party", weddingId] });
          }}
        />
      )}
      {!receptionId && !archivedOnly && (viewableReceptions.length > 0 || weddingList.data) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Thống kê khách mời</h2>
          {!receptionId && viewableReceptions.length > 0 && (
            <label className="flex items-center gap-2 text-sm">
              Phạm vi xem
              <select
                value={receptionFilter}
                onChange={(event) => {
                  setReceptionFilter(event.target.value);
                  setPage(1);
                }}
                className="rounded-xl border bg-card px-3 py-2"
              >
                <option value="">Tất cả tiệc</option>
                {viewableReceptions.map((reception) => (
                  <option key={reception.id} value={reception.id}>
                    {reception.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      {!archivedOnly && weddingList.data && (
        <>
          <GuestSummaryCards
            summary={weddingList.data.summary}
            receptionFilter={receptionFilter}
            statusFilter={statusFilter}
            quotaUsed={
              receptionFilter
                ? (receptionCapacity.data?.allocated ?? weddingList.data.summary.namedGuests)
                : (weddingPlan.data?.usage.guestPlaces ?? weddingList.data.summary.namedGuests)
            }
            quotaLimit={
              receptionFilter
                ? (receptionCapacity.data?.limit ?? selectedReception?.maxCapacity ?? null)
                : (weddingPlan.data?.limits.guestPlaces ?? null)
            }
            onToggleStatus={(nextStatus) => {
              setStatusFilter(nextStatus);
              setPage(1);
            }}
          />
        </>
      )}
    </>
  );
  return (
    <section data-guest-dashboard="" className="space-y-5">
      {canEditParty && <PlanningImportTasks weddingId={weddingId} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl">
            {receptionScope?.name
              ? `Khách mời · ${receptionScope.name}`
              : selectedReception?.name
                ? `Khách mời · ${selectedReception.name}`
                : t("title")}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("GUEST_VIEW") && archiveReceptionId && (
            <Button
              type="button"
              variant="outline"
              disabled={exporting}
              onClick={() => void handleExportCsv()}
            >
              <Download className="mr-1.5 size-4" aria-hidden="true" />
              {exporting ? "Đang xuất…" : "Xuất danh sách"}
            </Button>
          )}
          {can("GUEST_EDIT") && !archivedOnly && (
            <>
              {newGuestBlock && (
                <p role="status" className="max-w-md text-sm text-muted-foreground">
                  {newGuestBlock}{" "}
                  {isOwner && !atSystemLimit && (
                    <a
                      className="underline"
                      href={`/weddings/${encodeURIComponent(weddingId)}/plan`}
                    >
                      {language === "vi" ? "Xem gói dịch vụ" : "View plans"}
                    </a>
                  )}
                </p>
              )}
              <Button
                disabled={Boolean(newGuestBlock)}
                variant="outline"
                onClick={() => {
                  createAttempt.current = null;
                  setNotice("");
                  setCreateError("");
                  setCreateFieldErrors(undefined);
                  setCreateDuplicateConflict(null);
                  setCreatingGuest(true);
                }}
              >
                {t("addGuest")}
              </Button>
              {canImportReception && (
                <Button
                  disabled={receptionsQuery.isPending || receptionsQuery.isError}
                  onClick={() => {
                    if (env.multiReception && activeReceptions.length === 0) {
                      setShowReceptionRequired(true);
                      return;
                    }
                    attempt.current = null;
                    setImporting(true);
                  }}
                >
                  {t("import")}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      {showReceptionRequired && (
        <Modal
          open
          size="small"
          onClose={() => setShowReceptionRequired(false)}
          title={t("importReceptionRequired.title")}
          description={t(
            isOwner ? "importReceptionRequired.owner" : "importReceptionRequired.coHost",
          )}
        >
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setShowReceptionRequired(false)}>
              {t("cancel")}
            </Button>
            {isOwner && (
              <Button asChild>
                <Link href={`/weddings/${encodeURIComponent(weddingId)}/receptions`}>
                  {t("importReceptionRequired.create")}
                </Link>
              </Button>
            )}
          </div>
        </Modal>
      )}
      {notice && !selected && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <span>{notice}</span>
          {justArchived && !archivedOnly && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setArchivedOnly(true);
                setJustArchived(false);
                setPage(1);
              }}
            >
              Mở Đã lưu trữ
            </Button>
          )}
        </div>
      )}
      {creatingGuest && can("GUEST_EDIT") && (
        <Modal
          open
          onClose={closeCreateGuest}
          title={t("addGuest")}
          eyebrow={t("title")}
          size="side"
          className={manualGuestStyle.drawer}
        >
          {groups.isPending ? (
            <p role="status">{t("loadingGroups")}</p>
          ) : groups.isError ? (
            <p role="alert">{t("groupLoadFailed")}</p>
          ) : !groups.data?.isWeddingWide && groups.data?.items.length === 0 ? (
            <p role="alert">{t("noAssignedGroups")}</p>
          ) : !receptionsQuery.data && receptionsQuery.isPending ? (
            <p role="status">Đang tải danh sách tiệc…</p>
          ) : !receptionsQuery.data ? (
            <div className="space-y-2">
              <p role="alert">Chưa tải được danh sách tiệc.</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void receptionsQuery.refetch()}
              >
                Thử lại
              </Button>
            </div>
          ) : (
            <div className="flex min-h-full flex-col">
              <div className="px-4 pt-3 sm:px-[1.65rem]">
                <div
                  className="grid grid-cols-2 rounded-xl border bg-muted p-1 text-xs font-medium"
                  role="tablist"
                  aria-label="Cách thêm khách"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={createMode === "new"}
                    onClick={() => setCreateMode("new")}
                    className={`rounded-lg px-2.5 py-1.5 transition ${
                      createMode === "new"
                        ? "bg-card text-primary-hover shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Tạo nhóm mới
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={createMode === "existing"}
                    onClick={() => setCreateMode("existing")}
                    className={`rounded-lg px-2.5 py-1.5 transition ${
                      createMode === "existing"
                        ? "bg-card text-primary-hover shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Thêm vào nhóm có sẵn
                  </button>
                </div>
              </div>
              {createMode === "existing" ? (
                <ExistingGroupMemberForm
                  api={api}
                  weddingId={weddingId}
                  receptionId={receptionId}
                  groups={groups.data.items}
                  onCancel={closeCreateGuest}
                  onSaved={(result, keepOpen) => {
                    setNotice(`Đã thêm “${result.fullName}” vào nhóm ${result.groupLabel}.`);
                    void refreshGuestRows();
                    void manualCapacity.refetch();
                    if (!keepOpen) {
                      closeCreateGuest();
                    }
                  }}
                />
              ) : (
                <PlanningGuestCreateForm
                  key={createResetCounter}
                  groups={groups.data.items}
                  isWeddingWide={groups.data.isWeddingWide}
                  busy={createGuest.isPending}
                  capacity={manualCapacity.data}
                  capacityError={manualCapacity.isError}
                  retryCapacity={() => void manualCapacity.refetch()}
                  saveError={createError}
                  saveFieldErrors={createFieldErrors}
                  duplicateConflict={createDuplicateConflict}
                  onDismissDuplicate={() => setCreateDuplicateConflict(null)}
                  onOpenDuplicateCandidate={({ partyId, guestId }) => {
                    setCreatingGuest(false);
                    setCreateDuplicateConflict(null);
                    const targetId = partyId || guestId;
                    if (targetId) {
                      void getParty(api, weddingId, targetId, undefined, receptionId)
                        .then(setManaging)
                        .catch(() => {});
                    }
                  }}
                  receptions={activeReceptions}
                  defaultReceptionId={selectedCreateReception?.id}
                  fixedReceptionId={receptionId}
                  allowMultiple={!env.multiReception && !receptionId && canEditParty}
                  initialSide={lastCreatedDefaults.side}
                  initialGroupId={lastCreatedDefaults.groupId}
                  onCancel={closeCreateGuest}
                  onSave={saveManualGuest}
                />
              )}
            </div>
          )}
        </Modal>
      )}
      {guestControls}
      {pendingDuplicateAction && (
        <Modal
          open
          size="small"
          onClose={() => setPendingDuplicateAction(null)}
          title={`Có nhóm trùng tên và liên hệ trong ${pendingDuplicateAction.conflict.receptionName}`}
          description="Kiểm tra hồ sơ hiện có trong tiệc này hoặc xác nhận vẫn lưu thành nhóm khách riêng."
        >
          <div className="space-y-3 text-sm">
            <ul className="space-y-1.5 rounded-xl border bg-muted/40 p-3 text-xs">
              {pendingDuplicateAction.conflict.candidates.map((c) => (
                <li key={c.partyId}>
                  <strong>{c.recipientName}</strong>
                  {(c.phone || c.email) && (
                    <span className="text-muted-foreground">
                      {" "}
                      · {[c.phone, c.email].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPendingDuplicateAction(null)}
              >
                {t("cancel")}
              </Button>
              <Button type="button" onClick={pendingDuplicateAction.onConfirm}>
                {pendingDuplicateAction.label}
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {managing && (
        <PartyManagementDrawer
          key={managing.id}
          initialMemberId={editingMemberId}
          weddingId={weddingId}
          guest={partyDetail.data ?? managing}
          initialReceptionId={managingReceptionId ?? (receptionFilter || undefined)}
          scopedReceptionId={receptionId}
          allowedGroups={groups.data?.items}
          receptions={viewableReceptions}
          canEdit={canManageLocalParty}
          canEditReception={canEditReception}
          canViewRsvp={can("RSVP_VIEW")}
          canViewSeating={can("SEATING_VIEW")}
          onClose={() => {
            setManaging(null);
            setEditingMemberId(undefined);
          }}
          onCopy={(path) => void copyInvitation(path)}
          archiving={archiveGuest.isPending}
          revokingInvitation={revokeGuestToken.isPending}
          onArchive={
            can("GUEST_EDIT")
              ? (invitationId, expectedVersion, targetReceptionId) =>
                  archiveGuest.mutate({
                    guestId: invitationId,
                    expectedVersion,
                    targetReceptionId,
                  })
              : undefined
          }
          onRevokeInvitation={
            receptionId && can("INVITATION_SEND")
              ? (invitationId, expectedVersion, targetReceptionId) =>
                  revokeGuestToken.mutate({
                    guestId: invitationId,
                    expectedVersion,
                    targetReceptionId,
                  })
              : undefined
          }
          onChanged={(row) => {
            setManaging(row);
            void cache.invalidateQueries({ queryKey: ["invitation-messaging", weddingId] });
            void cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
            cache.setQueryData(
              ["guest-planning-party", weddingId, receptionId ?? "all", row.id],
              row,
            );
            void cache.invalidateQueries({ queryKey: ["guest-planning"] });
            void cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] });
          }}
        />
      )}
      {!can("GUEST_VIEW") ? (
        <p>{t("noViewPermission")}</p>
      ) : (
        <>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Chế độ xem danh sách khách"
                className="inline-flex rounded-full border border-border bg-muted/40 p-1 text-xs font-medium"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!archivedOnly}
                  onClick={() => {
                    setArchivedOnly(false);
                    setSelected(null);
                    setEditingGuest(false);
                    setPage(1);
                  }}
                  className={`rounded-full px-3.5 py-1.5 transition ${
                    !archivedOnly
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Đang mời
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={archivedOnly}
                  onClick={() => {
                    setArchivedOnly(true);
                    setSelected(null);
                    setEditingGuest(false);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition ${
                    archivedOnly
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>Đã lưu trữ</span>
                  {archivedBadgeCount > 0 && (
                    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-foreground">
                      {formatNumber(archivedBadgeCount, language)}
                    </span>
                  )}
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
              {archivedOnly && activeReceptions.length > 1 && (
                <select
                  aria-label={
                    language === "vi"
                      ? "Tiệc xem khách đã lưu trữ"
                      : "Reception for archived guests"
                  }
                  className="h-10 rounded-full border border-border bg-card px-3 text-sm"
                  value={archiveReceptionId ?? ""}
                  onChange={(event) => {
                    setReceptionFilter(event.target.value);
                    setSelected(null);
                    setEditingGuest(false);
                    setPage(1);
                  }}
                >
                  <option value="">{language === "vi" ? "Chọn tiệc" : "Select a reception"}</option>
                  {activeReceptions.map((reception) => (
                    <option key={reception.id} value={reception.id}>
                      {reception.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative flex-1 min-w-[220px]">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  aria-label={t("searchRecipient")}
                  placeholder="Tìm tên nhóm hoặc thành viên..."
                  className="h-10 w-full rounded-full border border-border bg-card pl-10 pr-4 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              {!archivedOnly && (
                <button
                  type="button"
                  aria-expanded={filtersOpen}
                  onClick={() => setFiltersOpen((open) => !open)}
                  className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition ${
                    filtersOpen || activeFilterCount > 0
                      ? "border-primary/40 bg-primary/8 text-primary"
                      : "border-border bg-card text-foreground hover:bg-muted/60"
                  }`}
                >
                  <SlidersHorizontal className="size-4" aria-hidden="true" />
                  <span>Bộ lọc</span>
                  {activeFilterCount > 0 && (
                    <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                      {activeFilterCount}
                    </span>
                  )}
                  <ChevronDown
                    className={`size-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>

            {!archivedOnly && filtersOpen && (
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-muted/30 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <label className="space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">
                    {t("side")}
                  </span>
                  <select
                    aria-label={t("side")}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none transition focus:border-primary/50"
                    value={side}
                    onChange={(event) => {
                      setSide(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Tất cả hai bên</option>
                    {Object.entries(sideLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {t(`sideValues.${value}`, { defaultValue: label })}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">
                    {t("group")}
                  </span>
                  <select
                    aria-label={t("group")}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none transition focus:border-primary/50"
                    value={groupId}
                    onChange={(event) => {
                      setGroupId(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Tất cả nhóm</option>
                    {(groups.data?.items ?? []).map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">
                    Trạng thái RSVP
                  </span>
                  <select
                    aria-label="Trạng thái RSVP"
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none transition focus:border-primary/50"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Tất cả trạng thái</option>
                    <option value="ATTENDING">Sẽ tham dự</option>
                    {!receptionId && <option value="INCOMPLETE_RSVP">Chưa hoàn tất RSVP</option>}
                    <option value="MAYBE">Phân vân</option>
                    <option value="DECLINED">Không tham dự</option>
                    <option value="PENDING">Chưa phản hồi</option>
                    {!receptionId && <option value="UNALLOCATED">Chưa mời tiệc nào</option>}
                  </select>
                </label>
                <label className="space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">
                    {t("delivery.filterLabel")}
                  </span>
                  <select
                    aria-label={t("delivery.filterLabel")}
                    className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none transition focus:border-primary/50"
                    value={deliveryFilter}
                    onChange={(event) => {
                      setDeliveryFilter(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">{t("delivery.filterAll")}</option>
                    <option value="DELIVERY_NONE">{t("delivery.filterNone")}</option>
                    <option value="DELIVERY_HAND">{t("delivery.filterHand")}</option>
                    <option value="DELIVERY_ONLINE">{t("delivery.filterOnline")}</option>
                  </select>
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              {!archivedOnly
                ? weddingList.data &&
                  filteredGuestCount !== undefined && (
                    <p>
                      {weddingList.data.totalItems > weddingList.data.pageSize
                        ? "Trang này"
                        : "Hiển thị"}{" "}
                      <span className="font-medium text-foreground">
                        {formatNumber(filteredGuestCount, language)} khách
                      </span>
                    </p>
                  )
                : list.data && (
                    <p>
                      {formatNumber(list.data.totalItems, language)} {t("archivedCount")}
                    </p>
                  )}
              {!archivedOnly &&
                Boolean(search || side || groupId || statusFilter || deliveryFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setSide("");
                      setGroupId("");
                      setStatusFilter("");
                      setDeliveryFilter("");
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                  >
                    <X className="size-3.5" />
                    <span>Xóa bộ lọc</span>
                  </button>
                )}
            </div>
          </div>
          {groups.isError && (
            <p role="alert" className="text-sm text-destructive">
              {t("groupsUnavailable")}
            </p>
          )}
          {!archivedOnly ? (
            <>
              {weddingList.isPending && <p role="status">{t("loadingList")}</p>}
              {weddingList.isError && (
                <div role="alert">
                  {t("listLoadFailed")}{" "}
                  <Button variant="outline" onClick={() => void weddingList.refetch()}>
                    {t("retry")}
                  </Button>
                </div>
              )}
              {weddingList.data && (
                <>
                  {!weddingList.data.items.length ? (
                    <p>{t("noMatches")}</p>
                  ) : (
                    <WeddingGuestTable
                      items={weddingList.data.items}
                      scopedReceptionId={receptionId}
                      savePlaces={
                        canManageLocalParty && receptionId
                          ? (party, total) =>
                              setWeddingGuestReceptions(
                                api,
                                weddingId,
                                party.id,
                                [{ receptionId, expectedPeople: total }],
                                party.version,
                                Object.fromEntries(
                                  party.receptions.map((r) => [r.receptionId, r.version]),
                                ),
                                receptionId,
                              )
                          : undefined
                      }
                      refreshPlaces={refreshGuestRows}
                      rsvpActions={
                        canEditReception
                          ? {
                              save: async (party, memberId, info, status) => {
                                try {
                                  await toggleMemberReception(
                                    api,
                                    weddingId,
                                    party.id,
                                    memberId,
                                    info.receptionId,
                                    true,
                                    status,
                                    info.version,
                                    info.receptionId,
                                  );
                                } finally {
                                  await refreshGuestRows();
                                }
                              },
                              lock: async (targetReceptionId, invitationId) => {
                                try {
                                  await setPartyRsvpLock(
                                    api,
                                    weddingId,
                                    targetReceptionId,
                                    invitationId,
                                    true,
                                  );
                                } finally {
                                  await refreshGuestRows();
                                }
                              },
                            }
                          : undefined
                      }
                      selectedReceptionId={receptionFilter}
                      receptions={viewableReceptions.filter(
                        (r) => !receptionFilter || r.id === receptionFilter,
                      )}
                      onReceptionSelect={
                        receptionId
                          ? undefined
                          : (id) => {
                              setReceptionFilter(id);
                              setPage(1);
                            }
                      }
                      search={search}
                      statusFilter={statusFilter}
                      onManage={(party, targetRecId, memberId) => {
                        setEditingMemberId(memberId);
                        setManagingReceptionId(targetRecId);
                        setManaging(party);
                      }}
                      onCopyLink={(path) => void copyInvitation(path)}
                      onDelete={
                        can("GUEST_EDIT")
                          ? (party, info, label, member) => {
                              if (!info.receptionInvitationId) return;
                              if (member && party.members.length >= 2) {
                                setPendingDelete({
                                  mode: "REMOVE_MEMBER",
                                  partyId: party.id,
                                  memberId: member.key,
                                  expectedVersion: info.version,
                                  targetReceptionId: info.receptionId,
                                  label: member.fullName,
                                  remainingCount: party.members.length - 1,
                                });
                                return;
                              }
                              setPendingDelete({
                                mode: "ARCHIVE_PARTY",
                                guestId: info.receptionInvitationId,
                                expectedVersion: info.version,
                                targetReceptionId: info.receptionId,
                                label,
                                memberCount: party.members.length,
                              });
                            }
                          : undefined
                      }
                      canToggleHandDelivery={canToggleHandDelivery}
                      onToggleHandDelivery={(
                        targetReceptionId,
                        receptionInvitationId,
                        delivered,
                      ) => {
                        setNotice("");
                        toggleHandDelivery.mutate({
                          targetReceptionId,
                          receptionInvitationId,
                          delivered,
                        });
                      }}
                      pendingHandDeliveryId={
                        toggleHandDelivery.isPending
                          ? (toggleHandDelivery.variables?.receptionInvitationId ?? null)
                          : null
                      }
                    />
                  )}
                  {(weddingList.data.totalItems > weddingList.data.pageSize || page > 1) && (
                    <div className="flex items-center gap-3 pt-2">
                      <Button
                        variant="outline"
                        disabled={page === 1}
                        onClick={() => setPage(page - 1)}
                      >
                        {t("previous")}
                      </Button>
                      <span className="text-sm">
                        {t("page", { page: formatNumber(page, language) })}
                      </span>
                      <Button
                        variant="outline"
                        disabled={page * weddingList.data.pageSize >= weddingList.data.totalItems}
                        onClick={() => setPage(page + 1)}
                      >
                        {t("next")}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              {needsArchiveReception ? (
                <p className="text-sm text-muted-foreground">
                  {language === "vi"
                    ? "Chọn tiệc để xem khách đã lưu trữ."
                    : "Select a reception to see archived guests."}
                </p>
              ) : (
                list.isPending && <p role="status">{t("loadingList")}</p>
              )}
              {list.isError && (
                <div role="alert">
                  {t("listLoadFailed")}{" "}
                  <Button variant="outline" onClick={() => void list.refetch()}>
                    {t("retry")}
                  </Button>
                </div>
              )}
            </>
          )}
          {archivedOnly && list.data && (
            <>
              {!list.data.items.length && <p>{t("noMatches")}</p>}
              {!!list.data.items.length && (
                <div className="overflow-x-auto rounded-2xl border border-border bg-card">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-5 py-4">
                          {t("recipient")}
                        </th>
                        <th scope="col" className="px-5 py-4 text-center">
                          {t("expected")}
                        </th>
                        <th scope="col" className="px-5 py-4">
                          {t("sideColumn")}
                        </th>
                        <th scope="col" className="px-5 py-4">
                          {t("group")}
                        </th>
                        {can("INVITATION_SEND") && (
                          <th scope="col" className="px-5 py-4 text-right">
                            {t("personalInvitation")}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {list.data.items.map((g) => (
                        <tr
                          key={g.id}
                          data-selected={selected === g.id ? "true" : undefined}
                          className={`border-t border-border transition-colors ${selected === g.id ? "bg-primary/5" : "hover:bg-muted/30"}`}
                        >
                          <td className="px-5 py-3">
                            <button
                              className="text-left font-serif text-lg font-semibold hover:text-primary focus-visible:underline"
                              onClick={() => {
                                setEditingGuest(false);
                                setSelected(g.id);
                              }}
                            >
                              {g.honorific ? `${g.honorific} ` : ""}
                              {g.recipientName}
                            </button>
                            {g.archivedAt && (
                              <span className="ml-2 text-xs text-muted-foreground">
                                {t("archived")}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-center text-base tabular-nums">
                            {formatNumber(g.expectedPeople, language)}
                          </td>
                          <td className="px-5 py-3">
                            <span
                              className={`${badgeStyle} ${sideBadgeStyles[g.side] ?? neutralBadgeStyle}`}
                            >
                              {t(`sideValues.${g.side}`, { defaultValue: sideLabels[g.side] })}
                            </span>
                          </td>
                          <td className="px-5 py-3">
                            <span
                              className={`${badgeStyle} ${groupBadgeStyles[g.group?.id ?? ""] ?? neutralBadgeStyle}`}
                            >
                              {g.group?.name ?? t("notGrouped")}
                            </span>
                          </td>
                          {(can("INVITATION_SEND") || can("GUEST_EDIT")) && (
                            <td className="px-5 py-3">
                              <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                                {can("INVITATION_SEND") && g.invitationPath ? (
                                  <>
                                    <Button
                                      variant="ghost"
                                      className="h-11 rounded-xl bg-primary/10 px-4 text-primary hover:bg-primary/15 hover:text-primary"
                                      asChild
                                    >
                                      <a
                                        href={g.invitationPath}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                      >
                                        <ExternalLink className="size-4" aria-hidden="true" />
                                        {t("openInvitation")}
                                      </a>
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      aria-label={t("copyInvitationFor", { name: g.recipientName })}
                                      title={t("copyInvitation")}
                                      onClick={() => {
                                        if (g.invitationPath) void copyInvitation(g.invitationPath);
                                      }}
                                    >
                                      <Copy className="size-4" aria-hidden="true" />
                                    </Button>
                                  </>
                                ) : (
                                  can("INVITATION_SEND") && (
                                    <span className="text-muted-foreground">
                                      {t("noInvitationLink")}
                                    </span>
                                  )
                                )}
                                {can("GUEST_EDIT") && g.archivedAt && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={restoreGuest.isPending}
                                    onClick={() =>
                                      restoreGuest.mutate({
                                        guestId: g.id,
                                        expectedVersion: g.version,
                                        confirmDuplicate: false,
                                      })
                                    }
                                  >
                                    Khôi phục
                                  </Button>
                                )}
                                {can("GUEST_EDIT") && !g.archivedAt && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`${t("edit")} ${g.recipientName}`}
                                    title={t("edit")}
                                    onClick={() => {
                                      setSelected(g.id);
                                      setEditingGuest(true);
                                    }}
                                  >
                                    <Pencil className="size-4" aria-hidden="true" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex items-center gap-3">
                <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
                  {t("previous")}
                </Button>
                <span>{t("page", { page: formatNumber(page, language) })}</span>
                <Button
                  variant="outline"
                  disabled={page * 20 >= list.data.totalItems}
                  onClick={() => setPage(page + 1)}
                >
                  {t("next")}
                </Button>
              </div>
            </>
          )}
        </>
      )}
      <GuestDetailDrawer
        open={Boolean(selected)}
        guest={
          detail.data
            ? {
                ...detail.data,
                invitationPath:
                  detail.data.invitationPath ??
                  (can("INVITATION_SEND")
                    ? (list.data?.items.find((i) => i.id === selected)?.invitationPath ?? null)
                    : null),
              }
            : undefined
        }
        loading={detail.isPending && Boolean(selected)}
        error={detail.error}
        editing={editingGuest}
        canEdit={can("GUEST_EDIT")}
        canSendInvitation={can("INVITATION_SEND")}
        groups={[
          ...(detail.data?.group &&
          !(groups.data?.items ?? []).some((group) => group.id === detail.data?.group?.id)
            ? [{ id: detail.data.group.id, name: detail.data.group.name }]
            : []),
          ...(groups.data?.items ?? []),
        ]}
        groupsLoading={groups.isPending}
        groupsError={groups.isError}
        busy={updateGuest.isPending}
        archiving={archiveGuest.isPending}
        restoring={restoreGuest.isPending}
        revokingInvitation={revokeGuestToken.isPending}
        notice={notice}
        onClose={() => {
          setSelected(null);
          setEditingGuest(false);
        }}
        onRetry={() => void detail.refetch()}
        onRetryGroups={() => void groups.refetch()}
        onStartEdit={() => {
          setNotice("");
          setEditingGuest(true);
        }}
        onCancelEdit={() => setEditingGuest(false)}
        onSave={(input) => {
          if (detail.data) updateGuest.mutate({ guestId: detail.data.id, input });
        }}
        onArchive={() => {
          if (detail.data)
            archiveGuest.mutate({
              guestId: detail.data.id,
              expectedVersion: detail.data.version,
            });
        }}
        onRestore={() => {
          if (detail.data)
            restoreGuest.mutate({
              guestId: detail.data.id,
              expectedVersion: detail.data.version,
            });
        }}
        onCopyInvitation={(path) => void copyInvitation(path)}
        onRevokeInvitation={
          receptionId && can("INVITATION_SEND")
            ? () => {
                if (detail.data)
                  revokeGuestToken.mutate({
                    guestId: detail.data.id,
                    expectedVersion: detail.data.version,
                  });
              }
            : undefined
        }
      />
      {pendingDelete && (
        <Modal
          open
          size="small"
          title={
            pendingDelete.mode === "REMOVE_MEMBER"
              ? "Gỡ thành viên khỏi nhóm?"
              : pendingDelete.memberCount > 1
                ? `Lưu trữ cả nhóm (${pendingDelete.memberCount} khách)?`
                : "Lưu trữ khách mời?"
          }
          onClose={() => {
            if (!archiveGuest.isPending && !removeMember.isPending) setPendingDelete(null);
          }}
        >
          <div className="space-y-5">
            {pendingDelete.mode === "REMOVE_MEMBER" ? (
              <p className="text-sm text-muted-foreground">
                Chỉ gỡ <strong className="text-foreground">{pendingDelete.label}</strong> khỏi nhóm
                này ({pendingDelete.remainingCount} thành viên còn lại vẫn giữ nguyên trong tiệc).
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Thao tác này sẽ chuyển{" "}
                <strong className="text-foreground">{pendingDelete.label}</strong> sang mục{" "}
                <strong className="text-foreground">Đã lưu trữ</strong> và giải phóng chỗ trong
                tiệc. Bạn có thể khôi phục lại bất cứ lúc nào.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={archiveGuest.isPending || removeMember.isPending}
                onClick={() => setPendingDelete(null)}
              >
                Hủy
              </Button>
              <Button
                type="button"
                disabled={archiveGuest.isPending || removeMember.isPending}
                className="bg-red-600 text-white hover:bg-red-700"
                onClick={() => {
                  const target = pendingDelete;
                  setPendingDelete(null);
                  if (target.mode === "REMOVE_MEMBER") {
                    removeMember.mutate({
                      partyId: target.partyId,
                      memberId: target.memberId,
                      expectedVersion: target.expectedVersion,
                      targetReceptionId: target.targetReceptionId,
                      label: target.label,
                    });
                  } else {
                    archiveGuest.mutate({
                      guestId: target.guestId,
                      expectedVersion: target.expectedVersion,
                      targetReceptionId: target.targetReceptionId,
                    });
                  }
                }}
              >
                {archiveGuest.isPending || removeMember.isPending
                  ? "Đang xử lý…"
                  : pendingDelete.mode === "REMOVE_MEMBER"
                    ? "Gỡ thành viên"
                    : "Lưu trữ"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
