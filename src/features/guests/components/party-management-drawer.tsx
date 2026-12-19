"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  X,
  LockKeyhole,
  UnlockKeyhole,
  Minus,
  Plus,
  Copy,
  RefreshCw,
  Trash2,
  ChevronDown,
  ChevronUp,
  User,
} from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { trapDialogFocus } from "@/shared/lib/dialog-focus";
import type { Reception } from "@/shared/api/receptions";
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

const partyNameEditBlocked =
  "Hãy khóa RSVP của nhóm hoặc toàn tiệc ở tất cả các tiệc đang nhận RSVP trước khi sửa tên hoặc xưng hô.";

const partyActionErrors = new Map<string, string>([
  ["PARTY_IDENTITY_LOCKED", "Thao tác này bị chặn vì danh tính chung của nhóm đã được bảo vệ."],
  ["PARTY_NAME_RSVP_OPEN", partyNameEditBlocked],
  ["MEMBER_HAS_SLOTS", "Hãy gỡ thành viên này khỏi tất cả các tiệc trước khi xóa khỏi nhóm."],
  ["PARTY_LEADER_REQUIRED", "Hãy chọn người đại diện khác trước khi xóa thành viên này."],
  ["GUEST_ALREADY_CHECKED_IN", "Người này đã check-in. Hãy kiểm tra check-in tại quầy trước."],
  ["RECEPTION_CLOSED", "Tiệc đã kết thúc hoặc đang được xóa nên không thể chỉnh tại tiệc này."],
  ["RECEPTION_FINALIZED", "Tiệc đã được chốt nên không thể chỉnh tại tiệc này."],
  ["INVITATION_NOT_PUBLISHED", "Tiệc chưa mở RSVP. Bạn chỉ có thể phân bổ người vào suất."],
  ["PARTY_SIZE_LIMIT", PARTY_RECEPTION_PLACES_MESSAGE],
  ["PEOPLE_CONFLICT", "Không thể giảm suất đang gắn người hoặc đã xếp chỗ."],
  ["SEATED_PLACE_LOCKED", "Hãy gỡ các chỗ đã xếp trước khi bỏ mời nhóm khỏi tiệc này."],
  ["SEATED_SIDE_LOCKED", "Hãy gỡ các chỗ đã xếp trước khi đổi phía khách mời."],
  ["GUEST_CONTACT_IN_USE", "Số điện thoại hoặc email này đã được dùng cho một nhóm khách khác."],
]);

