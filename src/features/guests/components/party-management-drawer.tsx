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
  ExternalLink,
  RefreshCw,
  RotateCcw,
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
  renameParty,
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
  defaultPartyName,
  allocationEditReason,
  memberEditReason,
  phaseLabels,
  phaseTone,
  attendanceLabels,
} from "../utils/party-lifecycle";
import {
  hasFormulaPrefix,
  isValidGuestEmail,
  isValidGuestPhone,
} from "../utils/couple-import";
import { PartyMemberForm } from "./party-member-form";
import { GuestRuleDialog, type GuestRuleNotice } from "./guest-rule-dialog";
import {
  DIETARY_NOTE_MAX,
  PARTY_RECEPTION_PLACES_LIMIT,
  PARTY_RECEPTION_PLACES_MESSAGE,
} from "../utils/party-limits";

const partyNameEditBlocked = "Khóa RSVP của nhóm trước khi sửa tên hoặc danh xưng.";

const partyActionErrors = new Map<string, string>([
  ["PARTY_IDENTITY_LOCKED", "Thao tác này bị chặn vì danh tính chung của nhóm đã được bảo vệ."],
  ["PARTY_NAME_RSVP_OPEN", partyNameEditBlocked],
  ["MEMBER_ALREADY_RESPONDED", "Thành viên đã phản hồi RSVP. Hãy bỏ mời người này trước khi xóa khỏi nhóm."],
  ["MEMBER_HAS_SLOTS", "Thành viên đã phản hồi RSVP hoặc đang xếp ghế. Hãy bỏ mời trước khi xóa khỏi nhóm."],
  ["PARTY_LAST_MEMBER", "Muốn bỏ khách cuối cùng, hãy lưu trữ cả nhóm."],
  ["GUEST_ALREADY_CHECKED_IN", "Người này đã check-in. Hãy kiểm tra check-in tại quầy trước."],
  ["RECEPTION_CLOSED", "Tiệc đã kết thúc hoặc đang được xóa nên không thể chỉnh tại tiệc này."],
  ["RECEPTION_FINALIZED", "Tiệc đã được chốt nên không thể chỉnh tại tiệc này."],
  ["INVITATION_NOT_PUBLISHED", "Tiệc chưa mở RSVP. Bạn chỉ có thể quản lý danh sách khách."],
  ["PARTY_SIZE_LIMIT", PARTY_RECEPTION_PLACES_MESSAGE],
  ["PEOPLE_CONFLICT", "Không thể giảm xuống dưới số người đã gắn tên hoặc đã xếp chỗ."],
  ["SEATED_PLACE_LOCKED", "Hãy gỡ các chỗ đã xếp trước khi bỏ mời nhóm khỏi tiệc này."],
  ["SEATED_SIDE_LOCKED", "Hãy gỡ các chỗ đã xếp trước khi đổi phía khách mời."],
  ["GUEST_CONTACT_IN_USE", "Số điện thoại hoặc email này đã được dùng cho một nhóm khách khác."],
]);

function guestInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((word) => Array.from(word)[0])
      .join("")
      .toLocaleUpperCase("vi") || "KH"
  );
}

