"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, LockKeyhole, Settings2, X } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { Button } from "@/shared/ui/button";
import { trapDialogFocus } from "@/shared/lib/dialog-focus";
import {
  receptionKeys,
  receptionLabels,
  setReceptionRsvp,
  type Reception,
  type ReceptionRsvpWindow,
} from "@/shared/api/receptions";
import { phaseLabels, phaseTone } from "@/shared/lib/rsvp-lifecycle";
import { GuestRuleDialog, type GuestRuleNotice } from "@/shared/components/guest-rule-dialog";
import { isoToLocalDateTime, localDateTimeToIso } from "@/shared/lib/zoned-datetime";

function dateLabel(value: string | null | undefined, zone: string) {
  return value
    ? new Intl.DateTimeFormat("vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: zone,
      }).format(new Date(value))
    : "Chưa đặt";
}

export function ReceptionRsvpControl({
  weddingId,
  receptions,
  selectedId,
  onSelect,
  editable,
  onChanged,
  allowAll = true,
}: {
  weddingId: string;
  receptions: Reception[];
  selectedId: string;
  onSelect: (id: string) => void;
  editable: boolean;
  onChanged?: () => void;
  allowAll?: boolean;
}) {
  const { api } = useRuntime();
  const cache = useQueryClient();
  const [editing, setEditing] = useState<Reception | null>(null);
  const [notice, setNotice] = useState<GuestRuleNotice | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const visible = selectedId ? receptions.filter((r) => r.id === selectedId) : receptions;
  async function save(row: Reception, input: ReceptionRsvpWindow) {
    setBusy(true);
    try {
      const result = await setReceptionRsvp(api, weddingId, row.id, input);
      cache.setQueryData<Reception[]>(receptionKeys.list(weddingId), (current) =>
        current?.map((r) => (r.id === result.id ? result : r)),
      );
      cache.setQueryData(receptionKeys.detail(weddingId, result.id), result);
      await cache.invalidateQueries({ queryKey: receptionKeys.list(weddingId) });
      await cache.invalidateQueries({ queryKey: ["guest-planning"] });
      await cache.invalidateQueries({ queryKey: ["guest-planning-party", weddingId] });
      await cache.invalidateQueries({ queryKey: ["host-rsvp", weddingId] });
      onChanged?.();
      setSaved(
        `Đã cập nhật ${receptionLabels[row.type]}.${result.rsvpLocked ? " RSVP vẫn đang khóa." : ""}`,
      );
      return result;
    } finally {
      setBusy(false);
    }
  }
  function toggle(row: Reception) {
    const locked = !row.rsvpLocked;
    if (row.rsvpPhase === "CLOSED" || (!locked && row.rsvpPhase !== "LOCKED")) {
      setNotice({
        title: "Chưa thể mở lại RSVP",
        description:
          "Hãy kiểm tra giờ mở, gia hạn deadline và trạng thái tiệc trong Cài đặt RSVP trước khi mở lại.",
      });
      return;
    }
    setNotice({
      title: `${locked ? "Khóa RSVP" : "Mở lại RSVP"} ${receptionLabels[row.type]}?`,
      description: locked
        ? "Tất cả nhóm được mời vào tiệc này sẽ ngừng tự cập nhật phản hồi. Phản hồi tiếp theo được gửi thành yêu cầu để Couple xử lý. Các tiệc khác không bị ảnh hưởng."
        : "Các nhóm được mời có thể tự cập nhật phản hồi. Nhóm có khóa riêng vẫn giữ khóa riêng; các tiệc khác không đổi.",
      actionLabel: locked ? "Khóa toàn tiệc" : "Mở lại toàn tiệc",
      action: () => {
        void save(row, {
          expectedVersion: row.version,
          opensAt: row.rsvpOpensAt ?? null,
          deadline: row.rsvpDeadline,
          locked,
        }).catch((error) => {
          setNotice({
            title: "Không thể thay đổi RSVP",
            description:
              error instanceof Error ? error.message : "Hãy tải lại thông tin tiệc và thử lại.",
          });
        });
      },
    });
  }
  return (
    <section
      aria-label="Quản lý RSVP toàn tiệc"
      className="space-y-4 rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <CalendarClock className="size-5 text-primary" />
          RSVP toàn tiệc
        </h2>
        <label className="flex items-center gap-2 text-sm">
          Phạm vi xem
          <select
            aria-label="Phạm vi xem RSVP và khách mời"
            value={selectedId}
            onChange={(e) => onSelect(e.target.value)}
            className="rounded-xl border bg-card px-3 py-2"
          >
            {allowAll && <option value="">Tất cả tiệc · Toàn đám cưới</option>}
            {receptions.map((r) => (
              <option key={r.id} value={r.id}>
                {receptionLabels[r.type]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        {selectedId
          ? "Cài đặt áp dụng cho tất cả nhóm được mời vào tiệc đang chọn."
          : "Đang xem toàn đám cưới. Chọn một tiệc hoặc dùng nút ở từng thẻ để thay đổi RSVP."}
      </p>
      {saved && (
        <p role="status" className="text-sm text-emerald-800">
          {saved}
        </p>
      )}
      <div className={`grid gap-3 ${visible.length > 1 ? "lg:grid-cols-3" : ""}`}>
        {visible.map((row) => (
          <div
            key={row.id}
            className="flex flex-col justify-between gap-4 rounded-xl border bg-card p-4"
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{receptionLabels[row.type]}</h3>
                <span
                  className={`rounded-full border px-2 py-1 text-xs ${phaseTone(row.rsvpPhase ?? "NOT_OPEN")}`}
                >
                  {phaseLabels[row.rsvpPhase ?? "NOT_OPEN"]}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Mở từ: {dateLabel(row.rsvpOpensAt, row.timezone)}
              </p>
              <p className="text-xs text-muted-foreground">
                Hạn phản hồi: {dateLabel(row.rsvpDeadline, row.timezone)}
              </p>
              {row.rsvpLocked && row.rsvpPhase === "EXPIRED" && (
                <p className="text-xs text-amber-800">
                  Đang giữ khóa toàn tiệc. Gia hạn không tự gỡ khóa.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(row)}>
                <Settings2 className="mr-1 size-4" />
                {editable ? "Cài đặt RSVP" : "Xem cài đặt"}
              </Button>
              {editable && row.rsvpPhase !== "NOT_OPEN" && row.rsvpPhase !== "CLOSED" && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => toggle(row)}>
                  <LockKeyhole className="mr-1 size-4" />
                  {row.rsvpLocked ? "Mở lại toàn tiệc" : "Khóa toàn tiệc"}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
      {editing && (
        <RsvpWindowDialog
          key={`${editing.id}:${editing.version}`}
          row={editing}
          editable={editable}
          onClose={() => setEditing(null)}
          onSave={(input) => save(editing, input)}
        />
      )}
      <GuestRuleDialog notice={notice} onClose={() => setNotice(null)} />
    </section>
  );
}

function RsvpWindowDialog({
  row,
  editable,
  onClose,
  onSave,
}: {
  row: Reception;
  editable: boolean;
  onClose: () => void;
  onSave: (input: ReceptionRsvpWindow) => Promise<Reception>;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const [started] = useState(() =>
    Boolean(row.rsvpOpensAt && new Date(row.rsvpOpensAt).getTime() <= Date.now()),
  );
  const [mode, setMode] = useState(row.rsvpOpensAt ? (started ? "now" : "schedule") : "not-open");
  const [opens, setOpens] = useState(isoToLocalDateTime(row.rsvpOpensAt ?? null, row.timezone));
  const [deadline, setDeadline] = useState(isoToLocalDateTime(row.rsvpDeadline, row.timezone));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState<GuestRuleNotice | null>(null);
  const dirty =
    mode !== (row.rsvpOpensAt ? (started ? "now" : "schedule") : "not-open") ||
    opens !== isoToLocalDateTime(row.rsvpOpensAt ?? null, row.timezone) ||
    deadline !== isoToLocalDateTime(row.rsvpDeadline, row.timezone);
  const closed = row.rsvpPhase === "CLOSED";
  useEffect(() => {
    const prior = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      document.body.style.overflow = overflow;
      prior?.focus();
    };
  }, []);
  function close() {
    if (busy) return;
    if (!dirty) onClose();
    else
      setDiscard({
        title: "Bỏ cài đặt chưa lưu?",
        description: "Lịch RSVP đang nhập chưa được lưu.",
        actionLabel: "Bỏ thay đổi",
        action: onClose,
      });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const opensAt = started
        ? (row.rsvpOpensAt ?? null)
        : mode === "now"
          ? new Date().toISOString()
          : mode === "schedule"
            ? localDateTimeToIso(opens, row.timezone)
            : null;
      const due = deadline ? localDateTimeToIso(deadline, row.timezone) : null;
      if (mode === "schedule" && (!opensAt || new Date(opensAt).getTime() <= Date.now()))
        throw new Error("Hãy chọn giờ mở trong tương lai hoặc chọn Mở ngay.");
      if (opensAt && due && new Date(opensAt) >= new Date(due))
        throw new Error("Giờ mở phải trước hạn phản hồi.");
      await onSave({
        expectedVersion: row.version,
        opensAt,
        deadline: due,
        locked: row.rsvpLocked ?? false,
      });
      onClose();
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 409
          ? "Cài đặt đã thay đổi ở nơi khác. Nội dung đang nhập vẫn được giữ; đóng và mở lại cài đặt để lấy dữ liệu mới."
          : cause instanceof Error
            ? cause.message
            : "Không thể lưu cài đặt.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/30" onClick={close} />
      <dialog
        ref={panel}
        open
        aria-modal="true"
        aria-labelledby="rsvp-window-title"
        className="fixed inset-0 z-[60] m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border bg-card p-6 shadow-2xl"
        onKeyDown={(e) => {
          trapDialogFocus(e);
          if (e.key === "Escape" && !discard) close();
        }}
      >
        <header className="flex justify-between gap-3">
          <div>
            <h2 id="rsvp-window-title" className="text-xl font-semibold">
              Cài đặt RSVP
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{receptionLabels[row.type]}</p>
          </div>
          <Button variant="ghost" aria-label="Đóng cài đặt RSVP" onClick={close}>
            <X className="size-4" />
          </Button>
        </header>
        <p className="my-4 rounded-xl bg-primary/5 p-3 text-sm">
          Áp dụng cho toàn bộ nhóm được mời vào tiệc này. Không gửi email/SMS.
        </p>
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <fieldset disabled={!editable || closed || busy || started} className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">Mở nhận phản hồi</legend>
            {(
              [
                ["not-open", "Chưa mở"],
                ["now", "Mở ngay"],
                ["schedule", "Hẹn thời điểm"],
              ] as const
            ).map(([value, text]) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="rsvp-opening"
                  value={value}
                  checked={mode === value}
                  onChange={() => setMode(value)}
                />
                {text}
              </label>
            ))}
            {mode === "schedule" && (
              <label className="grid gap-1 text-sm">
                Thời điểm mở
                <input
                  required
                  type="datetime-local"
                  value={opens}
                  onChange={(e) => setOpens(e.target.value)}
                  className="rounded-xl border bg-background p-2"
                />
              </label>
            )}
          </fieldset>
          {started && (
            <p className="text-xs text-muted-foreground">
              RSVP đã mở từ {dateLabel(row.rsvpOpensAt, row.timezone)}. Dùng khóa toàn tiệc để tạm
              ngừng nhận phản hồi.
            </p>
          )}
          <label className="grid gap-2 text-sm font-semibold">
            Hạn phản hồi
            <input
              type="datetime-local"
              disabled={!editable || closed || busy}
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="rounded-xl border bg-background p-2 font-normal"
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Múi giờ: {row.timezone}. Sau hạn, thay đổi của khách được gửi thành yêu cầu để Couple xử
            lý.
          </p>
          {row.rsvpLocked && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              Tiệc đang khóa. Gia hạn không tự gỡ khóa; sau khi lưu, dùng Mở lại toàn tiệc.
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              {error}
            </p>
          )}
          <footer className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              Hủy
            </Button>
            {editable && !closed && (
              <Button type="submit" disabled={busy}>
                {busy ? "Đang lưu…" : "Lưu cài đặt"}
              </Button>
            )}
          </footer>
        </form>
      </dialog>
      <GuestRuleDialog notice={discard} onClose={() => setDiscard(null)} />
    </>
  );
}
