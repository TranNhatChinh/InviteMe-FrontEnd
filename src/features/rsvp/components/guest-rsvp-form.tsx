"use client";

import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Home,
  Lock,
  MapPin,
  PenLine,
  Plus,
  Send,
  Trash2,
  User,
  Users,
  Utensils,
} from "lucide-react";
import { z } from "zod";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import {
  RSVP_DIETARY_NOTE_MAX,
  RSVP_MAX_PARTY_SIZE,
  RSVP_NOTE_MAX,
  type GuestRsvpInput,
  type Rsvp,
  type RsvpDecision,
  type RsvpHub,
  rsvpHubReceptionSchema,
  createMyHubRsvp,
  createMyRsvp,
  replaceMyHubRsvp,
  replaceMyRsvp,
} from "../api/rsvp.api";

type RsvpHubReception = z.infer<typeof rsvpHubReceptionSchema>;

const DECISIONS: readonly RsvpDecision[] = ["ATTENDING", "MAYBE", "DECLINED"];

const DECISION_LABELS: Record<RsvpDecision, string> = {
  ATTENDING: "Sẽ đến",
  MAYBE: "Phân vân",
  DECLINED: "Không thể đến",
};

const RECEPTION_LABELS: Record<string, string> = {
  GROOM: "Nhà trai",
  BRIDE: "Nhà gái",
  JOINT: "Tiệc chung",
};

interface WizardMember {
  /** Shared identity across receptions (used for companions). */
  memberIdentityId: string | null;
  fullName: string;
  isPrimary: boolean;
  /** Existing participantId mapped by planningGuestId (when already persisted). */
  participantIdByGuest: Record<string, string | null>;
}

interface WizardProps {
  token: string;
  hub: RsvpHub | null;
  fallbackRsvp: Rsvp | null;
  refresh: () => void;
}

function receptionTitle(type: string): string {
  return RECEPTION_LABELS[type] ?? type;
}

