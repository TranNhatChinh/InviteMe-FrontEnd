"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { X, LockKeyhole, Info, Plus, Copy, RefreshCw, ChevronDown, Pencil } from "lucide-react";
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
  const [addingMember, setAddingMember] = useState(false);
  const [editingAllocation, setEditingAllocation] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [dialog, setDialog] = useState<GuestRuleNotice | null>(null);
  const dirty =
    JSON.stringify(profile) !== JSON.stringify(profileOf(base)) ||
    JSON.stringify(counts) !== JSON.stringify(countsOf(base));
  const info = base.receptions.find((r) => r.receptionId === selectedReception);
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
  async function run(action: () => Promise<WeddingGuestRow>, section?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const row = await action();
      setBase(row);
      if (section === "profile") setProfile(profileOf(row));
      if (section && section !== "profile") {
        const savedCount =
          row.receptions.find((r) => r.receptionId === section)?.expectedPeople ?? 0;
        setCounts((current) => ({ ...current, [section]: savedCount }));
        setEditingAllocation(null);
      }
      onChanged(row);
      setSaved("Đã lưu thay đổi.");
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.backendCode : undefined;
      const versionConflict =
        cause instanceof ApiError && cause.status === 409 && code === "GUEST_VERSION_CONFLICT";
      let message =
        sharedGuestQuotaError(cause) ??
        (code ? ruleErrors[code] : undefined) ??
        "Không thể lưu thay đổi. Vui lòng thử lại.";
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
  function countChanged(id: string, next: number) {
    if (!editable()) return;
    const previous = base.receptions.find((r) => r.receptionId === id)?.expectedPeople ?? 0;
    if (!Number.isInteger(next) || next < 0) return;
    if (next > Math.max(PARTY_RECEPTION_PLACES_LIMIT, previous)) {
      setError(PARTY_RECEPTION_PLACES_MESSAGE);
      return;
    }
    const current = base.receptions.find((r) => r.receptionId === id);
    const reason = allocationEditReason(current?.phase ?? "NOT_INVITED", previous, next);
    if (reason) {
      explain("Không thể thay đổi số suất", reason);
      return;
    }
    setCounts((prev) => ({ ...prev, [id]: next }));
    setError("");
  }
  useEffect(() => {
    let active = true;
    void getParty(api, weddingId, guest.id)
      .then((row) => {
        if (!active) return;
        setBase((current) => (current.version <= row.version ? row : current));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [api, weddingId, guest.id]);
  const ruleErrors: Record<string, string> = {
    PARTY_IDENTITY_LOCKED: identityLockReason,
    PARTY_LEADER_REQUIRED: "Hãy chọn và lưu người đại diện khác trước khi xóa.",
    MEMBER_HAS_SLOTS: "Thành viên đang gắn suất tại một hoặc nhiều tiệc. Gỡ gán trước khi xóa.",
    SEATED_SIDE_LOCKED: "Nhóm đã được xếp bàn. Gỡ các ghế đã xếp trước khi đổi phía khách.",
    SEATED_PLACE_LOCKED: "Suất đã được xếp bàn. Hãy xử lý chỗ ngồi trước khi thu hồi.",
    GUEST_ALREADY_CHECKED_IN:
      "Người này đã check-in. Xử lý check-in tại quầy trước khi bỏ chọn hoặc giảm phản hồi.",
    PEOPLE_CONFLICT:
      "Chỉ thu hồi được suất chưa gắn người, chưa sử dụng, chưa xếp bàn và chưa check-in.",
    PARTY_NO_AVAILABLE_SLOTS: "Tiệc đã gán hết suất. Cấp thêm suất trước khi chọn người mới.",
    RSVP_OPEN_EDIT_BLOCKED:
      "Khách đang tự phản hồi. Khóa riêng nhóm tại tiệc này trước khi chỉnh thay khách.",
    RSVP_NOT_OPEN: "Chưa mở RSVP. Bạn có thể gán người vào suất với trạng thái Chưa phản hồi.",
    RSVP_REOPEN_BLOCKED: "Đã hết hạn hoặc tiệc đã kết thúc. Kiểm tra lịch RSVP trước khi mở lại.",
    GUEST_CONTACT_IN_USE:
      "Số điện thoại hoặc email đã thuộc một nhóm khác. Kiểm tra liên hệ trước khi lưu.",
  };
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
              Nhóm {base.recipientName}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Người đại diện ·{" "}
              {base.members.find((m) => m.key === base.leaderGuestId)?.fullName ??
                base.recipientName}
            </p>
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
          <div className="grid grid-cols-3 gap-2">
            {[
              ["Thành viên", base.members.length],
              ["Tiệc được mời", base.receptions.filter((r) => r.receptionInvitationId).length],
              ["Lượt suất mời", base.totalSlots],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
              </div>
            ))}
          </div>
          <details className="rounded-xl border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Thông tin người đại diện / chủ nhóm
            </summary>
            <form
              className="mt-4 space-y-3"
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
              <p className="text-xs text-muted-foreground">
                Liên hệ, ghi chú và phân loại áp dụng cho nhóm qua các tiệc.
              </p>
              <label className="grid gap-1 text-sm">
                Tên người đại diện / người nhận thiệp
                <input
                  required
                  maxLength={150}
                  value={profile.recipientName}
                  readOnly={base.published || !canEdit}
                  onClick={() => {
                    if (base.published)
                      explain("Tên người nhận đã được giữ cố định", identityLockReason);
                  }}
                  onChange={(e) => setProfile((p) => ({ ...p, recipientName: e.target.value }))}
                  className={fieldClass}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Xưng hô
                <input
                  maxLength={50}
                  value={profile.honorific ?? ""}
                  readOnly={base.published || !canEdit || busy}
                  onChange={(event) =>
                    setProfile((current) => ({ ...current, honorific: event.target.value || null }))
                  }
                  className={fieldClass}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Người đại diện
                {base.published ? (
                  <button
                    type="button"
                    onClick={() => explain("Không thể đổi người đại diện", identityLockReason)}
                    className={`${fieldClass} flex items-center justify-between text-left`}
                  >
                    {base.members.find((m) => m.key === base.leaderGuestId)?.fullName ?? "Đại diện"}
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
                    {base.members.map((m) => (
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
          </details>
          <section className="space-y-3 border-t pt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">Danh sách thành viên</h3>
              {canEdit && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy || base.members.length >= 50}
                  onClick={() => setAddingMember((v) => !v)}
                >
                  <Plus className="size-4" /> Thêm thành viên
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Danh sách người dùng chung giữa các tiệc. Thêm tên chưa cấp thêm suất.
            </p>
            {base.published && (
              <div className="space-y-3 rounded-xl border border-[#F7E9CB] border-l-4 border-l-[#D97706] bg-[#FFFBEB] p-4 text-[#78350F]">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#F7E9CB] text-[#78350F]">
                    <LockKeyhole className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h4 className="text-sm font-medium">Thông tin người đại diện được bảo vệ</h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#78350F]">
                      {base.receptions.some((r) => r.phase === "OPEN")
                        ? `${base.receptions
                            .filter((r) => r.phase === "OPEN")
                            .map(
                              (r) =>
                                receptionLabels[r.receptionType as keyof typeof receptionLabels] ??
                                "Tiệc",
                            )
                            .join(", ")} đang nhận phản hồi RSVP.`
                        : "Nhóm đã có tiệc mở nhận RSVP hoặc đã có phản hồi/check-in."}
                    </p>
                  </div>
                </div>
                {base.receptions.some((r) => r.lockedSeparately) && (
                  <p className="text-sm leading-relaxed">
                    Đã khóa riêng nhóm tại{" "}
                    {base.receptions
                      .filter((r) => r.lockedSeparately)
                      .map(
                        (r) =>
                          receptionLabels[r.receptionType as keyof typeof receptionLabels] ??
                          "Tiệc",
                      )
                      .join(", ")}
                    . Bạn có thể chỉnh suất và RSVP trong thẻ tiệc theo trạng thái hiện tại.
                  </p>
                )}
                <details className="group">
                  <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-lg bg-[#F7E9CB] px-3 py-2 text-xs font-medium text-[#78350F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97706] [&::-webkit-details-marker]:hidden">
                    Xem thông tin được bảo vệ
                    <ChevronDown
                      className="size-4 transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <div className="mt-3 space-y-2 border-t border-[#F7E9CB] pt-3 text-xs leading-relaxed">
                    <ul className="list-disc space-y-1 pl-4">
                      <li>Tên người nhận, xưng hô và người đại diện được giữ cố định.</li>
                      <li>Không thể xóa thành viên hiện có khỏi nhóm.</li>
                    </ul>
                    <p>
                      Bạn vẫn có thể thêm thành viên mới, cập nhật liên hệ và ghi chú. Phân bổ suất
                      và chỉnh thay khách tuân theo trạng thái của từng tiệc.
                    </p>
                    <p>Khóa riêng RSVP tại một tiệc vẫn giữ cơ chế bảo vệ danh tính này.</p>
                  </div>
                </details>
              </div>
            )}
            {canEdit && addingMember && (
              <PartyMemberForm
                onCancel={() => setAddingMember(false)}
                disabled={busy || base.members.length >= 50}
                onAdd={async (name, requestId) => {
                  await createPartyMember(api, weddingId, guest.id, name, requestId);
                  const row = await getParty(api, weddingId, guest.id);
                  setBase(row);
                  setAddingMember(false);
                  onChanged(row);
                }}
              />
            )}
            {base.members.map((member) => (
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
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
                  aria-label={
                    base.published
                      ? `Vì sao không thể xóa ${member.fullName}?`
                      : `Xóa ${member.fullName}`
                  }
                  onClick={() => {
                    if (!editable()) return;
                    if (base.published) {
                      explain("Không thể xóa thành viên", identityLockReason);
                      return;
                    }
                    if (member.key === base.leaderGuestId || member.role === "PRIMARY") {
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
                        `Đang được gán tại ${base.receptions
                          .filter(
                            (r) =>
                              member.statusByReception[r.receptionId] &&
                              member.statusByReception[r.receptionId] !== "NOT_SELECTED",
                          )
                          .map(
                            (r) =>
                              receptionLabels[r.receptionType as keyof typeof receptionLabels] ??
                              "Tiệc",
                          )
                          .join(", ")}. Gỡ gán tại các tiệc này trước khi xóa.`,
                      );
                      return;
                    }
                    setDialog({
                      title: `Xóa ${member.fullName} khỏi nhóm?`,
                      description: "Xóa khỏi danh sách thành viên. Lịch sử vẫn được giữ.",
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
                  {base.published ? (
                    <>
                      <LockKeyhole className="size-3" aria-hidden="true" /> Không thể xóa{" "}
                      <Info className="size-3" aria-hidden="true" />
                    </>
                  ) : (
                    "Xóa"
                  )}
                </button>
              </div>
            ))}
          </section>
          <section className="space-y-3 border-t pt-5">
            <h3 className="font-semibold">
              Tiệc được mời ({base.receptions.filter((r) => r.receptionInvitationId).length})
            </h3>
            {receptions.map((reception) => {
              const current = base.receptions.find((r) => r.receptionId === reception.id);
              const phase = current?.phase ?? "NOT_INVITED";
              const expanded = selectedReception === reception.id;
              const stored = current?.expectedPeople ?? 0;
              const value =
                editingAllocation === reception.id ? (counts[reception.id] ?? stored) : stored;
              const registered = stored - (current?.unregisteredSlots ?? 0);
              const reason = memberEditReason(phase);
              const available = current?.unregisteredSlots ?? 0;
              const minimum = current?.removableSlots == null ? 0 : stored - current.removableSlots;
              return (
                <article
                  key={reception.id}
                  className="overflow-hidden rounded-2xl border bg-background/40"
                >
                  <button
                    type="button"
                    aria-expanded={expanded}
                    className="w-full p-4 text-left hover:bg-muted/40"
                    onClick={() => setSelectedReception(expanded ? "" : reception.id)}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <strong className="text-sm">{receptionLabels[reception.type]}</strong>
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        {current?.lockedSeparately ? "Khóa riêng nhóm" : phaseLabels[phase]}
                        <ChevronDown
                          className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`}
                        />
                      </span>
                    </span>
                    <span className="mt-3 grid grid-cols-3 gap-2 text-sm">
                      {[
                        ["Suất được cấp", stored],
                        ["Đã gán", `${registered}/${stored}`],
                        ["Xác nhận đi", current?.confirmedPartySize ?? 0],
                      ].map(([label, n]) => (
                        <span key={label}>
                          <span className="block text-xs text-muted-foreground">{label}</span>
                          <span className="mt-1 block font-medium tabular-nums">{n}</span>
                        </span>
                      ))}
                    </span>
                  </button>
                  {expanded && (
                    <div className="space-y-3 px-4 pb-4">
                      {current?.rsvpDeadline && (
                        <p className="text-xs text-muted-foreground">
                          Hạn phản hồi · {new Date(current.rsvpDeadline).toLocaleString("vi-VN")}
                        </p>
                      )}
                      <div className="space-y-2 rounded-xl bg-muted/50 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-medium">Suất mời được cấp</h4>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={!canEdit || busy || phase === "CLOSED"}
                            onClick={() =>
                              setEditingAllocation(
                                editingAllocation === reception.id ? null : reception.id,
                              )
                            }
                          >
                            {stored} suất <Pencil className="size-3" />
                          </Button>
                        </div>
                        <div className="h-1 overflow-hidden rounded-full bg-border">
                          <div
                            className="h-full bg-primary"
                            style={{ width: `${stored ? (registered / stored) * 100 : 0}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>
                            Đã gán {registered}/{stored}
                          </span>
                          <span>Còn trống {available}</span>
                        </div>
                        {editingAllocation === reception.id && (
                          <div className="space-y-2 border-t pt-3">
                            <label className="grid gap-1 text-sm">
                              Số suất tại {receptionLabels[reception.type]}
                              <input
                                className={fieldClass}
                                type="number"
                                min={minimum}
                                max={Math.max(stored, PARTY_RECEPTION_PLACES_LIMIT)}
                                value={value}
                                disabled={busy}
                                onChange={(e) => countChanged(reception.id, Number(e.target.value))}
                              />
                            </label>
                            <p className="text-xs text-muted-foreground">
                              {PARTY_RECEPTION_PLACES_MESSAGE}{" "}
                              {current?.removableSlots != null &&
                                `Có ${current.removableSlots} suất đủ điều kiện thu hồi.`}
                            </p>
                            {phase === "OPEN" && (
                              <p className="text-xs text-muted-foreground">
                                Khóa riêng nhóm tại tiệc này trước khi giảm suất.
                              </p>
                            )}
                            <div className="flex flex-wrap gap-2">
                              <Button
                                disabled={busy || value === stored}
                                onClick={() => {
                                  const allocations = base.receptions
                                    .filter(
                                      (r) =>
                                        r.receptionInvitationId || r.receptionId === reception.id,
                                    )
                                    .filter(
                                      (r) =>
                                        r.receptionId !== reception.id ||
                                        value > 0 ||
                                        base.published,
                                    )
                                    .map((r) => ({
                                      receptionId: r.receptionId,
                                      expectedPeople:
                                        r.receptionId === reception.id ? value : r.expectedPeople,
                                    }));
                                  void run(
                                    () =>
                                      setWeddingGuestReceptions(
                                        api,
                                        weddingId,
                                        base.id,
                                        allocations,
                                        base.version,
                                        Object.fromEntries(
                                          base.receptions.map((r) => [r.receptionId, r.version]),
                                        ),
                                      ),
                                    reception.id,
                                  );
                                }}
                              >
                                Lưu tại tiệc này
                              </Button>
                              <Button
                                variant="ghost"
                                disabled={busy}
                                onClick={() => {
                                  setCounts((c) => ({ ...c, [reception.id]: stored }));
                                  setEditingAllocation(null);
                                }}
                              >
                                Hủy
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                      {reason && (
                        <div className="space-y-2 text-xs text-muted-foreground">
                          <p>{reason}</p>
                          {phase === "OPEN" && canEditReception && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => lock(true)}
                            >
                              <LockKeyhole className="size-3" /> Khóa riêng nhóm tại tiệc này
                            </Button>
                          )}
                        </div>
                      )}
                      {current?.lockedSeparately && (
                        <p className="text-xs text-muted-foreground">
                          Khách có thể gửi yêu cầu chờ xử lý. Khóa chỉ áp dụng cho nhóm tại tiệc
                          này.
                        </p>
                      )}
                      <div className="grid grid-cols-[minmax(0,1fr)_4rem_7rem] gap-2 border-b pb-2 text-xs text-muted-foreground">
                        <span>Thành viên</span>
                        <span>Gán suất</span>
                        <span>RSVP</span>
                      </div>
                      {base.members.map((member) => {
                        const status = member.statusByReception[reception.id];
                        const assigned = Boolean(status && status !== "NOT_SELECTED");
                        const link = member.receptionLinks?.find(
                          (l) => l.receptionId === reception.id,
                        );
                        const change = (
                          invited: boolean,
                          answer?: "ATTENDING" | "MAYBE" | "DECLINED" | "PENDING",
                        ) =>
                          void run(() =>
                            toggleMemberReception(
                              api,
                              weddingId,
                              base.id,
                              member.key,
                              reception.id,
                              invited,
                              answer,
                              current?.version,
                              true,
                            ),
                          );
                        return (
                          <div
                            key={member.key}
                            className="grid grid-cols-[minmax(0,1fr)_4rem_7rem] items-center gap-2 border-b py-2 text-sm"
                          >
                            <div className="min-w-0 break-words">
                              {member.fullName}
                              {member.role === "PRIMARY" && (
                                <small className="block text-xs text-muted-foreground">
                                  Đại diện
                                </small>
                              )}
                              {link?.tableName && (
                                <small className="block text-xs text-muted-foreground">
                                  {link.tableName} · ghế {link.seatNumber}
                                </small>
                              )}
                              {link?.checkedIn && (
                                <small className="block text-xs text-muted-foreground">
                                  Đã check-in
                                </small>
                              )}
                            </div>
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              aria-label={`Gán suất ${member.fullName} tại ${receptionLabels[reception.type]}`}
                              checked={assigned}
                              disabled={
                                busy ||
                                !canEditReception ||
                                Boolean(reason) ||
                                Boolean(link?.checkedIn) ||
                                (!assigned && available === 0)
                              }
                              onChange={(e) =>
                                change(e.target.checked, e.target.checked ? "PENDING" : undefined)
                              }
                            />
                            <select
                              aria-label={`Phản hồi ${member.fullName} tại ${receptionLabels[reception.type]}`}
                              className="min-w-0 rounded-lg border bg-background p-2 text-xs"
                              value={assigned ? status : "NOT_SELECTED"}
                              disabled={
                                busy ||
                                !canEditReception ||
                                !assigned ||
                                Boolean(reason) ||
                                phase === "NOT_OPEN" ||
                                Boolean(link?.checkedIn)
                              }
                              onChange={(e) =>
                                change(
                                  true,
                                  e.target.value as "ATTENDING" | "MAYBE" | "DECLINED" | "PENDING",
                                )
                              }
                            >
                              {!assigned && <option value="NOT_SELECTED">Chưa gán</option>}
                              {Object.entries(attendanceLabels)
                                .filter(([id]) => id !== "NOT_SELECTED")
                                .map(([id, label]) => (
                                  <option key={id} value={id}>
                                    {label}
                                  </option>
                                ))}
                            </select>
                          </div>
                        );
                      })}
                      {!available && (
                        <p className="text-xs text-muted-foreground">
                          Đã gán hết suất. Cấp thêm suất trước khi chọn người mới.
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        Thay đổi thành viên và RSVP được lưu ngay. Gỡ người giữ nguyên suất mời và
                        ghế bàn; ghế cần được kiểm tra lại.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {canViewRsvp && current?.receptionInvitationId && (
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/weddings/${weddingId}/receptions/${reception.id}/rsvp`}>
                              Quản lý RSVP
                            </Link>
                          </Button>
                        )}
                        {canViewSeating && current?.receptionInvitationId && (
                          <Button variant="outline" size="sm" asChild>
                            <Link
                              href={`/weddings/${weddingId}/receptions/${reception.id}/seating`}
                            >
                              Xếp bàn
                            </Link>
                          </Button>
                        )}
                        {canEditReception &&
                          current?.receptionInvitationId &&
                          phase !== "CLOSED" && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              onClick={() => lock(!current.lockedSeparately)}
                            >
                              {current.lockedSeparately
                                ? "Gỡ khóa riêng nhóm"
                                : "Khóa RSVP nhóm tại tiệc này"}
                            </Button>
                          )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        </div>
        <footer className="flex flex-wrap justify-end gap-2 border-t p-4">
          <Button variant="outline" onClick={close}>
            Đóng
          </Button>
          {base.invitationPath && (
            <Button
              variant="outline"
              onClick={() => base.invitationPath && onCopy(base.invitationPath)}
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
