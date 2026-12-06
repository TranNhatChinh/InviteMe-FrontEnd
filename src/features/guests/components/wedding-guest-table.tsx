"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Copy, Mail, Phone, User } from "lucide-react";
import type { Reception } from "@/shared/api/receptions";
import { receptionLabels } from "@/shared/api/receptions";
import { groupLabels, sideLabels, type WeddingGuestRow } from "../api/planning.api";
import { PartyMemberForm } from "./party-member-form";
import { cn } from "@/shared/lib/utils";

const receptionDotColor: Record<string, string> = {
  GROOM: "bg-sky-500",
  BRIDE: "bg-rose-500",
  JOINT: "bg-violet-500",
  UNCLASSIFIED: "bg-stone-400",
};

function receptionTitle(type: string) {
  if (type in receptionLabels) return receptionLabels[type as keyof typeof receptionLabels];
  return "Tiệc";
}

function rsvpBadge(
  planningGuestId: string | null,
  rsvpStatus: string | null,
  expectedPeople: number,
  confirmedPartySize: number,
  invitationSent: boolean,
) {
  if (!planningGuestId) {
    return {
      label: "Chưa mời",
      dot: "bg-stone-400",
      pill: "bg-stone-100 text-stone-500",
    };
  }
  switch (rsvpStatus) {
    case "ATTENDING":
      return {
        label: `Có (${confirmedPartySize}/${expectedPeople})`,
        dot: "bg-emerald-600",
        pill: "bg-emerald-50 text-emerald-800",
      };
    case "MAYBE":
      return {
        label: "Phân vân",
        dot: "bg-amber-500",
        pill: "bg-amber-50 text-amber-800",
      };
    case "DECLINED":
      return {
        label: "Không",
        dot: "bg-red-600",
        pill: "bg-red-50 text-red-700",
      };
    default:
      if (!invitationSent) {
        return {
          label: `Chưa gửi thiệp · ${expectedPeople}`,
          dot: "bg-slate-400",
          pill: "bg-slate-100 text-slate-700",
        };
      }
      return {
        label: `Chờ phản hồi · ${expectedPeople}`,
        dot: "bg-sky-600",
        pill: "bg-sky-50 text-sky-800",
      };
  }
}

function memberStatusPill(status: string | undefined) {
  if (!status) {
    return {
      label: "—",
      tooltip: "Không đăng ký tham dự tiệc này",
      dot: null as string | null,
      cls: "text-stone-400 hover:bg-stone-100",
    };
  }
  switch (status) {
    case "ATTENDING":
      return {
        label: "Có",
        tooltip: "Có tham dự",
        dot: "bg-emerald-600",
        cls: "bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
      };
    case "MAYBE":
      return {
        label: "Phân vân",
        tooltip: "Phân vân",
        dot: "bg-amber-500",
        cls: "bg-amber-50 text-amber-800 hover:bg-amber-100",
      };
    case "DECLINED":
      return {
        label: "Không",
        tooltip: "Không tham dự",
        dot: "bg-red-600",
        cls: "bg-red-50 text-red-700 hover:bg-red-100",
      };
    default:
      return {
        label: "Chưa xác nhận",
        tooltip: "Chưa xác nhận tham dự",
        dot: "bg-stone-400",
        cls: "bg-stone-100 text-stone-700 hover:bg-stone-200/70",
      };
  }
}

