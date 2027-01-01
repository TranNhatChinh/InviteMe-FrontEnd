"use client";
import { useState } from "react";
import { ChevronDown, Copy, Minus, Plus, Trash2 } from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { groupLabels, sideLabels, type WeddingGuestRow } from "../api/planning.api";
import { attendanceLabels, defaultPartyName, memberEditReason } from "../utils/party-lifecycle";
import {
  PARTY_RECEPTION_PLACES_LIMIT,
  PARTY_RECEPTION_PLACES_MESSAGE,
} from "../utils/party-limits";
import { GuestRuleDialog, type GuestRuleNotice } from "./guest-rule-dialog";

type RsvpStatus = "PENDING" | "ATTENDING" | "DECLINED" | "MAYBE";
type ReceptionInfo = WeddingGuestRow["receptions"][number];
const rsvpOptions: RsvpStatus[] = ["PENDING", "ATTENDING", "DECLINED", "MAYBE"];

export type GuestRsvpActions = {
  save: (
    party: WeddingGuestRow,
    memberId: string,
    info: ReceptionInfo,
    status: RsvpStatus,
  ) => Promise<unknown>;
  lock: (receptionId: string, invitationId: string) => Promise<unknown>;
};

type Props = {
  items: WeddingGuestRow[];
  receptionId: string;
  onManage: (party: WeddingGuestRow, receptionId: string, memberId?: string) => void;
  onCopyLink: (path: string) => void;
  onDelete?: (
    party: WeddingGuestRow,
    info: ReceptionInfo,
    label: string,
    member?: WeddingGuestRow["members"][number],
  ) => void;
  delivery: (party: WeddingGuestRow) => React.ReactNode;
  rsvpActions?: GuestRsvpActions;
  onSave?: (party: WeddingGuestRow, total: number) => Promise<unknown>;
  refresh: () => Promise<void>;
  statusFilter?: string;
};
function guestInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((word) => word.match(/\p{L}/u)?.[0] ?? "")
      .filter(Boolean)
      .slice(-2)
      .join("")
      .toLocaleUpperCase("vi") || "KH"
  );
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
  rsvpActions,
}: Pick<Props, "onManage" | "receptionId" | "rsvpActions"> & {
  party: WeddingGuestRow;
  member: WeddingGuestRow["members"][number];
  receptionName?: string;
}) {
  const status = m.statusByReception[receptionId];
  const info = party.receptions.find((r) => r.receptionId === receptionId);
  const contact = [m.honorific, m.email, m.phone]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex items-center gap-2 [font-family:system-ui,sans-serif]">
      <button
        type="button"
        onClick={() => onManage(party, receptionId, m.key)}
        className={guestRow + " flex min-w-0 flex-1 items-center gap-3 px-3 py-3 sm:pl-4"}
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
      </button>
      <div className="shrink-0 pr-3 sm:pr-4">
        <GuestRsvpBadge
          party={party}
          member={m}
          info={info}
          status={status}
          actions={rsvpActions}
        />
      </div>
    </div>
  );
}