function formatReceptionMeta(rec: RsvpHubReception): string[] {
  const parts: string[] = [];
  if (rec.startsAt) {
    const dt = new Date(rec.startsAt);
    if (!Number.isNaN(dt.getTime())) {
      const dateStr = dt.toLocaleDateString("vi-VN", {
        weekday: "long",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
      const timeStr = dt.toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      parts.push(dateStr, timeStr);
    }
  }
  if (rec.venueName) {
    parts.push(rec.venueName);
  }
  return parts;
}

function newIdentityId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function buildInitialWizardState(
  receptions: RsvpHubReception[],
  recipientDisplayName: string,
): {
  members: WizardMember[];
  decisions: Record<string, RsvpDecision[]>;
  dietary: string;
  note: string;
} {
  const primaryMember: WizardMember = {
    memberIdentityId: null,
    fullName: recipientDisplayName,
    isPrimary: true,
    participantIdByGuest: {},
  };

  for (const rec of receptions) {
    const primary = rec.rsvp.participants.find((p) => p.role === "PRIMARY");
    primaryMember.participantIdByGuest[rec.planningGuestId] = primary?.id ?? null;
  }

  const members: WizardMember[] = [primaryMember];

  // Collect unique companions across receptions (preferring memberIdentityId)
  const companionIndexByKey = new Map<string, number>();
  for (const rec of receptions) {
    const companions = rec.rsvp.participants.filter((p) => p.role !== "PRIMARY");
    companions.forEach((comp, idx) => {
      const key =
        comp.memberIdentityId ??
        (comp.fullName.trim() ? `name:${comp.fullName.trim().toLowerCase()}` : `slot:${idx}`);
      let memberIdx = companionIndexByKey.get(key);
      if (memberIdx === undefined) {
        memberIdx = members.length;
        companionIndexByKey.set(key, memberIdx);
        members.push({
          memberIdentityId: comp.memberIdentityId ?? newIdentityId(),
          fullName: comp.fullName,
          isPrimary: false,
          participantIdByGuest: { [rec.planningGuestId]: comp.id },
        });
      } else {
        const existing = members[memberIdx];
        if (existing) {
          existing.participantIdByGuest[rec.planningGuestId] = comp.id;
          if (!existing.fullName.trim() && comp.fullName.trim()) {
            existing.fullName = comp.fullName;
          }
        }
      }
    });
  }

  // Ensure at least max(expectedPeople) slots are pre-populated so Step 1 shows Người đi cùng 1, 2...
  const maxExpected = Math.max(1, ...receptions.map((r) => r.rsvp.maxPeople || 1));
  while (members.length < maxExpected && members.length < RSVP_MAX_PARTY_SIZE) {
    members.push({
      memberIdentityId: newIdentityId(),
      fullName: "",
      isPrimary: false,
      participantIdByGuest: {},
    });
  }

  // Build per-reception decision array aligned with `members`
  const decisions: Record<string, RsvpDecision[]> = {};
  for (const rec of receptions) {
    const existingPrimary = rec.rsvp.participants.find((p) => p.role === "PRIMARY");
    const recResponded = Boolean(rec.rsvp.rsvpId || rec.rsvp.pendingRequest);
    const defaultPrimary: RsvpDecision =
      existingPrimary?.attendanceStatus === "MAYBE" ||
        existingPrimary?.attendanceStatus === "DECLINED" ||
        existingPrimary?.attendanceStatus === "ATTENDING"
        ? existingPrimary.attendanceStatus
        : rec.rsvp.status === "DECLINED"
          ? "DECLINED"
          : rec.rsvp.status === "MAYBE"
            ? "MAYBE"
            : "ATTENDING";

    decisions[rec.planningGuestId] = members.map((m, idx) => {
      if (idx === 0) return defaultPrimary;
      const matchedId = m.participantIdByGuest[rec.planningGuestId];
      const matchedPart = matchedId
        ? rec.rsvp.participants.find((p) => p.id === matchedId)
        : undefined;
      if (
        matchedPart &&
        (matchedPart.attendanceStatus === "ATTENDING" ||
          matchedPart.attendanceStatus === "MAYBE" ||
          matchedPart.attendanceStatus === "DECLINED")
      ) {
        return matchedPart.attendanceStatus;
      }
      if (recResponded) {
        return "DECLINED";
      }
      return idx < rec.rsvp.maxPeople ? "ATTENDING" : "DECLINED";
    });
  }

  const firstWithNote = receptions.find((r) => r.rsvp.response?.note || r.rsvp.note);
  const firstWithDietary = receptions.find(
    (r) => r.rsvp.response?.dietaryNote || r.rsvp.dietaryNote,
  );

  return {
    members,
    decisions,
    dietary:
      firstWithDietary?.rsvp.response?.dietaryNote ?? firstWithDietary?.rsvp.dietaryNote ?? "",
    note: firstWithNote?.rsvp.response?.note ?? firstWithNote?.rsvp.note ?? "",
  };
}

export function RsvpForm({ token, hub, fallbackRsvp, refresh }: WizardProps) {
  const { api } = useRuntime();
  const cache = useQueryClient();

  const receptions: RsvpHubReception[] =
    hub && hub.receptions.length > 0
      ? hub.receptions
      : fallbackRsvp
        ? [
          {
            planningGuestId: fallbackRsvp.guestId,
            receptionId: fallbackRsvp.guestId,
            receptionType: "JOINT",
            venueName: null,
            startsAt: null,
            rsvp: fallbackRsvp,
          },
        ]
        : [];

  const isLegacySingle = !(hub && hub.receptions.length > 0);
  const recipientDisplayName = hub
    ? `${hub.honorific ? `${hub.honorific} ` : ""}${hub.recipientName}`.trim()
    : fallbackRsvp?.recipientName ?? "";

  const allResponded =
    receptions.length > 0 &&
    receptions.every((r) => Boolean(r.rsvp.rsvpId || r.rsvp.pendingRequest));

  const initial = buildInitialWizardState(receptions, recipientDisplayName);

  const [editing, setEditing] = useState(!allResponded);
  const [step, setStep] = useState<1 | 2>(1);
  const [members, setMembers] = useState<WizardMember[]>(initial.members);
  const [decisions, setDecisions] = useState<Record<string, RsvpDecision[]>>(initial.decisions);
  const [dietary, setDietary] = useState(initial.dietary);
  const [note, setNote] = useState(initial.note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [step1Errors, setStep1Errors] = useState<Record<number, string>>({});

  if (receptions.length === 0) {
    return null;
  }

  function addCompanion() {
    if (members.length >= RSVP_MAX_PARTY_SIZE) return;
    const nextMember: WizardMember = {
      memberIdentityId: newIdentityId(),
      fullName: "",
      isPrimary: false,
      participantIdByGuest: {},
    };
    setMembers((prev) => [...prev, nextMember]);
    setDecisions((prev) => {
      const next: Record<string, RsvpDecision[]> = {};
      for (const rec of receptions) {
        const arr = prev[rec.planningGuestId] ?? [];
        next[rec.planningGuestId] = [...arr, "ATTENDING"];
      }
      return next;
    });
  }

  function removeCompanion(index: number) {
    if (index <= 0 || members.length <= 1) return;
    setMembers((prev) => prev.filter((_, i) => i !== index));
    setStep1Errors({});
    setDecisions((prev) => {
      const next: Record<string, RsvpDecision[]> = {};
      for (const rec of receptions) {
        const arr = prev[rec.planningGuestId] ?? [];
        next[rec.planningGuestId] = arr.filter((_, i) => i !== index);
      }
      return next;
    });
  }

  function validateStep1AndNext() {
    const nextErrors: Record<number, string> = {};
    members.forEach((m, idx) => {
      if (idx === 0) return;
      if (!m.fullName.trim()) {
        nextErrors[idx] = "Vui lòng nhập họ và tên hoặc bấm Bỏ nếu không có người này.";
      }
    });
    if (Object.keys(nextErrors).length > 0) {
      setStep1Errors(nextErrors);
      setError("Vui lòng nhập đầy đủ tên người đi cùng trước khi tiếp tục.");
      return;
    }
    setStep1Errors({});
    setError("");
    setStep(2);
  }
  function setMemberDecision(planningGuestId: string, index: number, decision: RsvpDecision) {
    setDecisions((prev) => {
      const arr = [...(prev[planningGuestId] ?? members.map(() => "ATTENDING" as RsvpDecision))];
      arr[index] = decision;
      return { ...prev, [planningGuestId]: arr };
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      let hasOverLimit = false;
      for (const rec of receptions) {
        const recDecisions =
          decisions[rec.planningGuestId] ?? members.map(() => "ATTENDING" as RsvpDecision);

        // Keep primary + any companion that is within maxPeople, already persisted for this reception, or not declined.
        const attendeesPayload = members
          .map((m, idx) => ({
            member: m,
            idx,
            decision: recDecisions[idx] ?? "ATTENDING",
            existingId: m.participantIdByGuest[rec.planningGuestId] ?? null,
          }))
          .filter(
            ({ idx, decision, existingId }) =>
              idx === 0 || idx < rec.rsvp.maxPeople || existingId !== null || decision !== "DECLINED",
          )
          .map(({ member, idx, decision, existingId }) => ({
            participantId: existingId,
            fullName:
              idx === 0
                ? rec.rsvp.recipientName
                : member.fullName.trim() || `Người đi cùng ${idx}`,
            decision,
            memberIdentityId: idx === 0 ? null : member.memberIdentityId,
          }));

        const attendingCount = attendeesPayload.filter((a) => a.decision === "ATTENDING").length;
        const maybeCount = attendeesPayload.filter((a) => a.decision === "MAYBE").length;
        const overallDecision: RsvpDecision =
          attendingCount > 0 ? "ATTENDING" : maybeCount > 0 ? "MAYBE" : "DECLINED";

        const input: GuestRsvpInput = {
          expectedVersion: rec.rsvp.version,
          decision: overallDecision,
          partySize: attendingCount || maybeCount || null,
          attendees: attendeesPayload,
          note: note.trim(),
          dietaryNote: dietary.trim(),
        };

        const result = isLegacySingle
          ? rec.rsvp.rsvpId
            ? await replaceMyRsvp(api, token, input)
            : await createMyRsvp(api, token, input)
          : rec.rsvp.rsvpId
            ? await replaceMyHubRsvp(api, token, rec.planningGuestId, input)
            : await createMyHubRsvp(api, token, rec.planningGuestId, input);

        if (result.rsvp.overLimit || result.queued) {
          hasOverLimit = true;
        }
        if (isLegacySingle) {
          cache.setQueryData(["guest-rsvp", token], result.rsvp);
        }
      }

      void cache.invalidateQueries({ queryKey: ["guest-rsvp-hub", token] });
      void cache.invalidateQueries({ queryKey: ["guest-seats", token] });
      setNotice(
        hasOverLimit
          ? "Phản hồi đã được ghi nhận. Phần người đi cùng vượt suất mời đã được gửi tới cô dâu chú rể xét duyệt."
          : "Cảm ơn bạn đã xác nhận tham dự!",
      );
      setEditing(false);
      setStep(1);
      refresh();
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Không thể gửi phản hồi lúc này. Vui lòng thử lại.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-3xl border border-rose-100 bg-white/95 p-5 shadow-[0_12px_40px_-16px_rgba(166,43,76,0.18)] sm:p-7">
      {notice && (
        <div
          role="status"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      {!editing ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[#5e2333]">Phản hồi đã ghi nhận</h2>
              <p className="text-xs text-[#8d616d]">
                Bạn có thể cập nhật lại tên người đi cùng hoặc trạng thái bất cứ lúc nào.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setEditing(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-medium text-[#a62b4c] transition hover:bg-rose-100"
            >
              <PenLine className="size-3.5" />
              Chỉnh sửa phản hồi
            </button>
          </div>

          <div className="space-y-3">
            {receptions.map((rec) => {
              const meta = formatReceptionMeta(rec);
              const badgeColor =
                rec.rsvp.status === "ATTENDING"
                  ? "bg-emerald-100 text-emerald-800"
                  : rec.rsvp.status === "MAYBE"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-stone-100 text-stone-700";
              const statusText =
                rec.rsvp.status === "ATTENDING"
                  ? `Sẽ đến (${rec.rsvp.partySize} người)`
                  : rec.rsvp.status === "MAYBE"
                    ? `Phân vân (${rec.rsvp.partySize} người)`
                    : rec.rsvp.status === "DECLINED"
                      ? "Không thể đến"
                      : "Chưa xác nhận";
              return (
                <div
                  key={rec.planningGuestId}
                  className="rounded-2xl border border-rose-100 bg-rose-50/30 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Home className="size-4 text-[#d86c86]" />
                        <span className="font-semibold text-[#5e2333]">
                          {receptionTitle(rec.receptionType)}
                        </span>
                      </div>
                      {meta.length > 0 && (
                        <p className="mt-1 text-xs text-[#8d616d]">{meta.join(" · ")}</p>
                      )}
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${badgeColor}`}>
                      {statusText}
                    </span>
                  </div>
                  {rec.rsvp.participants.length > 0 && (
                    <ul className="mt-3 divide-y divide-rose-100/70 border-t border-rose-100/70 pt-2 text-sm">
                      {rec.rsvp.participants.map((p) => (
                        <li
                          key={p.id}
                          className="flex items-center justify-between py-1.5 text-[#5e2333]"
                        >
                          <span>{p.fullName}</span>
                          <span className="text-xs text-[#8d616d]">
                            {p.attendanceStatus === "ATTENDING"
                              ? "Sẽ đến"
                              : p.attendanceStatus === "MAYBE"
                                ? "Phân vân"
                                : p.attendanceStatus === "DECLINED"
                                  ? "Không thể đến"
                                  : "Chưa xác nhận"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {rec.rsvp.pendingRequest && (
                    <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Yêu cầu thêm suất đang chờ cô dâu chú rể xác nhận.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Stepper indicator */}
          <div className="flex items-center gap-3">
            <span className="shrink-0 rounded-full bg-rose-100/90 px-3 py-1 text-xs font-semibold text-[#b44864]">
              Bước {step} / 2
            </span>
            <div className="flex flex-1 items-center">
              <span
                className={`size-3 rounded-full transition ${step >= 1 ? "bg-[#d86c86]" : "bg-rose-200"
                  }`}
              />
              <div
                className={`h-0.5 flex-1 transition ${step === 2 ? "bg-[#d86c86]" : "bg-rose-200"
                  }`}
              />
              <span
                className={`size-3 rounded-full border-2 transition ${step === 2
                  ? "border-[#d86c86] bg-[#d86c86]"
                  : "border-[#d86c86] bg-white"
                  }`}
              />
            </div>
          </div>

          {step === 1 ? (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[#5e2333]">
                  <Users className="size-5 text-[#c8647c]" />
                  <h2 className="text-lg font-semibold">Nhập tên người tham dự</h2>
                </div>
                <p className="text-xs leading-relaxed text-[#8d616d]">
                  Khách đại diện đã được xác định từ thiệp mời. Bạn có thể nhập tên những người đi
                  cùng trước khi chọn trạng thái tham dự cho từng tiệc.
                </p>
              </div>

              {/* Primary locked guest */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#5e2333]">Khách đại diện</label>
                <div className="flex h-11 items-center gap-2.5 rounded-xl border border-rose-100 bg-[#faf4f5] px-3.5 text-sm text-[#5e2333]">
                  <User className="size-4 shrink-0 text-[#b78a95]" />
                  <input
                    type="text"
                    readOnly
                    value={recipientDisplayName}
                    className="w-full bg-transparent font-medium outline-none"
                  />
                  <Lock className="size-4 shrink-0 text-[#b78a95]" />
                </div>
              </div>

              {/* Companion inputs */}
              <div className="space-y-3">
                {members.slice(1).map((member, offset) => {
                  const idx = offset + 1;
                  const fieldError = step1Errors[idx];
                  return (
                    <div key={member.memberIdentityId ?? idx} className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor={`companion-${idx}`}
                          className="block text-xs font-medium text-[#5e2333]"
                        >
                          Người đi cùng {idx} <span className="text-[#c84b68]">*</span>
                        </label>
                        {members.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeCompanion(idx)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#a97d87] hover:text-[#a62b4c]"
                            aria-label={`Xóa người đi cùng ${idx}`}
                          >
                            <Trash2 className="size-3" />
                            Bỏ
                          </button>
                        )}
                      </div>
                      <div
                        className={`flex h-11 items-center gap-2.5 rounded-xl border bg-[#fffbfc] px-3.5 text-sm text-[#5e2333] focus-within:ring-2 ${
                          fieldError
                            ? "border-red-400 focus-within:border-red-500 focus-within:ring-red-100"
                            : "border-rose-200/80 focus-within:border-[#d86c86] focus-within:ring-rose-100"
                        }`}
                      >
                        <User className="size-4 shrink-0 text-[#b78a95]" />
                        <input
                          id={`companion-${idx}`}
                          type="text"
                          value={member.fullName}
                          maxLength={120}
                          placeholder="Nhập họ và tên"
                          aria-invalid={Boolean(fieldError)}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMembers((prev) =>
                              prev.map((m, i) => (i === idx ? { ...m, fullName: val } : m)),
                            );
                            if (val.trim() && fieldError) {
                              setStep1Errors((prev) => {
                                const copy = { ...prev };
                                delete copy[idx];
                                return copy;
                              });
                              setError("");
                            }
                          }}
                          className="w-full bg-transparent outline-none placeholder:text-[#bfa3aa]"
                        />
                      </div>
                      {fieldError && <p className="text-xs text-red-600">{fieldError}</p>}
                    </div>
                  );
                })}
              </div>

              {error && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                  {error}
                </p>
              )}

              {/* Add companion button */}
              <button
                type="button"
                disabled={members.length >= RSVP_MAX_PARTY_SIZE}
                onClick={addCompanion}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-rose-200 bg-rose-50/30 text-sm font-medium text-[#7d4955] transition hover:border-[#d86c86] hover:bg-rose-50/70 disabled:opacity-50"
              >
                <Plus className="size-4" />
                Thêm người đi cùng
              </button>

              {/* Total pill */}
              <div className="flex justify-center">
                <div className="inline-flex items-center gap-2 rounded-full border border-rose-100 bg-[#fdf7f8] px-5 py-2 text-sm font-medium text-[#6e3a48]">
                  <Users className="size-4 text-[#c8647c]" />
                  <span>Tổng cộng: {members.length} người</span>
                </div>
              </div>

              <button
                type="button"
                onClick={validateStep1AndNext}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#df768e] to-[#d2607b] text-sm font-semibold text-white shadow-sm transition hover:brightness-105"
              >
                <span>Tiếp theo</span>
                <ArrowRight className="size-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[#5e2333]">
                  <CalendarCheck className="size-5 text-[#c8647c]" />
                  <h2 className="text-lg font-semibold">Chọn trạng thái theo từng tiệc</h2>
                </div>
                <p className="text-xs text-[#8d616d]">
                  Chỉ hiển thị những tiệc mà bạn được mời tham dự.
                </p>
              </div>

              {/* Per-reception cards */}
              <div className="space-y-4">
                {receptions.map((rec) => {
                  const recDecisions = decisions[rec.planningGuestId] ?? [];
                  const dateLabel = rec.startsAt
                    ? new Date(rec.startsAt).toLocaleDateString("vi-VN", {
                      weekday: "long",
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                    })
                    : null;
                  const timeLabel = rec.startsAt
                    ? new Date(rec.startsAt).toLocaleTimeString("vi-VN", {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: false,
                    })
                    : null;

                  return (
                    <div
                      key={rec.planningGuestId}
                      className="rounded-2xl border border-rose-100 bg-[#fffafb] p-4 shadow-xs"
                    >
                      <div className="flex items-start gap-3 border-b border-rose-100/80 pb-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-rose-100 bg-rose-50 text-[#d86c86]">
                          <Home className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="font-semibold text-[#5e2333]">
                              {receptionTitle(rec.receptionType)}
                            </h3>
                            {members.length > rec.rsvp.maxPeople && (
                              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                                Mời {rec.rsvp.maxPeople} suất (chọn thêm sẽ gửi duyệt)
                              </span>
                            )}
                          </div>
                          {(dateLabel || timeLabel || rec.venueName) && (
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#8d616d]">
                              {dateLabel && (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="size-3 text-[#c8647c]" />
                                  {dateLabel}
                                </span>
                              )}
                              {timeLabel && (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="size-3 text-[#c8647c]" />
                                  {timeLabel}
                                </span>
                              )}
                              {rec.venueName && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="size-3 text-[#c8647c]" />
                                  {rec.venueName}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 divide-y divide-rose-100/60">
                        {members.map((member, idx) => {
                          const label =
                            idx === 0
                              ? member.fullName
                              : member.fullName.trim() || `Người đi cùng ${idx}`;
                          const currentDecision = recDecisions[idx] ?? "ATTENDING";
                          return (
                            <div
                              key={member.memberIdentityId ?? idx}
                              className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <span className="text-sm font-medium text-[#5e2333]">{label}</span>
                              <div className="flex flex-wrap gap-1.5">
                                {DECISIONS.map((dec) => {
                                  const checked = currentDecision === dec;
                                  return (
                                    <label
                                      key={dec}
                                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${checked
                                        ? "border-[#d86c86] bg-rose-100/80 text-[#9c324e]"
                                        : "border-rose-100 bg-white text-[#7d5862] hover:border-rose-200"
                                        }`}
                                    >
                                      <input
                                        type="radio"
                                        name={`dec-${rec.planningGuestId}-${idx}`}
                                        checked={checked}
                                        onChange={() =>
                                          setMemberDecision(rec.planningGuestId, idx, dec)
                                        }
                                        className="accent-[#d86c86]"
                                      />
                                      <span>{DECISION_LABELS[dec]}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Dietary & Note */}
              <div className="space-y-3 pt-1">
                <div className="space-y-1.5">
                  <label
                    htmlFor="rsvp-dietary"
                    className="flex items-center gap-1.5 text-xs font-medium text-[#5e2333]"
                  >
                    <Utensils className="size-3.5 text-[#c8647c]" />
                    <span>Ăn kiêng / dị ứng (không bắt buộc)</span>
                  </label>
                  <input
                    id="rsvp-dietary"
                    value={dietary}
                    maxLength={RSVP_DIETARY_NOTE_MAX}
                    onChange={(e) => setDietary(e.target.value)}
                    placeholder="Ví dụ: ăn chay, dị ứng hải sản"
                    className="h-11 w-full rounded-xl border border-rose-200/80 bg-[#fffbfc] px-3.5 text-sm text-[#5e2333] outline-none placeholder:text-[#bfa3aa] focus:border-[#d86c86] focus:ring-2 focus:ring-rose-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="rsvp-note"
                    className="flex items-center gap-1.5 text-xs font-medium text-[#5e2333]"
                  >
                    <PenLine className="size-3.5 text-[#c8647c]" />
                    <span>Ghi chú cho cô dâu chú rể (không bắt buộc)</span>
                  </label>
                  <textarea
                    id="rsvp-note"
                    value={note}
                    maxLength={RSVP_NOTE_MAX}
                    onChange={(e) => setNote(e.target.value)}
                    rows={3}
                    placeholder="Lời nhắn của bạn..."
                    className="w-full rounded-xl border border-rose-200/80 bg-[#fffbfc] p-3.5 text-sm text-[#5e2333] outline-none placeholder:text-[#bfa3aa] focus:border-[#d86c86] focus:ring-2 focus:ring-rose-100"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="space-y-1.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900"
                >
                  <p>{error}</p>
                  <button type="button" onClick={refresh} className="font-medium underline">
                    Tải lại dữ liệu mới nhất
                  </button>
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setStep(1)}
                  className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white text-sm font-medium text-[#6e3a48] transition hover:bg-rose-50 disabled:opacity-50"
                >
                  <ArrowLeft className="size-4" />
                  <span>Quay lại</span>
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex h-12 flex-[1.4] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#df768e] to-[#d2607b] text-sm font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-50"
                >
                  <Send className="size-4" />
                  <span>{saving ? "Đang gửi..." : "Gửi phản hồi"}</span>
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
