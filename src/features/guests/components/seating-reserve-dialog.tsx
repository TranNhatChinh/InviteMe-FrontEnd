"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Calculator, CheckCircle2, Copy, Info, Minus, Plus, Unlock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { getReception, receptionKeys } from "@/shared/api/receptions";
// eslint-disable-next-line architecture/boundaries -- Reuse the RSVP dashboard read model for the seating estimate.
import { getRsvpDashboard, hostRsvpKeys } from "@/features/rsvp";
import { ApiError } from "@/core/api/api-error";
import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import { changeSeatingPlan, seatingKey, type SeatingPlan } from "../api/planning-seating.api";
import {
  readWholeNumber,
  reserveTableSizes,
  seatingActiveCapacity,
  seatingReservePlan,
  type ReserveTableSize,
} from "../utils/seating-reserve";

export function SeatingReserveDialog({
  weddingId,
  receptionId,
  receptionLabel,
  plan,
  checkedInCount,
  hasDraft,
  canManageReserve = false,
  isReceiving = false,
  onLocateReserve,
  publicationControls,
  compact = false,
}: {
  weddingId: string;
  receptionId?: string;
  receptionLabel: string;
  plan: SeatingPlan;
  checkedInCount: number | null;
  hasDraft: boolean;
  canManageReserve?: boolean;
  isReceiving?: boolean;
  onLocateReserve?: (tableId: string) => void;
  publicationControls?: ReactNode;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation("guestPlanning", { keyPrefix: "seatingReserve" });
  const { api, realtime } = useRuntime();
  const { isOwner } = usePermission();
  const cache = useQueryClient();
  const reserveInputId = useId();
  const emergencyReasonId = useId();
  const [open, setOpen] = useState(false);
  const [venue, setVenue] = useState("");
  const [tableSize, setTableSize] = useState<ReserveTableSize>(10);
  const [manual, setManual] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState("");
  const [savingReserve, setSavingReserve] = useState(false);
  const [reserveFeedback, setReserveFeedback] = useState("");
  const [reserveFailed, setReserveFailed] = useState(false);
  const [emergencyReason, setEmergencyReason] = useState("");
  const stats = useQuery({
    queryKey: [...hostRsvpKeys.all(weddingId), "seating-reserve", receptionId ?? null],
    queryFn: ({ signal }) =>
      getRsvpDashboard(api, weddingId, undefined, undefined, signal, receptionId),
    refetchInterval: open ? 15000 : false,
  });
  const reception = useQuery({
    queryKey: receptionKeys.detail(weddingId, receptionId ?? ""),
    queryFn: ({ signal }) => getReception(api, weddingId, receptionId ?? "", signal),
    enabled: open && Boolean(receptionId),
    refetchInterval: 15000,
  });
  useEffect(() => {
    if (!open) return;
    const refresh = () => {
      void cache.invalidateQueries({ queryKey: seatingKey(weddingId, receptionId) });
      void cache.invalidateQueries({ queryKey: hostRsvpKeys.all(weddingId) });
      if (receptionId)
        void cache.invalidateQueries({ queryKey: receptionKeys.detail(weddingId, receptionId) });
    };
    const stopChanges = realtime.onPlanningChange((change) => {
      if (/^(Rsvp|PlanningGuest|PlanningSeat|Reception)/.test(change.type)) refresh();
    });
    const stopResync = realtime.onResync(refresh);
    return () => {
      stopChanges();
      stopResync();
    };
  }, [cache, open, receptionId, realtime, weddingId]);

  const capacity = readWholeNumber(venue, 1);
  const reserve = manual === null ? null : readWholeNumber(manual, 0);
  const savedReserves = plan.tables.filter((table) => table.isReserve);
  const committedReserves = savedReserves.filter((table) => !table.isExtraEmergency);
  const extraReserves = savedReserves.filter((table) => table.isExtraEmergency);
  const openedCommittedCount = committedReserves.filter((table) => Boolean(table.reserveOpenedAt)).length;
  const closedReserves = savedReserves.filter((table) => !table.reserveOpenedAt);
  const firstClosedReserve = closedReserves[0];
  const firstReserve = savedReserves[0];
  const activeCapacity = seatingActiveCapacity(plan);
  const liveReceiving =
    isReceiving || Boolean(reception.data?.status === "ACTIVE" && reception.data.receptionStartedAt);
  const estimate = seatingReservePlan(
    { tables: plan.tables.filter((table) => !table.isReserve), assignments: plan.assignments },
    capacity,
    tableSize,
    reserve,
  );
  const seats = stats.data?.seats;
  const invalidVenue = venue.trim() !== "" && capacity === null;
  const invalidReserve =
    manual !== null &&
    (reserve === null ||
      !Number.isSafeInteger(estimate.totalSeats) ||
      !Number.isSafeInteger(estimate.totalTables));
  const mainOver = capacity !== null && estimate.mainSeats > capacity;
  const totalOver = capacity !== null && estimate.totalSeats > capacity;
  const rsvpOpen = receptionId
    ? reception.data?.rsvpPhase === "OPEN"
    : stats.data &&
      (stats.data.rsvpDeadline === null ||
        Date.parse(stats.data.rsvpDeadline) > Date.parse(stats.data.generatedAt));
  const showCopy =
    !invalidVenue && !invalidReserve && !totalOver && !stats.isError && Boolean(seats);
  const language = i18n.resolvedLanguage ?? "vi";
  const number = new Intl.NumberFormat(language);
  const percent = new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 1 });
  const remainingSeats = capacity === null ? 0 : Math.max(0, capacity - estimate.totalSeats);
  const additionalTables = Math.max(0, (estimate.maximum ?? 0) - estimate.reserveTables);
  const format = (value: number) => number.format(value);
  const tables = (value: number) => t("tables", { value: format(value) });
  const places = (value: number) => t("seats", { value: format(value) });
  const slots = (value: number) => t("slots", { value: format(value) });
  const people = (value: number) => t("people", { value: format(value) });
  const warning = "text-xs text-amber-800";
  const error = "text-xs text-red-800";
  const heading = "text-sm font-semibold";
  const rsvpMetrics = seats
    ? ([
        [t("attending"), seats.attending, "bg-emerald-700", "text-emerald-800"],
        [t("maybe"), seats.maybe, "bg-amber-500", "text-amber-800"],
        [t("pending"), seats.pending, "bg-stone-400", "text-muted-foreground"],
        [t("declined"), seats.declined, "bg-red-600", "text-red-700"],
      ] as const)
    : [];
  const disabledReason = hasDraft
    ? t("saveDraft")
    : estimate.mainTables === 0 && savedReserves.length === 0
      ? t("noTables")
      : "";

  const reserveChanged =
    savedReserves.length !== estimate.reserveTables ||
    savedReserves.some((table) => table.capacity !== tableSize);
  async function saveReserve(overrideCount?: number) {
    if (!receptionId) return;
    const nextCount = overrideCount ?? estimate.reserveTables;
    setSavingReserve(true);
    setReserveFeedback("");
    setReserveFailed(false);
    try {
      const updated = await changeSeatingPlan(
        api,
        weddingId,
        plan.version,
        {
          action: "SET_RESERVE_TABLES",
          tableCount: nextCount,
          capacity: tableSize,
        },
        undefined,
        receptionId,
      );
      cache.setQueryData(seatingKey(weddingId, receptionId), updated);
      setReserveFeedback(
        nextCount === 0
          ? "Đã xóa toàn bộ bàn dự phòng khỏi sơ đồ."
          : "Đã lưu bàn dự phòng trên sơ đồ.",
      );
      if (nextCount === 0 && estimate.mainTables === 0) setOpen(false);
    } catch (cause) {
      setReserveFailed(true);
      setReserveFeedback(
        sharedGuestQuotaError(cause) ??
          (cause instanceof ApiError && cause.code === "conflict"
            ? "Sơ đồ vừa thay đổi. Kiểm tra lại số bàn rồi lưu."
            : cause instanceof ApiError && cause.status === 422 && cause.message
              ? cause.message
              : "Chưa lưu được bàn dự phòng. Kiểm tra quyền, số bàn và thử lại."),
      );
      await cache.invalidateQueries({ queryKey: seatingKey(weddingId, receptionId) });
    } finally {
      setSavingReserve(false);
    }
  }

  async function addAndOpenLiveReserve() {
    if (!receptionId) return;
    const trimmedReason = emergencyReason.trim();
    if (!trimmedReason) {
      setReserveFailed(true);
      setReserveFeedback("Vui lòng nhập xác nhận đã báo nhà hàng trước khi kê bàn phát sinh.");
      return;
    }
    setSavingReserve(true);
    setReserveFeedback("");
    setReserveFailed(false);
    try {
      const updated = await changeSeatingPlan(
        api,
        weddingId,
        plan.version,
        {
          action: "ADD_RESERVE_TABLE",
          tableCount: 1,
          capacity: tableSize,
          openImmediately: true,
          reason: trimmedReason,
        },
        undefined,
        receptionId,
      );
      cache.setQueryData(seatingKey(weddingId, receptionId), updated);
      setEmergencyReason("");
      setReserveFeedback(`Đã kê & mở 1 bàn phát sinh ngoài dự phòng (${format(tableSize)} ghế).`);
    } catch (cause) {
      setReserveFailed(true);
      setReserveFeedback(
        sharedGuestQuotaError(cause) ??
          (cause instanceof ApiError && cause.code === "conflict"
            ? "Sơ đồ vừa thay đổi. Kiểm tra lại rồi thử lại."
            : cause instanceof ApiError && cause.message
              ? cause.message
              : "Chưa kê thêm được bàn phát sinh. Kiểm tra quyền chủ tiệc hoặc giới hạn gói."),
      );
      await cache.invalidateQueries({ queryKey: seatingKey(weddingId, receptionId) });
    } finally {
      setSavingReserve(false);
    }
  }

  async function openClosedReserve(tableId: string, tableName: string) {
    if (!receptionId) return;
    setSavingReserve(true);
    setReserveFeedback("");
    setReserveFailed(false);
    try {
      const updated = await changeSeatingPlan(
        api,
        weddingId,
        plan.version,
        {
          action: "OPEN_RESERVE_TABLE",
          tableId,
        },
        undefined,
        receptionId,
      );
      cache.setQueryData(seatingKey(weddingId, receptionId), updated);
      setReserveFeedback(`Đã mở ${tableName} để đón khách.`);
    } catch (cause) {
      setReserveFailed(true);
      setReserveFeedback(
        cause instanceof ApiError && cause.code === "conflict"
          ? "Sơ đồ vừa thay đổi. Thử mở lại."
          : cause instanceof ApiError && cause.message
            ? cause.message
            : `Chưa mở được ${tableName}.`,
      );
      await cache.invalidateQueries({ queryKey: seatingKey(weddingId, receptionId) });
    } finally {
      setSavingReserve(false);
    }
  }

  async function copyPlan() {
    if (!showCopy || !seats) return;
    const lines = [
      t("copyTitle"),
      receptionLabel,
      `${t("attending")}: ${people(seats.attending)}`,
      `${t("mainTables")}: ${tables(estimate.mainTables)}`,
      `${t("emptySeats")}: ${places(estimate.emptySeats)}`,
      `${t("reserveTables")}: ${tables(estimate.reserveTables)}`,
      `${t("tableSize")}: ${places(tableSize)}`,
      `${t("venue")}: ${capacity === null ? t("unverified") : places(capacity)}`,
      `${t("totalTables")}: ${tables(estimate.totalTables)}`,
      `${t("totalSeats")}: ${places(estimate.totalSeats)}`,
      seats.unassignedAttending > 0 ? t("unassignedWarning") : "",
      rsvpOpen ? t("openWarning") : "",
      t("restaurantNote"),
    ];
    try {
      await navigator.clipboard.writeText(lines.filter(Boolean).join("\n"));
      setCopyFeedback(t("copied"));
    } catch {
      setCopyFeedback(t("copyFailed"));
    }
  }

  function stepReserve(delta: number) {
    setManual(String(Math.max(0, estimate.reserveTables + delta)));
    setCopyFeedback("");
  }

  function openReserveDialog() {
    setReserveFeedback("");
    setReserveFailed(false);
    setManual(savedReserves.length ? String(savedReserves.length) : null);
    const savedSize = savedReserves[0]?.capacity;
    if (savedSize === 8 || savedSize === 10 || savedSize === 12) setTableSize(savedSize);
    setOpen(true);
  }

  return (
    <>
      {compact ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span title={disabledReason || t("ready", { count: estimate.mainTables })} tabIndex={disabledReason ? 0 : undefined}>
            <button
              type="button"
              disabled={Boolean(disabledReason)}
              onClick={openReserveDialog}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Calculator className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              {activeCapacity.mainTables > 0 ? (
                <>
                  <span className="tabular-nums">
                    {t("compactSummary", {
                      tables: format(activeCapacity.mainTables),
                      occupied: format(activeCapacity.totalOccupied),
                      capacity: format(activeCapacity.activeSeats),
                    })}
                  </span>
                  <span
                    className={
                      "rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums " +
                      (activeCapacity.emptySeats > 0
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-stone-200/80 text-stone-700")
                    }
                  >
                    {t("compactEmpty", { count: format(activeCapacity.emptySeats) })}
                  </span>
                  {savedReserves.length > 0 && (
                    <span className="rounded-full bg-violet-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-violet-900">
                      {t("compactReserveTag", { count: format(savedReserves.length) })}
                    </span>
                  )}
                </>
              ) : (
                <span>{t("title")}</span>
              )}
            </button>
          </span>
          {savedReserves.length > 0 && onLocateReserve && (
            <div
              className="flex items-center gap-1"
              role="group"
              aria-label={t("reserveTables")}
            >
              {savedReserves.slice(0, 3).map((table) => (
                <button
                  key={table.id}
                  type="button"
                  onClick={() => onLocateReserve(table.id)}
                  className="inline-flex h-7 items-center rounded-full border border-violet-200 bg-violet-50 px-2 text-[11px] font-semibold text-violet-900 transition-colors hover:bg-violet-100 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {table.name}
                </button>
              ))}
              {savedReserves.length > 3 && (
                <button
                  type="button"
                  onClick={openReserveDialog}
                  className="inline-flex h-7 items-center rounded-full border border-violet-200 bg-violet-50 px-2 text-[11px] font-medium text-violet-900 hover:bg-violet-100"
                >
                  +{format(savedReserves.length - 3)}
                </button>
              )}
            </div>
          )}
          {liveReceiving &&
            canManageReserve &&
            !hasDraft &&
            activeCapacity.mainTables > 0 &&
            activeCapacity.emptySeats === 0 && (
              <button
                type="button"
                onClick={openReserveDialog}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-violet-400 bg-violet-600 px-2.5 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-violet-700 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <Unlock className="size-3" aria-hidden="true" />
                {firstClosedReserve
                  ? `Mở ${firstClosedReserve.name}`
                  : isOwner
                    ? "Hết DP · Kê phát sinh"
                    : "Hết bàn DP"}
              </button>
            )}
        </div>
      ) : (
        <div className="space-y-1.5 rounded-xl border border-primary/20 bg-card p-2.5">
          <dl
            className={`grid grid-cols-2 gap-2 ${checkedInCount === null ? "sm:grid-cols-4" : "sm:grid-cols-5"}`}
          >
            {(activeCapacity.mainTables > 0
              ? [
                  [t("mainTables"), tables(activeCapacity.mainTables)],
                  [t("mainSeats"), places(activeCapacity.activeSeats)],
                  [t("assigned"), places(activeCapacity.totalOccupied)],
                  [t("emptySeats"), places(activeCapacity.emptySeats)],
                ]
              : [
                  [t("invited"), seats ? slots(seats.invited) : "—"],
                  [t("attending"), seats ? slots(seats.attending) : "—"],
                  [t("assigned"), places(activeCapacity.totalOccupied)],
                  [t("mainTables"), tables(activeCapacity.mainTables)],
                ]
            ).map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted/50 px-2.5 py-1">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-sm font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
            {checkedInCount !== null && (
              <div className="rounded-lg bg-muted/50 px-2.5 py-1">
                <dt className="text-xs text-muted-foreground">{t("checkedIn")}</dt>
                <dd className="text-sm font-semibold tabular-nums">{people(checkedInCount)}</dd>
              </div>
            )}
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span title={disabledReason || undefined} tabIndex={disabledReason ? 0 : undefined}>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={Boolean(disabledReason)}
                  onClick={openReserveDialog}
                >
                  <Calculator className="size-4" aria-hidden="true" />
                  {t("title")}
                  {savedReserves.length > 0 ? ` (${savedReserves.length})` : ""}
                </Button>
              </span>
              <p className="text-xs text-muted-foreground">
                {disabledReason || t("ready", { count: estimate.mainTables })}
              </p>
            </div>
            {publicationControls && (
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                {publicationControls}
              </div>
            )}
          </div>
          {savedReserves.length > 0 && onLocateReserve && (
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label={t("reserveTables")}
            >
              <span className="mr-1 text-xs font-semibold text-violet-900">
                {t("savedReserveTables", { count: savedReserves.length })}
              </span>
              {savedReserves.map((table) => (
                <Button
                  key={table.id}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 border-violet-200 bg-violet-50 px-2 text-xs text-violet-900 hover:bg-violet-100"
                  onClick={() => onLocateReserve(table.id)}
                >
                  {table.name}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
      {open && (
        <Modal
          open={open}
          onClose={() => {
            setOpen(false);
            setCopyFeedback("");
          }}
          title={t("title")}
          description={`${receptionLabel} · ${t("description")}`}
          size="wide"
          className="max-w-[940px]! border-slate-200 bg-white [font-family:var(--font-template)] [--border:var(--color-slate-200)] [--foreground:var(--color-slate-950)] [--muted:var(--color-slate-100)] [--muted-foreground:var(--color-slate-600)] [--ring:var(--color-slate-500)] [&>div]:p-0 [&>header]:px-4 [&>header]:py-2.5 sm:[&>header]:px-6 [&>header>button]:size-9 [&_h2]:text-lg"
        >
          {estimate.mainTables === 0 ? (
            <div className="space-y-3 p-5">
              <p className={warning}>{t("noTables")}</p>
              {savedReserves.length > 0 &&
                receptionId &&
                canManageReserve &&
                reception.data?.status === "ACTIVE" &&
                !reception.data.receptionStartedAt && (
                  <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
                    <p>
                      Hiện vẫn còn <strong>{savedReserves.length} bàn dự phòng</strong> chưa mở trên
                      sơ đồ. Bạn có thể xóa nhanh để làm sạch sơ đồ hoặc tạo lại bàn chính bằng Gợi ý
                      xếp bàn.
                    </p>
                    {reserveFeedback && (
                      <p role={reserveFailed ? "alert" : "status"} className={reserveFailed ? error : "text-emerald-800"}>
                        {reserveFeedback}
                      </p>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={savingReserve}
                      onClick={() => void saveReserve(0)}
                    >
                      {savingReserve
                        ? "Đang xóa…"
                        : `Xóa toàn bộ ${format(savedReserves.length)} bàn dự phòng`}
                    </Button>
                  </div>
                )}
            </div>
          ) : (
            <div className="px-4 sm:px-6" onChange={() => setCopyFeedback("")}>
              <section className="space-y-2 border-b py-3" aria-label={t("rsvpHeading")}>
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <h3 className={heading}>{t("rsvpHeading")}</h3>
                  {seats && (
                    <p className="text-xs text-muted-foreground">
                      {t("invitedTotal", { value: format(seats.invited) })}
                    </p>
                  )}
                </div>
                {stats.isPending && (
                  <p role="status" className="text-xs text-muted-foreground">
                    {t("loading")}
                  </p>
                )}
                {stats.isError && (
                  <p role="alert" className={warning}>
                    {t("loadFailed")}{" "}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => void stats.refetch()}
                    >
                      {t("retry")}
                    </button>
                  </p>
                )}
                {stats.data && !seats && (
                  <p role="status" className={warning}>
                    {t("missingStats")}
                  </p>
                )}
                {seats && (
                  <>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-4">
                      {rsvpMetrics.map(([label, value, , tone]) => (
                        <div key={label}>
                          <dt className="text-xs text-muted-foreground">{label}</dt>
                          <dd className={"text-lg font-semibold leading-snug tabular-nums " + tone}>
                            {format(value)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    {seats.invited > 0 && (
                      <div
                        className="flex h-1.5 overflow-hidden rounded-full bg-muted"
                        aria-hidden="true"
                      >
                        {rsvpMetrics
                          .filter(([, value]) => value > 0)
                          .map(([label, value, color]) => (
                            <span
                              key={label}
                              className={color}
                              style={{ width: (value / seats.invited) * 100 + "%" }}
                            />
                          ))}
                      </div>
                    )}
                    {seats.unassignedAttending > 0 ? (
                      <p role="status" className={warning}>
                        {t("unassignedCount", { value: format(seats.unassignedAttending) })}{" "}
                        {t("unassignedWarning")}
                      </p>
                    ) : seats.attending > 0 ? (
                      <p className="flex items-center gap-1.5 text-xs text-emerald-800">
                        <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                        {t("allAssigned")}
                      </p>
                    ) : null}
                  </>
                )}
                {rsvpOpen && (
                  <p role="status" className={warning}>
                    {t("openWarning")}
                  </p>
                )}
              </section>
              <section className="space-y-2 py-3" aria-label={t("mainHeading")}>
                <h3 className={heading}>{t("mainHeading")}</h3>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-4">
                  {(
                    [
                      [t("mainTables"), estimate.mainTables],
                      [t("mainSeats"), estimate.mainSeats],
                      [t("assigned"), estimate.assigned],
                      [t("emptySeats"), estimate.emptySeats],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="text-base font-semibold tabular-nums">{format(value)}</dd>
                    </div>
                  ))}
                </dl>
                {seats && estimate.emptySeats > 0 && (
                  <aside className="grid gap-2 rounded-lg bg-slate-100 px-3 py-2.5 lg:grid-cols-[1.3fr_1fr] lg:items-center lg:gap-5">
                    <div className="space-y-1">
                      <h4 className="flex items-center gap-1.5 text-xs font-semibold">
                        <Info className="size-3.5 shrink-0 text-slate-600" aria-hidden="true" />
                        {t("reuseSeatsHeading")}
                      </h4>
                      <p className="text-xs text-slate-600">{t("reuseSeats")}</p>
                    </div>
                    <dl className="grid grid-cols-2 gap-3">
                      <div>
                        <dt className="text-xs text-slate-600">{t("emptySeatsOnPlan")}</dt>
                        <dd className="font-semibold tabular-nums text-emerald-800">
                          {t("chairs", { value: format(estimate.emptySeats) })}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-600">{t("uncertainSeats")}</dt>
                        <dd className="font-semibold tabular-nums text-amber-800">
                          {slots(seats.maybe + seats.pending)}
                        </dd>
                      </div>
                    </dl>
                  </aside>
                )}
              </section>
              <div className="grid items-start gap-4 pb-3 md:grid-cols-2 md:gap-6">
                <section className="space-y-3" aria-label={t("settingsHeading")}>
                  <h3 className={heading}>{t("settingsHeading")}</h3>
                  <label className="block space-y-1.5 text-sm">
                    <span className="block">
                      <span className="block font-medium">{t("venue")}</span>
                      <span className={invalidVenue ? error : "text-xs text-muted-foreground"}>
                        {t(invalidVenue ? "invalidVenue" : "venueHelp")}
                      </span>
                    </span>
                    <input
                      className="h-9 w-full rounded-md border bg-white px-3 text-sm tabular-nums placeholder:text-slate-500 focus-visible:outline-slate-500"
                      inputMode="numeric"
                      value={venue}
                      placeholder={t("venueExample")}
                      aria-invalid={invalidVenue}
                      onChange={(event) => setVenue(event.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-sm">
                    <span className="font-medium">{t("tableSize")}</span>
                    <div
                      className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5"
                      role="group"
                      aria-label={t("tableSize")}
                    >
                      {reserveTableSizes.map((size) => (
                        <Button
                          key={size}
                          type="button"
                          size="sm"
                          aria-pressed={size === tableSize}
                          aria-label={places(size)}
                          variant="ghost"
                          className={
                            "h-8 min-w-9 rounded-md px-2 text-xs tabular-nums " +
                            (size === tableSize
                              ? "bg-white font-semibold shadow-sm hover:bg-white"
                              : "text-slate-600 hover:bg-slate-200")
                          }
                          onClick={() => {
                            setTableSize(size);
                            setCopyFeedback("");
                          }}
                        >
                          {size}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-sm">
                    <label htmlFor={reserveInputId}>
                      <span className="block">{t("reserveTables")}</span>
                      <span className={invalidReserve ? error : "text-xs text-muted-foreground"}>
                        {invalidReserve
                          ? t("invalidReserve")
                          : estimate.recommended < estimate.suggested
                            ? t("cappedSuggestion", {
                                value: format(estimate.suggested),
                                max: format(estimate.recommended),
                              })
                            : t("suggestion", { value: format(estimate.suggested) })}
                      </span>
                    </label>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="size-8 rounded-md border-slate-200 bg-white hover:bg-slate-100"
                        aria-label={t("decreaseReserve")}
                        disabled={estimate.reserveTables === 0}
                        onClick={() => stepReserve(-1)}
                      >
                        <Minus className="size-3.5" aria-hidden="true" />
                      </Button>
                      <input
                        id={reserveInputId}
                        className="h-8 w-9 rounded-md bg-transparent text-center text-base font-semibold tabular-nums focus-visible:outline-slate-500"
                        inputMode="numeric"
                        value={manual ?? String(estimate.recommended)}
                        aria-invalid={invalidReserve}
                        onChange={(event) => setManual(event.target.value)}
                        onBlur={() => {
                          if (manual?.trim() === "") setManual(null);
                        }}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="size-8 rounded-md border-slate-200 bg-white hover:bg-slate-100"
                        aria-label={t("increaseReserve")}
                        disabled={!Number.isSafeInteger(estimate.reserveTables + 1)}
                        onClick={() => stepReserve(1)}
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </section>
                <section
                  className="min-w-0 space-y-2.5 rounded-xl bg-slate-50 p-3 sm:p-4"
                  aria-label={t("planHeading")}
                >
                  <h3 className={heading}>{t("planHeading")}</h3>
                  <dl className="space-y-2">
                    <div>
                      <dt className="text-xs text-slate-600">{t("totalTables")}</dt>
                      <dd className="text-2xl font-semibold leading-tight tabular-nums text-black">
                        {invalidReserve ? "—" : tables(estimate.totalTables)}
                      </dd>
                      {!invalidReserve && (
                        <dd className="mt-1 text-xs tabular-nums text-slate-600">
                          {t("tableBreakdown", {
                            main: format(estimate.mainTables),
                            reserve: format(estimate.reserveTables),
                          })}
                        </dd>
                      )}
                    </div>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1.5 border-t pt-2">
                      <dt className="text-xs text-slate-600">{t("plannedCapacity")}</dt>
                      <dd className="text-right tabular-nums">
                        {invalidReserve ? (
                          <span className="text-lg font-semibold">—</span>
                        ) : capacity === null ? (
                          <span className="text-lg font-semibold">
                            {places(estimate.totalSeats)}
                          </span>
                        ) : (
                          <>
                            <span className="text-lg font-semibold">
                              {format(estimate.totalSeats)}
                            </span>{" "}
                            <span className="text-xs text-slate-600">/ {places(capacity)}</span>
                          </>
                        )}
                      </dd>
                      {capacity !== null && !invalidReserve && (
                        <dd className="col-span-2 space-y-1.5">
                          <div
                            className="flex h-2 overflow-hidden rounded-full bg-slate-200"
                            aria-hidden="true"
                          >
                            <span
                              className="shrink-0 bg-slate-700"
                              style={{
                                width: Math.min(100, (estimate.mainSeats / capacity) * 100) + "%",
                              }}
                            />
                            <span
                              className="shrink-0 bg-blue-500"
                              style={{
                                width:
                                  (Math.min(
                                    estimate.reserveSeats,
                                    Math.max(0, capacity - estimate.mainSeats),
                                  ) /
                                    capacity) *
                                    100 +
                                  "%",
                              }}
                            />
                          </div>
                          <p className="text-xs tabular-nums text-slate-600">
                            {t("capacityUsed", {
                              value: percent.format(estimate.totalSeats / capacity),
                            })}
                          </p>
                        </dd>
                      )}
                    </div>
                    {capacity !== null && !invalidReserve && (
                      <>
                        <div className="flex items-baseline justify-between gap-3 text-xs tabular-nums">
                          <dt>{t("remainingCapacity")}</dt>
                          <dd className="font-semibold text-emerald-800">
                            {places(remainingSeats)}
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-3 text-xs tabular-nums text-slate-600">
                          <dt>{t("additionalTables")}</dt>
                          <dd className="font-semibold text-slate-950">
                            {tables(additionalTables)}
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>
                  {mainOver && capacity !== null ? (
                    <p role="alert" className={error}>
                      {t("mainOver", { places: format(estimate.mainSeats - capacity) })}
                    </p>
                  ) : !invalidReserve && totalOver ? (
                    <p role="alert" className={error}>
                      {t("reserveOver", { tables: format(estimate.maximum ?? 0) })}
                    </p>
                  ) : estimate.maximum === 0 && capacity !== null ? (
                    <p role="status" className={warning}>
                      {t("noRoom", { places: format(capacity) })}
                    </p>
                  ) : !invalidVenue && !invalidReserve ? (
                    capacity === null ? (
                      <p className={warning}>
                        {t("verifyVenue", { places: format(estimate.totalSeats) })}
                      </p>
                    ) : (
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                        <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                        {t("fits")}
                      </p>
                    )
                  ) : null}
                </section>
              </div>
              {receptionId &&
                canManageReserve &&
                !hasDraft &&
                liveReceiving && (
                  <section
                    className={`mb-3 space-y-2.5 rounded-xl border p-3.5 text-xs ${
                      closedReserves.length > 0
                        ? "border-violet-200 bg-violet-50/70 text-violet-950"
                        : "border-amber-200 bg-amber-50/70 text-amber-950"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold">
                          {closedReserves.length > 0
                            ? `Đang đón khách · Bàn dự phòng đã chốt (${format(openedCommittedCount)}/${format(committedReserves.length)} đã mở)`
                            : committedReserves.length > 0
                              ? `Đã mở hết ${format(committedReserves.length)}/${format(committedReserves.length)} bàn dự phòng đã chốt với nhà hàng`
                              : "Chưa chốt bàn dự phòng trước tiệc (0/0)"}
                        </h3>
                        <p className="mt-0.5 text-xs opacity-85">
                          {closedReserves.length > 0
                            ? "Chỉ mở lần lượt đúng các bàn dự phòng đã thỏa thuận với nhà hàng. Mở bàn sẽ tự báo quầy lễ tân."
                            : "Hãy ưu tiên tận dụng ghế trống bàn khác, giải phóng ghế khách từ chối hoặc gộp bàn vắng trước khi phát sinh thêm mâm."}
                        </p>
                      </div>
                      {extraReserves.length > 0 && (
                        <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950">
                          Đã kê phát sinh: {format(extraReserves.length)} bàn
                        </span>
                      )}
                    </div>
                    {closedReserves.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-2 border-t border-violet-200/80 pt-2.5">
                        <span className="font-medium text-violet-900">Mở bàn dự phòng:</span>
                        {closedReserves.map((table) => (
                          <Button
                            key={table.id}
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 border-violet-300 bg-white text-xs text-violet-950 hover:bg-violet-100"
                            disabled={savingReserve}
                            onClick={() => void openClosedReserve(table.id, table.name)}
                          >
                            <Unlock className="mr-1 size-3.5 text-emerald-600" aria-hidden="true" />
                            Mở {table.name} ({table.capacity} ghế)
                          </Button>
                        ))}
                      </div>
                    ) : isOwner ? (
                      <div className="space-y-2 border-t border-amber-200/80 pt-2.5">
                        <label htmlFor={emergencyReasonId} className="block font-medium text-amber-950">
                          Kê phát sinh ngoài hợp đồng (chỉ Chủ tiệc — xác nhận đã báo nhà hàng):
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            id={emergencyReasonId}
                            type="text"
                            maxLength={300}
                            value={emergencyReason}
                            onChange={(event) => setEmergencyReason(event.target.value)}
                            placeholder="VD: Đã báo quản lý sảnh kê thêm 1 mâm 10 ghế"
                            className="h-9 min-w-[220px] flex-1 rounded-md border border-amber-300 bg-white px-3 text-xs text-foreground placeholder:text-slate-400 focus-visible:outline-amber-500"
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={
                              savingReserve ||
                              plan.tables.length >= 100 ||
                              !emergencyReason.trim()
                            }
                            onClick={() => void addAndOpenLiveReserve()}
                          >
                            <Plus className="mr-1 size-3.5" aria-hidden="true" />
                            {savingReserve
                              ? "Đang xử lý…"
                              : `Kê phát sinh 1 bàn (${format(tableSize)} ghế)`}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="border-t border-amber-200/80 pt-2 text-xs text-amber-900">
                        Chỉ chủ tiệc mới có thể kê thêm bàn phát sinh ngoài định mức dự phòng đã
                        chốt với nhà hàng.
                      </p>
                    )}
                  </section>
                )}
              <footer className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t bg-white px-4 py-2.5 sm:-mx-6 sm:px-6">
                <p className="min-w-0 basis-full text-xs text-muted-foreground sm:flex-1 sm:basis-auto">
                  {receptionId
                    ? "Bàn dự phòng dành cho khách vãng lai, không tham gia xếp bàn tự động."
                    : t("restaurantNote")}
                </p>
                {reserveFeedback && (
                  <p
                    role={reserveFailed ? "alert" : "status"}
                    className={reserveFailed ? error : "text-xs text-emerald-800"}
                  >
                    {reserveFeedback}
                  </p>
                )}
                {firstReserve && onLocateReserve && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-9 text-violet-900 hover:bg-violet-50"
                    onClick={() => {
                      setOpen(false);
                      onLocateReserve(firstReserve.id);
                    }}
                  >
                    {t("viewReserveTables")}
                  </Button>
                )}
                {copyFeedback && (
                  <p role="status" className="text-xs">
                    {copyFeedback}
                  </p>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ml-auto h-9 shrink-0 rounded-md border-slate-200 bg-white hover:bg-slate-100"
                  disabled={!showCopy}
                  onClick={() => void copyPlan()}
                >
                  <Copy className="size-3.5" aria-hidden="true" />
                  {t("copy")}
                </Button>
                {receptionId &&
                  canManageReserve &&
                  reception.data?.status === "ACTIVE" &&
                  !reception.data.receptionStartedAt && (
                    <Button
                      size="sm"
                      className="h-9 shrink-0 rounded-md"
                      type="button"
                      disabled={
                        savingReserve ||
                        !reserveChanged ||
                        invalidReserve ||
                        invalidVenue ||
                        totalOver ||
                        hasDraft ||
                        estimate.reserveTables > 100
                      }
                      onClick={() => void saveReserve()}
                    >
                      {savingReserve
                        ? "Đang lưu…"
                        : savedReserves.length
                          ? "Cập nhật bàn dự phòng"
                          : `Tạo ${format(estimate.reserveTables)} bàn dự phòng`}
                    </Button>
                  )}
              </footer>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
