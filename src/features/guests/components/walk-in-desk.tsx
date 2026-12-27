"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Armchair,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { ConfirmDialog } from "@/shared/feedback/confirm-dialog";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { ApiError } from "@/core/api/api-error";
import {
  admitArrival,
  assignArrivalTable,
  changeArrival,
  listArrivals,
  openReserveTable,
  recordArrival,
  type AdmitOptions,
  type Arrival,
} from "../api/reception-arrivals.api";
import {
  changeSeatingPlan,
  getSeatingPlan,
  seatingKey,
} from "../api/planning-seating.api";
import { reserveTableSizes, type ReserveTableSize } from "../utils/seating-reserve";
import { createDebouncedCallback } from "../utils/seating-search-and-undo";
import { WalkInOverrideForm } from "./walk-in-room";
import { filterArrivalsByTab, type WalkInFilterTab } from "../utils/check-in-counter";
import {
  arrivalErrorText,
  arrivalStatusText,
  companionNames,
  emptyWalkInText,
  seatedCount,
} from "../utils/walk-in";

export function WalkInDesk({ weddingId, receptionId }: { weddingId: string; receptionId: string }) {
  const { api, realtime } = useRuntime();
  const { can, isOwner, isWeddingWide } = usePermission();
  const cache = useQueryClient();
  const [page, setPage] = useState(1);
  const [filterTab, setFilterTab] = useState<WalkInFilterTab>("ALL");
  const [people, setPeople] = useState([{ id: 0, name: "" }]);
  const nextPerson = useRef(1);
  const nameInputPrefix = useId();
  const [requestId, setRequestId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selection, setSelection] = useState<Arrival | null>(null);
  const [tableId, setTableId] = useState("");
  const [newReserveSize, setNewReserveSize] = useState<ReserveTableSize>(10);
  const [emergencyPanelOpen, setEmergencyPanelOpen] = useState(false);
  const [emergencyReason, setEmergencyReason] = useState("");
  // What the server asked before letting this group in: a reason, or whether a same-named guest is someone else.
  const [question, setQuestion] = useState<{
    row: Arrival;
    options: AdmitOptions;
    capacity?: NonNullable<ApiError["capacity"]>;
  } | null>(null);

  const queryKey = ["reception-arrivals", weddingId, receptionId] as const;
  const query = useQuery({
    queryKey: [...queryKey, page],
    queryFn: ({ signal }) => listArrivals(api, weddingId, page, signal),
    refetchInterval: 10000,
  });

  useEffect(() => {
    const refreshArrivals = createDebouncedCallback(() => {
      void cache.invalidateQueries({
        queryKey: ["reception-arrivals", weddingId, receptionId],
      });
    }, 250);
    const stopRealtime = realtime.onPlanningChange((event) => {
      if (
        event.type === "ReceptionArrivalChanged" ||
        event.type === "PlanningSeatingChanged" ||
        (event.entityId === receptionId &&
          (event.type === "ReceptionStarted" ||
            event.type === "ReceptionFinalized" ||
            event.type === "ReceptionDataChanged"))
      ) {
        refreshArrivals.schedule();
      }
    });
    const onOnline = () => refreshArrivals.schedule();
    window.addEventListener("online", onOnline);
    return () => {
      refreshArrivals.cancel();
      stopRealtime();
      window.removeEventListener("online", onOnline);
    };
  }, [cache, realtime, receptionId, weddingId]);

  const tables = query.data?.reserveTables ?? [];
  const mainTables = query.data?.mainTables ?? [];
  const modalMainTables = selection
    ? mainTables.filter(
        (table) =>
          table.id === selection.tableId ||
          table.capacity - table.occupied > 0 ||
          (table.declinedSeated ?? 0) > 0,
      )
    : [];
  const openTables = tables.filter((table) => table.isOpen);
  const closedTables = tables.filter((table) => !table.isOpen);
  const selectedMainTable = selection
    ? mainTables.find((table) => {
        const needed = seatedCount(selection);
        const directFree = table.capacity - table.occupied;
        const declined = table.declinedSeated ?? 0;
        return table.id === tableId && table.id !== selection.tableId && directFree + declined >= needed;
      })
    : undefined;
  const selectedReserveTable = selection
    ? openTables.find(
        (table) =>
          table.id === tableId &&
          table.id !== selection.tableId &&
          table.capacity - table.occupied >= seatedCount(selection),
      )
    : undefined;
  const selectedTable = selectedMainTable ?? selectedReserveTable;
  const selectedNeedsDeclinedRelease = Boolean(
    selection &&
      selectedMainTable &&
      selectedMainTable.capacity - selectedMainTable.occupied < seatedCount(selection),
  );
  const canLetIn = can("WALK_IN_MANAGE");
  const pageCount = Math.max(1, Math.ceil((query.data?.totalItems ?? 0) / 20));
  const filteredItems = useMemo(
    () => filterArrivalsByTab(query.data?.items ?? [], filterTab),
    [filterTab, query.data?.items],
  );

  async function run(action: (markSaved: () => void) => Promise<unknown>) {
    let saved = false;
    setBusy(true);
    setError("");
    try {
      await action(() => (saved = true));
      await Promise.all([
        cache.invalidateQueries({ queryKey }),
        cache.invalidateQueries({ queryKey: seatingKey(weddingId, receptionId) }),
        cache.invalidateQueries({ queryKey: ["check-in-summary", weddingId] }),
      ]);
    } catch (cause) {
      setError(arrivalErrorText(cause, saved));
      await query.refetch();
    } finally {
      setBusy(false);
    }
  }

  function chooseTable(row: Arrival) {
    setSelection(row);
    const needed = seatedCount(row);
    const directMain = mainTables.find(
      (table) => table.id !== row.tableId && table.capacity - table.occupied >= needed,
    );
    const replaceableMain = mainTables.find(
      (table) =>
        table.id !== row.tableId &&
        table.capacity - table.occupied + (table.declinedSeated ?? 0) >= needed,
    );
    const openReserve = openTables.find(
      (table) => table.id !== row.tableId && table.capacity - table.occupied >= needed,
    );
    setTableId((directMain ?? replaceableMain ?? openReserve)?.id ?? "");
    setError("");
  }

  async function admit(row: Arrival, options: AdmitOptions = {}) {
    try {
      const admitted = await admitArrival(
        api,
        weddingId,
        row,
        row.linkedGuestId,
        false,
        undefined,
        options,
      );
      setQuestion(null);
      if ((mainTables.length > 0 || openTables.length > 0) && !admitted.tableId)
        chooseTable(admitted);
    } catch (cause) {
      if (!(cause instanceof ApiError)) throw cause;
      if (cause.backendCode === "WALK_IN_DUPLICATE_GUEST" && !options.confirmDifferentPerson)
        setQuestion({ row, options });
      else if (cause.capacity?.canOverride && !options.capacityOverrideReason)
        setQuestion({ row, options, capacity: cause.capacity });
      else throw cause;
    }
  }

  function answer(options: AdmitOptions) {
    if (!question) return;
    void run(() => admit(question.row, { ...question.options, ...options }));
  }

  function setGroupSize(count: number) {
    setPeople((current) => {
      if (count <= current.length) return current.slice(0, count);
      const added = Array.from({ length: count - current.length }, () => ({
        id: nextPerson.current++,
        name: "",
      }));
      return [...current, ...added];
    });
    setRequestId(undefined);
  }

  function addPerson() {
    const id = nextPerson.current++;
    setPeople((current) => [...current, { id, name: "" }]);
    setRequestId(undefined);
    requestAnimationFrame(() => document.getElementById(`${nameInputPrefix}-${id}`)?.focus());
  }

  function record(event: FormEvent) {
    event.preventDefault();
    const names = people.map((person) => person.name.trim());
    const guestName = names.find(Boolean) ?? "";
    const id = requestId ?? crypto.randomUUID();
    setRequestId(id);
    void run(async (markSaved) => {
      const row = await recordArrival(api, weddingId, {
        id,
        guestName,
        peopleCount: names.length,
        memberNames: names,
      });
      markSaved();
      setPeople([{ id: 0, name: "" }]);
      setRequestId(undefined);
      setPage(1);
      // Without the permission the group waits in the list for someone who has it.
      if (canLetIn) await admit(row);
    });
  }

  if (query.isPending) {
    return (
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="h-72 animate-pulse rounded-3xl bg-muted/60 lg:col-span-5" />
        <div className="h-72 animate-pulse rounded-3xl bg-muted/60 lg:col-span-7" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <p
        role="alert"
        className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
      >
        Chưa tải được danh sách khách vãng lai.{" "}
        <button
          type="button"
          className="font-semibold underline"
          onClick={() => void query.refetch()}
        >
          Thử lại
        </button>
      </p>
    );
  }

  const isReceiving = Boolean(query.data?.isReceiving);
  const room = query.data?.walkInRoom;

  return (
    <section className="grid items-start gap-5 lg:grid-cols-12" aria-label="Khách vãng lai">
      {/* LEFT COLUMN (5/12): Quick Walk-in Form + Visual Reserve Tables */}
      <div className="space-y-4 lg:col-span-5">
        <div className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-2xs">
          <header>
            <h2 className="text-base font-semibold text-foreground">Thêm khách vãng lai</h2>
            {isReceiving && room !== undefined && (
              <p
                className={`mt-1 text-sm font-semibold tabular-nums ${
                  room === null || room > 0 ? "text-emerald-700" : "text-amber-800"
                }`}
              >
                {room === null
                  ? "Không giới hạn sức chứa"
                  : room > 0
                    ? `Còn ${room} chỗ cho khách vãng lai`
                    : room === 0
                      ? "Hết chỗ dư, phần còn lại giữ cho khách đã xác nhận"
                      : `Đang vượt ${-room} chỗ, tính cả khách đã xác nhận chưa tới`}
              </p>
            )}
          </header>

          {!selection && !question && error && (
            <p
              role="alert"
              className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </p>
          )}

          {!isReceiving ? (
            <p className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-950">
              Bấm <strong>Bắt đầu đón khách</strong> để nhận khách vãng lai và mở bàn dự phòng.
            </p>
          ) : (
            <form onSubmit={record} className="space-y-3">
              {/* Quick Party Size Chips */}
              <div
                role="group"
                aria-labelledby={`${nameInputPrefix}-size`}
                className="grid grid-cols-4 gap-2"
              >
                <span
                  id={`${nameInputPrefix}-size`}
                  className="col-span-4 text-sm font-medium text-foreground"
                >
                  Mấy người?
                </span>
                {[1, 2, 3, 4].map((count) => {
                  const active = people.length === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      disabled={busy}
                      aria-pressed={active}
                      onClick={() => setGroupSize(count)}
                      className={`min-h-10 rounded-xl border text-sm font-medium tabular-nums transition ${
                        active
                          ? "border-primary-hover bg-primary/10 text-primary-hover"
                          : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                      }`}
                    >
                      {count} người
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2">
                {people.map((person, index) => (
                  <div className="flex items-end gap-2" key={person.id}>
                    <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium text-foreground">
                      {index === 0 ? "Tên khách chính" : `Người đi cùng ${index}`}
                      <Input
                        id={`${nameInputPrefix}-${person.id}`}
                        maxLength={150}
                        placeholder="Không bắt buộc"
                        value={person.name}
                        disabled={busy}
                        className="h-10 rounded-xl"
                        onChange={(event) => {
                          const name = event.target.value;
                          setPeople((current) =>
                            current.map((entry) =>
                              entry.id === person.id ? { ...entry, name } : entry,
                            ),
                          );
                          setRequestId(undefined);
                        }}
                      />
                    </label>
                    {index > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Bỏ ô tên người đi cùng ${index}`}
                        disabled={busy}
                        onClick={() => {
                          setPeople((current) => current.filter((entry) => entry.id !== person.id));
                          setRequestId(undefined);
                        }}
                      >
                        <X className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-xl text-xs"
                  disabled={busy || people.length >= 50}
                  onClick={addPerson}
                >
                  <Plus className="mr-1 size-3.5" aria-hidden="true" />
                  Thêm người
                </Button>
                <Button type="submit" size="sm" className="rounded-xl px-5" disabled={busy}>
                  <UserPlus className="mr-1.5 size-3.5" aria-hidden="true" />
                  {`${canLetIn ? "Cho vào" : "Thêm vào danh sách"} (${people.length})`}
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Visual Reserve Tables Card */}
        {(tables.length > 0 ||
          (isReceiving && isWeddingWide("SEATING_EDIT") && isWeddingWide("SEATING_VIEW"))) && (() => {
          const committedTables = tables.filter((item) => !item.isExtraEmergency);
          const extraTables = tables.filter((item) => item.isExtraEmergency);
          const openedCommitted = committedTables.filter((item) => item.isOpen).length;
          const hasUnopenedReserve = tables.some((item) => !item.isOpen);
          return (
          <div className="space-y-3 rounded-3xl border border-border bg-card p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">Bàn dự phòng</h3>
              <div className="flex items-center gap-1.5 text-xs font-medium tabular-nums">
                <span className="text-muted-foreground">
                  {openedCommitted}/{committedTables.length} đã chốt
                </span>
                {extraTables.length > 0 && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    +{extraTables.length} phát sinh
                  </span>
                )}
              </div>
            </div>

            {tables.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-amber-200 bg-amber-50/50 px-3 py-2.5 text-xs text-amber-950">
                Chưa chốt bàn dự phòng trước tiệc (0/0). Nếu hết chỗ và đã xác nhận với nhà hàng,
                chủ tiệc có thể kê phát sinh bên dưới.
              </p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
                {tables.map((table) => {
                  const remaining = Math.max(0, table.capacity - table.occupied);
                  const pct =
                    table.capacity > 0
                      ? Math.min(100, Math.round((table.occupied / table.capacity) * 100))
                      : 0;
                  return (
                    <div
                      key={table.id}
                      className={`rounded-2xl border p-3 ${
                        table.isExtraEmergency
                          ? "border-amber-200 bg-amber-50/40"
                          : table.isOpen
                            ? "border-emerald-200/80 bg-emerald-50/30"
                            : "border-border bg-muted/20"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {table.isOpen ? (
                            <Unlock
                              className="size-3.5 shrink-0 text-emerald-600"
                              aria-hidden="true"
                            />
                          ) : (
                            <Lock
                              className="size-3.5 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate text-sm font-semibold text-foreground">
                            {table.name}
                          </span>
                          {table.isExtraEmergency && (
                            <span
                              title={table.emergencyReserveReason ?? undefined}
                              className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900"
                            >
                              Phát sinh
                            </span>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {table.isOpen ? (
                            <span className="text-xs font-semibold tabular-nums text-emerald-700">
                              Còn {remaining}/{table.capacity} chỗ
                            </span>
                          ) : isReceiving && isWeddingWide("SEATING_EDIT") ? (
                            <ConfirmDialog
                              trigger={
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="rounded-full px-3 text-xs"
                                  disabled={busy}
                                >
                                  Mở bàn
                                </Button>
                              }
                              title={`Mở ${table.name}?`}
                              description={`Mở ${table.name} (${table.capacity} ghế) trong định mức bàn dự phòng đã chốt với nhà hàng. Bạn vẫn có thể xóa nếu bàn còn trống 0 khách.`}
                              cancelLabel="Quay lại"
                              confirmLabel="Xác nhận mở bàn"
                              onConfirm={() =>
                                void run(() => openReserveTable(api, weddingId, table.id))
                              }
                            />
                          ) : (
                            <span className="text-xs text-muted-foreground">Chưa mở</span>
                          )}
                          {table.occupied === 0 &&
                            isWeddingWide("SEATING_EDIT") &&
                            isWeddingWide("SEATING_VIEW") && (
                              <ConfirmDialog
                                trigger={
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className="size-7 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                    aria-label={`Xóa ${table.name}`}
                                    title={`Xóa ${table.name}`}
                                    disabled={busy}
                                  >
                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                  </Button>
                                }
                                title={`Xóa bàn dự phòng ${table.name}?`}
                                description={`${table.name} hiện đang trống (0 khách) và sẽ bị gỡ khỏi sơ đồ.`}
                                cancelLabel="Giữ lại"
                                confirmLabel="Xóa bàn"
                                onConfirm={() =>
                                  void run(async () => {
                                    const currentPlan = await getSeatingPlan(
                                      api,
                                      weddingId,
                                      undefined,
                                      receptionId,
                                    );
                                    await changeSeatingPlan(
                                      api,
                                      weddingId,
                                      currentPlan.version,
                                      { action: "DELETE_TABLE", tableId: table.id },
                                      undefined,
                                      receptionId,
                                    );
                                  })
                                }
                              />
                            )}
                        </div>
                      </div>

                      {table.emergencyReserveReason && (
                        <p className="mt-1 truncate text-[11px] text-amber-900/80">
                          {table.emergencyReserveReason}
                        </p>
                      )}

                      {table.isOpen && (
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-emerald-100">
                          <span
                            className={`block h-full rounded-full ${
                              remaining === 0 ? "bg-amber-500" : "bg-emerald-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {isReceiving && !hasUnopenedReserve && (
              <div className="space-y-2 border-t border-border/70 pt-3">
                {committedTables.length > 0 && (
                  <p className="text-xs font-medium text-amber-900">
                    Đã mở hết toàn bộ bàn dự phòng đã chốt với nhà hàng.
                  </p>
                )}
                {isOwner && isWeddingWide("SEATING_EDIT") && isWeddingWide("SEATING_VIEW") ? (
                  !emergencyPanelOpen ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full rounded-xl border-amber-300 bg-amber-50/70 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                      disabled={busy}
                      onClick={() => setEmergencyPanelOpen(true)}
                    >
                      <Plus className="mr-1.5 size-3.5" aria-hidden="true" />
                      Kê phát sinh ngoài dự phòng (Chủ tiệc)
                    </Button>
                  ) : (
                    <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/60 p-3 text-xs">
                      <p className="font-semibold text-amber-950">
                        Kê phát sinh ngoài hợp đồng (đã xác nhận nhà hàng)
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-amber-900">Số ghế</span>
                        <div
                          className="inline-flex items-center gap-0.5 rounded-lg bg-white/80 p-0.5"
                          role="group"
                          aria-label="Số ghế mỗi bàn phát sinh"
                        >
                          {reserveTableSizes.map((size) => (
                            <button
                              key={size}
                              type="button"
                              aria-pressed={size === newReserveSize}
                              disabled={busy}
                              onClick={() => setNewReserveSize(size)}
                              className={`h-7 min-w-8 rounded-md px-2 text-xs font-medium tabular-nums transition-colors ${
                                size === newReserveSize
                                  ? "bg-amber-600 font-semibold text-white"
                                  : "text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {size}
                            </button>
                          ))}
                        </div>
                      </div>
                      <Input
                        value={emergencyReason}
                        maxLength={300}
                        disabled={busy}
                        onChange={(event) => setEmergencyReason(event.target.value)}
                        placeholder="VD: Đã báo quản lý sảnh kê thêm 1 mâm"
                        className="h-8 bg-white text-xs"
                      />
                      <div className="flex justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 bg-white text-xs"
                          disabled={busy}
                          onClick={() => {
                            setEmergencyPanelOpen(false);
                            setEmergencyReason("");
                          }}
                        >
                          Hủy
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 text-xs"
                          disabled={busy || !emergencyReason.trim()}
                          onClick={() =>
                            void run(async () => {
                              const currentPlan = await getSeatingPlan(
                                api,
                                weddingId,
                                undefined,
                                receptionId,
                              );
                              await changeSeatingPlan(
                                api,
                                weddingId,
                                currentPlan.version,
                                {
                                  action: "ADD_RESERVE_TABLE",
                                  tableCount: 1,
                                  capacity: newReserveSize,
                                  openImmediately: true,
                                  reason: emergencyReason.trim(),
                                },
                                undefined,
                                receptionId,
                              );
                              setEmergencyReason("");
                              setEmergencyPanelOpen(false);
                            })
                          }
                        >
                          Xác nhận kê & mở ({newReserveSize} ghế)
                        </Button>
                      </div>
                    </div>
                  )
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Chỉ chủ tiệc mới có thể kê thêm bàn phát sinh ngoài định mức dự phòng đã chốt.
                  </p>
                )}
              </div>
            )}
          </div>
          );
        })()}
      </div>

      {/* RIGHT COLUMN (7/12): Live Walk-in Arrival Queue */}
      <div className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-2xs lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800 tabular-nums">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {query.data?.summary.actualEntered ?? 0} người trong tiệc
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 font-semibold text-amber-900 tabular-nums">
              <Clock className="size-3.5" aria-hidden="true" />
              {query.data?.summary.waitingPeople ?? 0} đang chờ
            </span>
          </div>

          <div className="flex items-center gap-1 rounded-full bg-muted/60 p-1 text-xs font-medium">
            {(
              [
                ["ALL", "Tất cả"],
                ["WAITING", "Đang chờ"],
                ["ADMITTED", "Đã vào"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterTab(key)}
                className={`min-h-10 rounded-full px-3 transition sm:min-h-8 ${
                  filterTab === key
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-muted/20 px-4 py-12 text-center text-sm text-muted-foreground">
            {emptyWalkInText(filterTab)}
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredItems.map((row) => {
              const waiting = row.status === "WAITING";
              const admitted = row.status === "WALK_IN_ADMITTED";
              const companions = companionNames(row);
              const inside = admitted || (row.status === "OFFICIAL" && row.officialCheckedIn > 0);

              return (
                <li
                  key={row.id}
                  className={`rounded-2xl border p-4 transition ${
                    waiting
                      ? "border-amber-200/80 bg-amber-50/30"
                      : inside
                        ? "border-emerald-200/70 bg-emerald-50/20"
                        : "border-border bg-background"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 break-words text-sm font-semibold text-foreground">
                        <UsersRound
                          className="size-4 shrink-0 text-violet-700"
                          aria-hidden="true"
                        />
                        <span>{row.guestName || "Chưa ghi tên"}</span>
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                          {row.peopleCount} người
                        </span>
                      </p>
                      {companions.length > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Đi cùng: {companions.join(", ")}
                        </p>
                      )}
                      <p className="mt-1 text-xs font-medium text-foreground/80">
                        {arrivalStatusText(row, [...tables, ...mainTables])}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isReceiving && (waiting || admitted) && canLetIn && (
                        <Button
                          size="sm"
                          className="rounded-full px-3 text-xs"
                          disabled={busy}
                          onClick={() => void run(() => admit(row))}
                        >
                          <UserCheck className="mr-1 size-3.5" aria-hidden="true" />
                          {waiting ? "Cho vào" : "Check-in chính thức"}
                        </Button>
                      )}
                      {isReceiving && inside && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="rounded-full px-3 text-xs"
                          disabled={busy}
                          onClick={() => chooseTable(row)}
                        >
                          <Armchair
                            className="mr-1 size-3.5 text-primary-hover"
                            aria-hidden="true"
                          />
                          {row.tableId ? "Đổi bàn" : "Xếp bàn"}
                        </Button>
                      )}
                      {isReceiving && waiting && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="rounded-full px-2.5 text-xs text-muted-foreground hover:text-destructive"
                          disabled={busy}
                          onClick={() =>
                            void run(() =>
                              changeArrival(
                                api,
                                weddingId,
                                row,
                                "NOT_ADMITTED",
                                "Khách đã rời quầy",
                              ),
                            )
                          }
                        >
                          Đã rời
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {pageCount > 1 && (
          <nav
            className="flex items-center justify-end gap-2 pt-2 text-xs"
            aria-label="Trang danh sách khách vãng lai"
          >
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={page < 2 || busy}
              onClick={() => setPage(page - 1)}
            >
              Trước
            </Button>
            <span className="font-medium text-foreground">
              {page}/{pageCount}
            </span>
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={page >= pageCount || busy}
              onClick={() => setPage(page + 1)}
            >
              Sau
            </Button>
          </nav>
        )}
      </div>

      {/* Modal: The hall has no spare room */}
      {question?.capacity && (
        <Modal
          open
          onClose={() => !busy && setQuestion(null)}
          title={`Vẫn cho ${question.row.guestName || "nhóm khách này"} vào?`}
        >
          <WalkInOverrideForm
            capacity={question.capacity}
            busy={busy}
            error={error}
            onCancel={() => setQuestion(null)}
            onConfirm={(reason) => answer({ capacityOverrideReason: reason })}
          />
        </Modal>
      )}

      {/* Modal: Same name as an invited guest */}
      {question && !question.capacity && (
        <Modal
          open
          onClose={() => !busy && setQuestion(null)}
          title="Có phải cùng một người không?"
        >
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Danh sách khách đã có người tên <strong>{question.row.guestName}</strong>. Nếu đúng là
              khách đó, hãy check-in bằng lời mời của khách.
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await changeArrival(
                      api,
                      weddingId,
                      question.row,
                      "NOT_ADMITTED",
                      "Đã có lời mời, check-in bằng lời mời",
                    );
                    setQuestion(null);
                  })
                }
              >
                Cùng một người
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() => answer({ confirmDifferentPerson: true })}
              >
                Người khác, cho vào
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Assign Table (Main free/declined seats or Open Reserve Table) */}
      {selection && (
        <Modal
          open
          onClose={() => {
            if (!busy) setSelection(null);
          }}
          title="Xếp bàn cho khách vãng lai"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{selection.guestName}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Khách vãng lai · Đã vào</p>
              </div>
              <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary-hover tabular-nums">
                {seatedCount(selection)} người
              </span>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg bg-destructive/10 p-2.5 text-xs text-destructive"
              >
                {error}
              </p>
            )}

            {modalMainTables.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Bàn chính còn trống / có ghế khách từ chối
                </legend>
                <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                  {modalMainTables.map((table) => {
                    const needed = seatedCount(selection);
                    const directFree = Math.max(0, table.capacity - table.occupied);
                    const declined = table.declinedSeated ?? 0;
                    const effectiveFree = directFree + declined;
                    const current = table.id === selection.tableId;
                    const full = effectiveFree < needed;
                    const needsReplace = !full && directFree < needed;
                    const sideLabel =
                      table.side === "GROOM"
                        ? "Nhà trai"
                        : table.side === "BRIDE"
                          ? "Nhà gái"
                          : null;
                    return (
                      <label
                        key={table.id}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-sm transition ${
                          current || full
                            ? "cursor-default border-border/60 bg-muted/20 text-muted-foreground"
                            : tableId === table.id
                              ? "cursor-pointer border-primary bg-primary/5"
                              : "cursor-pointer border-border hover:border-primary/40"
                        }`}
                      >
                        <input
                          type="radio"
                          name="walkin-table"
                          className="size-4 shrink-0 accent-primary"
                          checked={tableId === table.id}
                          onChange={() => setTableId(table.id)}
                          disabled={busy || current || full}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 truncate font-semibold text-foreground">
                            <span>{table.name}</span>
                            {sideLabel && (
                              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {sideLabel}
                              </span>
                            )}
                          </span>
                          <span className="block text-xs tabular-nums text-muted-foreground">
                            {table.occupied}/{table.capacity} chỗ đã dùng
                            {declined > 0 ? ` · ${declined} ghế từ chối` : ""}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 text-xs font-semibold tabular-nums ${
                            current
                              ? "text-muted-foreground"
                              : full
                                ? "text-destructive"
                                : needsReplace
                                  ? "text-amber-700"
                                  : "text-emerald-700"
                          }`}
                        >
                          {current
                            ? "Bàn hiện tại"
                            : full
                              ? "Không đủ chỗ"
                              : needsReplace
                                ? `Gỡ ${needed - directFree} ghế từ chối`
                                : `Còn ${directFree} chỗ`}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {openTables.length ? (
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold uppercase tracking-wide text-violet-800">
                  Bàn dự phòng đã mở
                </legend>
                {openTables.map((table) => {
                  const remaining = table.capacity - table.occupied;
                  const current = table.id === selection.tableId;
                  const full = remaining < seatedCount(selection);
                  return (
                    <label
                      key={table.id}
                      className={`flex items-center gap-3 rounded-xl border p-3 text-sm transition ${
                        current || full
                          ? "cursor-default border-border/60 bg-muted/20 text-muted-foreground"
                          : tableId === table.id
                            ? "cursor-pointer border-violet-500 bg-violet-50/70"
                            : "cursor-pointer border-violet-200 hover:border-violet-400"
                      }`}
                    >
                      <input
                        type="radio"
                        name="walkin-table"
                        className="size-4 shrink-0 accent-primary"
                        checked={tableId === table.id}
                        onChange={() => setTableId(table.id)}
                        disabled={busy || current || full}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-foreground">
                          {table.name}
                        </span>
                        <span className="block text-xs tabular-nums text-muted-foreground">
                          {table.occupied}/{table.capacity} chỗ đã dùng
                        </span>
                      </span>
                      <span
                        className={`shrink-0 text-xs font-semibold tabular-nums ${
                          current
                            ? "text-muted-foreground"
                            : full
                              ? "text-destructive"
                              : "text-emerald-700"
                        }`}
                      >
                        {current ? "Bàn hiện tại" : full ? "Không đủ chỗ" : `Còn ${remaining} chỗ`}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            ) : (
              modalMainTables.length === 0 && (
                <p role="status" className="text-sm text-muted-foreground">
                  Chưa có bàn chính còn trống hoặc bàn dự phòng nào được mở.
                </p>
              )
            )}

            {closedTables.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Bàn dự phòng chưa mở: {closedTables.map((table) => table.name).join(", ")}.
              </p>
            )}

            <Button
              type="button"
              className="h-11 w-full rounded-xl"
              disabled={busy || !selectedTable}
              onClick={() => {
                if (!selectedTable) return;
                void run(async () => {
                  await assignArrivalTable(
                    api,
                    weddingId,
                    selection,
                    selectedTable.id,
                    selectedNeedsDeclinedRelease,
                  );
                  setSelection(null);
                });
              }}
            >
              {busy
                ? "Đang xếp…"
                : selectedTable
                  ? selectedNeedsDeclinedRelease
                    ? `Gỡ ghế từ chối & xếp ${seatedCount(selection)} khách vào ${selectedTable.name}`
                    : `Xếp ${seatedCount(selection)} khách vào ${selectedTable.name}`
                  : "Chọn bàn còn đủ chỗ"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full rounded-xl"
              disabled={busy}
              onClick={() => setSelection(null)}
            >
              Xếp bàn sau
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
