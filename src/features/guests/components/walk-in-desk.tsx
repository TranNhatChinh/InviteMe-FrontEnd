"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Armchair,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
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
  admitArrivalOnly,
  assignArrivalTable,
  changeArrival,
  listArrivals,
  openReserveTable,
  recordArrival,
  type Arrival,
} from "../api/reception-arrivals.api";
import { seatingKey } from "../api/planning-seating.api";
import { filterArrivalsByTab, type WalkInFilterTab } from "../utils/check-in-counter";

const arrivalErrors: Record<string, string> = {
  TABLE_FULL: "Bàn vừa được xếp thêm khách và không còn đủ chỗ. Chọn bàn khác.",
  RESERVE_TABLE_CLOSED: "Bàn dự phòng chưa mở. Hãy chọn bàn đã mở.",
  ARRIVAL_CONCURRENCY_CONFLICT:
    "Bản ghi vừa thay đổi. Đóng và mở lại thao tác để dùng dữ liệu mới.",
  ARRIVAL_NOT_WAITING: "Bản ghi vừa được xử lý tại quầy khác.",
  CAPACITY_EXCEEDED: "Tiệc đã đủ người theo sức chứa.",
  WALK_INS_DISABLED: "Tiệc chưa bật tiếp nhận khách vãng lai.",
  RECEPTION_FINALIZED: "Tiệc đã kết thúc. Sổ đón tiếp chỉ còn để xem.",
};

