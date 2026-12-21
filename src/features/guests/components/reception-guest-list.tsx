"use client";
import { useState } from "react";
import { Copy, Minus, Plus } from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { groupLabels, sideLabels, type WeddingGuestRow } from "../api/planning.api";
import { attendanceLabels, defaultPartyName } from "../utils/party-lifecycle";
import {
  PARTY_RECEPTION_PLACES_LIMIT,
  PARTY_RECEPTION_PLACES_MESSAGE,
} from "../utils/party-limits";
import { GuestRuleDialog, type GuestRuleNotice } from "./guest-rule-dialog";

type Props = {
  items: WeddingGuestRow[];
  receptionId: string;
  onManage: (party: WeddingGuestRow, receptionId: string, memberId?: string) => void;
  onCopyLink: (path: string) => void;
  delivery: (party: WeddingGuestRow) => React.ReactNode;
  onSave?: (party: WeddingGuestRow, total: number) => Promise<unknown>;
  refresh: () => Promise<void>;
};
function guestInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toLocaleUpperCase("vi");
}

const guestRow =
  "w-full cursor-pointer text-left transition-colors duration-150 hover:bg-[#fff0f4] active:bg-[#ffe3eb] focus-visible:bg-[#fff0f4] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none dark:hover:bg-rose-400/10 dark:focus-visible:bg-rose-400/10 dark:active:bg-rose-400/20";
const compact =
  "inline-flex size-8 items-center justify-center rounded-lg hover:bg-muted disabled:opacity-35";
