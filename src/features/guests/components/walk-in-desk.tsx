"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Armchair, Plus, UsersRound, X } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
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
  const openCount = tables.filter((t) => t.isOpen).length;
  const pageCount = Math.max(1, Math.ceil((query.data?.totalItems ?? 0) / 20));
  const errorText = error && (
    <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-900">
      {error}
    </p>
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

  if (query.isPending)
    return (
      <p role="status" className="p-4 text-sm">
        Đang tải sổ đón tiếp…
      </p>
    );
  if (query.isError)
    return (
      <p role="alert" className="p-4 text-sm">
        Chưa tải được sổ đón tiếp.{" "}
        <button className="underline" onClick={() => void query.refetch()}>
          Thử lại
        </button>
      </p>
    );

  return (
    <section className="space-y-4 p-4" aria-label="Sổ đón tiếp">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Khách vãng lai</h2>
          <p className="text-sm text-muted-foreground">
            Ghi nhận và bố trí bàn cho khách đến ngoài suất mời.
          </p>
        </div>
        <span className="text-sm font-semibold tabular-nums">
          {openCount}/{tables.length} bàn dự phòng đã mở
        </span>
      </header>
      {!selection && errorText}
      {!query.data?.isReceiving ? (
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
          Bắt đầu đón khách để tiếp nhận khách vãng lai và mở bàn dự phòng.
        </p>
      ) : (
        <form onSubmit={record} className="space-y-2">
          {people.map((person, index) => (
            <div className="flex items-end gap-2" key={person.id}>
              <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">
                {index === 0 ? "Tên khách" : `Tên người đi cùng ${index}`}
                <Input
                  id={`${nameInputPrefix}-${person.id}`}
                  maxLength={150}
                  placeholder="Có thể bổ sung sau"
                  value={person.name}
                  disabled={busy}
                  onChange={(event) => {
                    const name = event.target.value;
                    setPeople((current) =>
                      current.map((entry) => (entry.id === person.id ? { ...entry, name } : entry)),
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
                  <X aria-hidden />
                </Button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || people.length >= 50}
              onClick={addPerson}
            >
              <Plus aria-hidden /> Thêm người
            </Button>
            <Button type="submit" disabled={busy}>
              Ghi nhận
            </Button>
          </div>
        </form>
      )}
      <p className="text-sm tabular-nums text-muted-foreground">
        {query.data?.summary.walkInAdmittedPeople ?? 0} người đã tiếp nhận ·{" "}
        {query.data?.summary.waitingPeople ?? 0} người đang chờ
      </p>
      {tables.length > 0 && (
        <details className="rounded-lg border px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold">
            Bàn dự phòng ({tables.filter((t) => t.isOpen).length}/{tables.length} đã mở)
          </summary>
          <ul className="divide-y pt-1">
            {tables.map((table) => (
              <li
                key={table.id}
                className="flex min-h-12 items-center justify-between gap-3 py-1 text-sm"
              >
                <span>
                  <strong>{table.name}</strong> ·{" "}
                  {table.isOpen ? `Còn ${table.capacity - table.occupied} chỗ` : "Chưa mở"}
                </span>
                {!table.isOpen && query.data?.isReceiving && isWeddingWide("SEATING_EDIT") && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (
                        !window.confirm(
                          `Mở ${table.name} (${table.capacity} ghế)? Sau khi mở sẽ tính vào bàn đã sử dụng và không hoàn lại trạng thái chưa mở.`,
                        )
                      )
                        return;
                      void run(() => openReserveTable(api, weddingId, table.id));
                    }}
                  >
                    Mở bàn
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {(query.data?.items.length ?? 0) === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có khách trong sổ đón tiếp.</p>
      ) : (
        <ul className="divide-y rounded-lg border px-3">
          {query.data?.items.map((row) => {
            const table = tables.find((t) => t.id === row.tableId);
            const waiting = row.status === "WAITING";
            const admitted = row.status === "WALK_IN_ADMITTED";
            const status = table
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
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 break-words text-sm font-semibold">
                    <UsersRound className="size-4 shrink-0 text-violet-700" aria-hidden />
                    {row.guestName || "Chưa ghi tên"}{" "}
                    <span className="font-normal text-muted-foreground">
                      · {row.peopleCount} người
                    </span>
                  </p>
                  {(row.memberNames?.length ?? 0) > 1 && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {row.memberNames?.slice(1).join(", ")}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-muted-foreground">{status}</p>
                </div>
                {query.data?.isReceiving && waiting && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          changeArrival(api, weddingId, row, "NOT_ADMITTED", "Khách đã rời quầy"),
                        )
                      }
                    >
                      Khách đã rời
                    </Button>
                    {can("WALK_IN_MANAGE") && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void run(() => admitArrivalOnly(api, weddingId, row))}
                      >
                        Tiếp nhận tạm
                      </Button>
                    )}
                  </div>
                )}
                {query.data?.isReceiving && (waiting || admitted) && can("WALK_IN_MANAGE") && (
                  <Button
                    size="sm"
                    variant="outline"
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
                    Check-in chính thức
                  </Button>
                )}
                {query.data?.isReceiving && admitted && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setSelection(row);
                      setTableId(
                        openTables.find(
                          (table) =>
                            table.id !== row.tableId &&
                            table.capacity - table.occupied >= row.peopleCount,
                        )?.id ?? "",
                      );
                      setError("");
                    }}
                  >
                    <Armchair aria-hidden /> {table ? "Đổi bàn" : "Bố trí bàn"}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {pageCount > 1 && (
        <nav className="flex items-center justify-end gap-2 text-sm" aria-label="Trang sổ đón tiếp">
          <Button
            size="sm"
            variant="outline"
            disabled={page < 2 || busy}
            onClick={() => setPage(page - 1)}
          >
            Trước
          </Button>
          <span>
            {page}/{pageCount}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= pageCount || busy}
            onClick={() => setPage(page + 1)}
          >
            Sau
          </Button>
        </nav>
      )}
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
              Nhập họ tên của từng người để ghi nhận check-in.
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
            <div className="flex justify-end gap-2">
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
      {selection && (
        <Modal
          open
          onClose={() => {
            if (!busy) setSelection(null);
          }}
          title="Bố trí chỗ ngồi"
          className="max-w-[620px]! border-slate-200 bg-white text-slate-950 [font-family:var(--font-template)] [&>div]:px-4 [&>div]:pt-0 [&>div]:pb-4 sm:[&>div]:px-5 [&>header]:border-0 [&>header]:px-4 [&>header]:py-3 sm:[&>header]:px-5 [&>header>button]:size-8 [&_h2]:text-base"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold">{selection.guestName}</p>
              <p className="mt-1 text-xs text-slate-600">Khách vãng lai · Đã tiếp nhận</p>
            </div>
            <p className="shrink-0 text-sm font-semibold tabular-nums">
              {selection.peopleCount} người
            </p>
          </div>
          <div className="space-y-2 py-3">
            {errorText}
            {openTables.length ? (
              <fieldset>
                <legend className="mb-1 text-sm font-semibold">Bàn dự phòng đang sử dụng</legend>
                {openTables.map((table) => {
                  const remaining = table.capacity - table.occupied;
                  const current = table.id === selection.tableId;
                  const full = remaining < selection.peopleCount;
                  return (
                    <label
                      key={table.id}
                      className={`flex min-h-12 items-center gap-2.5 py-1 text-sm ${current || full ? "cursor-default text-slate-500" : "cursor-pointer"}`}
                    >
                      <input
                        type="radio"
                        name="reserve-table"
                        className="size-4 shrink-0 accent-slate-950"
                        checked={tableId === table.id}
                        onChange={() => setTableId(table.id)}
                        disabled={busy || current || full}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{table.name}</span>
                        <span className="block text-xs tabular-nums text-slate-600">
                          {table.occupied}/{table.capacity} chỗ đã sử dụng
                        </span>
                      </span>
                      <span
                        className={`shrink-0 text-xs tabular-nums ${current ? "text-slate-600" : full ? "text-red-700" : "text-emerald-800"}`}
                      >
                        {current ? "Bàn hiện tại" : full ? "Không đủ chỗ" : `Còn ${remaining} chỗ`}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            ) : (
              <p role="status" className="text-sm text-slate-600">
                Chưa có bàn dự phòng đã mở.
              </p>
            )}
          </div>
          <div className="space-y-2 border-t border-slate-200 pt-3">
            {closedTables.length > 0 && (
              <p className="text-xs text-slate-600">
                Bàn chưa mở: {closedTables.map((table) => table.name).join(", ")}. Liên hệ người
                điều phối nếu cần thêm bàn.
              </p>
            )}
            <Button
              type="button"
              className="h-9 w-full rounded-full bg-slate-950 text-white hover:bg-slate-800"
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