export function WalkInDesk({ weddingId, receptionId }: { weddingId: string; receptionId: string }) {
  const { api, realtime } = useRuntime();
  const { can, isWeddingWide } = usePermission();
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
  const [official, setOfficial] = useState<Arrival | null>(null);
  const [officialNames, setOfficialNames] = useState<string[]>([]);
  const [tableId, setTableId] = useState("");

  const queryKey = ["reception-arrivals", weddingId, receptionId] as const;
  const query = useQuery({
    queryKey: [...queryKey, page],
    queryFn: ({ signal }) => listArrivals(api, weddingId, page, signal),
    refetchInterval: 10000,
  });

  useEffect(
    () =>
      realtime.onPlanningChange((event) => {
        if (
          event.type === "ReceptionArrivalChanged" ||
          (event.entityId === receptionId &&
            (event.type === "ReceptionStarted" ||
              event.type === "ReceptionFinalized" ||
              event.type === "ReceptionDataChanged"))
        ) {
          void cache.invalidateQueries({
            queryKey: ["reception-arrivals", weddingId, receptionId],
          });
        }
      }),
    [cache, realtime, receptionId, weddingId],
  );

  const tables = query.data?.reserveTables ?? [];
  const openTables = tables.filter((table) => table.isOpen);
  const closedTables = tables.filter((table) => !table.isOpen);
  const selectedTable = selection
    ? openTables.find(
        (table) =>
          table.id === tableId &&
          table.id !== selection.tableId &&
          table.capacity - table.occupied >= selection.peopleCount,
      )
    : undefined;
  const openCount = openTables.length;
  const pageCount = Math.max(1, Math.ceil((query.data?.totalItems ?? 0) / 20));
  const filteredItems = useMemo(
    () => filterArrivalsByTab(query.data?.items ?? [], filterTab),
    [filterTab, query.data?.items],
  );

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await Promise.all([
        cache.invalidateQueries({ queryKey }),
        cache.invalidateQueries({ queryKey: seatingKey(weddingId, receptionId) }),
        cache.invalidateQueries({ queryKey: ["check-in-summary", weddingId] }),
      ]);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? (arrivalErrors[cause.backendCode ?? ""] ??
              "Chưa thực hiện được. Kiểm tra quyền và thử lại.")
          : "Chưa kết nối được. Vui lòng thử lại.",
      );
      await query.refetch();
    } finally {
      setBusy(false);
    }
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
    const guestName = names[0] ?? "";
    const id = requestId ?? crypto.randomUUID();
    setRequestId(id);
    void run(async () => {
      await recordArrival(api, weddingId, {
        id,
        guestName,
        peopleCount: names.length,
        memberNames: names.every(Boolean) ? names : undefined,
      });
      setPeople([{ id: 0, name: "" }]);
      setRequestId(undefined);
      setPage(1);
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
        Chưa tải được sổ đón tiếp.{" "}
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

  return (
    <section className="grid items-start gap-5 lg:grid-cols-12" aria-label="Sổ đón tiếp">
      {/* LEFT COLUMN (5/12): Quick Walk-in Form + Visual Reserve Tables */}
      <div className="space-y-4 lg:col-span-5">
        <div className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-2xs">
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-foreground">Ghi nhận khách vãng lai</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Ghi nhanh nhóm khách đến ngoài suất mời và xếp bàn dự phòng.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 tabular-nums">
              <Armchair className="size-3" aria-hidden="true" />
              {openCount}/{tables.length} bàn mở
            </span>
          </header>

          {!selection && error && (
            <p
              role="alert"
              className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </p>
          )}

          {!isReceiving ? (
            <p className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-950">
              Bấm <strong>Bắt đầu đón khách</strong> trên thanh điều hành để bật tiếp nhận khách
              vãng lai và mở bàn dự phòng.
            </p>
          ) : (
            <form onSubmit={record} className="space-y-3">
              {/* Quick Party Size Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Số người nhanh:</span>
                {[1, 2, 3, 4].map((count) => {
                  const active = people.length === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      disabled={busy}
                      onClick={() => setGroupSize(count)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums transition ${
                        active
                          ? "border-primary bg-primary/10 text-primary"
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
                    <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-foreground">
                      {index === 0 ? "Tên khách chính" : `Người đi cùng ${index}`}
                      <Input
                        id={`${nameInputPrefix}-${person.id}`}
                        maxLength={150}
                        placeholder="Có thể bổ sung sau"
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
                  Ghi nhận ({people.length})
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Visual Reserve Tables Card */}
        {tables.length > 0 && (
          <div className="space-y-3 rounded-3xl border border-border bg-card p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">Bàn dự phòng</h3>
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {openCount}/{tables.length} đã mở
              </span>
            </div>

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
                      table.isOpen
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
                      </div>

                      {table.isOpen ? (
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-emerald-700">
                          Còn {remaining}/{table.capacity} chỗ
                        </span>
                      ) : isReceiving && isWeddingWide("SEATING_EDIT") ? (
                        <ConfirmDialog
                          trigger={
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 rounded-full px-3 text-xs"
                              disabled={busy}
                            >
                              Mở bàn
                            </Button>
                          }
                          title={`Mở ${table.name}?`}
                          description={`Mở ${table.name} (${table.capacity} ghế) để tiếp nhận khách vãng lai. Sau khi mở sẽ tính vào bàn đã sử dụng và không hoàn lại trạng thái chưa mở.`}
                          cancelLabel="Quay lại"
                          confirmLabel="Xác nhận mở bàn"
                          onConfirm={() =>
                            void run(() => openReserveTable(api, weddingId, table.id))
                          }
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground">Chưa mở</span>
                      )}
                    </div>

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
          </div>
        )}
      </div>

      {/* RIGHT COLUMN (7/12): Live Walk-in Arrival Queue */}
      <div className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-2xs lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800 tabular-nums">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {query.data?.summary.walkInAdmittedPeople ?? 0} đã tiếp nhận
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
                ["ADMITTED", "Đã tiếp nhận"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterTab(key)}
                className={`rounded-full px-3 py-1 transition ${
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
            Chưa có khách phù hợp trong sổ đón tiếp.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredItems.map((row) => {
              const table = tables.find((t) => t.id === row.tableId);
              const waiting = row.status === "WAITING";
              const admitted = row.status === "WALK_IN_ADMITTED";
              const statusText = table
                ? `${table.name} · Ghế ${row.seatNumbers?.join(", ")}`
                : admitted
                  ? "Đã tiếp nhận · Chưa bố trí bàn"
                  : waiting
                    ? "Chờ tiếp nhận"
                    : row.status === "NOT_ADMITTED"
                      ? "Không tiếp nhận"
                      : row.status === "EXCEPTION_ENTRY"
                        ? "Ngoại lệ đã vào"
                        : "Đã check-in chính thức";

              return (
                <li
                  key={row.id}
                  className={`rounded-2xl border p-4 transition ${
                    waiting
                      ? "border-amber-200/80 bg-amber-50/30"
                      : admitted || row.status === "OFFICIAL"
                        ? "border-emerald-200/70 bg-emerald-50/20"
                        : "border-border bg-background"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 break-words text-sm font-semibold text-foreground">
                        <UsersRound
                          className="size-4 shrink-0 text-violet-700"
                          aria-hidden="true"
                        />
                        <span>{row.guestName || "Chưa ghi tên"}</span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                          {row.peopleCount} người
                        </span>
                      </p>
                      {(row.memberNames?.length ?? 0) > 1 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Đi cùng: {row.memberNames?.slice(1).join(", ")}
                        </p>
                      )}
                      <p className="mt-1 text-xs font-medium text-foreground/80">{statusText}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isReceiving && waiting && can("WALK_IN_MANAGE") && (
                        <Button
                          size="sm"
                          className="h-8 rounded-full px-3 text-xs"
                          disabled={busy}
                          onClick={() => void run(() => admitArrivalOnly(api, weddingId, row))}
                        >
                          Tiếp nhận tạm
                        </Button>
                      )}
                      {isReceiving && admitted && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 rounded-full px-3 text-xs"
                          disabled={busy}
                          onClick={() => {
                            setSelection(row);
                            setTableId(
                              openTables.find(
                                (t) =>
                                  t.id !== row.tableId &&
                                  t.capacity - t.occupied >= row.peopleCount,
                              )?.id ?? "",
                            );
                            setError("");
                          }}
                        >
                          <Armchair className="mr-1 size-3.5 text-primary" aria-hidden="true" />
                          {table ? "Đổi bàn" : "Bố trí bàn"}
                        </Button>
                      )}
                      {isReceiving && (waiting || admitted) && can("WALK_IN_MANAGE") && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 rounded-full px-3 text-xs"
                          disabled={busy}
                          onClick={() => {
                            setOfficial(row);
                            setOfficialNames(
                              Array.from(
                                { length: row.peopleCount },
                                (_, index) =>
                                  row.memberNames?.[index] ?? (index === 0 ? row.guestName : ""),
                              ),
                            );
                            setError("");
                          }}
                        >
                          <UserCheck
                            className="mr-1 size-3.5 text-emerald-700"
                            aria-hidden="true"
                          />
                          Check-in chính thức
                        </Button>
                      )}
                      {isReceiving && waiting && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 rounded-full px-2.5 text-xs text-muted-foreground hover:text-destructive"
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
            aria-label="Trang sổ đón tiếp"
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

      {/* Modal: Official Check-in */}
      {official && (
        <Modal open onClose={() => !busy && setOfficial(null)} title="Check-in chính thức">
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (officialNames.some((name) => !name.trim())) return;
              void run(async () => {
                await admitArrival(
                  api,
                  weddingId,
                  official,
                  official.linkedGuestId,
                  false,
                  officialNames.map((name) => name.trim()),
                );
                setOfficial(null);
              });
            }}
          >
            <p className="text-sm text-muted-foreground">
              Nhập họ tên của từng người để ghi nhận check-in chính thức.
            </p>
            {officialNames.map((name, index) => (
              <label className="grid gap-1 text-sm" key={index}>
                Họ và tên người {index + 1}
                <Input
                  required
                  maxLength={150}
                  value={name}
                  disabled={busy}
                  onChange={(event) => {
                    const value = event.target.value;
                    setOfficialNames((current) =>
                      current.map((entry, i) => (i === index ? value : entry)),
                    );
                  }}
                />
              </label>
            ))}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setOfficial(null)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={busy || officialNames.some((name) => !name.trim())}>
                Xác nhận check-in
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Assign Reserve Table */}
      {selection && (
        <Modal
          open
          onClose={() => {
            if (!busy) setSelection(null);
          }}
          title="Bố trí bàn dự phòng"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{selection.guestName}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Khách vãng lai · Đã tiếp nhận
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
                {selection.peopleCount} người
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

            {openTables.length ? (
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Bàn dự phòng đã mở
                </legend>
                {openTables.map((table) => {
                  const remaining = table.capacity - table.occupied;
                  const current = table.id === selection.tableId;
                  const full = remaining < selection.peopleCount;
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
                        name="reserve-table"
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
              <p role="status" className="text-sm text-muted-foreground">
                Chưa có bàn dự phòng nào được mở.
              </p>
            )}

            {closedTables.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Bàn chưa mở: {closedTables.map((table) => table.name).join(", ")}.
              </p>
            )}

            <Button
              type="button"
              className="h-11 w-full rounded-xl"
              disabled={busy || !selectedTable}
              onClick={() => {
                if (!selectedTable) return;
                void run(async () => {
                  await assignArrivalTable(api, weddingId, selection, selectedTable.id);
                  setSelection(null);
                });
              }}
            >
              {busy
                ? "Đang bố trí…"
                : selectedTable
                  ? `Xếp ${selection.peopleCount} khách vào ${selectedTable.name}`
                  : "Chọn bàn còn đủ chỗ"}
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