function GuestRsvpBadge({
  party,
  member,
  info,
  status,
  actions,
}: {
  party: WeddingGuestRow;
  member: WeddingGuestRow["members"][number];
  info?: ReceptionInfo;
  status?: string;
  actions?: GuestRsvpActions;
}) {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<GuestRuleNotice | null>(null);
  const invited = status && status !== "NOT_SELECTED";
  const label = invited ? (attendanceLabels[status] ?? "Chưa phản hồi") : "Không mời";
  const badge =
    "rounded-full px-2.5 py-1 text-xs " +
    (status === "ATTENDING"
      ? "bg-emerald-50 text-emerald-800"
      : status === "DECLINED"
        ? "bg-rose-50 text-rose-800"
        : "bg-muted text-muted-foreground");

  async function run(action: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    try {
      await action();
    } catch (error) {
      const description =
        error instanceof ApiError && error.backendCode === "GUEST_ALREADY_CHECKED_IN"
          ? "Khách đã check-in. Hãy kiểm tra lượt check-in trước khi đổi phản hồi."
          : error instanceof ApiError && error.status === 409
            ? "Dữ liệu vừa thay đổi. Kiểm tra trạng thái mới rồi thử lại."
            : "Chưa cập nhật được phản hồi. Vui lòng thử lại.";
      setNotice({ title: "Không thể cập nhật RSVP", description });
    } finally {
      setPending(false);
    }
  }

  if (
    !actions ||
    !info?.receptionInvitationId ||
    !invited ||
    info.phase === "CLOSED" ||
    info.phase === "NOT_OPEN"
  ) {
    return <span className={badge}>{label}</span>;
  }
  const invitationId = info.receptionInvitationId;
  const reason = memberEditReason(info.phase);
  const controlClass =
    badge +
    " cursor-pointer border border-transparent pr-6 hover:border-current focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
  return (
    <>
      <div className="relative inline-flex items-center">
        {reason ? (
          <button
            type="button"
            className={controlClass}
            disabled={pending}
            aria-label={"Đổi RSVP của " + member.fullName}
            onClick={() =>
              setNotice({
                title: "Khóa RSVP của nhóm để chỉnh?",
                description:
                  "Khách trong nhóm sẽ gửi yêu cầu thay đổi thay vì tự cập nhật RSVP ở tiệc này.",
                actionLabel: "Khóa RSVP nhóm",
                action: () => void run(() => actions.lock(info.receptionId, invitationId)),
              })
            }
          >
            {pending ? "Đang lưu…" : label}
          </button>
        ) : (
          <select
            className={controlClass + " appearance-none"}
            disabled={pending}
            aria-label={"Đổi RSVP của " + member.fullName}
            value={status}
            onChange={(event) => {
              const next = event.target.value as RsvpStatus;
              if (next !== status) void run(() => actions.save(party, member.key, info, next));
            }}
          >
            {rsvpOptions.map((value) => (
              <option value={value} key={value}>
                {attendanceLabels[value]}
              </option>
            ))}
          </select>
        )}
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 size-3" />
      </div>
      {notice && <GuestRuleDialog notice={notice} onClose={() => setNotice(null)} />}
    </>
  );
}

