"use client";

import { useTranslation } from "react-i18next";
import { useId, useRef, useState } from "react";
import { ArrowLeftRight, GitMerge, Plus, Trash2, Unlock, X } from "lucide-react";
import { Avatar } from "@/shared/ui/avatar";
import { Chip } from "@/shared/ui/chip";
import { ActionMenu } from "@/shared/ui/action-menu";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { cn } from "@/shared/lib/utils";
import { trapDialogFocus } from "@/shared/lib/dialog-focus";
import { seatingCapacities, type SeatingPlan } from "../api/planning-seating.api";
import { queuePlaceName } from "./seating-queue";
import { SeatingArrivalMark, SeatingSeatBadge } from "./seating-seat-badge";

const attendanceLabels: Record<string, string> = {
  ATTENDING: "Đã xác nhận",
  PENDING: "Chưa xác nhận",
  MAYBE: "Phân vân",
  DECLINED: "Từ chối",
  WAITLISTED: "Đang chờ",
};
const groupColors = [
  "bg-sky-300",
  "bg-amber-300",
  "bg-violet-300",
  "bg-teal-300",
  "bg-indigo-300",
  "bg-orange-300",
];

export function SeatingTableDrawer({
  table,
  plan,
  editable,
  saving,
  onClose,
  onView,
  onMove,
  onSwap,
  onUnassign,
  onAssign,
  onSave,
  onDelete,
  onMergeInto,
  canOpenReserve = false,
  onOpenReserve,
  canLayout = false,
  saveError,
  draft = false,
}: {
  table: SeatingPlan["tables"][number];
  plan: SeatingPlan;
  editable: boolean;
  saving: boolean;
  onClose: () => void;
  onView: (guestId: string, seatNumber: number) => void;
  onMove: (guestId: string) => void;
  onSwap?: (guestId: string) => void;
  onUnassign: (guestId: string) => void;
  onAssign: (seatNumber: number) => void;
  onSave: (name: string, capacity: number, side?: "BRIDE" | "GROOM" | "UNSPECIFIED") => void;
  onDelete: () => void;
  onMergeInto?: (targetTableId: string) => void;
  canOpenReserve?: boolean;
  onOpenReserve?: () => void;
  canLayout?: boolean;
  saveError?: string;
  draft?: boolean;
}) {
  const { t } = useTranslation("guestPlanning", { keyPrefix: "layout" });
  const { t: draftText } = useTranslation("guestPlanning", { keyPrefix: "generation" });
  const { t: seatingText } = useTranslation("guestPlanning", { keyPrefix: "seating.legend" });
  const [side, setSide] = useState(table.side ?? "");
  const [name, setName] = useState(table.name);
  const [capacity, setCapacity] = useState(String(table.capacity));
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [confirmOpenReserve, setConfirmOpenReserve] = useState(false);
  const confirmationRef = useRef<HTMLDialogElement>(null);
  const id = useId();
  const members = plan.assignments.filter((a) => a.tableId === table.id);
  const arrivals = plan.arrivalSeats?.filter((seat) => seat.tableId === table.id) ?? [];
  const occupied = members.length + arrivals.length;
  const free = table.capacity - occupied;
  const mergeTargets =
    editable && !draft && !table.isReserve && occupied > 0 && onMergeInto
      ? plan.tables
          .filter((candidate) => {
            if (candidate.id === table.id) return false;
            if (candidate.isReserve && !candidate.reserveOpenedAt) return false;
            const cOccupied =
              plan.assignments.filter((a) => a.tableId === candidate.id).length +
              (plan.arrivalSeats?.filter((a) => a.tableId === candidate.id).length ?? 0);
            return candidate.capacity - cOccupied >= occupied;
          })
          .map((candidate) => {
            const cOccupied =
              plan.assignments.filter((a) => a.tableId === candidate.id).length +
              (plan.arrivalSeats?.filter((a) => a.tableId === candidate.id).length ?? 0);
            return { table: candidate, free: candidate.capacity - cOccupied };
          })
          .sort(
            (a, b) =>
              (a.table.isReserve ? 1 : 0) - (b.table.isReserve ? 1 : 0) ||
              (a.table.side === table.side ? 0 : 1) - (b.table.side === table.side ? 0 : 1) ||
              a.free - b.free ||
              a.table.name.localeCompare(b.table.name, "vi", { numeric: true }),
          )
      : [];
  const minimum = Math.max(1, ...members.map((a) => a.seatNumber));
  const number = Number(capacity);
  const capacityError =
    capacity && number < minimum
      ? `Đang có ${occupied} khách, bỏ xếp trước khi giảm${minimum > occupied ? ` (ghế cao nhất đang dùng: ${minimum})` : ""}.`
      : !seatingCapacities.some((value) => value === number)
        ? "Chọn số ghế được hỗ trợ: 8, 10 hoặc 12."
        : "";
  const dirty =
    name.trim() !== table.name ||
    number !== table.capacity ||
    (canLayout && side !== (table.side ?? ""));
  const valid = !!name.trim() && !capacityError;
  const rows = Array.from({ length: table.capacity }, (_, index) => {
    const seatNumber = index + 1;
    const assignment = members.find((a) => a.seatNumber === seatNumber);
    const place = plan.places.find((p) => p.id === assignment?.guestId);
    const guest = plan.guests.find((g) => g.id === place?.receptionInvitationId);
    const arrival = arrivals.find((person) => person.seatNumber === seatNumber);
    return { seatNumber, place, guest, arrival };
  });
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (editable && !saving && dirty && valid)
          onSave(
            name.trim(),
            number,
            canLayout ? (side === "BRIDE" || side === "GROOM" ? side : "UNSPECIFIED") : undefined,
          );
      }}
    >
      <header className="shrink-0 border-b border-foreground/10 px-5 pb-4 pt-5">
        {draft && (
          <p className="mb-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
            {draftText("draftDescription")}
          </p>
        )}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "mb-2 text-[11px] font-medium uppercase tracking-wider",
                table.isReserve ? "text-violet-700" : "text-muted-foreground",
              )}
            >
              {table.isReserve ? t("reserveTable") : "Thông tin bàn"}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="seating-details-title"
                data-drawer-heading
                tabIndex={-1}
                className="min-w-0 break-words font-display text-2xl outline-none"
              >
                {table.name}
              </h2>
              {table.isReserve && (
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    table.reserveOpenedAt
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-violet-100 text-violet-800",
                  )}
                >
                  {t(table.reserveOpenedAt ? "reserveOpen" : "reserveClosed")}
                </span>
              )}
              <Chip tone={occupied === table.capacity ? "success" : "neutral"}>
                {!occupied ? "Trống" : !free ? "Đầy" : `Còn ${free} chỗ`}
              </Chip>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 shrink-0 text-muted-foreground outline-none hover:bg-foreground/5 focus-visible:ring-1 focus-visible:ring-offset-0"
            aria-label="Đóng thông tin bàn ghế"
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <div
            role="progressbar"
            aria-label="Số chỗ đã xếp"
            aria-valuemin={0}
            aria-valuemax={table.capacity}
            aria-valuenow={occupied}
            aria-valuetext={`${occupied}/${table.capacity} chỗ đã xếp`}
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/5"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${(occupied / table.capacity) * 100}%` }}
            />
          </div>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            <strong className="font-semibold text-foreground">{occupied}</strong>/{table.capacity}{" "}
            chỗ
          </span>
        </div>
      </header>

      {saveError && (
        <p role="alert" className="px-5 py-2 text-sm text-destructive">
          {saveError}
        </p>
      )}
      <div className="shrink-0 border-b px-5 py-3 text-sm">
        {table.side ? t(table.side) : t("neutralSide")}
      </div>
      {table.isReserve && (
        <div className="space-y-2.5 border-b border-foreground/10 bg-violet-50/70 px-5 py-3 text-xs text-violet-950">
          <p>
            Bàn dự phòng được cấu hình đồng bộ tại mục <strong>Dự trù bàn tiệc</strong>.
            {table.reserveOpenedAt
              ? occupied > 0
                ? " Bàn đã mở và đang có khách; hãy chuyển hết khách sang bàn khác nếu cần xóa."
                : " Bàn đã mở nhưng đang trống (0 khách) — bạn có thể xóa ngay bên dưới nếu lỡ kê dư."
              : occupied > 0
                ? " Hãy chuyển khách ra khỏi bàn trước khi xóa."
                : " Bàn đang ở trạng thái chưa mở; bạn có thể mở hoặc xóa bên dưới."}
          </p>
          {!table.reserveOpenedAt && canOpenReserve && onOpenReserve && (
            <div className="rounded-xl border border-violet-200 bg-white p-3">
              {!confirmOpenReserve ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    Mở {table.name} ({table.capacity} ghế) để đón khách ngay?
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving}
                    onClick={() => setConfirmOpenReserve(true)}
                  >
                    <Unlock className="mr-1.5 size-3.5" aria-hidden="true" />
                    Mở bàn ngay
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Mở <strong>{table.name}</strong> sẽ tính là bàn đã sử dụng và không đóng lại
                    được. Hệ thống sẽ báo realtime cho quầy lễ tân.
                  </p>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={() => setConfirmOpenReserve(false)}
                    >
                      Hủy
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={saving}
                      onClick={() => {
                        setConfirmOpenReserve(false);
                        onOpenReserve();
                      }}
                    >
                      {saving ? "Đang mở…" : "Xác nhận mở bàn"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {editable && !table.isReserve && (
        <section
          className="border-b border-foreground/10 bg-white px-5 py-4"
          aria-labelledby={`${id}-edit`}
        >
          <h3 id={`${id}-edit`} className="mb-4 text-base font-semibold">
            Chỉnh sửa bàn
          </h3>
          <div className="space-y-4">
            {canLayout && (
              <label className="block text-sm">
                {t("side")}
                <select
                  aria-label={t("side")}
                  className="mt-1 block w-full rounded-lg border bg-background p-2"
                  disabled={saving}
                  value={side}
                  onChange={(event) => setSide(event.target.value)}
                >
                  <option value="" disabled={draft}>
                    {t("neutralSide")}
                  </option>
                  <option value="GROOM">{t("GROOM")}</option>
                  <option value="BRIDE">{t("BRIDE")}</option>
                </select>
              </label>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={`${id}-name`} className="text-[11px] text-muted-foreground">
                Tên bàn
              </Label>
              <Input
                id={`${id}-name`}
                name="name"
                aria-label="Sửa tên bàn"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                maxLength={100}
                disabled={saving}
                className="h-[46px] border-foreground/15 bg-white shadow-none"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-capacity`} className="text-[11px] text-muted-foreground">
                Số ghế
              </Label>
              <select
                id={`${id}-capacity`}
                aria-label="Số ghế"
                value={capacity}
                onChange={(event) => setCapacity(event.target.value)}
                disabled={saving}
                aria-invalid={!!capacityError}
                aria-describedby={capacityError ? `${id}-error` : undefined}
                className="h-[46px] w-full rounded-lg border border-foreground/15 bg-white px-3 text-sm shadow-none focus-visible:outline-2 focus-visible:outline-primary"
              >
                {!seatingCapacities.some((value) => value === number) && (
                  <option value={capacity} disabled>
                    {capacity} ghế — chọn lại số ghế hỗ trợ
                  </option>
                )}
                {seatingCapacities.map((value) => (
                  <option key={value} value={value} disabled={value < minimum}>
                    {t("seatOption", { count: value })}
                    {value < minimum ? " — đang có ghế đã xếp" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {capacityError && (
            <p id={`${id}-error`} role="alert" className="mt-2 text-[11px] text-destructive">
              {capacityError}
            </p>
          )}
        </section>
      )}

      <section
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary"
        aria-label="Danh sách ghế trong bàn"
        tabIndex={0}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-semibold">Danh sách ghế</h3>
          <span className="text-[11px] text-muted-foreground">{table.capacity} ghế</span>
        </div>
        <ol className="space-y-2">
          {rows.map(({ seatNumber, place, guest, arrival }, index) => {
            if (arrival)
              return (
                <li
                  key={seatNumber}
                  data-seat-number={seatNumber}
                  className="flex min-h-16 items-center gap-2 rounded-xl border border-violet-100 bg-white px-2.5 py-2"
                >
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground/5 text-[10px] tabular-nums text-muted-foreground">
                    {seatNumber}
                  </span>
                  <span className="size-6 shrink-0">
                    <SeatingSeatBadge name={arrival.guestName} status="WALK_IN" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className="block truncate text-xs font-semibold"
                      title={arrival.guestName}
                    >
                      {arrival.guestName}
                    </span>
                    <span className="block text-[10px] text-muted-foreground">
                      {seatingText("walkIn")}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-[10px] text-sky-800">
                    <SeatingArrivalMark />
                    {seatingText("arrived")}
                  </span>
                </li>
              );
            const assigned = !!place && !!guest;
            const placeholder = assigned && !place.person && place.position > 1;
            const personName = assigned ? queuePlaceName(place, guest) : "Ghế trống";
            const status = assigned
              ? (attendanceLabels[place.person?.attendanceStatus ?? "PENDING"] ?? "Chưa xác nhận")
              : "";
            const household =
              assigned && plan.places.filter((p) => p.receptionInvitationId === guest.id).length > 1
                ? `${guest.honorific ? guest.honorific.toLocaleLowerCase("vi") + " " : ""}${guest.recipientName}`
                : guest?.group?.name;
            const adjacent =
              assigned &&
              (rows[index - 1]?.guest?.id === guest.id || rows[index + 1]?.guest?.id === guest.id);
            const color = guest
              ? groupColors[
                  Array.from(guest.id).reduce((n, c) => n + c.charCodeAt(0), 0) % groupColors.length
                ]
              : undefined;
            return (
              <li
                key={seatNumber}
                data-seat-number={seatNumber}
                className={cn(
                  "relative flex min-h-16 items-center rounded-xl border border-foreground/10 bg-white transition-colors hover:bg-foreground/[0.025]",
                  !assigned && "border-dashed",
                )}
              >
                {adjacent && (
                  <span
                    aria-hidden="true"
                    className={cn("absolute bottom-3 left-0 top-3 w-0.5 rounded-full", color)}
                  />
                )}
                <button
                  type="button"
                  className="flex min-h-16 min-w-0 flex-1 items-center gap-2 rounded-xl px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                  aria-label={`Ghế ${seatNumber}, ${personName}${status ? `, ${status.toLocaleLowerCase("vi")}` : ""}${place?.isCheckedIn ? `, ${seatingText("arrived")}` : ""}`}
                  onClick={() => (assigned ? onView(place.id, seatNumber) : onAssign(seatNumber))}
                  disabled={!assigned && (!editable || saving)}
                >
                  <span
                    className="flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground/5 text-[10px] tabular-nums text-muted-foreground"
                    aria-hidden="true"
                  >
                    {seatNumber}
                  </span>
                  <Avatar name={personName} placeholder={placeholder || !assigned} />
                  <span className="min-w-0 flex-1">
                    <span
                      title={personName}
                      className={cn(
                        "block truncate text-xs font-semibold",
                        placeholder && "font-normal italic text-muted-foreground",
                        !assigned && "font-normal text-muted-foreground",
                      )}
                    >
                      {personName}
                    </span>
                    {household && (
                      <span
                        title={household}
                        className="mt-1 block truncate text-[10px] text-muted-foreground"
                      >
                        {household}
                      </span>
                    )}
                  </span>
                  {place?.isCheckedIn && (
                    <span className="flex shrink-0 items-center gap-1 text-[10px] text-sky-800">
                      <SeatingArrivalMark />
                      {seatingText("arrived")}
                    </span>
                  )}
                  {assigned && (
                    <Chip
                      tone={place.person?.attendanceStatus === "ATTENDING" ? "success" : "neutral"}
                      className="px-1.5 text-[9px]"
                    >
                      {status}
                    </Chip>
                  )}
                </button>
                {assigned ? (
                  <ActionMenu
                    label={`Thao tác ghế ${seatNumber}`}
                    disabled={saving}
                    items={[
                      { label: "Xem thông tin", onSelect: () => onView(place.id, seatNumber) },
                      {
                        label: "Chuyển chỗ",
                        onSelect: () => onMove(place.id),
                        disabled: !editable,
                      },
                      ...(onSwap && !draft
                        ? [
                            {
                              label: "Đổi chỗ với…",
                              onSelect: () => onSwap(place.id),
                              disabled: !editable,
                            },
                          ]
                        : []),
                      {
                        label: "Bỏ xếp",
                        onSelect: () => onUnassign(place.id),
                        disabled: !editable || place.isCheckedIn,
                        destructive: true,
                      },
                    ]}
                  />
                ) : (
                  editable && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mr-1 min-h-11 shrink-0 gap-1 px-2 text-[10px] text-muted-foreground hover:bg-foreground/5"
                      disabled={saving}
                      onClick={() => onAssign(seatNumber)}
                    >
                      <Plus aria-hidden="true" />
                      Xếp vào đây
                    </Button>
                  )
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <footer className="shrink-0 border-t border-foreground/10 bg-white px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {mergeTargets.length > 0 && onMergeInto && (
          <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 text-xs">
            {!mergeOpen ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setMergeTargetId(mergeTargets[0]?.table.id ?? "");
                  setMergeOpen(true);
                }}
                className="flex w-full items-center justify-between gap-2 font-medium text-emerald-900 hover:underline disabled:opacity-50"
              >
                <span className="inline-flex items-center gap-1.5">
                  <GitMerge className="size-3.5" aria-hidden="true" />
                  Gộp toàn bộ {occupied} khách sang bàn khác
                </span>
                <ArrowLeftRight className="size-3.5" aria-hidden="true" />
              </button>
            ) : (
              <div className="space-y-2">
                <label className="block font-medium text-emerald-950">
                  Chọn bàn đích còn đủ {occupied} ghế trống
                  <select
                    className="mt-1 block w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs text-foreground"
                    value={mergeTargetId}
                    disabled={saving}
                    onChange={(event) => setMergeTargetId(event.target.value)}
                  >
                    {mergeTargets.map(({ table: candidate, free: candidateFree }) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name} · còn {candidateFree} ghế
                        {candidate.isReserve ? " (Dự phòng)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex justify-end gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 bg-white px-2.5 text-xs"
                    disabled={saving}
                    onClick={() => setMergeOpen(false)}
                  >
                    Hủy
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    disabled={saving || !mergeTargetId}
                    onClick={() => {
                      if (!mergeTargetId) return;
                      setMergeOpen(false);
                      onMergeInto(mergeTargetId);
                    }}
                  >
                    Gộp ngay
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
        <div className="flex gap-2">
          {editable && !table.isReserve && (
            <Button type="submit" className="min-h-11 flex-1" disabled={saving || !dirty || !valid}>
              {saving ? "Đang lưu…" : draft ? draftText("applyDraftEdits") : "Lưu thay đổi"}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1 border-foreground/15 bg-white hover:bg-foreground/5"
            onClick={onClose}
          >
            Huỷ
          </Button>
        </div>
        {editable && (
          <div className="mt-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1 px-0 text-[11px] text-destructive hover:bg-transparent hover:text-destructive/80"
              disabled={saving || Boolean(table.isReserve && occupied > 0)}
              onClick={() => confirmationRef.current?.showModal()}
            >
              <Trash2 aria-hidden="true" />
              Xoá bàn
            </Button>
            {!!occupied && (
              <span className="text-[10px] text-muted-foreground">
                {table.isReserve
                  ? "Chuyển hết khách trước khi xoá bàn dự phòng"
                  : "Khách sẽ trở về danh sách chờ xếp"}
              </span>
            )}
          </div>
        )}
      </footer>

      <dialog
        ref={confirmationRef}
        onKeyDown={trapDialogFocus}
        onClose={(event) => event.stopPropagation()}
        onCancel={(event) => event.stopPropagation()}
        aria-labelledby={`${id}-delete-title`}
        aria-describedby={`${id}-delete-description`}
        className="fixed left-1/2 top-1/2 m-0 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl border border-foreground/10 bg-white p-5 text-foreground shadow-xl backdrop:bg-black/40"
      >
        <h3 id={`${id}-delete-title`} className="text-lg font-semibold">
          Xoá {table.name}?
        </h3>
        <p id={`${id}-delete-description`} className="mt-2 text-sm text-muted-foreground">
          Bàn sẽ bị xoá khỏi sơ đồ. Khách đang ngồi tại bàn sẽ trở về danh sách chờ xếp. Bạn có chắc
          muốn tiếp tục?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 border-foreground/15 bg-white"
            onClick={() => confirmationRef.current?.close()}
          >
            Giữ lại
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11"
            disabled={saving}
            onClick={() => {
              confirmationRef.current?.close();
              onDelete();
            }}
          >
            Xoá bàn
          </Button>
        </div>
      </dialog>
    </form>
  );
}
