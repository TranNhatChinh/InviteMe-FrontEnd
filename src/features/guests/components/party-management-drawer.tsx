"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { X, LockKeyhole, UnlockKeyhole, Minus, Plus, Copy, RefreshCw } from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { trapDialogFocus } from "@/shared/lib/dialog-focus";
import type { Reception } from "@/shared/api/receptions";
import { receptionLabels } from "@/shared/api/receptions";
import {
  createPartyMember,
  getParty,
  updateParty,
  removePartyMember,
  setWeddingGuestReceptions,
  setPartyRsvpLock,
  toggleMemberReception,
  groupLabels,
  sideLabels,
  type WeddingGuestRow,
  type PartyUpdate,
} from "../api/planning.api";
import {
  allocationEditReason,
  memberEditReason,
  identityLockReason,
  phaseLabels,
  phaseTone,
  attendanceLabels,
} from "../utils/party-lifecycle";
import { PartyMemberForm } from "./party-member-form";
import { GuestRuleDialog, type GuestRuleNotice } from "./guest-rule-dialog";
import {
  PARTY_RECEPTION_PLACES_LIMIT,
  PARTY_RECEPTION_PLACES_MESSAGE,
} from "../utils/party-limits";
function profileOf(row: WeddingGuestRow): Omit<PartyUpdate, "expectedVersion"> {
  return {
    recipientName: row.recipientName,
    honorific: row.honorific,
    side: row.side,
    group: row.group,
    phone: row.phone,
    email: row.email,
    note: row.note,
    leaderGuestId: row.leaderGuestId ?? row.members.find((m) => m.role === "PRIMARY")?.key ?? null,
  };
}
function countsOf(row: WeddingGuestRow) {
  return Object.fromEntries(row.receptions.map((r) => [r.receptionId, r.expectedPeople]));
}
export function PartyManagementDrawer({
  weddingId,
  guest,
  receptions,
  initialReceptionId,
  canEdit,
  canEditReception,
  canViewRsvp,
  canViewSeating,
  onChanged,
  onClose,
  onCopy,
}: {
  weddingId: string;
  guest: WeddingGuestRow;
  receptions: Reception[];
  initialReceptionId?: string;
  canEdit: boolean;
  canEditReception: boolean;
  canViewRsvp: boolean;
  canViewSeating: boolean;
  onChanged: (row: WeddingGuestRow) => void;
  onClose: () => void;
  onCopy: (path: string) => void;
}) {
  const { api } = useRuntime();
  const titleId = useId();
  const panel = useRef<HTMLDialogElement>(null);
  const [base, setBase] = useState(guest);
  const [profile, setProfile] = useState(() => profileOf(guest));
  const [counts, setCounts] = useState(() => countsOf(guest));
  const [selectedReception, setSelectedReception] = useState(
    initialReceptionId ?? receptions[0]?.id ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [dialog, setDialog] = useState<GuestRuleNotice | null>(null);
  const dirty =
    JSON.stringify(profile) !== JSON.stringify(profileOf(base)) ||
    JSON.stringify(counts) !== JSON.stringify(countsOf(base));
  const info = guest.receptions.find((r) => r.receptionId === selectedReception);
  const atMemberAllocationLimit =
    info !== undefined &&
    info.expectedPeople >= PARTY_RECEPTION_PLACES_LIMIT &&
    info.unregisteredSlots === 0;
  const rec = receptions.find((r) => r.id === selectedReception);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  function explain(title: string, description: string) {
    setDialog({ title, description });
  }
  function editable() {
    if (canEdit) return true;
    explain(
      "Không có quyền chỉnh sửa",
      "Bạn cần quyền chỉnh sửa khách mời trên toàn bộ đám cưới để thay đổi nhóm này.",
    );
    return false;
  }
  function close() {
    if (!dirty) onClose();
    else
      setDialog({
        title: "Bỏ các thay đổi chưa lưu?",
        description: "Thông tin và số suất đang nhập chưa được lưu.",
        actionLabel: "Bỏ thay đổi và đóng",
        action: onClose,
      });
  }
  async function run(action: () => Promise<WeddingGuestRow>, section?: "profile" | "allocations") {
    if (busy) return;
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const row = await action();
      setBase(row);
      if (section === "profile") setProfile(profileOf(row));
      if (section === "allocations") setCounts(countsOf(row));
      onChanged(row);
      setSaved("Đã lưu thay đổi.");
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.backendCode : undefined;
      const versionConflict =
        cause instanceof ApiError && cause.status === 409 && code === "GUEST_VERSION_CONFLICT";
      let message = sharedGuestQuotaError(cause) ?? "Không thể lưu thay đổi. Vui lòng thử lại.";
      if (versionConflict) message = "Dữ liệu đã thay đổi. Hãy tải lại thông tin trước khi lưu.";
      if (code === "RECEPTION_CLOSED")
        message = "Tiệc đã kết thúc hoặc đang được xóa nên không thể đổi số suất.";
      if (code === "PARTY_SIZE_LIMIT") message = PARTY_RECEPTION_PLACES_MESSAGE;
      setError(message);
      explain(
        versionConflict ? "Dữ liệu đã thay đổi" : "Không thể thực hiện thao tác",
        message +
          "\nNội dung đang nhập vẫn được giữ. Bạn có thể tải lại thông tin để kiểm tra trạng thái mới.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    const load = () => {
      void run(async () => {
        const row = await getParty(api, weddingId, guest.id);
        setProfile(profileOf(row));
        setCounts(countsOf(row));
        return row;
      });
    };
    if (dirty)
      setDialog({
        title: "Tải lại thông tin đã lưu?",
        description: "Thao tác này thay nội dung đang nhập bằng bản mới nhất trên hệ thống.",
        actionLabel: "Dùng dữ liệu mới",
        action: load,
      });
    else load();
  }
  function lock(locked: boolean) {
    const invitationId = info?.receptionInvitationId;
    if (!canEditReception || !invitationId) return;
    if (!locked && (info.phase === "EXPIRED" || info.phase === "CLOSED")) {
      explain(
        "Chưa thể gỡ khóa riêng",
        "Tiệc đã hết hạn RSVP hoặc đã kết thúc. Hãy điều chỉnh deadline tại Cài đặt RSVP toàn tiệc trước khi gỡ khóa riêng.",
      );
      return;
    }
    setDialog({
      title: `${locked ? "Khóa" : "Mở lại"} RSVP ${rec ? receptionLabels[rec.type] : "tiệc này"}?`,
      description: locked
        ? "Chỉ nhóm này bị khóa tại tiệc đang chọn. Khách sẽ không thể tự áp dụng thay đổi RSVP; phản hồi tiếp theo được gửi thành yêu cầu để bạn xử lý. Các tiệc khác vẫn giữ trạng thái hiện tại."
        : "Gỡ khóa riêng không vượt khóa toàn tiệc, lịch mở hoặc deadline. Khách chỉ tự cập nhật khi tiệc đang nhận RSVP.",
      actionLabel: locked ? "Khóa riêng nhóm tại tiệc này" : "Gỡ khóa riêng nhóm",
      action: () => {
        void run(async () => {
          await setPartyRsvpLock(api, weddingId, selectedReception, invitationId, locked);
          return getParty(api, weddingId, guest.id);
        });
      },
    });
  }
  function blockedMember(reason: string) {
    setDialog({
      title: info?.phase === "OPEN" ? "Cần khóa RSVP trước" : "Không thể sửa phân bổ",
      description: reason,
      ...(info?.phase === "OPEN" && canEditReception
        ? { actionLabel: "Khóa riêng nhóm tại tiệc này", action: () => lock(true) }
        : {}),
    });
  }
  function countChanged(id: string, next: number) {
    if (!editable()) return;
    const previous = base.receptions.find((r) => r.receptionId === id)?.expectedPeople ?? 0;
    if (!Number.isInteger(next) || next < 0) return;
    if (next > Math.max(PARTY_RECEPTION_PLACES_LIMIT, previous)) {
      setError(PARTY_RECEPTION_PLACES_MESSAGE);
      return;
    }
    const current = guest.receptions.find((r) => r.receptionId === id);
    const reason = allocationEditReason(current?.phase ?? "NOT_INVITED", previous, next);
    if (reason) {
      explain("Không thể thay đổi số suất", reason);
      return;
    }
    setCounts((prev) => ({ ...prev, [id]: next }));
    setError("");
  }
  const fieldClass = "w-full rounded-xl border bg-background px-3 py-2 text-sm";
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30" onClick={close} />
      <dialog
        open
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          trapDialogFocus(e);
          if (e.key === "Escape" && !dialog) close();
        }}
        className="fixed inset-y-0 left-auto right-0 z-50 m-0 flex h-dvh max-h-none w-full max-w-2xl flex-col border-l bg-card shadow-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b p-5">
          <div>
            <h2 id={titleId} className="text-xl font-semibold">
              Quản lý nhóm khách
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{guest.recipientName}</p>
            <span className="mt-2 inline-block rounded-full bg-muted px-2 py-1 text-xs">
              {guest.published ? "Danh tính nhóm được bảo vệ" : "Đang lập danh sách"}
            </span>
          </div>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              aria-label="Tải lại thông tin"
              onClick={() => void reload()}
              disabled={busy}
            >
              <RefreshCw className="size-4" />
            </Button>
            <Button variant="ghost" aria-label="Đóng quản lý nhóm" onClick={close}>
              <X className="size-4" />
            </Button>
          </div>
        </header>
        <div className="flex-1 space-y-7 overflow-y-auto p-5 sm:p-6">
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
              {saved}
            </p>
          )}
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (editable())
                void run(
                  () =>
                    updateParty(api, weddingId, guest.id, {
                      ...profile,
                      expectedVersion: base.version,
                    }),
                  "profile",
                );
            }}
          >
            <h3 className="font-semibold">Thông tin nhóm</h3>
            <label className="grid gap-1 text-sm">
              Tên nhóm / người nhận thiệp
              <input
                required
                maxLength={150}
                value={profile.recipientName}
                readOnly={guest.published || !canEdit}
                onClick={() => {
                  if (guest.published)
                    explain("Tên người nhận đã được giữ cố định", identityLockReason);
                }}
                onChange={(e) => setProfile((p) => ({ ...p, recipientName: e.target.value }))}
                className={fieldClass}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Người đại diện
              {guest.published ? (
                <button
                  type="button"
                  onClick={() => explain("Không thể đổi người đại diện", identityLockReason)}
                  className={`${fieldClass} flex items-center justify-between text-left`}
                >
                  {guest.members.find((m) => m.key === guest.leaderGuestId)?.fullName ?? "Đại diện"}
                  <LockKeyhole className="size-4" />
                </button>
              ) : (
                <select
                  value={profile.leaderGuestId ?? ""}
                  disabled={!canEdit || busy}
                  onChange={(e) => {
                    if (editable()) setProfile((p) => ({ ...p, leaderGuestId: e.target.value }));
                  }}
                  className={fieldClass}
                >
                  {guest.members.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
              )}
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                Phía khách mời
                <select
                  value={profile.side}
                  disabled={!canEdit || busy}
                  onChange={(e) => {
                    if (editable()) setProfile((p) => ({ ...p, side: e.target.value }));
                  }}
                  className={fieldClass}
                >
                  {Object.entries(sideLabels).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Nhóm khách
                <select
                  value={profile.group}
                  disabled={!canEdit || busy}
                  onChange={(e) => {
                    if (editable())
                      setProfile((p) => ({ ...p, group: e.target.value as typeof p.group }));
                  }}
                  className={fieldClass}
                >
                  {Object.entries(groupLabels).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                Số điện thoại
                <input
                  maxLength={30}
                  readOnly={!canEdit}
                  value={profile.phone ?? ""}
                  onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value || null }))}
                  className={fieldClass}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Email
                <input
                  type="email"
                  maxLength={254}
                  readOnly={!canEdit}
                  value={profile.email ?? ""}
                  onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value || null }))}
                  className={fieldClass}
                />
              </label>
            </div>
            <label className="grid gap-1 text-sm">
              Ghi chú nội bộ
              <textarea
                maxLength={2000}
                readOnly={!canEdit}
                value={profile.note ?? ""}
                onChange={(e) => setProfile((p) => ({ ...p, note: e.target.value || null }))}
                className={fieldClass}
              />
            </label>
            {canEdit && (
              <Button type="submit" disabled={busy}>
                Lưu thông tin nhóm
              </Button>
            )}
          </form>
          <section className="space-y-3 border-t pt-5">
            <h3 className="font-semibold">Thành viên ({guest.members.length})</h3>
            <p className="text-xs text-muted-foreground">
              Danh sách người dùng chung giữa các tiệc. Thêm tên chưa cấp thêm suất.
            </p>
            {guest.members.map((member) => (
              <div
                key={member.key}
                className="flex items-center justify-between gap-3 border-b py-2 text-sm"
              >
                <span>
                  {member.fullName}
                  {member.role === "PRIMARY" && (
                    <small className="ml-2 text-muted-foreground">Đại diện</small>
                  )}
                </span>
                <button
                  type="button"
                  hidden={!canEdit}
                  disabled={busy}
                  className="text-xs text-muted-foreground underline"
                  onClick={() => {
                    if (!editable()) return;
                    if (guest.published) {
                      explain("Không thể xóa thành viên", identityLockReason);
                      return;
                    }
                    if (member.key === guest.leaderGuestId || member.role === "PRIMARY") {
                      explain(
                        "Không thể xóa người đại diện",
                        "Hãy chọn người đại diện khác và lưu thông tin nhóm trước khi xóa thành viên này.",
                      );
                      return;
                    }
                    if (
                      Object.values(member.statusByReception).some(
                        (status) => status !== "NOT_SELECTED",
                      )
                    ) {
                      explain(
                        "Thành viên vẫn đang được chọn vào tiệc",
                        "Hãy chọn Không chọn cho thành viên này tại từng tiệc trước khi xóa khỏi nhóm.",
                      );
                      return;
                    }
                    setDialog({
                      title: `Xóa ${member.fullName} khỏi nhóm?`,
                      description:
                        "Chỉ có thể xóa trước khi mở RSVP, khi người này không còn được gắn suất ở bất kỳ tiệc nào. Lịch sử vẫn được giữ.",
                      actionLabel: "Xóa khỏi nhóm",
                      action: () => {
                        void run(async () => {
                          await removePartyMember(
                            api,
                            weddingId,
                            guest.id,
                            member.key,
                            base.version,
                          );
                          return getParty(api, weddingId, guest.id);
                        });
                      },
                    });
                  }}
                >
                  {guest.published ? "🔒 Xóa" : "Xóa"}
                </button>
              </div>
            ))}
            {canEdit && (
              <PartyMemberForm
                onAdd={async (name, requestId) => {
                  await createPartyMember(api, weddingId, guest.id, name, requestId);
                  const row = await getParty(api, weddingId, guest.id);
                  setBase(row);
                  onChanged(row);
                }}
              />
            )}
          </section>
          <section className="space-y-3 border-t pt-5">
            <h3 className="font-semibold">Phân bổ suất mời</h3>
            {receptions.map((reception) => {
              const current = guest.receptions.find((r) => r.receptionId === reception.id);
              const value = counts[reception.id] ?? 0;
              const stored =
                base.receptions.find((r) => r.receptionId === reception.id)?.expectedPeople ?? 0;
              const max = Math.max(PARTY_RECEPTION_PLACES_LIMIT, stored);
              return (
                <div
                  key={reception.id}
                  className="flex items-center justify-between gap-3 rounded-xl border p-3"
                >
                  <div>
                    <p className="text-sm font-medium">{receptionLabels[reception.type]}</p>
                    <p
                      className={`mt-1 text-xs ${current?.phase === "OPEN" ? "text-emerald-700" : "text-muted-foreground"}`}
                    >
                      {phaseLabels[current?.phase ?? "NOT_INVITED"]}
                    </p>
                    {stored > PARTY_RECEPTION_PLACES_LIMIT && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Suất đã cấp vượt trần mới. Có thể giảm số suất.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      disabled={busy || !canEdit}
                      aria-label={`Giảm suất ${receptionLabels[reception.type]}`}
                      onClick={() => countChanged(reception.id, value - 1)}
                    >
                      <Minus className="size-4" />
                    </Button>
                    <input
                      type="number"
                      min={0}
                      max={max}
                      aria-label={`Số suất ${receptionLabels[reception.type]}`}
                      value={value}
                      readOnly={!canEdit || busy}
                      onChange={(e) => countChanged(reception.id, Number(e.target.value))}
                      className="w-16 rounded-lg border bg-background p-2 text-center text-sm"
                    />
                    <Button
                      variant="ghost"
                      disabled={busy || !canEdit || value >= max}
                      aria-label={`Tăng suất ${receptionLabels[reception.type]}`}
                      onClick={() =>
                        countChanged(
                          reception.id,
                          value === 0 ? (reception.defaultPartySlots ?? 1) : value + 1,
                        )
                      }
                    >
                      <Plus className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
            <p className="text-xs text-muted-foreground">
              Tổng {Object.values(counts).reduce((sum, n) => sum + n, 0)} lượt suất. Bao gồm người
              đại diện nếu tham dự. Chỉ thu hồi suất chưa đăng ký sử dụng, chưa xếp bàn và chưa
              check-in.
            </p>
            <p className="text-xs text-muted-foreground">{PARTY_RECEPTION_PLACES_MESSAGE}</p>
            <Button
              hidden={!canEdit}
              disabled={busy}
              onClick={() => {
                if (editable())
                  void run(
                    () =>
                      setWeddingGuestReceptions(
                        api,
                        weddingId,
                        guest.id,
                        Object.entries(counts)
                          .filter(
                            ([id, n]) =>
                              n > 0 ||
                              (guest.published &&
                                Boolean(
                                  base.receptions.find((r) => r.receptionId === id)
                                    ?.receptionInvitationId,
                                )),
                          )
                          .map(([receptionId, expectedPeople]) => ({
                            receptionId,
                            expectedPeople,
                          })),
                        base.version,
                        Object.fromEntries(base.receptions.map((r) => [r.receptionId, r.version])),
                      ),
                    "allocations",
                  );
              }}
            >
              Lưu phân bổ suất
            </Button>
          </section>
          <section className="space-y-3 border-t pt-5">
            <h3 className="font-semibold">Thành viên theo tiệc</h3>
            <label className="grid gap-1 text-sm">
              Đang quản lý tiệc
              <select
                value={selectedReception}
                onChange={(e) => setSelectedReception(e.target.value)}
                className={fieldClass}
              >
                {receptions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {receptionLabels[r.type]}
                  </option>
                ))}
              </select>
            </label>
            {info && (
              <div className={`rounded-xl border p-4 ${phaseTone(info.phase)}`}>
                <p className="flex items-center gap-2 text-sm font-semibold">
                  {info.phase === "OPEN" ? (
                    <UnlockKeyhole className="size-4" />
                  ) : (
                    <LockKeyhole className="size-4" />
                  )}
                  {rec ? receptionLabels[rec.type] : "Tiệc"} · {phaseLabels[info.phase]}
                </p>
                <p className="mt-2 text-xs leading-relaxed">
                  {info.phase === "OPEN"
                    ? "Khách đang tự cập nhật phản hồi. Khóa riêng nhóm tại tiệc này trước khi chỉnh thay khách. Các tiệc khác không bị ảnh hưởng."
                    : info.phase === "LOCKED" || info.phase === "EXPIRED"
                      ? "Bạn có thể chỉnh phản hồi và phân bổ người tại tiệc này. Danh tính chung của nhóm vẫn được bảo vệ."
                      : info.phase === "NOT_OPEN"
                        ? "Tiệc chưa mở nhận RSVP. Bạn có thể chọn người được mời trước khi mở RSVP."
                        : info.phase === "NOT_INVITED"
                          ? "Nhóm chưa được mời. Cấp suất ở phần trên để bắt đầu."
                          : "Tiệc đã kết thúc; chỉ xem thông tin."}
                </p>
                {info.rsvpDeadline && (
                  <p className="mt-2 text-xs">
                    Hạn RSVP: {new Date(info.rsvpDeadline).toLocaleString("vi-VN")}
                  </p>
                )}
              </div>
            )}
            {canEditReception && info?.receptionInvitationId && info.phase !== "CLOSED" && (
              <details className="rounded-xl border p-3">
                <summary className="cursor-pointer text-sm">Tùy chọn riêng cho nhóm</summary>
                <p className="my-2 text-xs text-muted-foreground">
                  Chỉ áp dụng cho nhóm này. Gỡ khóa riêng không vượt lịch mở, khóa toàn tiệc hoặc
                  deadline.
                </p>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => lock(!info.lockedSeparately)}
                >
                  {info.lockedSeparately
                    ? "Gỡ khóa riêng nhóm tại tiệc này"
                    : "Khóa riêng nhóm tại tiệc này"}
                </Button>
              </details>
            )}
            {atMemberAllocationLimit && (
              <p className="text-xs text-muted-foreground">
                {PARTY_RECEPTION_PLACES_MESSAGE} Hãy bỏ chọn một người để dùng lại suất hiện có.
              </p>
            )}
            {guest.members.map((member) => (
              <div
                key={member.key}
                className="grid grid-cols-[1fr_minmax(9rem,auto)] items-center gap-3 border-b py-2"
              >
                <span className="text-sm">{member.fullName}</span>
                <select
                  aria-label={`Phản hồi ${member.fullName} tại ${rec ? receptionLabels[rec.type] : "tiệc"}`}
                  value={member.statusByReception[selectedReception] ?? "NOT_SELECTED"}
                  disabled={busy || !canEditReception}
                  className={fieldClass}
                  onChange={(e) => {
                    if (!canEditReception) return;
                    const reason = memberEditReason(info?.phase ?? "NOT_INVITED");
                    if (reason) {
                      blockedMember(reason);
                      return;
                    }
                    const status = e.target.value;
                    if (
                      info?.phase === "NOT_OPEN" &&
                      status !== "NOT_SELECTED" &&
                      status !== "PENDING"
                    ) {
                      explain(
                        "Chưa mở RSVP",
                        "Trước khi mở RSVP, bạn chỉ phân bổ người vào suất. Phản hồi sẽ được ghi nhận khi tiệc mở nhận RSVP.",
                      );
                      return;
                    }
                    void run(() =>
                      toggleMemberReception(
                        api,
                        weddingId,
                        guest.id,
                        member.key,
                        selectedReception,
                        status !== "NOT_SELECTED",
                        status === "NOT_SELECTED"
                          ? undefined
                          : (status as "ATTENDING" | "MAYBE" | "DECLINED" | "PENDING"),
                        base.receptions.find((r) => r.receptionId === selectedReception)?.version,
                      ),
                    );
                  }}
                >
                  {Object.entries(attendanceLabels).map(([id, label]) => (
                    <option
                      key={id}
                      value={id}
                      disabled={
                        id !== "NOT_SELECTED" &&
                        atMemberAllocationLimit &&
                        !member.statusByReception[selectedReception]
                      }
                    >
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              Không chọn chỉ gỡ người khỏi suất; số suất và chỗ bàn vẫn giữ nguyên. Không đi là phản
              hồi từ chối và vẫn giữ liên kết với suất.
            </p>
            {canViewRsvp && info?.receptionInvitationId && (
              <Button variant="outline" asChild>
                <Link href={`/weddings/${weddingId}/receptions/${selectedReception}/rsvp`}>
                  Xem RSVP và duyệt yêu cầu thêm suất
                </Link>
              </Button>
            )}
            {canViewSeating && info?.receptionInvitationId && (
              <Button variant="outline" asChild>
                <Link href={`/weddings/${weddingId}/receptions/${selectedReception}/seating`}>
                  Mở xếp bàn tiệc này
                </Link>
              </Button>
            )}
          </section>
        </div>
        <footer className="flex flex-wrap justify-end gap-2 border-t p-4">
          <Button variant="outline" onClick={close}>
            Đóng
          </Button>
          {guest.invitationPath && (
            <Button
              variant="outline"
              onClick={() => guest.invitationPath && onCopy(guest.invitationPath)}
            >
              <Copy className="mr-2 size-4" />
              Sao chép link
            </Button>
          )}
        </footer>
      </dialog>
      <GuestRuleDialog notice={dialog} onClose={() => setDialog(null)} />
    </>
  );
}
