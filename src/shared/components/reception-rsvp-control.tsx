"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Settings, X } from "lucide-react";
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
  editable,
  onChanged,
}: {
  weddingId: string;
  receptions: Reception[];
  editable: boolean;
  onChanged?: () => void;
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
      onChanged?.();
      setSaved(
        `Đã cập nhật ${receptionLabels[row.type]}.${result.rsvpLocked ? " RSVP vẫn đang khóa." : ""}`,
      );
      return result;
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Tình trạng RSVP theo tiệc"
      className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4"
    >
      <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
        <CalendarClock className="size-4 text-primary" />
        Tình trạng RSVP theo tiệc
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
        {receptions.map((row) => (
          <div
            key={row.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3"
          >
            <div className="min-w-0">
              <h3 className="font-semibold text-foreground">{receptionLabels[row.type]}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Hạn phản hồi: {dateLabel(row.rsvpDeadline, row.timezone)}
              </p>
              {row.rsvpLocked && row.rsvpPhase === "EXPIRED" && (
                <p className="mt-0.5 text-[11px] text-amber-800">
                  Đang giữ khóa toàn tiệc. Gia hạn không tự gỡ khóa.
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${phaseTone(row.rsvpPhase ?? "NOT_OPEN")}`}
              >
                {row.rsvpPhase === "OPEN" && (
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-full bg-emerald-500 animate-pulse"
                  />
                )}
                {phaseLabels[row.rsvpPhase ?? "NOT_OPEN"]}
              </span>
              <span aria-hidden="true" className="h-5 w-px bg-border" />
              <button
                type="button"
                disabled={busy}
                onClick={() => setEditing(row)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary underline underline-offset-2 hover:text-primary/80 disabled:opacity-50"
              >
                <Settings className="size-4" />
                {editable ? "Cài đặt" : "Xem"}
              </button>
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
  const [mode, setMode] = useState(row.rsvpOpensAt ? (started ? "now" : "schedule") : "not-open");
  const [opens, setOpens] = useState(isoToLocalDateTime(row.rsvpOpensAt ?? null, row.timezone));
  const [deadline, setDeadline] = useState(isoToLocalDateTime(row.rsvpDeadline, row.timezone));
  const [locked, setLocked] = useState(row.rsvpLocked ?? false);
  const [inheritDeadline, setInheritDeadline] = useState(row.usesWeddingRsvpDeadline ?? false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState<GuestRuleNotice | null>(null);
  const dirty =
    locked !== (row.rsvpLocked ?? false) ||
    inheritDeadline !== (row.usesWeddingRsvpDeadline ?? false) ||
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
      const due = inheritDeadline
        ? null
        : deadline === isoToLocalDateTime(row.rsvpDeadline, row.timezone)
          ? row.rsvpDeadline
          : deadline
            ? localDateTimeToIso(deadline, row.timezone)
            : null;
      const effectiveDue = inheritDeadline ? (row.weddingRsvpDeadline ?? null) : due;
      if (mode === "schedule" && (!opensAt || new Date(opensAt).getTime() <= Date.now()))
        throw new Error("Hãy chọn giờ mở trong tương lai hoặc chọn Mở ngay.");
      if (opensAt && effectiveDue && new Date(opensAt) >= new Date(effectiveDue))
        throw new Error("Giờ mở phải trước hạn phản hồi.");
      await onSave({
        expectedVersion: row.version,
        opensAt,
        deadline: due,
        locked,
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
                checked={!locked}
                onChange={() => setLocked(false)}
              />
              <span>
                Mở nhận phản hồi
                <small className="mt-1 block text-muted-foreground">
                  Trong thời gian nhận RSVP, khách tự cập nhật phản hồi trong số suất đã cấp.
                </small>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                className="mt-1"
                type="radio"
                name="rsvp-lock"
                checked={locked}
                onChange={() => setLocked(true)}
              />
              <span>
                Khóa — chỉ nhận yêu cầu chờ duyệt
                <small className="mt-1 block text-muted-foreground">
                  Khách vẫn gửi được yêu cầu; RSVP và số người đi chỉ đổi sau khi Couple duyệt.
                </small>
              </span>
            </label>
          </fieldset>
          {!started && (
            <fieldset disabled={!editable || closed || busy} className="space-y-2">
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
          )}
          {started && (
            <p className="text-xs text-muted-foreground">
              RSVP đã mở từ {dateLabel(row.rsvpOpensAt, row.timezone)}. Dùng khóa toàn tiệc để tạm
              ngừng nhận phản hồi.
            </p>
          )}
          <fieldset disabled={!editable || closed || busy} className="space-y-3">
            <legend className="mb-2 text-sm font-semibold">Hạn phản hồi</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={inheritDeadline}
                onChange={(event) => setInheritDeadline(event.target.checked)}
              />
              Dùng hạn chung của đám cưới
            </label>
            {inheritDeadline ? (
              <p className="rounded-xl bg-muted p-3 text-sm">
                {row.weddingRsvpDeadline
                  ? dateLabel(row.weddingRsvpDeadline, row.timezone)
                  : "Chưa đặt hạn chung. Bạn có thể đặt hạn riêng cho tiệc này."}
                <small className="mt-1 block text-muted-foreground">
                  Thay đổi hạn chung trong Cài đặt đám cưới sẽ cập nhật các tiệc đang dùng hạn
                  chung.
                </small>
              </p>
            ) : (
              <label className="grid gap-2 text-sm">
                Hạn riêng cho tiệc này
                <input
                  type="datetime-local"
                  value={deadline}
                  onChange={(event) => setDeadline(event.target.value)}
                  className="rounded-xl border bg-background p-2"
                />
              </label>
            )}
          </fieldset>
          <p className="text-xs text-muted-foreground">
            Múi giờ: {row.timezone}. Sau hạn, thay đổi của khách được gửi thành yêu cầu để Couple xử
            lý.
          </p>
          {locked && (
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