function profileOf(row: WeddingGuestRow): Omit<PartyUpdate, "expectedVersion"> {
  const leader =
    row.members.find((m) => m.key === row.leaderGuestId) ??
    row.members.find((m) => m.role === "PRIMARY");
  return {
    recipientName: row.recipientName,
    honorific: row.honorific,
    side: row.side,
    group: row.group,
    phone: row.phone,
    email: row.email,
    note: row.note,
    leaderGuestId: row.leaderGuestId ?? leader?.key ?? null,
    leaderFullName: leader?.fullName ?? row.recipientName,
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
  scopedReceptionId,
  allowedGroups,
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
  scopedReceptionId?: string;
  allowedGroups?: { id: string; name: string }[];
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
  const [addMemberKey, setAddMemberKey] = useState("");
  const [addingToReceptionId, setAddingToReceptionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [dialog, setDialog] = useState<GuestRuleNotice | null>(null);
  const savedProfile = profileOf(base);
  const hasSeparateInvitationName = savedProfile.recipientName !== savedProfile.leaderFullName;
  const hasOpenRsvp = base.receptions.some((r) => r.phase === "OPEN");
  const nameReadOnly = !canEdit || hasOpenRsvp;
  const dirty =
    JSON.stringify(profile) !== JSON.stringify(savedProfile) ||
    JSON.stringify(counts) !== JSON.stringify(countsOf(base));
  const info = guest.receptions.find((r) => r.receptionId === selectedReception);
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
      "Bạn không có quyền chỉnh sửa nhóm khách này trong phạm vi được phân công.",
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
      if (
        cause instanceof ApiError &&
        cause.status === 409 &&
        code === "LOCAL_DUPLICATE_CONFIRMATION_REQUIRED" &&
        section === "profile"
      ) {
        const dup = cause.duplicateConflict;
        const candidateLines = (dup?.candidates ?? [])
          .map(
            (c) =>
              `• ${c.recipientName} (${[c.phone, c.email].filter(Boolean).join(" · ") || "Chưa có liên hệ"})`,
          )
          .join("\n");
        setError(
          `Có nhóm trùng tên và thông tin liên hệ trong ${dup?.receptionName ?? "tiệc đang chọn"}.`,
        );
        setDialog({
          title: `Trùng tên và liên hệ trong ${dup?.receptionName ?? "tiệc này"}`,
          description:
            "Đã có nhóm khách cùng tên và thông tin liên hệ trong buổi tiệc này:\n" +
            (candidateLines || "• Hồ sơ trùng tên và liên hệ") +
            "\nBạn có muốn vẫn lưu thông tin này cho nhóm riêng hiện tại không?",
          actionLabel: "Vẫn lưu riêng",
          action: () => {
            void run(
              () =>
                updateParty(
                  api,
                  weddingId,
                  guest.id,
                  {
                    ...profile,
                    expectedVersion: base.version,
                    confirmDuplicate: true,
                  },
                  scopedReceptionId,
                ),
              "profile",
            );
          },
        });
        return;
      }
      const versionConflict =
        cause instanceof ApiError &&
        cause.status === 409 &&
        (code === "GUEST_VERSION_CONFLICT" || code === "CONCURRENCY_CONFLICT");
      const ruleMessage =
        code === "RSVP_OPEN_EDIT_BLOCKED"
          ? memberEditReason("OPEN")
          : partyActionErrors.get(code ?? "");
      const message = versionConflict
        ? "Dữ liệu đã thay đổi. Hãy tải lại thông tin trước khi lưu."
        : (ruleMessage ??
          sharedGuestQuotaError(cause) ??
          "Không thể lưu thay đổi. Vui lòng thử lại.");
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
        const row = await getParty(api, weddingId, guest.id, undefined, scopedReceptionId);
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
      title: `${locked ? "Khóa" : "Mở lại"} RSVP ${rec ? rec.name : "tiệc này"}?`,
      description: locked
        ? "Chỉ nhóm này bị khóa tại tiệc đang chọn. Khách sẽ không thể tự áp dụng thay đổi RSVP; phản hồi tiếp theo được gửi thành yêu cầu để bạn xử lý. Các tiệc khác vẫn giữ trạng thái hiện tại."
        : "Gỡ khóa riêng không vượt khóa toàn tiệc, lịch mở hoặc deadline. Khách chỉ tự cập nhật khi tiệc đang nhận RSVP.",
      actionLabel: locked ? "Khóa riêng nhóm tại tiệc này" : "Gỡ khóa riêng nhóm",
      action: () => {
        void run(async () => {
          await setPartyRsvpLock(api, weddingId, selectedReception, invitationId, locked);
          return getParty(api, weddingId, guest.id, undefined, scopedReceptionId);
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
                    updateParty(
                      api,
                      weddingId,
                      guest.id,
                      {
                        ...profile,
                        expectedVersion: base.version,
                      },
                      scopedReceptionId,
                    ),
                  "profile",
                );
            }}
          >
            <h3 className="font-semibold">Thông tin nhóm</h3>
            <label className="grid gap-1 text-sm">
              Tên người đại diện
              <input
                required
                maxLength={150}
                value={profile.leaderFullName ?? ""}
                readOnly={nameReadOnly}
                onChange={(e) => {
                  const name = e.target.value;
                  setProfile((p) => ({
                    ...p,
                    leaderFullName: name,
                    recipientName: hasSeparateInvitationName ? p.recipientName : name,
                  }));
                }}
                className={fieldClass}
              />
            </label>
            {hasSeparateInvitationName && (
              <label className="grid gap-1 text-sm">
                Tên trên thiệp
                <input
                  required
                  maxLength={150}
                  value={profile.recipientName}
                  readOnly={nameReadOnly}
                  onChange={(e) => setProfile((p) => ({ ...p, recipientName: e.target.value }))}
                  className={fieldClass}
                />
              </label>
            )}
            <label className="grid gap-1 text-sm">
              Xưng hô
              <input
                maxLength={50}
                value={profile.honorific ?? ""}
                readOnly={nameReadOnly}
                onChange={(e) => setProfile((p) => ({ ...p, honorific: e.target.value || null }))}
                className={fieldClass}
              />
            </label>
            {canEdit && hasOpenRsvp && (
              <p className="text-xs text-muted-foreground">{partyNameEditBlocked}</p>
            )}
            {canEdit && !base.published && base.members.length > 1 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">
                  Đổi người đại diện
                </summary>
                <select
                  aria-label="Chọn người đại diện"
                  value={profile.leaderGuestId ?? ""}
                  disabled={busy}
                  onChange={(e) => {
                    const leader = base.members.find((m) => m.key === e.target.value);
                    if (!leader) return;
                    setProfile((p) => ({
                      ...p,
                      leaderGuestId: leader.key,
                      leaderFullName: leader.fullName,
                      recipientName: hasSeparateInvitationName ? p.recipientName : leader.fullName,
                    }));
                  }}
                  className={`${fieldClass} mt-2 w-full`}
                >
                  {base.members.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
              </details>
            )}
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
                  {(allowedGroups && allowedGroups.length > 0
                    ? [
                        ...(allowedGroups.some((g) => g.id === profile.group)
                          ? []
                          : [{ id: profile.group, name: groupLabels[profile.group] }]),
                        ...allowedGroups,
                      ]
                    : Object.entries(groupLabels).map(([id, name]) => ({ id, name }))
                  ).map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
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
              {scopedReceptionId || receptions.length <= 1
                ? "Thành viên trong lời mời của buổi tiệc này."
                : "Danh sách chung của đám cưới."}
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
                  aria-label={`Xóa ${member.fullName}`}
                  title={`Xóa ${member.fullName} khỏi nhóm`}
                  className="inline-flex items-center justify-center rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600"
                  onClick={() => {
                    if (!editable()) return;
                    if (member.key === guest.leaderGuestId || member.role === "PRIMARY") {
                      explain(
                        "Không thể xóa người đại diện",
                        "Hãy chọn người đại diện khác và lưu thông tin nhóm trước khi xóa thành viên này.",
                      );
                      return;
                    }
                    const assignedReceptionIds = Object.keys(member.statusByReception).filter(
                      (id) => member.statusByReception[id] !== "NOT_SELECTED",
                    );
                    const closedReception = guest.receptions.find(
                      (r) => r.phase === "CLOSED" && assignedReceptionIds.includes(r.receptionId),
                    );
                    if (closedReception) {
                      const reception = receptions.find(
                        (r) => r.id === closedReception.receptionId,
                      );
                      const label = reception ? reception.name : "một tiệc";
                      explain(
                        "Không thể xóa thành viên",
                        `${member.fullName} vẫn có suất ở ${label} đã kết thúc hoặc đang được xóa. Phân bổ của tiệc này được giữ lại.`,
                      );
                      return;
                    }
                    if (assignedReceptionIds.length > 0) {
                      explain(
                        "Thành viên vẫn đang được chọn vào tiệc",
                        "Hãy gỡ thành viên này khỏi tất cả các tiệc trước khi xóa khỏi nhóm.",
                      );
                      return;
                    }
                    setDialog({
                      title: `Xóa ${member.fullName} khỏi nhóm?`,
                      description:
                        "Thành viên này sẽ được lưu trữ khỏi danh sách nhóm. Lịch sử RSVP và dữ liệu các tiệc vẫn được giữ.",
                      actionLabel: "Xóa khỏi nhóm",
                      action: () => {
                        void run(async () => {
                          await removePartyMember(
                            api,
                            weddingId,
                            guest.id,
                            member.key,
                            base.version,
                            scopedReceptionId,
                          );
                          return getParty(api, weddingId, guest.id, undefined, scopedReceptionId);
                        });
                      },
                    });
                  }}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            ))}
            {canEdit && (
              <PartyMemberForm
                onAdd={async (name, requestId) => {
                  await createPartyMember(
                    api,
                    weddingId,
                    guest.id,
                    name,
                    requestId,
                    scopedReceptionId,
                  );
                  const row = await getParty(
                    api,
                    weddingId,
                    guest.id,
                    undefined,
                    scopedReceptionId,
                  );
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
                    <p className="text-sm font-medium">{reception.name}</p>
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
                      aria-label={`Giảm suất ${reception.name}`}
                      onClick={() => countChanged(reception.id, value - 1)}
                    >
                      <Minus className="size-4" />
                    </Button>
                    <input
                      type="number"
                      min={0}
                      max={max}
                      aria-label={`Số suất ${reception.name}`}
                      value={value}
                      readOnly={!canEdit || busy}
                      onChange={(e) => countChanged(reception.id, Number(e.target.value))}
                      className="w-16 rounded-lg border bg-background p-2 text-center text-sm"
                    />
                    <Button
                      variant="ghost"
                      disabled={busy || !canEdit || value >= max}
                      aria-label={`Tăng suất ${reception.name}`}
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
                        scopedReceptionId,
                      ),
                    "allocations",
                  );
              }}
            >
              Lưu phân bổ suất
            </Button>
          </section>
          <section className="divide-y border-t pt-2">
            {receptions.map((r) => {
              const isOpen = selectedReception === r.id;
              const recInfo = guest.receptions.find((item) => item.receptionId === r.id);
              const recAtLimit =
                recInfo !== undefined &&
                recInfo.expectedPeople >= PARTY_RECEPTION_PLACES_LIMIT &&
                recInfo.unregisteredSlots === 0;
              const recInvited = guest.members.filter((m) => {
                const st = m.statusByReception[r.id];
                return st !== undefined && st !== "NOT_SELECTED";
              });
              const recUninvited = guest.members.filter((m) => {
                const st = m.statusByReception[r.id];
                return st === undefined || st === "NOT_SELECTED";
              });
              const recAddKey = recUninvited.some((m) => m.key === addMemberKey)
                ? addMemberKey
                : (recUninvited[0]?.key ?? "");

              return (
                <div key={r.id} className="py-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setSelectedReception(isOpen ? "" : r.id)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left font-semibold text-foreground transition-colors hover:text-primary"
                  >
                    <span>{r.name}</span>
                    {isOpen ? (
                      <ChevronUp className="size-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="space-y-3 pb-4">
                      {recInfo && (
                        <div className={`rounded-xl border p-4 ${phaseTone(recInfo.phase)}`}>
                          <p className="flex items-center gap-2 text-sm font-semibold">
                            {recInfo.phase === "OPEN" ? (
                              <UnlockKeyhole className="size-4" />
                            ) : (
                              <LockKeyhole className="size-4" />
                            )}
                            {r.name} · {phaseLabels[recInfo.phase]}
                          </p>
                          <p className="mt-2 text-xs leading-relaxed">
                            {recInfo.phase === "OPEN"
                              ? "Khách đang tự cập nhật phản hồi. Khóa riêng nhóm tại tiệc này trước khi chỉnh thay khách. Các tiệc khác không bị ảnh hưởng."
                              : recInfo.phase === "LOCKED" || recInfo.phase === "EXPIRED"
                                ? "Bạn có thể chỉnh phản hồi và phân bổ người tại tiệc này. Danh tính chung của nhóm vẫn được bảo vệ."
                                : recInfo.phase === "NOT_OPEN"
                                  ? "Tiệc chưa mở nhận RSVP. Bạn có thể chọn người được mời trước khi mở RSVP."
                                  : recInfo.phase === "NOT_INVITED"
                                    ? "Nhóm chưa được mời. Cấp suất ở phần trên để bắt đầu."
                                    : "Tiệc đã kết thúc; chỉ xem thông tin."}
                          </p>
                          {recInfo.rsvpDeadline && (
                            <p className="mt-2 text-xs">
                              Hạn RSVP: {new Date(recInfo.rsvpDeadline).toLocaleString("vi-VN")}
                            </p>
                          )}
                        </div>
                      )}
                      {canEditReception &&
                        recInfo?.receptionInvitationId &&
                        recInfo.phase !== "CLOSED" && (
                          <details className="rounded-xl border p-3">
                            <summary className="cursor-pointer text-sm">
                              Tùy chọn riêng cho nhóm
                            </summary>
                            <p className="my-2 text-xs text-muted-foreground">
                              Chỉ áp dụng cho nhóm này. Gỡ khóa riêng không vượt lịch mở, khóa toàn
                              tiệc hoặc deadline.
                            </p>
                            <Button
                              variant="outline"
                              disabled={busy}
                              onClick={() => lock(!recInfo.lockedSeparately)}
                            >
                              {recInfo.lockedSeparately
                                ? "Gỡ khóa riêng nhóm tại tiệc này"
                                : "Khóa riêng nhóm tại tiệc này"}
                            </Button>
                          </details>
                        )}
                      {recAtLimit && (
                        <p className="text-xs text-muted-foreground">
                          {PARTY_RECEPTION_PLACES_MESSAGE} Hãy bỏ chọn một người để dùng lại suất
                          hiện có.
                        </p>
                      )}
                      {recInvited.length === 0 && recInfo && recInfo.phase !== "NOT_INVITED" && (
                        <p className="py-2 text-xs text-muted-foreground">
                          Chưa có thành viên nào được phân bổ vào tiệc này.
                        </p>
                      )}
                      {recInvited.map((member) => (
                        <div
                          key={member.key}
                          className="grid grid-cols-[1fr_minmax(9rem,auto)] items-center gap-3 border-b py-2.5 last:border-b-0"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#fdf4f6] text-[#a62b4c]/70">
                              <User className="size-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-foreground">
                                {member.fullName}
                              </p>
                              {canEditReception && recInfo?.phase !== "CLOSED" && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  aria-label={`Gỡ ${member.fullName} khỏi ${r.name}`}
                                  className="mt-0.5 inline-flex items-center gap-1 text-xs text-[#a62b4c]/80 underline underline-offset-2 transition-colors hover:text-[#a62b4c]"
                                  onClick={() => {
                                    const reason = memberEditReason(
                                      recInfo?.phase ?? "NOT_INVITED",
                                    );
                                    if (reason) {
                                      blockedMember(reason);
                                      return;
                                    }
                                    void run(() =>
                                      toggleMemberReception(
                                        api,
                                        weddingId,
                                        guest.id,
                                        member.key,
                                        r.id,
                                        false,
                                        undefined,
                                        base.receptions.find((item) => item.receptionId === r.id)
                                          ?.version,
                                        scopedReceptionId,
                                      ),
                                    );
                                  }}
                                >
                                  <Trash2 className="size-3" aria-hidden="true" />
                                  <span>Rời tiệc</span>
                                </button>
                              )}
                            </div>
                          </div>
                          <select
                            aria-label={`Phản hồi ${member.fullName} tại ${r.name}`}
                            value={member.statusByReception[r.id] ?? "PENDING"}
                            disabled={busy || !canEditReception}
                            className={`${fieldClass} w-auto min-w-[9rem]`}
                            onChange={(e) => {
                              if (!canEditReception) return;
                              const reason = memberEditReason(recInfo?.phase ?? "NOT_INVITED");
                              if (reason) {
                                blockedMember(reason);
                                return;
                              }
                              const status = e.target.value;
                              if (recInfo?.phase === "NOT_OPEN" && status !== "PENDING") {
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
                                  r.id,
                                  true,
                                  status as "ATTENDING" | "MAYBE" | "DECLINED" | "PENDING",
                                  base.receptions.find((item) => item.receptionId === r.id)
                                    ?.version,
                                  scopedReceptionId,
                                ),
                              );
                            }}
                          >
                            {Object.entries(attendanceLabels)
                              .filter(([id]) => id !== "NOT_SELECTED")
                              .map(([id, label]) => (
                                <option
                                  key={id}
                                  value={id}
                                  disabled={recAtLimit && !member.statusByReception[r.id]}
                                >
                                  {label}
                                </option>
                              ))}
                          </select>
                        </div>
                      ))}
                      {canEditReception &&
                        recInfo &&
                        recInfo.phase !== "NOT_INVITED" &&
                        recInfo.phase !== "CLOSED" &&
                        recUninvited.length > 0 && (
                          <div className="pt-1">
                            {addingToReceptionId === r.id ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  aria-label="Chọn thành viên trong nhóm để thêm vào tiệc"
                                  value={recAddKey}
                                  disabled={busy}
                                  onChange={(e) => setAddMemberKey(e.target.value)}
                                  className={`${fieldClass} flex-1 min-w-40`}
                                >
                                  {recUninvited.map((m) => (
                                    <option key={m.key} value={m.key}>
                                      {m.fullName}
                                    </option>
                                  ))}
                                </select>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busy || !recAddKey || recAtLimit}
                                  onClick={() => {
                                    const reason = memberEditReason(recInfo.phase);
                                    if (reason) {
                                      blockedMember(reason);
                                      return;
                                    }
                                    setAddingToReceptionId(null);
                                    void run(() =>
                                      toggleMemberReception(
                                        api,
                                        weddingId,
                                        guest.id,
                                        recAddKey,
                                        r.id,
                                        true,
                                        "PENDING",
                                        base.receptions.find((item) => item.receptionId === r.id)
                                          ?.version,
                                        scopedReceptionId,
                                      ),
                                    );
                                  }}
                                >
                                  Thêm
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => setAddingToReceptionId(null)}
                                >
                                  Hủy
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busy || recAtLimit}
                                onClick={() => setAddingToReceptionId(r.id)}
                              >
                                <Plus className="mr-1 size-4" />
                                Thêm người vào tiệc
                              </Button>
                            )}
                          </div>
                        )}
                      <div className="flex flex-wrap gap-2">
                        {canViewRsvp && recInfo?.receptionInvitationId && (
                          <Button variant="outline" asChild>
                            <Link href={`/weddings/${weddingId}/receptions/${r.id}/rsvp`}>
                              Xem RSVP và duyệt yêu cầu thêm suất
                            </Link>
                          </Button>
                        )}
                        {canViewSeating && recInfo?.receptionInvitationId && (
                          <Button variant="outline" asChild>
                            <Link href={`/weddings/${weddingId}/receptions/${r.id}/seating`}>
                              Mở xếp bàn tiệc này
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        </div>
        <footer className="flex flex-wrap justify-end gap-2 border-t p-4">
          <Button variant="outline" onClick={close}>
            Đóng
          </Button>
          {(() => {
            const effectivePath = info?.invitationPath ?? guest.invitationPath;
            return effectivePath ? (
              <Button variant="outline" onClick={() => onCopy(effectivePath)}>
                <Copy className="mr-2 size-4" />
                Sao chép link
              </Button>
            ) : null;
          })()}
        </footer>
      </dialog>
      <GuestRuleDialog notice={dialog} onClose={() => setDialog(null)} />
    </>
  );
}