export function ReceptionGuestList({
  items,
  receptionId,
  onManage,
  onCopyLink,
  onDelete,
  rsvpActions,
  onSave,
  refresh,
  statusFilter,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [dialog, setDialog] = useState<GuestRuleNotice | null>(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const filterByStatus =
    statusFilter && ["ATTENDING", "PENDING", "MAYBE", "DECLINED"].includes(statusFilter)
      ? statusFilter
      : null;
  const rows = items
    .map((party) => {
      const info = party.receptions.find((r) => r.receptionId === receptionId);
      const members = party.members.filter(
        (m) =>
          Object.hasOwn(m.statusByReception, receptionId) &&
          (!filterByStatus || m.statusByReception[receptionId] === filterByStatus),
      );
      const extra = info?.additionalGuestAllowance ?? 0;
      const available = !!(
        onSave &&
        info?.receptionInvitationId &&
        info.phase !== "CLOSED" &&
        party.receptions.every((r) => !r.receptionInvitationId || r.receptionId === receptionId)
      );
      return { party, info, members, extra, available };
    })
    .filter((row) => !filterByStatus || row.members.length > 0);
  type Row = (typeof rows)[number];
  function canSet(r: Row, count: number) {
    return (
      r.available &&
      !!r.info &&
      count >= 0 &&
      r.party.members.length + count <= PARTY_RECEPTION_PLACES_LIMIT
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
          setDialog({
            title: "Không thể đổi giới hạn người đi cùng",
            description: PARTY_RECEPTION_PLACES_MESSAGE,
          });
          continue;
        }
        try {
          await onSave(row.party, extra);
          done++;
        } catch (error) {
          const message =
            error instanceof ApiError && error.status === 409
              ? "Dữ liệu đã thay đổi, hãy kiểm tra lại."
              : error instanceof ApiError && error.backendCode === "PEOPLE_CONFLICT"
                ? "Không thể giảm dưới số khách đã có tên hoặc đã xếp ghế."
                : error instanceof ApiError && error.backendCode?.includes("CAPACITY")
                  ? "Không đủ sức chứa trong tiệc."
                  : "Chưa lưu được. Kiểm tra sức chứa, quyền sửa và trạng thái RSVP.";
          failures.push(row.party.recipientName + " · " + message);
          setDialog({
            title: "Không thể cập nhật quyền thêm người",
            description: `${row.party.recipientName}: ${message}`,
          });
        }
      }
      await refresh();
      setErrors(failures);
      setNotice(
        done ? "Đã cập nhật " + done + " nhóm." : failures.length ? "" : "Quyền thêm người không thay đổi.",
      );
    } finally {
      setBusy(false);
    }
  }
  const selectableRows = rows.filter((r) => r.available);
  const selectedRows = selectableRows.filter((r) => selectedIds.includes(r.party.id));
  const allSelected =
    selectableRows.length > 0 && selectedRows.length === selectableRows.length;
  function toggleBulkMode() {
    setBulkMode((prev) => {
      if (prev) setSelectedIds([]);
      return !prev;
    });
  }
  function toggleRowSelection(partyId: string) {
    setSelectedIds((prev) =>
      prev.includes(partyId) ? prev.filter((id) => id !== partyId) : [...prev, partyId],
    );
  }
  function toggleAllSelection() {
    setSelectedIds(allSelected ? [] : selectableRows.map((r) => r.party.id));
  }
  async function bumpSelectedByOne() {
    if (!selectedRows.length || busy) return;
    setBusy(true);
    setNotice("");
    setErrors([]);
    const failures: string[] = [];
    let done = 0;
    try {
      for (const row of selectedRows) {
        if (!row.info) continue;
        const nextExtra = row.extra + 1;
        if (!canSet(row, nextExtra)) {
          failures.push(row.party.recipientName + " · " + PARTY_RECEPTION_PLACES_MESSAGE);
          continue;
        }
        try {
          await onSave?.(row.party, nextExtra);
          done++;
        } catch (error) {
          const message =
            error instanceof ApiError && error.status === 409
              ? "Dữ liệu đã thay đổi, hãy kiểm tra lại."
              : error instanceof ApiError && error.backendCode === "PEOPLE_CONFLICT"
                ? "Không thể giảm dưới số khách đã có tên hoặc đã xếp ghế."
                : error instanceof ApiError && error.backendCode?.includes("CAPACITY")
                  ? "Không đủ sức chứa trong tiệc."
                  : "Chưa lưu được. Kiểm tra sức chứa, quyền sửa và trạng thái RSVP.";
          failures.push(row.party.recipientName + " · " + message);
        }
      }
      await refresh();
      setErrors(failures);
      setNotice(
        done
          ? "Đã tăng giới hạn thêm 1 người đi cùng cho " + done + " nhóm."
          : failures.length
            ? ""
            : "Không có nhóm nào thay đổi.",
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
      {onSave && selectableRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {bulkMode ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAllSelection}
                  className="size-4 accent-primary"
                />
                Chọn cả trang
              </label>
              <span className="text-muted-foreground">
                · Đã chọn <strong className="text-foreground">{selectedRows.length}</strong> nhóm
              </span>
              <button
                type="button"
                disabled={busy || selectedRows.length === 0}
                onClick={() => void bumpSelectedByOne()}
                className="rounded-lg border border-primary/40 bg-card px-2.5 py-1 font-medium text-foreground transition hover:bg-primary/10 disabled:opacity-50"
              >
                Tăng +1 người đi cùng cho {selectedRows.length} nhóm
              </button>
              <button
                type="button"
                onClick={toggleBulkMode}
                className="rounded-lg px-2 py-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                Xong
              </button>
            </div>
          ) : (
            <div />
          )}
          {!bulkMode && (
            <button
              type="button"
              onClick={toggleBulkMode}
              className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
            >
              Chỉnh hàng loạt
            </button>
          )}
        </div>
      )}
      <div className="space-y-2.5 [font-family:system-ui,sans-serif]">
        <div className="hidden grid-cols-[minmax(200px,1.5fr)_minmax(160px,1.2fr)_130px_minmax(100px,0.9fr)_72px] items-center gap-3 px-4 text-xs font-medium text-muted-foreground lg:grid">
          <span>Khách mời</span>
          <span>Liên hệ</span>
          <span>RSVP</span>
          <span>Ăn uống</span>
          <span className="sr-only">Thao tác</span>
        </div>
        {rows.map((row) => {
          const { party, info, members, extra, available } = row;
          const path = info?.invitationPath ?? party.invitationPath;
          const inv = info?.receptionInvitationId;
          const label = party.partyName ?? defaultPartyName(party, receptionId);
          const showGroupLabel = Boolean(party.partyName) || members.length > 1;
          const visibleMembers = members.length ? members : party.members;
          const sentOnline = Boolean(info?.invitationSent);
          const handDelivered = Boolean(info?.handDelivered);
          const isSent = sentOnline || handDelivered;
          const hasAnyContact = visibleMembers.some(
            (m) => Boolean(m.email?.trim()) || Boolean(m.phone?.trim()),
          );
          const sendStatus = !inv ? (
            <span className="text-xs text-muted-foreground">Chưa mời</span>
          ) : isSent ? (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Đã gửi
            </span>
          ) : hasAnyContact ? (
            <span className="text-xs text-muted-foreground">Chưa gửi</span>
          ) : (
            <span className="text-xs text-amber-700 dark:text-amber-400">Thiếu liên hệ</span>
          );

          return (
            <article
              key={party.id}
              aria-label={label}
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              {showGroupLabel && (
                <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 bg-rose-50/45 px-4 py-2 text-xs dark:bg-muted/30">
                  <div className="flex flex-wrap items-center gap-2">
                    {bulkMode && available && (
                      <input
                        type="checkbox"
                        aria-label={"Chọn nhóm " + label}
                        checked={selectedIds.includes(party.id)}
                        onChange={() => toggleRowSelection(party.id)}
                        className="size-3.5 accent-primary"
                      />
                    )}
                    <button
                      type="button"
                      title="Quản lý nhóm"
                      aria-label={"Quản lý nhóm " + label}
                      className="text-left text-sm font-semibold text-foreground hover:underline [overflow-wrap:anywhere]"
                      onClick={() => onManage(party, receptionId)}
                    >
                      {label}
                    </button>
                    <span className="text-muted-foreground tabular-nums">
                      ·{" "}
                      {inv
                        ? `${visibleMembers.length} khách${extra > 0 ? ` · còn được thêm ${extra} người` : ""}`
                        : "Chưa mời"}
                    </span>
                    <span aria-hidden="true" className="text-muted-foreground/50">
                      ·
                    </span>
                    {sendStatus}
                    {info?.lockedSeparately && (
                      <span className="text-muted-foreground">· Đã khóa RSVP</span>
                    )}
                  </div>
                  <div className="inline-flex items-center gap-1.5">
                    {inv && available && (
                      <span className="inline-flex items-center gap-0.5 text-xs tabular-nums text-muted-foreground">
                        <button
                          type="button"
                          className="inline-flex size-6 items-center justify-center rounded-md border border-border bg-card hover:bg-muted disabled:opacity-35"
                          disabled={busy || extra <= 0 || !info}
                          aria-label={"Giảm quyền thêm người của " + label}
                          onClick={() => void update([row], extra - 1)}
                        >
                          <Minus size={12} />
                        </button>
                        <span className="min-w-4 text-center font-medium text-foreground">
                          {extra}
                        </span>
                        <button
                          type="button"
                          className="inline-flex size-6 items-center justify-center rounded-md border border-border bg-card hover:bg-muted disabled:opacity-35"
                          disabled={
                            busy ||
                            !info ||
                            party.members.length + extra >= PARTY_RECEPTION_PLACES_LIMIT
                          }
                          aria-label={"Tăng quyền thêm người của " + label}
                          onClick={() => void update([row], extra + 1)}
                        >
                          <Plus size={12} />
                        </button>
                      </span>
                    )}
                    {path && (
                      <button
                        type="button"
                        className={compact}
                        aria-label={"Sao chép lời mời " + label}
                        title="Sao chép link thiệp"
                        onClick={() => onCopyLink(path)}
                      >
                        <Copy size={14} />
                      </button>
                    )}
                  </div>
                </header>
              )}
              <div className="divide-y divide-border/70">
                {visibleMembers.map((member) => {
                  const status = member.statusByReception[receptionId];
                  const memberContact = [member.email?.trim(), member.phone?.trim()]
                    .filter(Boolean)
                    .join(" · ");
                  const meta = [
                    member.side && member.side !== "UNSPECIFIED"
                      ? sideLabels[member.side as keyof typeof sideLabels]
                      : null,
                    member.group ? groupLabels[member.group] : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  const dietary = member.dietaryNote?.trim();
                  const noteText = dietary || "—";
                  return (
                    <div
                      key={member.key}
                      onClick={() => onManage(party, receptionId, member.key)}
                      className="grid cursor-pointer grid-cols-1 items-center gap-3 px-4 py-3 transition-colors hover:bg-[#fff0f4]/60 lg:grid-cols-[minmax(200px,1.5fr)_minmax(160px,1.2fr)_130px_minmax(100px,0.9fr)_72px] dark:hover:bg-rose-400/10"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {!showGroupLabel && bulkMode && available && (
                          <input
                            type="checkbox"
                            aria-label={"Chọn " + label}
                            checked={selectedIds.includes(party.id)}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleRowSelection(party.id)}
                            className="size-3.5 shrink-0 accent-primary"
                          />
                        )}
                        <span
                          aria-hidden="true"
                          className="grid size-9 shrink-0 place-items-center rounded-full bg-[#efeaf6] text-xs font-medium text-[#695487] sm:size-10 sm:text-sm dark:bg-violet-950 dark:text-violet-200"
                        >
                          {guestInitials(member.fullName)}
                        </span>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onManage(party, receptionId, member.key);
                            }}
                            className="block text-left text-[15px] font-semibold leading-snug text-foreground hover:underline [overflow-wrap:anywhere]"
                          >
                            {member.fullName}
                            {meta && (
                              <span className="ml-2 inline-block text-xs font-normal text-muted-foreground">
                                {meta}
                              </span>
                            )}
                            {!showGroupLabel && extra > 0 && (
                              <span className="ml-2 inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-[#932442] dark:bg-rose-950/60 dark:text-rose-200">
                                Còn được thêm {extra} người
                              </span>
                            )}
                          </button>
                          {member.honorific && (
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {member.honorific}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="min-w-0 text-xs">
                        <p className="text-foreground/90 [overflow-wrap:anywhere]">
                          {memberContact || <span className="text-muted-foreground">—</span>}
                        </p>
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>
                        <GuestRsvpBadge
                          party={party}
                          member={member}
                          info={info}
                          status={status}
                          actions={rsvpActions}
                        />
                      </div>
                      <div className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                        {noteText}
                      </div>
                      <div
                        className="flex items-center justify-end gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!showGroupLabel && path && (
                          <button
                            type="button"
                            className={compact}
                            aria-label={"Sao chép lời mời " + label}
                            title="Sao chép link thiệp"
                            onClick={() => onCopyLink(path)}
                          >
                            <Copy size={14} />
                          </button>
                        )}
                        {onDelete && info?.receptionInvitationId && info.phase !== "CLOSED" && (
                          <button
                            type="button"
                            className={
                              compact +
                              " text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            }
                            aria-label={"Xóa " + member.fullName}
                            title={`Xóa ${member.fullName}`}
                            onClick={() => onDelete(party, info, member.fullName, member)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {!visibleMembers.length && (
                  <button
                    type="button"
                    className={guestRow + " px-4 py-3 text-sm font-medium"}
                    onClick={() => onManage(party, receptionId)}
                  >
                    {label}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span>
          <strong className="text-foreground">Khách:</strong> 1 người thật (liên hệ, RSVP &amp; ghi
          chú riêng).
        </span>
        <span>
          <strong className="text-foreground">Nhóm thiệp:</strong> Chung 1 thiệp / 1 link RSVP
          (hiển thị 1 dòng status gửi gọn).
        </span>
        <span>
          <strong className="text-foreground">Mối quan hệ:</strong> Gia đình, Bạn bè, Đồng nghiệp...
        </span>
      </p>
      <GuestRuleDialog notice={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