export function WeddingGuestTable({
  items,
  receptions,
  onCopyLink,
  onToggleMemberReception,
  updatingGuestId,
  onAddMember,
}: {
  items: WeddingGuestRow[];
  receptions: Reception[];
  onCopyLink: (invitationPath: string) => void;
  onToggleMemberReception: (
    weddingGuestId: string,
    memberKey: string,
    receptionId: string,
    invited: boolean,
    attendanceStatus?: "ATTENDING" | "MAYBE" | "DECLINED" | "PENDING",
  ) => Promise<void>;
  updatingGuestId: string | null;
  onAddMember?: (partyId: string, fullName: string, requestId: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [openMenu, setOpenMenu] = useState<{
    guestId: string;
    memberKey: string;
    receptionId: string;
  } | null>(null);

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
      <table className="w-full min-w-[760px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-stone-200 bg-stone-50/70 text-xs font-semibold text-stone-600">
            <th className="w-10 px-3 py-3" />
            <th className="px-3 py-3">Khách mời / Nhóm</th>
            <th className="px-3 py-3 text-center">Số người</th>
            <th className="px-3 py-3 text-center">Liên hệ &amp; Link</th>
            {receptions.map((rec) => (
              <th key={rec.id} className="px-3 py-3 text-center">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      receptionDotColor[rec.type] ?? "bg-stone-400",
                    )}
                  />
                  <span>{receptionTitle(rec.type)}</span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {items.map((guest) => {
            const isExpanded = expanded.has(guest.id);
            const displayName = guest.honorific
              ? `${guest.honorific} ${guest.recipientName}`
              : guest.recipientName;
            const sideText = sideLabels[guest.side as keyof typeof sideLabels] ?? guest.side;
            const groupText = groupLabels[guest.group] ?? "Khác";
            const firstLink =
              guest.invitationPath ??
              guest.receptions.find((r) => r.invitationPath)?.invitationPath ??
              null;
            const busy = updatingGuestId === guest.id;

            return (
              <FragmentRow key={guest.id}>
                <tr className="hover:bg-stone-50/60">
                  <td className="px-3 py-3.5 text-center">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-label={`Mở rộng thành viên ${guest.recipientName}`}
                      onClick={() => toggleExpand(guest.id)}
                      className="inline-flex size-6 items-center justify-center rounded-md text-stone-500 hover:bg-stone-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a62b4c]"
                    >
                      {isExpanded ? (
                        <ChevronDown className="size-4" />
                      ) : (
                        <ChevronRight className="size-4" />
                      )}
                    </button>
                  </td>
                  <td className="px-3 py-3.5">
                    <div className="font-semibold text-stone-900">{displayName}</div>
                    <div className="mt-0.5 text-xs text-stone-500">
                      {groupText} · {sideText}
                    </div>
                  </td>
                  <td className="px-3 py-3.5 text-center font-semibold tabular-nums text-stone-800">
                    {guest.totalSlots}
                  </td>
                  <td className="px-3 py-3.5 text-center">
                    <div className="flex items-center justify-center gap-2 text-stone-400">
                      <span title={guest.phone ?? "Chưa có SĐT"}>
                        <Phone
                          className={cn(
                            "size-3.5",
                            guest.phone ? "text-stone-700" : "text-stone-300",
                          )}
                        />
                      </span>
                      <span title={guest.email ?? "Chưa có Email"}>
                        <Mail
                          className={cn(
                            "size-3.5",
                            guest.email ? "text-stone-700" : "text-stone-300",
                          )}
                        />
                      </span>
                    </div>
                    {firstLink ? (
                      <button
                        type="button"
                        onClick={() => onCopyLink(firstLink)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-stone-600 underline decoration-stone-300 hover:text-[#a62b4c]"
                      >
                        <Copy className="size-3" />
                        Sao chép link form
                      </button>
                    ) : (
                      <span className="mt-1 block text-[11px] text-stone-400">Chưa có link</span>
                    )}
                  </td>
                  {receptions.map((rec) => {
                    const status = guest.receptions.find((r) => r.receptionId === rec.id);
                    const badge = rsvpBadge(
                      status?.planningGuestId ?? null,
                      status?.rsvpStatus ?? null,
                      status?.expectedPeople ?? 0,
                      status?.confirmedPartySize ?? 0,
                      status?.invitationSent ?? false,
                    );
                    return (
                      <td key={rec.id} className="px-3 py-3.5 text-center">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
                            badge.pill,
                          )}
                        >
                          <span className={cn("size-1.5 rounded-full", badge.dot)} />
                          <span>{badge.label}</span>
                        </span>
                      </td>
                    );
                  })}
                </tr>

                {isExpanded && (
                  <tr className="bg-stone-50/50">
                    <td colSpan={4 + receptions.length} className="px-6 py-4">
                      <div className="rounded-xl border border-stone-200 bg-white p-4">
                        <div className="mb-3 flex items-center justify-between">
                          <h3 className="text-xs font-semibold text-stone-900">
                            Thành viên đã biết (
                            {guest.members.filter((m) => m.role !== "UNASSIGNED").length})
                          </h3>
                        </div>
                        {onAddMember && (
                          <PartyMemberForm
                            onAdd={(fullName, requestId) =>
                              onAddMember(guest.id, fullName, requestId)
                            }
                          />
                        )}
                        {guest.members.length === 0 ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs text-stone-500">
                            <span>Khách chưa được mời vào tiệc nào.</span>
                            <div className="flex flex-wrap gap-1.5">
                              {receptions.map((rec) => (
                                <button
                                  key={rec.id}
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void onToggleMemberReception(guest.id, "PRIMARY", rec.id, true)
                                  }
                                  className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-[#a62b4c] hover:bg-rose-50"
                                >
                                  + Mời {receptionTitle(rec.type)}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <table className="w-full border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-stone-100 text-stone-500">
                                <th className="py-2 pr-3 font-medium">Tên thành viên</th>
                                <th className="px-3 py-2 font-medium">Vai trò</th>
                                {receptions.map((rec) => (
                                  <th key={rec.id} className="px-3 py-2 text-center font-medium">
                                    {receptionTitle(rec.type)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-100">
                              {guest.members.map((member) => (
                                <tr key={member.key}>
                                  <td className="py-2.5 pr-3">
                                    <span className="inline-flex items-center gap-2 font-medium text-stone-800">
                                      <User className="size-3.5 text-stone-400" />
                                      {member.fullName}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2.5">
                                    <span
                                      className={cn(
                                        "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                                        member.role === "PRIMARY"
                                          ? "bg-rose-50 text-[#a62b4c]"
                                          : "bg-stone-100 text-stone-600",
                                      )}
                                    >
                                      {member.role === "PRIMARY"
                                        ? "Đại diện"
                                        : member.role === "UNASSIGNED"
                                          ? "Suất chưa có tên"
                                          : "Thành viên"}
                                    </span>
                                  </td>
                                  {receptions.map((rec) => {
                                    const memberStatus = member.statusByReception[rec.id];
                                    const pill = memberStatusPill(memberStatus);
                                    const isInvited = !!memberStatus;
                                    const isMenuOpen =
                                      openMenu?.guestId === guest.id &&
                                      openMenu?.memberKey === member.key &&
                                      openMenu?.receptionId === rec.id;
                                    return (
                                      <td key={rec.id} className="relative px-3 py-2.5 text-center">
                                        <button
                                          type="button"
                                          disabled={busy}
                                          title={pill.tooltip}
                                          onClick={() =>
                                            setOpenMenu(
                                              isMenuOpen
                                                ? null
                                                : {
                                                    guestId: guest.id,
                                                    memberKey: member.key,
                                                    receptionId: rec.id,
                                                  },
                                            )
                                          }
                                          className={cn(
                                            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a62b4c]",
                                            pill.cls,
                                          )}
                                        >
                                          {pill.dot && (
                                            <span
                                              className={cn("size-1.5 rounded-full", pill.dot)}
                                            />
                                          )}
                                          <span>{pill.label}</span>
                                          {isInvited && (
                                            <ChevronDown className="size-3 opacity-60" />
                                          )}
                                        </button>

                                        {isMenuOpen && (
                                          <div className="absolute left-1/2 top-full z-20 mt-1 w-44 -translate-x-1/2 rounded-xl border border-stone-200 bg-white p-1.5 text-left shadow-lg">
                                            {!isInvited ? (
                                              <button
                                                type="button"
                                                disabled={busy}
                                                onClick={async () => {
                                                  setOpenMenu(null);
                                                  await onToggleMemberReception(
                                                    guest.id,
                                                    member.key,
                                                    rec.id,
                                                    true,
                                                  );
                                                }}
                                                className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#a62b4c] hover:bg-rose-50"
                                              >
                                                + Thêm vào {receptionTitle(rec.type)}
                                              </button>
                                            ) : (
                                              <>
                                                {(
                                                  [
                                                    ["ATTENDING", "Có", "bg-emerald-600"],
                                                    ["MAYBE", "Phân vân", "bg-amber-500"],
                                                    ["DECLINED", "Không", "bg-red-600"],
                                                    ["PENDING", "Chưa xác nhận", "bg-stone-400"],
                                                  ] as const
                                                ).map(([val, text, dotCls]) => (
                                                  <button
                                                    key={val}
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={async () => {
                                                      setOpenMenu(null);
                                                      await onToggleMemberReception(
                                                        guest.id,
                                                        member.key,
                                                        rec.id,
                                                        true,
                                                        val,
                                                      );
                                                    }}
                                                    className={cn(
                                                      "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-stone-100",
                                                      memberStatus === val &&
                                                        "font-semibold bg-stone-50",
                                                    )}
                                                  >
                                                    <span
                                                      className={cn(
                                                        "size-1.5 rounded-full",
                                                        dotCls,
                                                      )}
                                                    />
                                                    <span>{text}</span>
                                                  </button>
                                                ))}
                                                <div className="my-1 border-t border-stone-100" />
                                                <button
                                                  type="button"
                                                  disabled={busy}
                                                  onClick={async () => {
                                                    setOpenMenu(null);
                                                    await onToggleMemberReception(
                                                      guest.id,
                                                      member.key,
                                                      rec.id,
                                                      false,
                                                    );
                                                  }}
                                                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-red-700 hover:bg-red-50"
                                                >
                                                  Bỏ khỏi tiệc này
                                                </button>
                                              </>
                                            )}
                                          </div>
                                        )}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </FragmentRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
