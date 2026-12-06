"use client";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/core/api/api-error";
import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { PlanningImportTasks } from "./planning-import-tasks";
import { CoupleImport } from "./couple-import";
import {
  archivePlanningGuest,
  createPlanningGuest,
  restorePlanningGuest,
  checkImportGuests,
  importGuests,
  listPlanningGuests,
  listWeddingGuests,
  getParty,
  type WeddingGuestRow,
  getPlanningCapacity,
  getPlanningGuest,
  listPlanningGroups,
  updatePlanningGuest,
  sideLabels,
  type PlanningGuestCreate,
  type PlanningGuestUpdate,
  type PlanningImportCommit,
} from "../api/planning.api";
import { ReceptionRsvpControl } from "@/shared/components/reception-rsvp-control";
import { PartyManagementDrawer } from "./party-management-drawer";
import { WeddingGuestTable } from "./wedding-guest-table";
import { receptionLabels } from "@/shared/api/receptions";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Copy, ExternalLink, Pencil } from "lucide-react";
import { PlanningGuestCreateForm } from "./planning-guest-create-form";
import { GuestDetailDrawer } from "./guest-detail-drawer";
import { listReceptions, receptionKeys } from "@/shared/api/receptions";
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

export function PlanningDashboard({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("guestPlanning");
  const { language } = useLocale();
  const { api } = useRuntime();
  const route = useParams<{ receptionId?: string }>();
  const [createReceptionId, setCreateReceptionId] = useState("");
  const { can, isOwner } = usePermission();
  const cache = useQueryClient();
  const [importing, setImporting] = useState(false);
  const [creatingGuest, setCreatingGuest] = useState(false);
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [side, setSide] = useState("");
  const [groupId, setGroupId] = useState("");
  const [receptionFilter, setReceptionFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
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
  const list = useQuery({
    queryKey: ["guest-planning", weddingId, page, search, archivedOnly, side, groupId],
    queryFn: ({ signal }) =>
      listPlanningGuests(api, weddingId, page, search, signal, archivedOnly, { side, groupId }),
    enabled: can("GUEST_VIEW") && !importing && archivedOnly,
  });
  const weddingList = useQuery({
    queryKey: [
      "guest-planning",
      "wedding-guests",
      weddingId,
      page,
      search,
      side,
      groupId,
      receptionFilter,
      statusFilter,
    ],
    queryFn: ({ signal }) =>
      listWeddingGuests(api, weddingId, page, search, signal, {
        side,
        groupId,
        receptionId: receptionFilter || undefined,
        status: statusFilter || undefined,
      }),
    enabled: can("GUEST_VIEW") && !importing && !archivedOnly,
  });
  const partyDetail = useQuery({
    queryKey: ["guest-planning-party", weddingId, managing?.id],
    queryFn: ({ signal }) => getParty(api, weddingId, managing?.id ?? "", signal),
    enabled: Boolean(managing),
    refetchInterval: 10000,
  });
  const detail = useQuery({
    queryKey: ["guest-planning-detail", weddingId, selected, archivedOnly],
    queryFn: ({ signal }) => getPlanningGuest(api, weddingId, selected ?? "", signal, archivedOnly),
    enabled: !!selected && can("GUEST_VIEW"),
  });
  const groups = useQuery({
    queryKey: ["guest-planning-groups", weddingId],
    queryFn: ({ signal }) => listPlanningGroups(api, weddingId, signal),
    enabled: can("GUEST_VIEW"),
  });
  const capacity = useQuery({
    queryKey: ["guest-planning", weddingId, "capacity"],
    queryFn: ({ signal }) => getPlanningCapacity(api, weddingId, signal),
    enabled: can("GUEST_EDIT"),
  });
  const createGuest = useMutation({
    mutationFn: ({
      input,
      key,
      receptionId,
    }: {
      input: PlanningGuestCreate;
      key: string;
      receptionId: string;
    }) => createPlanningGuest(api, weddingId, input, key, receptionId),
    onSuccess: async (guest, variables) => {
      setManagingReceptionId(variables.receptionId);
      createAttempt.current = null;
      setCreatingGuest(false);
      if (guest.partyId)
        void getParty(api, weddingId, guest.partyId)
          .then(setManaging)
          .catch(() => setNotice("Đã tạo nhóm. Tải lại danh sách để mở thông tin nhóm."));
      setEditingGuest(false);
      setNotice(guest.possibleDuplicate ? t("createdWithDuplicateWarning") : t("created"));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-groups", weddingId] }),
      ]);
    },
    onError: (error) => {
      const quota = sharedGuestQuotaError(error, language);
      if (quota) {
        setNotice(quota);
        return;
      }
      setNotice(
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
    mutationFn: ({ guestId, input }: { guestId: string; input: PlanningGuestUpdate }) =>
      updatePlanningGuest(api, weddingId, guestId, input),
    onSuccess: async () => {
      setEditingGuest(false);
      setNotice(t("updated"));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId, selected] }),
      ]);
    },
    onError: async (error) => {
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
  const archiveGuest = useMutation({
    mutationFn: ({ guestId, expectedVersion }: { guestId: string; expectedVersion: number }) =>
      archivePlanningGuest(api, weddingId, guestId, expectedVersion),
    onSuccess: async () => {
      setSelected(null);
      setEditingGuest(false);
      setNotice(t("archivedSuccessfully"));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] }),
      ]);
    },
    onError: async (error) => {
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
  const restoreGuest = useMutation({
    mutationFn: ({ guestId, expectedVersion }: { guestId: string; expectedVersion: number }) =>
      (async () => {
        const latest = await getPlanningCapacity(api, weddingId);
        const guest = await getPlanningGuest(api, weddingId, guestId, undefined, true);
        const required = Math.max(
          guest.expectedPeople,
          guest.places.filter((p) => p.person?.attendanceStatus === "ATTENDING").length,
        );
        if (latest.remaining != null && required > latest.remaining)
          throw new ApiError(
            422,
            "business-rule",
            `Không đủ sức chứa để khôi phục: cần ${required} suất, còn ${Math.max(0, latest.remaining)} suất.`,
            {},
            "RECEPTION_CAPACITY_EXCEEDED",
          );
        return restorePlanningGuest(api, weddingId, guestId, expectedVersion);
      })(),
    onSuccess: async (guest) => {
      setArchivedOnly(false);
      setSelected(guest.id);
      setEditingGuest(false);
      setPage(1);
      setNotice(t("restoredSuccessfully"));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] }),
      ]);
    },
    onError: async (error) => {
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
  function saveManualGuest(input: PlanningGuestCreate) {
    const receptionId =
      createReceptionId || receptionFilter || route.receptionId || activeReceptions[0]?.id;
    if (!receptionId) {
      setNotice("Hãy tạo tiệc trước khi cấp suất cho nhóm.");
      return;
    }
    const serialized = JSON.stringify({ input, receptionId });
    if (createAttempt.current?.serialized !== serialized)
      createAttempt.current = { serialized, key: crypto.randomUUID() };
    createGuest.mutate({ input, key: createAttempt.current.key, receptionId });
  }
  const receptionsQuery = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    refetchInterval: 10000,
  });
  const activeReceptions = (receptionsQuery.data ?? []).filter((r) => r.status === "ACTIVE");
  async function save(body: PlanningImportCommit) {
    const serialized = JSON.stringify(body);
    if (attempt.current?.serialized !== serialized)
      attempt.current = { serialized, key: crypto.randomUUID() };
    const result = await importGuests(api, weddingId, body, attempt.current.key);
    await cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    setNotice(
      `${t("imported", { guests: formatNumber(result.createdGuestCount, language), people: formatNumber(result.createdPlaceCount, language) })} · Cập nhật ${result.updatedGuestCount} khách · Không thay đổi ${result.noChangeCount} dòng · Bỏ qua ${result.skippedCount} dòng · ${result.tasks.length} việc cần xử lý.`,
    );
    await cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] });
    await cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] });
    await cache.invalidateQueries({ queryKey: ["guest-import-tasks", weddingId] });
    setPage(1);
    setSearch("");
    attempt.current = null;
    return result;
  }
  if (importing)
    return (
      <CoupleImport
        receptions={activeReceptions}
        onClose={() => setImporting(false)}
        onImport={save}
        onCheck={(rows, decisions, rowAllocations, defaultReceptionIds) =>
          checkImportGuests(api, weddingId, rows, decisions, rowAllocations, defaultReceptionIds)
        }
      />
    );
  return (
    <section className="space-y-5">
      {can("GUEST_VIEW") && can("GUEST_EDIT") && groups.data?.isWeddingWide && (
        <PlanningImportTasks weddingId={weddingId} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl">{t("title")}</h1>
        {can("SEATING_VIEW") && (
          <Button variant="outline" asChild>
            <Link href={`/weddings/${weddingId}/seating`}>{t("seating.title")}</Link>
          </Button>
        )}
        {can("GUEST_EDIT") && !archivedOnly && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                createAttempt.current = null;
                setNotice("");
                setCreatingGuest((value) => !value);
              }}
            >
              {creatingGuest ? t("closeForm") : t("addGuest")}
            </Button>
            <Button
              onClick={() => {
                attempt.current = null;
                setImporting(true);
              }}
            >
              {t("import")}
            </Button>
          </div>
        )}
      </div>
      {notice && !selected && (
        <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
          {notice}
        </p>
      )}
      {creatingGuest && can("GUEST_EDIT") && (
        <div className="space-y-3">
          {groups.isPending ? (
            <p role="status">{t("loadingGroups")}</p>
          ) : groups.isError ? (
            <p role="alert">{t("groupLoadFailed")}</p>
          ) : !groups.data?.isWeddingWide && groups.data?.items.length === 0 ? (
            <p role="alert">{t("noAssignedGroups")}</p>
          ) : (
            <>
              <label className="grid max-w-md gap-2 text-sm">
                Tiệc cấp suất ban đầu
                <select
                  className="rounded-xl border bg-card p-3"
                  disabled={createGuest.isPending}
                  value={
                    createReceptionId ||
                    receptionFilter ||
                    route.receptionId ||
                    activeReceptions[0]?.id ||
                    ""
                  }
                  onChange={(e) => setCreateReceptionId(e.target.value)}
                >
                  {activeReceptions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {receptionLabels[r.type]}
                    </option>
                  ))}
                </select>
              </label>
              <PlanningGuestCreateForm
                defaultExpectedPeople={
                  activeReceptions.find(
                    (r) =>
                      r.id ===
                      (createReceptionId ||
                        receptionFilter ||
                        route.receptionId ||
                        activeReceptions[0]?.id),
                  )?.defaultPartySlots ?? 1
                }
                groups={groups.data.items}
                isWeddingWide={groups.data.isWeddingWide}
                busy={createGuest.isPending || capacity.isPending || capacity.isError}
                capacityRemaining={capacity.data?.remaining}
                onCancel={() => {
                  setCreatingGuest(false);
                  createAttempt.current = null;
                }}
                onSave={saveManualGuest}
              />
            </>
          )}
        </div>
      )}
      {!archivedOnly && weddingList.data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Nhóm mời", weddingList.data.summary.totalGuests],
            ["Khách có tên", weddingList.data.summary.namedGuests],
            ["Suất đã cấp", weddingList.data.summary.totalSlots],
            ["Lượt sẽ đi", weddingList.data.summary.totalConfirmed],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border bg-card p-4">
              <p className="text-2xl font-semibold tabular-nums">{value}</p>
              <p className="mt-1 text-xs text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
      )}
      {!archivedOnly && activeReceptions.length > 0 && (
        <ReceptionRsvpControl
          weddingId={weddingId}
          receptions={activeReceptions}
          selectedId={receptionFilter}
          onSelect={(id) => {
            setReceptionFilter(id);
            setPage(1);
          }}
          editable={isOwner}
          onChanged={() => {
            void cache.invalidateQueries({ queryKey: ["guest-planning"] });
            void cache.invalidateQueries({ queryKey: ["guest-planning-party", weddingId] });
          }}
        />
      )}
      {managing && (
        <PartyManagementDrawer
          key={managing.id}
          weddingId={weddingId}
          guest={partyDetail.data ?? managing}
          initialReceptionId={managingReceptionId ?? (receptionFilter || route.receptionId)}
          receptions={activeReceptions}
          canEdit={can("GUEST_EDIT") && Boolean(groups.data?.isWeddingWide)}
          canViewRsvp={can("RSVP_VIEW")}
          canViewSeating={can("SEATING_VIEW")}
          onClose={() => setManaging(null)}
          onCopy={(path) => void copyInvitation(path)}
          onChanged={(row) => {
            setManaging(row);
            cache.setQueryData(["guest-planning-party", weddingId, row.id], row);
            void cache.invalidateQueries({ queryKey: ["guest-planning"] });
            void cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] });
          }}
        />
      )}
      {!can("GUEST_VIEW") ? (
        <p>{t("noViewPermission")}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("filterStatus")}>
            <Button
              type="button"
              variant={!archivedOnly ? "default" : "outline"}
              aria-pressed={!archivedOnly}
              onClick={() => {
                setArchivedOnly(false);
                setSelected(null);
                setEditingGuest(false);
                setPage(1);
              }}
            >
              {t("active")}
            </Button>
            <Button
              type="button"
              variant={archivedOnly ? "default" : "outline"}
              aria-pressed={archivedOnly}
              onClick={() => {
                setArchivedOnly(true);
                setSelected(null);
                setEditingGuest(false);
                setPage(1);
              }}
            >
              {t("archived")}
            </Button>
          </div>
          <input
            aria-label={t("searchRecipient")}
            placeholder={t("searchPlaceholder")}
            className="w-full rounded-lg border p-3"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <div className="grid items-end gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,17rem)_minmax(0,17rem)_1fr]">
            <label className="grid gap-2 text-sm text-muted-foreground">
              {t("side")}
              <select
                className="h-11 w-full rounded-xl border border-border bg-card px-3 text-base text-foreground"
                value={side}
                onChange={(event) => {
                  setSide(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">{t("allSides")}</option>
                {Object.entries(sideLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {t(`sideValues.${value}`, { defaultValue: label })}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-2 text-sm text-muted-foreground">
              {t("group")}
              <select
                className="h-11 w-full rounded-xl border border-border bg-card px-3 text-base text-foreground"
                value={groupId}
                onChange={(event) => {
                  setGroupId(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">{t("allGroups")}</option>
                {(groups.data?.items ?? []).map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
            {!archivedOnly
              ? weddingList.data && (
                  <p className="pb-3 text-sm text-muted-foreground sm:col-span-2 lg:col-span-1 lg:text-right">
                    {formatNumber(weddingList.data.totalItems, language)} nhóm mời ·{" "}
                    {formatNumber(weddingList.data.summary.totalSlots, language)} suất
                  </p>
                )
              : list.data && (
                  <p className="pb-3 text-sm text-muted-foreground sm:col-span-2 lg:col-span-1 lg:text-right">
                    {formatNumber(list.data.totalItems, language)} {t("archivedCount")}
                  </p>
                )}
          </div>
          {!archivedOnly && (
            <div className="grid items-end gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,17rem)_minmax(0,17rem)_1fr]">
              <label className="grid gap-2 text-sm text-muted-foreground">
                Trạng thái RSVP
                <select
                  className="h-11 w-full rounded-xl border border-border bg-card px-3 text-base text-foreground"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="ATTENDING">Có</option>
                  <option value="PENDING">Chờ phản hồi</option>
                  <option value="MAYBE">Phân vân</option>
                  <option value="DECLINED">Không</option>
                  <option value="UNALLOCATED">Chưa mời tiệc nào</option>
                </select>
              </label>
            </div>
          )}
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
                      receptions={activeReceptions.filter(
                        (r) => !receptionFilter || r.id === receptionFilter,
                      )}
                      onReceptionSelect={(id) => {
                        setReceptionFilter(id);
                        setPage(1);
                      }}
                      search={search}
                      onManage={(party, receptionId) => {
                        setManagingReceptionId(receptionId);
                        setManaging(party);
                      }}
                      onCopyLink={(path) => void copyInvitation(path)}
                    />
                  )}
                </>
              )}
            </>
          ) : (
            <>
              {list.isPending && <p role="status">{t("loadingList")}</p>}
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
        guest={detail.data}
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
      />
    </section>
  );
}