function profileOf(row: WeddingGuestRow, memberId?: string): Omit<PartyUpdate, "expectedVersion"> {
  const member = row.members.find((m) => m.key === memberId) ?? row.members[0];
  return {
    memberId: member?.key,
    recipientName: member?.fullName ?? "",
    honorific: member?.honorific ?? null,
    phone: member?.phone ?? null,
    email: member?.email ?? null,
    side: member?.side ?? "UNSPECIFIED",
    group: member?.group ?? "OTHER",
    note: member?.note ?? null,
    dietaryNote: member?.dietaryNote ?? null,
  };
}
function countsOf(row: WeddingGuestRow) {
  return Object.fromEntries(row.receptions.map((r) => [r.receptionId, r.expectedPeople]));
}
export function PartyManagementDrawer({
  weddingId,
  initialMemberId,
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
  onArchive,
  onRevokeInvitation,
  archiving = false,
  revokingInvitation = false,
}: {
  weddingId: string;
  guest: WeddingGuestRow;
  initialMemberId?: string;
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
  onArchive?: (invitationId: string, expectedVersion: number, receptionId: string) => void;
  onRevokeInvitation?: (invitationId: string, expectedVersion: number, receptionId: string) => void;
  archiving?: boolean;
  revokingInvitation?: boolean;
}) {
  const { api } = useRuntime();
  const titleId = useId();
  const panel = useRef<HTMLDialogElement>(null);
  const [base, setBase] = useState(guest);
  const [partyName, setPartyName] = useState(guest.partyName ?? "");
  const nameChanged = partyName.trim() !== (base.partyName ?? "");
  const [memberId, setMemberId] = useState<string | undefined>(
    initialMemberId ?? guest.members[0]?.key,
  );
  const [profile, setProfile] = useState(() =>
    profileOf(guest, initialMemberId ?? guest.members[0]?.key),
  );
  const [counts, setCounts] = useState(() => countsOf(guest));
  const [selectedReception, setSelectedReception] = useState(
    initialReceptionId ?? scopedReceptionId ?? receptions[0]?.id ?? "",
  );
  const [activeTab, setActiveTab] = useState<"details" | "group" | "rsvp">("details");
  const [showAddMember, setShowAddMember] = useState(false);
  const [addMemberKey, setAddMemberKey] = useState("");
  const [addingToReceptionId, setAddingToReceptionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState("");
  const [dialog, setDialog] = useState<GuestRuleNotice | null>(null);
  const savedProfile = profileOf(base, memberId);
  function showMember(id?: string) {
    if (busy) return;
    if (dirty) {
      explain("Chưa lưu thay đổi", "Hãy lưu thay đổi trước khi chuyển mục.");
      return;
    }
    setError("");
    setFieldErrors({});
    setSaved("");
    setMemberId(id);
    setProfile(profileOf(base, id));
    setActiveTab("details");
  }
  const info = base.receptions.find((r) => r.receptionId === selectedReception);
  const rec = receptions.find((r) => r.id === selectedReception);
  const activeMember = base.members.find((m) => m.key === memberId) ?? base.members[0];
  const activeMemberId = activeMember?.key;
  const activeMemberStatus =
    activeMember && selectedReception
      ? activeMember.statusByReception[selectedReception]
      : undefined;
  const currentInvitationId = info?.receptionInvitationId;
  const effectivePath = info?.invitationPath ?? base.invitationPath;
  const hasOpenRsvp = base.receptions.some((r) => r.phase === "OPEN");
  const nameReadOnly = !canEdit || hasOpenRsvp;
  const dirty =
    nameChanged ||
    JSON.stringify(profile) !== JSON.stringify(savedProfile) ||
    JSON.stringify(counts) !== JSON.stringify(countsOf(base));
  const unnamedCount = info?.additionalGuestAllowance ?? 0;
  function changeCompanionAllowance(delta: number) {
    if (!editable() || !info?.receptionInvitationId || !selectedReception) return;
    const previous = info.expectedPeople;
    const next = previous + delta;
    if (next < 1) return;
    if (next > Math.max(PARTY_RECEPTION_PLACES_LIMIT, previous)) {
      setError(PARTY_RECEPTION_PLACES_MESSAGE);
      return;
    }
    void run(
      () =>
        setWeddingGuestReceptions(
          api,
          weddingId,
          guest.id,
          [{ receptionId: selectedReception, expectedPeople: next }],
          base.version,
          Object.fromEntries(base.receptions.map((r) => [r.receptionId, r.version])),
          scopedReceptionId,
        ),
      "allocations",
    );
  }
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
        description: "Thông tin và danh sách khách đang nhập chưa được lưu.",
        actionLabel: "Bỏ thay đổi và đóng",
        action: onClose,
      });
  }
  async function run(
    action: () => Promise<WeddingGuestRow>,
    section?: "profile" | "allocations" | "partyName",
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setFieldErrors({});
    setSaved("");
    try {
      const row = await action();
      setBase(row);
      const stillHasMember = row.members.some((m) => m.key === memberId);
      const nextMemberId = stillHasMember ? memberId : row.members[0]?.key;
      if (!stillHasMember) {
        setMemberId(nextMemberId);
        setProfile(profileOf(row, nextMemberId));
      } else if (section === "profile") {
        setProfile(profileOf(row, nextMemberId));
      }
      if (section === "partyName") setPartyName(row.partyName ?? "");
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
      if (cause instanceof ApiError && cause.status === 400 && cause.fieldErrors) {
        const mapped: Record<string, string> = {};
        for (const [key, messages] of Object.entries(cause.fieldErrors)) {
          const msg = messages.find(Boolean);
          if (msg) mapped[key.toLowerCase()] = msg;
        }
        if (Object.keys(mapped).length > 0) {
          setFieldErrors(mapped);
          setError("Vui lòng kiểm tra lại các trường đang báo đỏ bên dưới.");
          return;
        }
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
        ? "Dữ liệu đã thay đổi ở nơi khác. Hãy tải lại thông tin trước khi lưu."
        : (ruleMessage ??
          sharedGuestQuotaError(cause) ??
          (cause instanceof ApiError && cause.message
            ? cause.message
            : "Không thể lưu thay đổi. Vui lòng thử lại."));
      setError(message);
      if (versionConflict || ruleMessage) {
        explain(
          versionConflict ? "Dữ liệu đã thay đổi" : "Không thể thực hiện thao tác",
          versionConflict
            ? message + "\nNội dung đang nhập vẫn được giữ. Bạn có thể bấm Tải lại để lấy bản mới."
            : message,
        );
      }
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    const load = () => {
      void run(async () => {
        const row = await getParty(api, weddingId, guest.id, undefined, scopedReceptionId);
        setPartyName(row.partyName ?? "");
        setProfile(profileOf(row, memberId));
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
      explain("Không thể thay đổi số khách", reason);
      return;
    }
    setCounts((prev) => ({ ...prev, [id]: next }));
    setError("");
  }
  const fieldClass =
    "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm transition-colors focus:border-primary focus:outline-none";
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
        <header className="border-b px-5 pt-4 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-semibold text-primary"
              >
                {guestInitials(activeMember?.fullName ?? base.recipientName)}
              </span>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">
                  Chi tiết khách mời{rec ? ` · ${rec.name}` : ""}
                </p>
                <h2 id={titleId} className="truncate text-lg font-semibold leading-tight">
                  {activeMember?.fullName ?? base.recipientName}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {activeMemberStatus && activeMemberStatus !== "NOT_SELECTED" && (
                    <span className="inline-flex items-center rounded-full border bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      {attendanceLabels[activeMemberStatus] ?? "Chưa phản hồi"}
                    </span>
                  )}
                  {info?.lockedSeparately && (
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                      Đã khóa riêng
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Tải lại thông tin"
                onClick={() => void reload()}
                disabled={busy}
              >
                <RefreshCw className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" aria-label="Đóng quản lý nhóm" onClick={close}>
                <X className="size-4" />
              </Button>
            </div>
          </div>
          <nav
            role="tablist"
            aria-label="Các mục quản lý khách"
            className="mt-4 -mb-px flex items-center gap-5 overflow-x-auto whitespace-nowrap border-b border-border"
          >
            {(
              [
                { id: "details", label: "Cá nhân" },
                { id: "group", label: `Nhóm & đi cùng (${base.members.length})` },
                { id: "rsvp", label: "RSVP & Link thiệp" },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`border-b-2 pb-2.5 text-sm font-medium transition-colors ${
                    selected
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </header>
        <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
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
          {activeTab === "details" && (
            <section className="space-y-4">
              {base.members.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {base.members.map((member) => {
                    const isCurrent = member.key === activeMemberId;
                    return (
                      <button
                        key={member.key}
                        type="button"
                        onClick={() => showMember(member.key)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          isCurrent
                            ? "border-primary bg-primary/10 text-foreground"
                            : "border-border bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                        }`}
                      >
                        {[member.honorific, member.fullName].filter(Boolean).join(" ")}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Thông tin cá nhân</h3>
              </div>
              {canEdit && hasOpenRsvp && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                  <span>{partyNameEditBlocked}</span>
                  {canEditReception && info?.receptionInvitationId && info.phase === "OPEN" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => lock(true)}
                      className="font-semibold underline underline-offset-2"
                    >
                      Khóa riêng nhóm
                    </button>
                  )}
                </div>
              )}
              <form
                noValidate
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editable()) return;
                  const nextErrors: Record<string, string> = {};
                  const trimmedName = profile.recipientName.trim();
                  if (!trimmedName) nextErrors.recipientname = "Vui lòng nhập họ và tên.";
                  else if (hasFormulaPrefix(trimmedName))
                    nextErrors.recipientname = "Họ và tên không được bắt đầu bằng =, +, @ hoặc -.";
                  if (profile.honorific && hasFormulaPrefix(profile.honorific))
                    nextErrors.honorific = "Xưng hô không được bắt đầu bằng =, +, @ hoặc -.";
                  if (profile.phone && !isValidGuestPhone(profile.phone))
                    nextErrors.phone =
                      "SĐT cần 7–15 chữ số, có thể có dấu + ở đầu, khoảng trắng, dấu chấm, gạch nối hoặc ngoặc.";
                  if (profile.email && !isValidGuestEmail(profile.email))
                    nextErrors.email =
                      "Email không hợp lệ (không chứa khoảng trắng và cần có tên miền hợp lệ).";
                  if (profile.note && hasFormulaPrefix(profile.note))
                    nextErrors.note = "Ghi chú không được bắt đầu bằng =, +, @ hoặc -.";
                  if ((profile.dietaryNote?.trim().length ?? 0) > DIETARY_NOTE_MAX)
                    nextErrors.dietarynote = `Ghi chú ăn uống / dị ứng tối đa ${DIETARY_NOTE_MAX} ký tự.`;
                  if (Object.keys(nextErrors).length > 0) {
                    setFieldErrors(nextErrors);
                    setError("Vui lòng kiểm tra lại các trường đang báo đỏ bên dưới.");
                    return;
                  }
                  setFieldErrors({});
                  void run(
                    () =>
                      updateParty(
                        api,
                        weddingId,
                        guest.id,
                        {
                          ...profile,
                          memberId: activeMemberId,
                          expectedVersion: base.version,
                        },
                        scopedReceptionId,
                      ),
                    "profile",
                  );
                }}
              >
                <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-3">
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Họ và tên
                    <input
                      maxLength={150}
                      aria-invalid={Boolean(fieldErrors.recipientname) || undefined}
                      value={profile.recipientName}
                      readOnly={nameReadOnly}
                      onChange={(e) => {
                        setProfile((p) => ({ ...p, recipientName: e.target.value }));
                        setFieldErrors((prev) => ({ ...prev, recipientname: "" }));
                      }}
                      className={`${fieldClass} text-foreground ${fieldErrors.recipientname ? "border-red-500" : ""}`}
                    />
                    {fieldErrors.recipientname && (
                      <span className="text-[11px] text-red-600">{fieldErrors.recipientname}</span>
                    )}
                  </label>
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Xưng hô
                    <input
                      maxLength={50}
                      aria-invalid={Boolean(fieldErrors.honorific) || undefined}
                      value={profile.honorific ?? ""}
                      readOnly={nameReadOnly}
                      onChange={(e) => {
                        setProfile((p) => ({ ...p, honorific: e.target.value || null }));
                        setFieldErrors((prev) => ({ ...prev, honorific: "" }));
                      }}
                      className={`${fieldClass} text-foreground ${fieldErrors.honorific ? "border-red-500" : ""}`}
                    />
                    {fieldErrors.honorific && (
                      <span className="text-[11px] text-red-600">{fieldErrors.honorific}</span>
                    )}
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Số điện thoại
                    <input
                      maxLength={30}
                      aria-invalid={Boolean(fieldErrors.phone) || undefined}
                      readOnly={!canEdit}
                      value={profile.phone ?? ""}
                      onChange={(e) => {
                        setProfile((p) => ({ ...p, phone: e.target.value || null }));
                        setFieldErrors((prev) => ({ ...prev, phone: "" }));
                      }}
                      className={`${fieldClass} text-foreground ${fieldErrors.phone ? "border-red-500" : ""}`}
                    />
                    {fieldErrors.phone && (
                      <span className="text-[11px] text-red-600">{fieldErrors.phone}</span>
                    )}
                  </label>
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Email
                    <input
                      type="email"
                      maxLength={254}
                      aria-invalid={Boolean(fieldErrors.email) || undefined}
                      readOnly={!canEdit}
                      value={profile.email ?? ""}
                      onChange={(e) => {
                        setProfile((p) => ({ ...p, email: e.target.value || null }));
                        setFieldErrors((prev) => ({ ...prev, email: "" }));
                      }}
                      className={`${fieldClass} text-foreground ${fieldErrors.email ? "border-red-500" : ""}`}
                    />
                    {fieldErrors.email && (
                      <span className="text-[11px] text-red-600">{fieldErrors.email}</span>
                    )}
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Phía khách mời
                    <select
                      value={profile.side}
                      disabled={!canEdit || busy}
                      onChange={(e) => {
                        if (editable()) setProfile((p) => ({ ...p, side: e.target.value }));
                      }}
                      className={`${fieldClass} text-foreground`}
                    >
                      {Object.entries(sideLabels).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    Mối quan hệ
                    <select
                      value={profile.group}
                      disabled={!canEdit || busy}
                      onChange={(e) => {
                        if (editable())
                          setProfile((p) => ({ ...p, group: e.target.value as typeof p.group }));
                      }}
                      className={`${fieldClass} text-foreground`}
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
                <label className="grid gap-1 text-xs text-muted-foreground">
                  Ghi chú nội bộ
                  <textarea
                    rows={2}
                    maxLength={2000}
                    readOnly={!canEdit}
                    value={profile.note ?? ""}
                    onChange={(e) => setProfile((p) => ({ ...p, note: e.target.value || null }))}
                    className={`${fieldClass} text-foreground`}
                  />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  <span className="flex items-center justify-between gap-2">
                    <span>Ăn uống / dị ứng</span>
                    <span
                      className={`tabular-nums ${
                        (profile.dietaryNote?.length ?? 0) > DIETARY_NOTE_MAX
                          ? "font-semibold text-red-600"
                          : "text-muted-foreground"
                      }`}
                    >
                      {profile.dietaryNote?.length ?? 0}/{DIETARY_NOTE_MAX}
                    </span>
                  </span>
                  <input
                    type="text"
                    aria-invalid={
                      Boolean(fieldErrors.dietarynote) ||
                      (profile.dietaryNote?.length ?? 0) > DIETARY_NOTE_MAX ||
                      undefined
                    }
                    readOnly={!canEdit}
                    placeholder="Ví dụ: ăn chay, dị ứng hải sản…"
                    value={profile.dietaryNote ?? ""}
                    onChange={(e) => {
                      setProfile((p) => ({ ...p, dietaryNote: e.target.value || null }));
                      setFieldErrors((prev) => ({ ...prev, dietarynote: "" }));
                    }}
                    className={`${fieldClass} text-foreground ${
                      fieldErrors.dietarynote || (profile.dietaryNote?.length ?? 0) > DIETARY_NOTE_MAX
                        ? "border-red-500"
                        : ""
                    }`}
                  />
                  {fieldErrors.dietarynote && (
                    <span className="text-[11px] text-red-600">{fieldErrors.dietarynote}</span>
                  )}
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">
                      Nhóm: {base.partyName || defaultPartyName(base, selectedReception)}
                    </p>
                    <p className="text-muted-foreground">
                      {base.members.length} thành viên
                      {unnamedCount > 0 ? ` · Được thêm ${unnamedCount} người đi cùng` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("group")}
                    className="shrink-0 font-medium text-primary hover:underline"
                  >
                    Quản lý nhóm →
                  </button>
                </div>
                {canEdit && (
                  <div className="flex justify-end">
                    <Button type="submit" disabled={busy}>
                      Lưu thông tin
                    </Button>
                  </div>
                )}
              </form>
            </section>
          )}

          {activeTab === "group" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Lời mời chung</h3>
                {canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAddMember((prev) => !prev)}
                  >
                    <Plus className="mr-1 size-3.5" aria-hidden="true" />
                    {showAddMember ? "Ẩn biểu mẫu" : "Thêm thành viên"}
                  </Button>
                )}
              </div>

              <form
                noValidate
                className="flex items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!canEdit || !nameChanged || busy) return;
                  if (hasFormulaPrefix(partyName)) {
                    setError("Tên nhóm không được bắt đầu bằng =, +, @ hoặc -.");
                    return;
                  }
                  void run(
                    () =>
                      renameParty(
                        api,
                        weddingId,
                        base.id,
                        base.version,
                        partyName.trim() || null,
                        scopedReceptionId,
                      ),
                    "partyName",
                  );
                }}
              >
                <label className="grid min-w-0 flex-1 gap-1 text-xs text-muted-foreground">
                  Tên nhóm (tùy chọn)
                  <input
                    className={fieldClass + " text-foreground"}
                    value={partyName}
                    onChange={(event) => setPartyName(event.target.value)}
                    readOnly={!canEdit || busy}
                    placeholder={"Mặc định: " + defaultPartyName(base, selectedReception)}
                    maxLength={150}
                  />
                  <span className="text-[11px] leading-relaxed text-muted-foreground">
                    Chỉ dùng để quản lý nội bộ (không in lên thiệp). Bìa thiệp luôn ghi{" "}
                    <strong className="font-medium text-foreground">
                      “{base.members[0]?.honorific ? `${base.members[0].honorific} ` : ""}
                      {base.members[0]?.fullName ?? "Thành viên"}
                      {base.members.length >= 2 ? " cùng người thân" : ""}”
                    </strong>
                    .
                  </span>
                </label>
                {canEdit && nameChanged && (
                  <Button type="submit" size="sm" disabled={busy}>
                    Lưu tên nhóm
                  </Button>
                )}
              </form>

              {canEdit && showAddMember && (
                <div className="rounded-xl border bg-background p-3">
                  <PartyMemberForm
                    groups={
                      allowedGroups?.length
                        ? allowedGroups
                        : Object.entries(groupLabels).map(([id, name]) => ({ id, name }))
                    }
                    onAdd={async (name, requestId, details) => {
                      await createPartyMember(
                        api,
                        weddingId,
                        guest.id,
                        name,
                        requestId,
                        scopedReceptionId,
                        details,
                      );
                      const row = await getParty(
                        api,
                        weddingId,
                        guest.id,
                        undefined,
                        scopedReceptionId,
                      );
                      setBase(row);
                      setShowAddMember(false);
                      onChanged(row);
                    }}
                  />
                </div>
              )}

              {info?.receptionInvitationId && info.confirmedPartySize > 0 && (
                <p className="rounded-lg border border-border bg-background px-3.5 py-2 text-xs text-muted-foreground">
                  Đã xác nhận đến:{" "}
                  <strong className="font-semibold tabular-nums text-foreground">
                    {info.confirmedPartySize} người
                  </strong>
                </p>
              )}

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  Thành viên nhận chung thiệp ({base.members.length})
                </p>
                <div className="divide-y overflow-hidden rounded-xl border bg-background">
                  {base.members.map((member) => {
                    const selected = member.key === activeMemberId;
                    const memberStatus = selectedReception
                      ? member.statusByReception[selectedReception]
                      : undefined;
                    return (
                      <div
                        key={member.key}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 text-sm ${
                          selected ? "bg-primary/10" : "hover:bg-muted/40"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => showMember(member.key)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span
                            aria-hidden="true"
                            className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                              selected
                                ? "bg-primary text-primary-foreground"
                                : "border bg-card text-foreground"
                            }`}
                          >
                            {guestInitials(member.fullName)}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-semibold">
                              {[member.honorific, member.fullName].filter(Boolean).join(" ")}
                            </span>
                            <span
                              className={`block text-xs ${
                                selected ? "font-medium text-primary" : "text-muted-foreground"
                              }`}
                            >
                              {selected
                                ? "Đang xem thông tin"
                                : memberStatus && memberStatus !== "NOT_SELECTED"
                                  ? (attendanceLabels[memberStatus] ?? "Chưa phản hồi")
                                  : "Chưa mời tiệc này"}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          hidden={!canEdit}
                          disabled={busy}
                          aria-label={`Xóa ${member.fullName}`}
                          title={`Xóa ${member.fullName} khỏi nhóm`}
                          className="inline-flex items-center justify-center rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600"
                          onClick={() => {
                            if (!editable()) return;
                            if (base.members.length === 1) {
                              explain(
                                "Đây là thành viên cuối cùng",
                                "Hãy xóa cả nhóm bằng nút Xóa khách ở cuối ngăn kéo.",
                              );
                              return;
                            }
                            const assignedReceptionIds = Object.keys(
                              member.statusByReception,
                            ).filter((id) => member.statusByReception[id] !== "NOT_SELECTED");
                            const closedReception = base.receptions.find(
                              (r) =>
                                r.phase === "CLOSED" &&
                                assignedReceptionIds.includes(r.receptionId),
                            );
                            if (closedReception) {
                              const reception = receptions.find(
                                (r) => r.id === closedReception.receptionId,
                              );
                              const label = reception ? reception.name : "một tiệc";
                              explain(
                                "Không thể xóa thành viên",
                                `${member.fullName} vẫn thuộc ${label} đã kết thúc hoặc đang được xóa. Dữ liệu tiệc này được giữ lại.`,
                              );
                              return;
                            }
                            if (assignedReceptionIds.length > 0) {
                              explain(
                                "Thành viên vẫn đang được chọn vào tiệc",
                                "Gỡ chỗ của khách trong phần quản lý RSVP trước khi xóa khỏi nhóm.",
                              );
                              return;
                            }
                            setDialog({
                              title: `Xóa ${member.fullName} khỏi nhóm?`,
                              description: "Khách sẽ rời nhóm. Lịch sử RSVP vẫn được giữ.",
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
                                  return getParty(
                                    api,
                                    weddingId,
                                    guest.id,
                                    undefined,
                                    scopedReceptionId,
                                  );
                                });
                              },
                            });
                          }}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {info?.receptionInvitationId && (
                <div className="flex items-center justify-between gap-3 rounded-xl border bg-background px-3.5 py-2.5">
                  <div>
                    <p className="text-xs font-semibold">
                      Hạn mức người đi cùng chưa đặt tên (+{unnamedCount})
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Tổng chỗ tối đa của nhóm: {base.members.length + unnamedCount} (chỉ trừ sức
                      chứa khi đã gắn tên)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-7"
                      disabled={busy || !canEdit || unnamedCount <= 0 || info.phase === "CLOSED"}
                      aria-label="Giảm giới hạn đi cùng"
                      onClick={() => changeCompanionAllowance(-1)}
                    >
                      <Minus className="size-3.5" />
                    </Button>
                    <span className="w-5 text-center text-sm font-semibold tabular-nums">
                      {unnamedCount}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-7"
                      disabled={
                        busy ||
                        !canEdit ||
                        info.phase === "CLOSED" ||
                        info.expectedPeople >= PARTY_RECEPTION_PLACES_LIMIT
                      }
                      aria-label="Tăng giới hạn đi cùng"
                      onClick={() => changeCompanionAllowance(1)}
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </section>
          )}

          {activeTab === "rsvp" && (
            <div className="space-y-5">
              {effectivePath && (
                <div className="rounded-xl border bg-background p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold">Link thiệp mời</p>
                      <p className="text-xs text-muted-foreground">
                        Dùng chung cho tất cả thành viên
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {onRevokeInvitation && info && currentInvitationId && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy || revokingInvitation}
                          data-testid="revoke-guest-token-btn"
                          onClick={() =>
                            setDialog({
                              title: "Thu hồi và cấp lại link thiệp của buổi tiệc này?",
                              description:
                                info.printedExportedAt || info.handDelivered || info.handDeliveredAt
                                  ? "Đường dẫn thiệp và mã QR cũ của lời mời tại buổi tiệc này sẽ bị vô hiệu hóa ngay lập tức. Cảnh báo: Nhóm khách này đã từng xuất file in hoặc nhận thiệp giấy — mã QR trên thiệp giấy cũ sẽ không thể quét được nữa và bạn cần xuất in lại thiệp mới."
                                  : "Đường dẫn thiệp và mã QR cũ của lời mời tại buổi tiệc này sẽ bị vô hiệu hóa ngay lập tức. Các buổi tiệc khác không bị ảnh hưởng.",
                              actionLabel: "Xác nhận thu hồi & cấp mới",
                              action: () =>
                                onRevokeInvitation(
                                  currentInvitationId,
                                  info.version,
                                  info.receptionId,
                                ),
                            })
                          }
                        >
                          <RotateCcw className="mr-1.5 size-3.5" aria-hidden="true" />
                          {revokingInvitation ? "Đang cấp lại…" : "Cấp lại"}
                        </Button>
                      )}
                      <Button asChild size="sm" variant="outline">
                        <a href={effectivePath} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="mr-1.5 size-3.5" aria-hidden="true" />
                          Mở thiệp
                        </a>
                      </Button>
                      <Button type="button" size="sm" onClick={() => onCopy(effectivePath)}>
                        <Copy className="mr-1.5 size-3.5" aria-hidden="true" />
                        Sao chép
                      </Button>
                    </div>
                  </div>
                  <p className="mt-2 truncate rounded-md border bg-card px-2.5 py-1.5 font-mono text-xs text-muted-foreground">
                    {effectivePath}
                  </p>
                </div>
              )}

              <section className="space-y-3">
                <h3 className="text-sm font-semibold">Phân bổ tiệc mời</h3>
                {receptions.map((reception) => {
                  const current = guest.receptions.find((r) => r.receptionId === reception.id);
                  const value = counts[reception.id] ?? 0;
                  const stored =
                    base.receptions.find((r) => r.receptionId === reception.id)?.expectedPeople ??
                    0;
                  const max = Math.max(PARTY_RECEPTION_PLACES_LIMIT, stored);
                  return (
                    <div
                      key={reception.id}
                      className="flex items-center justify-between gap-3 rounded-xl border p-3"
                    >
                      <div>
                        <p className="text-sm font-medium">{reception.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Tổng chỗ tối đa của nhóm (có tên + hạn mức đi cùng)
                        </p>
                        <p
                          className={`mt-1 text-xs ${current?.phase === "OPEN" ? "text-emerald-700" : "text-muted-foreground"}`}
                        >
                          {phaseLabels[current?.phase ?? "NOT_INVITED"]}
                        </p>
                        {stored > PARTY_RECEPTION_PLACES_LIMIT && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Vượt giới hạn {PARTY_RECEPTION_PLACES_LIMIT} người/nhóm. Có thể giảm
                            xuống.
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          disabled={busy || !canEdit}
                          aria-label={`Giảm số khách ${reception.name}`}
                          onClick={() => countChanged(reception.id, value - 1)}
                        >
                          <Minus className="size-4" />
                        </Button>
                        <input
                          type="number"
                          min={0}
                          max={max}
                          aria-label={`Số khách ${reception.name}`}
                          value={value}
                          readOnly={!canEdit || busy}
                          onChange={(e) => countChanged(reception.id, Number(e.target.value))}
                          className="w-16 rounded-lg border bg-background p-2 text-center text-sm"
                        />
                        <Button
                          variant="ghost"
                          disabled={busy || !canEdit || value >= max}
                          aria-label={`Tăng số khách ${reception.name}`}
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
                  Chỉ có thể thu hồi chỗ chưa sử dụng.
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
                            Object.fromEntries(
                              base.receptions.map((r) => [r.receptionId, r.version]),
                            ),
                            scopedReceptionId,
                          ),
                        "allocations",
                      );
                  }}
                >
                  Lưu phân bổ tiệc
                </Button>
              </section>
              <section className="divide-y border-t pt-2">
                {receptions.map((r) => {
                  const isOpen = selectedReception === r.id;
                  const recInfo = guest.receptions.find((item) => item.receptionId === r.id);
                  const recAtLimit =
                    recInfo !== undefined &&
                    base.members.length + (recInfo.additionalGuestAllowance ?? 0) >=
                      PARTY_RECEPTION_PLACES_LIMIT;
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
                                        ? "Nhóm chưa được mời. Thêm vào tiệc ở phần trên để bắt đầu."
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
                                  Chỉ áp dụng cho nhóm này. Gỡ khóa riêng không vượt lịch mở, khóa
                                  toàn tiệc hoặc deadline.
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
                              {PARTY_RECEPTION_PLACES_MESSAGE} Hãy bỏ chọn một người để dùng lại
                              khách hiện có.
                            </p>
                          )}
                          {recInvited.length === 0 &&
                            recInfo &&
                            recInfo.phase !== "NOT_INVITED" && (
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
                                            base.receptions.find(
                                              (item) => item.receptionId === r.id,
                                            )?.version,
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
                                      "Trước khi mở RSVP, bạn chỉ quản lý danh sách khách. Phản hồi sẽ được ghi nhận khi tiệc mở nhận RSVP.",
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
                                            base.receptions.find(
                                              (item) => item.receptionId === r.id,
                                            )?.version,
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
                                  Xem RSVP và duyệt yêu cầu thêm người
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
          )}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t p-4">
          <div className="flex flex-wrap gap-2">
            {onArchive && info && currentInvitationId && (
              <Button
                type="button"
                variant="outline"
                className="border-destructive/40 text-destructive hover:bg-destructive/10"
                disabled={busy || archiving}
                onClick={() =>
                  setDialog({
                    title: "Xóa khách?",
                    description:
                      "Thao tác này sẽ gỡ khách khỏi danh sách và giải phóng chỗ trong tiệc.",
                    actionLabel: "Xóa khách",
                    action: () => onArchive(currentInvitationId, info.version, info.receptionId),
                  })
                }
              >
                <Trash2 className="mr-2 size-4" aria-hidden="true" />
                {archiving ? "Đang xóa…" : "Xóa khách"}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {canEditReception && info?.receptionInvitationId && info.phase !== "CLOSED" && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => lock(!info.lockedSeparately)}
              >
                {info.lockedSeparately ? "Gỡ khóa riêng" : "Khóa RSVP riêng"}
              </Button>
            )}
            <Button variant="outline" onClick={close}>
              Đóng
            </Button>
          </div>
        </footer>
      </dialog>
      <GuestRuleDialog notice={dialog} onClose={() => setDialog(null)} />
    </>
  );
}
