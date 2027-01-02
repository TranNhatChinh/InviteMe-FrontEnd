"use client";

import { useId, useState } from "react";
import { Bell, ChartColumn, ListOrdered, Presentation, X } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { Input } from "@/shared/ui/input";
import { groupLabels } from "@/shared/lib/planning-groups";
import { defaultPositionPriority, type SeatingPlan } from "../api/planning-seating.api";

export function SeatingInsights({
  plan,
  kind,
  onLocate,
  editable = false,
  saving = false,
  onReleaseDeclined,
  onOpenArrange,
  compact = false,
  menuItem = false,
  onAction,
}: {
  plan: SeatingPlan;
  kind: "attention" | "tools";
  onLocate: (tableId: string) => void;
  editable?: boolean;
  saving?: boolean;
  onReleaseDeclined?: (guestIds: string[]) => void;
  onOpenArrange?: () => void;
  compact?: boolean;
  menuItem?: boolean;
  onAction?: () => void;
}) {
  const id = useId();
  const [statsOpen, setStatsOpen] = useState(false);
  const [priorityOpen, setPriorityOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [side, setSide] = useState("all");
  const places = new Map(plan.places.map((place) => [place.id, place]));
  const guests = new Map(plan.guests.map((guest) => [guest.id, guest]));
  const assigned = new Map<string, string[]>();
  for (const assignment of plan.assignments) {
    const ids = assigned.get(assignment.tableId) ?? [];
    ids.push(assignment.guestId);
    assigned.set(assignment.tableId, ids);
  }
  const declined = plan.assignments.filter((a) => {
    const place = places.get(a.guestId);
    return (
      place &&
      !place.isCheckedIn &&
      (place.isDeclined || place.person?.attendanceStatus === "DECLINED")
    );
  });
  const maybe = plan.assignments.filter(
    (a) => places.get(a.guestId)?.person?.attendanceStatus === "MAYBE",
  );
  const waiting = plan.assignments.filter(
    (a) => places.get(a.guestId)?.person?.attendanceStatus === "WAITLISTED",
  );
  const attention = [...declined, ...maybe, ...waiting];
  const unused = declined.filter((a) => !places.get(a.guestId)?.person);
  const declinedGuests = declined.length - unused.length;
  const capacity = plan.tables.reduce((total, table) => total + table.capacity, 0);
  function groupNames(tableId: string) {
    return [
      ...new Set(
        (assigned.get(tableId) ?? [])
          .map((guestId) => {
            const place = places.get(guestId);
            return place ? guests.get(place.receptionInvitationId)?.group?.name : undefined;
          })
          .filter(Boolean),
      ),
    ].join(", ");
  }
  const filtered = plan.tables.filter(
    (table) =>
      (side === "all" || table.side === side) &&
      `${table.name} ${groupNames(table.id)}`
        .toLocaleLowerCase("vi")
        .includes(search.trim().toLocaleLowerCase("vi")),
  );
  function closePopover() {
    document.getElementById(id)?.hidePopover();
  }

  if (kind === "attention")
    return (
      <>
        <Button
          size="sm"
          variant="outline"
          popoverTarget={id}
          aria-label="Lưu ý xếp bàn"
          title="Lưu ý xếp bàn"
          className={
            compact
              ? `h-8 rounded-full px-2.5 text-xs ${
                  attention.length > 0
                    ? "border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100/70"
                    : ""
                }`
              : undefined
          }
        >
          <Bell className="size-3.5 text-amber-700" aria-hidden="true" />
          {!compact && <span>Lưu ý</span>}
          {attention.length > 0 && (
            <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900 tabular-nums">
              {attention.length}
            </span>
          )}
        </Button>
        <div
          id={id}
          popover="auto"
          className="fixed inset-auto right-4 top-24 z-50 m-0 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border bg-card p-4 text-foreground shadow-xl"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Lưu ý xếp bàn</h2>
            <Button variant="ghost" size="icon" aria-label="Đóng lưu ý" onClick={closePopover}>
              <X className="size-4" />
            </Button>
          </div>
          <p className="mb-3 text-xs text-muted-foreground">
            Cập nhật theo phản hồi RSVP mới nhất.
          </p>
          <div className="divide-y border-t text-sm">
            {declinedGuests > 0 && (
              <div className="py-3">
                <p className="font-medium text-red-800">{declinedGuests} khách đã từ chối</p>
                <p className="text-xs text-muted-foreground">Vẫn đang giữ chỗ tại bàn.</p>
                <p className="mt-1 text-xs text-red-700">Nên giải phóng ghế.</p>
              </div>
            )}
            {unused.length > 0 && (
              <div className="py-3">
                <p className="font-medium">{unused.length} chỗ dự phòng chưa đặt tên</p>
                <p className="text-xs text-muted-foreground">
                  Lời mời vẫn còn hiệu lực nhưng chưa cần giữ ghế tại bàn.
                </p>
              </div>
            )}
            {editable && declined.length > 0 && (onReleaseDeclined || onOpenArrange) && (
              <div className="flex flex-wrap gap-1.5 py-2.5">
                {onReleaseDeclined && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    className="h-8 border-red-200 bg-red-50/70 px-2.5 text-xs text-red-800 hover:bg-red-100"
                    onClick={() => {
                      closePopover();
                      onReleaseDeclined(declined.map((a) => a.guestId));
                    }}
                  >
                    Giải phóng ngay ({declined.length})
                  </Button>
                )}
                {onOpenArrange && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    className="h-8 px-2.5 text-xs"
                    onClick={() => {
                      closePopover();
                      onOpenArrange();
                    }}
                  >
                    Gỡ & xếp bù
                  </Button>
                )}
              </div>
            )}
            {maybe.length > 0 && (
              <div className="py-3">
                <p className="font-medium">{maybe.length} khách đang phân vân</p>
                <p className="text-xs text-muted-foreground">Giữ nguyên ghế đã xếp.</p>
              </div>
            )}
            {waiting.length > 0 && (
              <div className="py-3">
                <p className="font-medium">{waiting.length} khách trong danh sách chờ</p>
                <p className="text-xs text-muted-foreground">
                  Kiểm tra trạng thái trước khi bố trí chỗ.
                </p>
              </div>
            )}
            {!attention.length && <p className="py-3">Chưa có ghế cần lưu ý.</p>}
          </div>
          {attention.length > 0 && (
            <Button
              className="w-full"
              variant="outline"
              size="sm"
              onClick={() => {
                closePopover();
                const first = attention[0];
                if (first) onLocate(first.tableId);
              }}
            >
              Xem vị trí trên sơ đồ
            </Button>
          )}
        </div>
      </>
    );

  return (
    <>
      {menuItem ? (
        <>
          <button
            type="button"
            onClick={() => {
              onAction?.();
              setPriorityOpen(true);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <ListOrdered className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Ưu tiên xếp bàn</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onAction?.();
              setStatsOpen(true);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <ChartColumn className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Thống kê theo bàn</span>
          </button>
        </>
      ) : (
        <>
          <Button size="sm" variant="ghost" onClick={() => setPriorityOpen(true)}>
            <ListOrdered className="size-4" /> Ưu tiên xếp bàn
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setStatsOpen(true)}>
            <ChartColumn className="size-4" /> Thống kê
          </Button>
        </>
      )}
      <Modal
        open={priorityOpen}
        onClose={() => setPriorityOpen(false)}
        title="Thứ tự ưu tiên vị trí"
        size="small"
      >
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Nhóm khách được ưu tiên bố trí theo thứ tự từ trên xuống.
          </p>
          <div className="grid justify-items-center gap-1 rounded-lg bg-primary/10 p-3 text-xs text-primary">
            <Presentation className="size-5" /> SÂN KHẤU
          </div>
          <ol className="space-y-2 text-sm">
            {(plan.positionPriority ?? defaultPositionPriority).map((group, index) => (
              <li key={group} className="flex items-center gap-2">
                <span className="grid size-6 place-items-center rounded bg-muted text-xs">
                  {index + 1}
                </span>
                {groupLabels[group]}
                {index === 0 && (
                  <span className="ml-auto text-[10px] text-muted-foreground">
                    Ưu tiên cao nhất
                  </span>
                )}
              </li>
            ))}
          </ol>
        </div>
      </Modal>
      <Modal
        open={statsOpen}
        onClose={() => setStatsOpen(false)}
        title="Thống kê theo bàn"
        size="side"
      >
        <div className="space-y-4">
          <dl className="grid grid-cols-3 gap-3 text-xs text-muted-foreground">
            {[
              ["Tổng số bàn", plan.tables.length],
              ["Đã xếp", plan.assignments.length],
              ["Ghế trống", capacity - plan.assignments.length],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="mt-1 text-xl font-semibold text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
          <progress
            className="h-1.5 w-full accent-primary"
            value={plan.assignments.length}
            max={capacity || 1}
            aria-label="Tỷ lệ ghế đã xếp"
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm bàn hoặc nhóm khách…"
            aria-label="Tìm bàn hoặc nhóm khách"
          />
          <div className="flex gap-2">
            {[
              ["all", "Tất cả"],
              ["GROOM", "Nhà trai"],
              ["BRIDE", "Nhà gái"],
            ].map(([value, label]) => (
              <Button
                key={value}
                size="sm"
                variant={side === value ? "outline" : "ghost"}
                aria-pressed={side === value}
                onClick={() => setSide(value ?? "all")}
              >
                {label}
              </Button>
            ))}
          </div>
          <ul className="space-y-2">
            {filtered.map((table) => {
              const arrivalCount =
                plan.arrivalSeats?.filter((seat) => seat.tableId === table.id).length ?? 0;
              const count = (assigned.get(table.id)?.length ?? 0) + arrivalCount;
              const color = table.isReserve
                ? "bg-violet-400"
                : table.side === "BRIDE"
                  ? "bg-pink-300"
                  : "bg-sky-300";
              return (
                <li key={table.id}>
                  <button
                    className={`w-full rounded-xl border p-3 text-left hover:bg-muted ${
                      table.isReserve ? "border-dashed border-violet-300 bg-violet-50/50" : ""
                    }`}
                    onClick={() => {
                      setStatsOpen(false);
                      onLocate(table.id);
                    }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                          <span>{table.name}</span>
                          {table.isReserve ? (
                            <span className="rounded-full bg-violet-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              Dự phòng · {table.reserveOpenedAt ? "Đã mở" : "Chưa mở"}
                            </span>
                          ) : (
                            <span>· {groupNames(table.id) || "Chưa có nhóm"}</span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {table.isReserve
                            ? "Bàn dự phòng"
                            : table.side === "BRIDE"
                              ? "Nhà gái"
                              : table.side === "GROOM"
                                ? "Nhà trai"
                                : "Chưa phân phía"}
                        </p>
                      </div>
                      <div className="shrink-0 text-right text-xs">
                        <p className="font-semibold">
                          {count}/{table.capacity}
                        </p>
                        <p className="text-muted-foreground">
                          {count === table.capacity
                            ? "Đã đầy"
                            : `Còn ${table.capacity - count} ghế`}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex gap-0.5" aria-hidden="true">
                      {Array.from({ length: table.capacity }, (_, index) => (
                        <span
                          key={index}
                          className={`h-1 flex-1 rounded ${index < count ? color : "bg-muted"}`}
                        />
                      ))}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          {!filtered.length && (
            <p className="text-sm text-muted-foreground">Không tìm thấy bàn phù hợp.</p>
          )}
        </div>
      </Modal>
    </>
  );
}