export function GuestMemberButton({
  party,
  member: m,
  receptionId,
  receptionName,
  onManage,
}: Pick<Props, "onManage" | "receptionId"> & {
  party: WeddingGuestRow;
  member: WeddingGuestRow["members"][number];
  receptionName?: string;
}) {
  const status = m.statusByReception[receptionId];
  const contact = [m.honorific, m.email, m.phone]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(" · ");
  return (
    <button
      type="button"
      onClick={() => onManage(party, receptionId, m.key)}
      className={
        guestRow + " flex items-center gap-3 px-3 py-3 [font-family:system-ui,sans-serif] sm:px-4"
      }
    >
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-full bg-[#efeaf6] text-sm font-medium text-[#695487] sm:size-10 dark:bg-violet-950 dark:text-violet-200"
      >
        {guestInitials(m.fullName)}
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[15px] font-semibold leading-snug text-foreground [overflow-wrap:anywhere] sm:text-base">
          {m.fullName}
          <span className="ml-2 inline-block text-xs font-normal text-muted-foreground">
            {[
              m.side && m.side !== "UNSPECIFIED"
                ? sideLabels[m.side as keyof typeof sideLabels]
                : null,
              m.group && m.group !== "OTHER" ? groupLabels[m.group] : null,
              receptionName,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        {contact && (
          <span className="mt-0.5 block text-[13px] leading-5 text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">
            {contact}
          </span>
        )}
      </span>
      <span
        className={
          "shrink-0 rounded-full px-2.5 py-1 text-xs " +
          (status === "ATTENDING"
            ? "bg-emerald-50 text-emerald-800"
            : status === "DECLINED"
              ? "bg-rose-50 text-rose-800"
              : "bg-muted text-muted-foreground")
        }
      >
        {status && status !== "NOT_SELECTED"
          ? (attendanceLabels[status] ?? "Chờ phản hồi")
          : "Không mời"}
      </span>
    </button>
  );
}

export function ReceptionGuestList({
  items,
  receptionId,
  onManage,
  onCopyLink,
  delivery,
  onSave,
  refresh,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [dialog, setDialog] = useState<GuestRuleNotice | null>(null);
  const rows = items.map((party) => {
    const info = party.receptions.find((r) => r.receptionId === receptionId);
    const members = party.members.filter((m) => Object.hasOwn(m.statusByReception, receptionId));
    const extra = info?.unnamedSlots ?? 0;
    const available = !!(
      onSave &&
      info?.receptionInvitationId &&
      info.phase !== "CLOSED" &&
      party.receptions.every((r) => !r.receptionInvitationId || r.receptionId === receptionId)
    );
    return { party, info, members, extra, available };
  });
  type Row = (typeof rows)[number];
  function canSet(r: Row, count: number) {
    return (
      r.available &&
      !!r.info &&
      count >= 0 &&
      (count >= r.extra || r.info.phase !== "OPEN") &&
      r.info.expectedPeople + count - r.extra >= 1 &&
      r.info.expectedPeople + count - r.extra <= PARTY_RECEPTION_PLACES_LIMIT
    );
  }
  async function update(targets: Row[], extra: number) {
    if (!onSave || busy) return;
    setBusy(true);
    setNotice("");
    setErrors([]);
    const failures: string[] = [];
    let done = 0;
    try {
      for (const row of targets) {
        if (!row.info || row.extra === extra) continue;
        if (!canSet(row, extra)) {
          const isLockedDecrease = extra < row.extra && row.info.phase === "OPEN";
          const isOverLimit =
            row.info.expectedPeople + extra - row.extra > PARTY_RECEPTION_PLACES_LIMIT;
          setDialog(
            isLockedDecrease
              ? {
                  title: "Cần khóa RSVP trước khi giảm suất",
                  description:
                    'Tiệc đang mở nhận RSVP nên không thể giảm chỗ đi cùng trực tiếp. Hãy mở chi tiết nhóm, bấm "Khóa RSVP riêng" trước rồi giảm lại. Các suất đã có người xác nhận hoặc xếp bàn cũng sẽ không bị xóa.',
                  actionLabel: "Mở chi tiết nhóm",
                  action: () => onManage(row.party, receptionId),
                }
              : {
                  title: "Không thể thay đổi chỗ đi cùng",
                  description: isOverLimit
                    ? PARTY_RECEPTION_PLACES_MESSAGE
                    : "Số suất mời phải từ 1 đến 12 người và chỉ giảm được các suất chưa sử dụng.",
                },
          );
          continue;
        }
        try {
          await onSave(row.party, row.info.expectedPeople + extra - row.extra);
          done++;
        } catch (error) {
          const message =
            error instanceof ApiError && error.status === 409
              ? "Dữ liệu đã thay đổi, hãy kiểm tra lại."
              : error instanceof ApiError && error.backendCode === "PEOPLE_CONFLICT"
                ? "Chỗ đã đăng ký hoặc xếp bàn."
                : error instanceof ApiError && error.backendCode?.includes("CAPACITY")
                  ? "Không đủ chỗ trong tiệc."
                  : "Chưa lưu được. Kiểm tra sức chứa, quyền sửa và trạng thái RSVP.";
          failures.push(row.party.recipientName + " · " + message);
          setDialog({
            title: "Không thể cập nhật chỗ đi cùng",
            description: `${row.party.recipientName}: ${message}`,
          });
        }
      }
      await refresh();
      setErrors(failures);
      setNotice(
        done ? "Đã cập nhật " + done + " nhóm." : failures.length ? "" : "Số chỗ không thay đổi.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {busy && (
        <p role="status" className="text-sm">
          Đang lưu…
        </p>
      )}
      {notice && !busy && (
        <p role="status" className="text-sm text-emerald-700">
          {notice}
        </p>
      )}
      {errors.length > 0 && (
        <div role="alert" className="text-sm text-destructive">
          {errors.map((msg, i) => (
            <p key={i}>{msg}</p>
          ))}
        </div>
      )}
      <div className="hidden grid-cols-[1fr_auto] items-center gap-3 px-4 text-xs font-medium text-muted-foreground md:grid">
        <span>Khách mời</span>
        <span className="text-right">RSVP</span>
      </div>
      {rows.map((row) => {
        const { party, info, members, extra, available } = row;
        const path = info?.invitationPath ?? party.invitationPath;
        const inv = info?.receptionInvitationId;
        const label = party.partyName ?? defaultPartyName(party, receptionId);
        return (
          <article
            key={party.id}
            aria-label={label}
            className="overflow-hidden rounded-xl border border-border bg-card"
          >
            <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-rose-50/55 px-4 py-2 text-sm dark:bg-muted/30">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  title="Quản lý nhóm"
                  aria-label={"Quản lý nhóm " + label}
                  className="rounded-md px-1.5 py-1 text-left font-semibold [overflow-wrap:anywhere] hover:bg-rose-100 focus-visible:ring-2"
                  onClick={() => onManage(party, receptionId)}
                >
                  {label}
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · {inv ? info.expectedPeople + " người" : "Chưa mời"}
                  </span>
                </button>
                {info?.lockedSeparately && <span className="text-xs">Đã khóa RSVP</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {inv && (
                  <div className="flex items-center gap-1 text-xs">
                    <span>Chỗ đi cùng</span>
                    {available && (
                      <button
                        type="button"
                        className={compact + " border bg-card"}
                        disabled={busy || extra <= 0 || !info || info.expectedPeople <= 1}
                        aria-label={"Giảm chỗ đi cùng của " + label}
                        onClick={() => void update([row], extra - 1)}
                      >
                        <Minus size={14} />
                      </button>
                    )}
                    <span className="min-w-5 text-center text-sm font-semibold tabular-nums">
                      {extra}
                    </span>
                    {available && (
                      <button
                        type="button"
                        className={compact + " border bg-card"}
                        disabled={
                          busy || !info || info.expectedPeople >= PARTY_RECEPTION_PLACES_LIMIT
                        }
                        aria-label={"Thêm chỗ đi cùng của " + label}
                        onClick={() => void update([row], extra + 1)}
                      >
                        <Plus size={14} />
                      </button>
                    )}
                  </div>
                )}
                {path && (
                  <button
                    type="button"
                    className={compact}
                    aria-label={"Sao chép lời mời " + label}
                    title="Sao chép lời mời"
                    onClick={() => onCopyLink(path)}
                  >
                    <Copy size={15} />
                  </button>
                )}
              </div>
            </header>
            <div className="divide-y divide-border/70">
              {(members.length ? members : party.members).map((member) => (
                <GuestMemberButton
                  key={member.key}
                  party={party}
                  member={member}
                  receptionId={receptionId}
                  onManage={onManage}
                />
              ))}
              {!party.members.length && (
                <button
                  type="button"
                  className={guestRow + " px-4 py-3"}
                  onClick={() => onManage(party, receptionId)}
                >
                  {party.recipientName}
                </button>
              )}
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
              <span className="min-w-0 break-words">
                {info && info.unnamedConfirmed > 0
                  ? info.unnamedConfirmed + " chỗ chưa có tên đã xác nhận"
                  : ""}
              </span>
              {delivery(party)}
            </footer>
          </article>
        );
      })}
      <GuestRuleDialog notice={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
