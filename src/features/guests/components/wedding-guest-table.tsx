"use client";
import { useState, Fragment } from "react";
import { ChevronDown, ChevronRight, Copy, MoreHorizontal, User, Armchair } from "lucide-react";
import type { Reception } from "@/shared/api/receptions";
import { receptionLabels } from "@/shared/api/receptions";
import { groupLabels, sideLabels, type WeddingGuestRow } from "../api/planning.api";
import { attendanceLabels, phaseLabels, phaseTone } from "../utils/party-lifecycle";
import { GuestRuleDialog, type GuestRuleNotice } from "./guest-rule-dialog";
export function WeddingGuestTable({
  items,
  receptions,
  onCopyLink,
  onManage,
  search = "",
}: {
  items: WeddingGuestRow[];
  receptions: Reception[];
  onCopyLink: (path: string) => void;
  onManage: (guest: WeddingGuestRow, receptionId?: string) => void;
  search?: string;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<GuestRuleNotice | null>(null);
  return (
    <>
      <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-xs">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th className="min-w-64 p-4">Nhóm / Thành viên</th>
              {receptions.map((r) => (
                <th key={r.id} className="min-w-40 p-4 text-center">
                  {receptionLabels[r.type]}
                </th>
              ))}
              <th className="w-20 p-4">
                <span className="sr-only">Thao tác</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((party) => {
              const open = expanded.has(party.id) || Boolean(search.trim());
              return (
                <Fragment key={party.id}>
                  <tr className="border-t bg-muted/15 align-top">
                    <td className="p-4">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() =>
                          setExpanded((prev) => {
                            const next = new Set(prev);
                            if (next.has(party.id)) next.delete(party.id);
                            else next.add(party.id);
                            return next;
                          })
                        }
                        className="flex items-center gap-2 text-left font-semibold hover:text-primary"
                      >
                        {open ? (
                          <ChevronDown className="size-4" />
                        ) : (
                          <ChevronRight className="size-4" />
                        )}
                        {party.honorific} {party.recipientName}
                      </button>
                      <p className="mt-1 pl-6 text-xs text-muted-foreground">
                        {party.members.length} thành viên ·{" "}
                        {sideLabels[party.side as keyof typeof sideLabels] ?? party.side} ·{" "}
                        {groupLabels[party.group]}
                      </p>
                      <p className="mt-1 pl-6 text-xs font-medium text-muted-foreground">
                        {party.published ? "Đã phát hành lời mời" : "Chưa phát hành lời mời"}
                      </p>
                    </td>
                    {receptions.map((rec) => {
                      const info = party.receptions.find((r) => r.receptionId === rec.id);
                      return (
                        <td key={rec.id} className="p-4 text-center">
                          {info?.planningGuestId ? (
                            <>
                              <p className="font-semibold">{info.expectedPeople} suất</p>
                              <p className="mt-1 text-xs text-emerald-700">
                                {info.confirmedPartySize} xác nhận đi
                              </p>
                            </>
                          ) : (
                            <p className="text-xs text-muted-foreground">Chưa mời</p>
                          )}
                          {info?.planningGuestId && (
                            <button
                              type="button"
                              onClick={() => onManage(party, rec.id)}
                              className={`mt-2 rounded-full border px-2 py-1 text-[11px] ${phaseTone(info.phase)}`}
                            >
                              {phaseLabels[info.phase]}
                            </button>
                          )}
                        </td>
                      );
                    })}
                    <td className="p-3">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          aria-label={`Quản lý nhóm ${party.recipientName}`}
                          title="Quản lý nhóm khách"
                          onClick={() => onManage(party)}
                          className="rounded-lg p-2 hover:bg-muted"
                        >
                          <MoreHorizontal className="size-4" />
                        </button>
                        {party.invitationPath && (
                          <button
                            type="button"
                            aria-label={`Sao chép lời mời ${party.recipientName}`}
                            onClick={() => {
                              if (
                                !party.published ||
                                party.receptions.some((r) => r.phase === "UNPUBLISHED")
                              )
                                setNotice({
                                  title: "Phát hành trước khi chia sẻ",
                                  description:
                                    "Hãy kiểm tra các tiệc và số suất, sau đó phát hành lời mời trong phần quản lý nhóm. Phát hành không tự gửi email.",
                                  actionLabel: "Quản lý nhóm",
                                  action: () => onManage(party),
                                });
                              else if (party.invitationPath) onCopyLink(party.invitationPath);
                            }}
                            className="rounded-lg p-2 hover:bg-muted"
                          >
                            <Copy className="size-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {open &&
                    party.members.map((member) => (
                      <tr key={member.key} className="border-t border-border/60">
                        <td className="py-3 pl-10 pr-4">
                          <span className="flex items-center gap-2">
                            <User className="size-3.5 text-muted-foreground" />
                            {member.fullName}
                          </span>
                          {member.role === "PRIMARY" && (
                            <p className="mt-1 pl-5 text-xs text-muted-foreground">Đại diện</p>
                          )}
                        </td>
                        {receptions.map((rec) => {
                          const invited = party.receptions.some(
                            (r) => r.receptionId === rec.id && r.planningGuestId,
                          );
                          const status = member.statusByReception[rec.id];
                          return (
                            <td
                              key={rec.id}
                              className={`p-3 text-center text-xs ${status === "ATTENDING" ? "text-emerald-700" : status === "DECLINED" ? "text-red-600" : status === "MAYBE" ? "text-amber-700" : "text-muted-foreground"}`}
                            >
                              {invited ? attendanceLabels[status ?? "NOT_SELECTED"] : "—"}
                            </td>
                          );
                        })}
                        <td />
                      </tr>
                    ))}
                  {open && party.receptions.some((r) => r.unnamedSlots > 0) && (
                    <tr className="border-t border-border/60 bg-muted/10">
                      <td className="py-3 pl-10 text-xs text-muted-foreground">
                        <span className="flex items-center gap-2">
                          <Armchair className="size-3.5" />
                          Suất chưa có tên
                        </span>
                      </td>
                      {receptions.map((rec) => {
                        const info = party.receptions.find((r) => r.receptionId === rec.id);
                        return (
                          <td
                            key={rec.id}
                            className="p-3 text-center text-xs text-muted-foreground"
                          >
                            {info?.planningGuestId ? (
                              info.unnamedSlots ? (
                                <>
                                  {info.unnamedSlots} suất
                                  {info.unnamedConfirmed > 0 && (
                                    <p className="mt-1 text-emerald-700">
                                      {info.unnamedConfirmed} xác nhận đi
                                    </p>
                                  )}
                                </>
                              ) : (
                                "—"
                              )
                            ) : (
                              "—"
                            )}
                          </td>
                        );
                      })}
                      <td />
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <GuestRuleDialog notice={notice} onClose={() => setNotice(null)} />
    </>
  );
}
