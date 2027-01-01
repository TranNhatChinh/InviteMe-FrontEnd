"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Settings, SlidersHorizontal, X } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { Button } from "@/shared/ui/button";
import { trapDialogFocus } from "@/shared/lib/dialog-focus";
import {
  receptionDisplayName,
  receptionKeys,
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

function compactDateLabel(value: string | null | undefined, zone: string) {
  if (!value) return "Chưa đặt";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Chưa đặt";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.hour}:${parts.minute} · ${parts.day}/${parts.month}/${parts.year}`;
}

function countdownParts(targetIso: string | null, nowMs: number) {
  if (!targetIso) return { days: "00", hours: "00", minutes: "00", seconds: "00", expired: false };
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) {
    return { days: "00", hours: "00", minutes: "00", seconds: "00", expired: false };
  }
  const diff = Math.max(0, targetMs - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    days: pad(days),
    hours: pad(hours),
    minutes: pad(minutes),
    seconds: pad(seconds),
    expired: targetMs <= nowMs,
  };
}

export function ReceptionRsvpControl({
  weddingId,
  receptions,
  editable,
  onChanged,
  detail = false,
  compact = false,
}: {
  weddingId: string;
  receptions: Reception[];
  editable: boolean;
  onChanged?: () => void;
  detail?: boolean;
  compact?: boolean;
}) {
  const { api } = useRuntime();
  const cache = useQueryClient();
  const [editing, setEditing] = useState<Reception | null>(null);
  const [notice, setNotice] = useState<GuestRuleNotice | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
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
      void cache.invalidateQueries({ queryKey: ["invitation-design", weddingId] });
      void cache.invalidateQueries({ queryKey: ["reception-resolved-preview", weddingId] });
      onChanged?.();
      setSaved(
        `Đã cập nhật ${receptionDisplayName(row)}.${result.rsvpLocked ? " RSVP vẫn đang khóa." : ""}`,
      );
      return result;
    } finally {
      setBusy(false);
    }
  }
  if (compact) {
    return (
      <section aria-label="Tình trạng RSVP theo tiệc" className="space-y-2">
        {saved && (
          <p role="status" className="text-sm text-emerald-700">
            {saved}
          </p>
        )}
        {receptions.map((row) => {
          const phase = row.rsvpPhase ?? "NOT_OPEN";
          const statusText =
            phase === "OPEN" ? "Đang nhận phản hồi" : (phaseLabels[phase] ?? "Chưa mở RSVP");
          return (
            <div
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 py-1"
            >
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm">
                <span className="font-semibold text-foreground">
                  {receptions.length > 1 ? `RSVP · ${receptionDisplayName(row)}` : "RSVP"}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${phaseTone(phase)}`}
                >
                  {statusText}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  Hạn: {compactDateLabel(row.rsvpDeadline, row.timezone)}
                </span>
                {row.rsvpLocked && row.rsvpPhase === "EXPIRED" && (
                  <span className="text-xs text-amber-800">
                    Đang giữ khóa toàn tiệc.
                  </span>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setEditing(row)}
                className="h-9 rounded-full px-4 text-sm font-medium"
              >
                <SlidersHorizontal className="mr-1.5 size-4" aria-hidden="true" />
                {editable ? "Cài đặt RSVP" : "Xem cài đặt RSVP"}
              </Button>
            </div>
          );
        })}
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
  return (
    <section
      aria-label={detail ? "Xác nhận tham dự" : "Tình trạng RSVP theo tiệc"}
      className={
        detail
          ? "space-y-4 rounded-2xl border bg-card p-4 sm:p-6"
          : "space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4"
      }
    >
      <h2
        className={
          detail
            ? "border-b border-border/60 pb-4 text-lg font-semibold"
            : "flex items-center gap-2 text-base font-semibold text-foreground"
        }
      >
        {!detail && <CalendarClock className="size-4 text-primary" />}
        {detail ? "Xác nhận tham dự" : "Tình trạng RSVP theo tiệc"}
      </h2>
      {saved && (
        <p role="status" className="text-sm text-emerald-800">
          {saved}
        </p>
      )}
      <div
        className={`grid gap-3 ${
          receptions.length === 2
            ? "md:grid-cols-2"
            : receptions.length >= 3
              ? "md:grid-cols-2 xl:grid-cols-3"
              : ""
        }`}
      >
        {receptions.map((row) => {
          const phase = row.rsvpPhase ?? "NOT_OPEN";
          return (
            <div
              key={row.id}
              className={
                detail
                  ? "grid justify-items-start gap-4"
                  : "flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3"
              }
            >
              <div className="min-w-0">
                {!detail && (
                  <h3 className="font-semibold text-foreground">{receptionDisplayName(row)}</h3>
                )}
                {detail ? (
                  <dl>
                    <dt className="text-sm text-muted-foreground">Hạn xác nhận</dt>
                    <dd className="mt-1 text-sm font-medium">
                      {dateLabel(row.rsvpDeadline, row.timezone)}
                    </dd>
                  </dl>
                ) : (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Hạn phản hồi: {dateLabel(row.rsvpDeadline, row.timezone)}
                  </p>
                )}
                {row.rsvpLocked && row.rsvpPhase === "EXPIRED" && (
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    Đang giữ khóa toàn tiệc. Gia hạn không tự gỡ khóa.
                  </p>
                )}
              </div>
              <div className={detail ? "contents" : "flex shrink-0 items-center gap-3"}>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${detail ? "-order-1" : ""} ${phaseTone(phase)}`}
                >
                  {row.rsvpPhase === "OPEN" && (
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full bg-emerald-500 animate-pulse"
                    />
                  )}
                  {phaseLabels[row.rsvpPhase ?? "NOT_OPEN"]}
                </span>
                {!detail && <span aria-hidden="true" className="h-5 w-px bg-border" />}
                {detail ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={busy}
                    onClick={() => setEditing(row)}
                  >
                    <Settings className="size-4" />
                    {editable ? "Cài đặt RSVP" : "Xem cài đặt RSVP"}
                  </Button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setEditing(row)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-primary underline underline-offset-2 hover:text-primary/80 disabled:opacity-50"
                  >
                    <Settings className="size-4" />
                    {editable ? "Cài đặt" : "Xem"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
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

export function RsvpWindowDialog({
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
  const [isOpen, setIsOpen] = useState(() => started && !row.rsvpLocked);
  const [allowExtra, setAllowExtra] = useState(row.allowAdditionalGuestRequests ?? true);
  const [deadline, setDeadline] = useState(isoToLocalDateTime(row.rsvpDeadline, row.timezone));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState<GuestRuleNotice | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const deadlineIso = (() => {
    if (!deadline) return null;
    try {
      return localDateTimeToIso(deadline, row.timezone);
    } catch {
      return null;
    }
  })();
  const countdown = countdownParts(deadlineIso, nowMs);
  const dirty =
    allowExtra !== (row.allowAdditionalGuestRequests ?? true) ||
    isOpen !== (started && !row.rsvpLocked) ||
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
      const opensAt = !started && isOpen ? new Date().toISOString() : (row.rsvpOpensAt ?? null);
      const unchanged = deadline === isoToLocalDateTime(row.rsvpDeadline, row.timezone);
      const due = unchanged
        ? row.rsvpDeadline
        : deadline
          ? localDateTimeToIso(deadline, row.timezone)
          : null;
      if (due && row.startsAt && Date.parse(due) > Date.parse(row.startsAt))
        throw new Error("Hạn phản hồi phải trước hoặc đúng giờ khai tiệc.");
      if (opensAt && due && Date.parse(opensAt) >= Date.parse(due))
        throw new Error("Hạn phản hồi phải sau thời điểm mở.");
      await onSave({
        expectedVersion: row.version,
        opensAt,
        deadline: due,
        locked: started ? !isOpen : Boolean(row.rsvpLocked && !isOpen),
        allowAdditionalGuestRequests: allowExtra,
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
        className="fixed inset-0 z-[60] m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border bg-card p-6 shadow-2xl"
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
            <p className="mt-1 text-sm text-muted-foreground">{receptionDisplayName(row)}</p>
          </div>
          <Button variant="ghost" aria-label="Đóng cài đặt RSVP" onClick={close}>
            <X className="size-4" />
          </Button>
        </header>
        <p className="my-4 rounded-xl bg-primary/5 p-3 text-sm">
          Áp dụng cho toàn bộ nhóm được mời vào tiệc này. Không gửi email/SMS.
        </p>
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <fieldset
            disabled={!editable || closed || busy}
            className="space-y-3 rounded-xl border p-3"
          >
            <legend className="px-1 text-sm font-semibold">Nhận phản hồi của tiệc</legend>
            <label className="flex items-start gap-2 text-sm">
              <input
                className="mt-1"
                type="radio"
                name="rsvp-lock"
                checked={isOpen}
                onChange={() => setIsOpen(true)}
              />
              <span className="flex-1">
                <span className="inline-flex items-center gap-2 font-medium">
                  Mở nhận phản hồi
                  {isOpen && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <span className="relative flex size-2">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                      </span>
                      Live
                    </span>
                  )}
                </span>
                <small className="mt-1 block text-muted-foreground">
                  Trong thời gian nhận RSVP, khách tự cập nhật phản hồi cho các thành viên trong lời mời.
                </small>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                className="mt-1"
                type="radio"
                name="rsvp-lock"
                checked={!isOpen}
                onChange={() => setIsOpen(false)}
              />
              <span>
                <span className="font-medium">Khóa — chỉ nhận yêu cầu chờ duyệt</span>
                <small className="mt-1 block text-muted-foreground">
                  Thay đổi chỉ có hiệu lực khi bạn duyệt.
                </small>
              </span>
            </label>
          </fieldset>
          {started && (
            <p className="text-xs text-muted-foreground">
              RSVP đã mở từ {dateLabel(row.rsvpOpensAt, row.timezone)}. Dùng khóa toàn tiệc để tạm
              ngừng nhận phản hồi.
            </p>
          )}
          <fieldset
            disabled={!editable || closed || busy}
            className="space-y-3 rounded-2xl border border-rose-100 bg-white p-4"
          >
            <span className="block text-sm font-semibold text-stone-900">
              Hạn phản hồi (tùy chọn)
            </span>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <input
                type="datetime-local"
                aria-label="Hạn xác nhận tham dự"
                value={deadline}
                onChange={(event) => setDeadline(event.target.value)}
                className="w-full flex-1 rounded-full border border-rose-200/90 bg-white px-4 py-2 text-sm text-stone-900 focus:border-[#a62b4c] focus:outline-none"
              />
              {deadlineIso && (
                <div
                  aria-label="Đếm ngược hạn phản hồi"
                  className="flex shrink-0 items-center justify-center gap-1.5 text-center"
                >
                  {(
                    [
                      [countdown.days, "Ngày"],
                      [countdown.hours, "Giờ"],
                      [countdown.minutes, "Phút"],
                      [countdown.seconds, "Giây"],
                    ] as const
                  ).map(([value, unit], idx) => (
                    <div key={unit} className="flex items-center gap-1.5">
                      {idx > 0 && (
                        <span className="pb-3.5 text-lg font-bold text-[#8f1d3d]">:</span>
                      )}
                      <div className="min-w-8">
                        <span className="block font-serif text-xl font-bold leading-none tabular-nums text-[#8f1d3d]">
                          {value}
                        </span>
                        <span className="mt-1 block text-[11px] text-stone-500">{unit}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs">
              {!closed && isOpen && !countdown.expired ? (
                <span className="relative flex size-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                </span>
              ) : (
                <span
                  className={`size-2 rounded-full ${
                    closed
                      ? "bg-rose-500"
                      : started || countdown.expired
                        ? "bg-amber-500"
                        : "bg-stone-400"
                  }`}
                />
              )}
              <span className="text-stone-600">
                {closed
                  ? "Đã đóng phản hồi"
                  : !started && !isOpen
                    ? "Chưa mở nhận phản hồi"
                    : !isOpen
                      ? "Đang khóa — chỉ nhận yêu cầu chờ duyệt"
                      : countdown.expired
                        ? "Đã hết hạn phản hồi"
                        : "Đang nhận phản hồi"}
              </span>
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={allowExtra}
              disabled={!editable || closed || busy}
              onChange={(event) => setAllowExtra(event.target.checked)}
            />
            Cho phép khách xin thêm người đi cùng (tự duyệt theo ngưỡng RSVP hoặc chờ bạn duyệt)
          </label>

          {started && !isOpen && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              Gia hạn không tự gỡ khóa. Nếu muốn nhận RSVP trở lại, chọn Mở nhận phản hồi và lưu.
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
