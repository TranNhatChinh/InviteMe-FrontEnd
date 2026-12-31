"use client";
import {
  GuestMemberButton,
  ReceptionGuestList,
  type GuestRsvpActions,
} from "./reception-guest-list";
import { useContext, useState, Fragment } from "react";
import { Armchair, ChevronDown, ChevronRight, Copy, MoreHorizontal, User } from "lucide-react";
import { I18nContext, useTranslation } from "react-i18next";
import { createI18nInstance } from "@/i18n/client";
import type { Reception } from "@/shared/api/receptions";
import { receptionLabels } from "@/shared/api/receptions";
import { groupLabels, sideLabels, type WeddingGuestRow } from "../api/planning.api";
import {
  attendanceLabels,
  defaultPartyName,
  phaseLabels,
  phaseTone,
} from "../utils/party-lifecycle";

const fallbackGuestPlanningI18n = createI18nInstance("vi");

export function GuestDeliveryCell({
  party,
  receptions,
  t,
  canToggleHandDelivery,
  onToggleHandDelivery,
  pendingHandDeliveryId = null,
}: {
  party: WeddingGuestRow;
  receptions: Reception[];
  t: (key: string) => string;
  canToggleHandDelivery?: (group: WeddingGuestRow["group"], receptionId: string) => boolean;
  onToggleHandDelivery?: (
    receptionId: string,
    receptionInvitationId: string,
    delivered: boolean,
  ) => void;
  pendingHandDeliveryId?: string | null;
}) {
  const invitedDisplayedReceptions = receptions.flatMap((rec) => {
    const info = party.receptions.find((r) => r.receptionId === rec.id);
    return info?.receptionInvitationId
      ? [{ rec, info, receptionInvitationId: info.receptionInvitationId }]
      : [];
  });
  const showReceptionPrefix = receptions.length > 1;

  if (invitedDisplayedReceptions.length === 0) {
    return <p className="text-xs text-muted-foreground">{t("delivery.notInvited")}</p>;
  }

  return (
    <div className="space-y-2">
      {invitedDisplayedReceptions.map(({ rec, info, receptionInvitationId }) => {
        const canToggle = Boolean(
          onToggleHandDelivery && canToggleHandDelivery?.(party.group, rec.id),
        );
        const isPending = pendingHandDeliveryId === receptionInvitationId;
        return (
          <div key={rec.id} className="flex flex-wrap items-center gap-1.5 text-xs">
            {showReceptionPrefix && (
              <span className="font-medium text-muted-foreground">{rec.name}:</span>
            )}
            {info.invitationSent && (
              <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800">
                {t("delivery.sentOnlineBadge")}
              </span>
            )}
            {info.handDelivered && (
              <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                {t("delivery.handDeliveredBadge")}
              </span>
            )}
            {!info.invitationSent && !info.handDelivered && (
              <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                {t("delivery.notSentBadge")}
              </span>
            )}
            {canToggle && onToggleHandDelivery && (
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  onToggleHandDelivery(rec.id, receptionInvitationId, !info.handDelivered)
                }
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition disabled:opacity-50 ${
                  info.handDelivered
                    ? "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                    : "border-emerald-300 bg-background text-emerald-800 hover:bg-emerald-50"
                }`}
              >
                {info.handDelivered
                  ? t("delivery.unmarkHandDelivered")
                  : t("delivery.markHandDelivered")}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

// The API pages whole invitations. Only project matching guests for display so
// opening an editor always receives the complete party.
export function rsvpGuestsOnPage(items: WeddingGuestRow[], status: string, receptionId?: string) {
  if (!["ATTENDING", "PENDING", "MAYBE", "DECLINED"].includes(status)) return null;
  return items.flatMap((party) =>
    party.members.flatMap((member) =>
      Object.entries(member.statusByReception)
        .filter(([id, value]) => (!receptionId || id === receptionId) && value === status)
        .map(([id]) => ({ party, member, receptionId: id })),
    ),
  );
}

export function WeddingGuestTable({
  scopedReceptionId,
  savePlaces,
  refreshPlaces,
  rsvpActions,
  items,
  receptions,
  selectedReceptionId,
  onCopyLink,
  onDelete,
  onManage,
  onReceptionSelect,
  search = "",
  statusFilter = "",
  canToggleHandDelivery,
  onToggleHandDelivery,
  pendingHandDeliveryId = null,
}: {
  scopedReceptionId?: string;
  savePlaces?: (party: WeddingGuestRow, total: number) => Promise<unknown>;
  refreshPlaces?: () => Promise<void>;
  rsvpActions?: GuestRsvpActions;
  items: WeddingGuestRow[];
  receptions: Reception[];
  selectedReceptionId?: string;
  onCopyLink: (path: string) => void;
  onDelete?: (
    party: WeddingGuestRow,
    info: WeddingGuestRow["receptions"][number],
    label: string,
    member?: WeddingGuestRow["members"][number],
  ) => void;
  onManage: (guest: WeddingGuestRow, receptionId?: string, memberId?: string) => void;
  onReceptionSelect?: (id: string) => void;
  search?: string;
  statusFilter?: string;
  canToggleHandDelivery?: (group: WeddingGuestRow["group"], receptionId: string) => boolean;
  onToggleHandDelivery?: (
    receptionId: string,
    receptionInvitationId: string,
    delivered: boolean,
  ) => void;
  pendingHandDeliveryId?: string | null;
}) {
  const i18nCtx = useContext(I18nContext);
  const { t } = useTranslation("guestPlanning", {
    i18n: i18nCtx?.i18n ?? fallbackGuestPlanningI18n,
  });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const scope = scopedReceptionId || selectedReceptionId;
  if (scopedReceptionId && refreshPlaces)
    return (
      <ReceptionGuestList
        key={scopedReceptionId + ":" + statusFilter + ":" + items.map((p) => p.id).join(",")}
        items={items}
        receptionId={scopedReceptionId}
        statusFilter={statusFilter}
        onManage={onManage}
        onCopyLink={onCopyLink}
        onDelete={onDelete}
        onSave={savePlaces}
        rsvpActions={rsvpActions}
        refresh={refreshPlaces}
        delivery={(party) => (
          <GuestDeliveryCell
            party={party}
            receptions={receptions}
            t={t}
            canToggleHandDelivery={canToggleHandDelivery}
            onToggleHandDelivery={onToggleHandDelivery}
            pendingHandDeliveryId={pendingHandDeliveryId}
          />
        )}
      />
    );
  const matches = rsvpGuestsOnPage(items, statusFilter, scope);
  if (matches) {
    if (!matches.length) return <p>{t("noMatches")}</p>;
    type GuestMatch = (typeof matches)[number];
    const byInvitation = new Map<string, [GuestMatch, ...GuestMatch[]]>();
    for (const match of matches) {
      const key = match.party.id + ":" + match.receptionId;
      const invitation = byInvitation.get(key);
      if (invitation) invitation.push(match);
      else byInvitation.set(key, [match]);
    }
    const sections: { key: string; label: string | null; guests: typeof matches }[] = [];
    for (const [key, guests] of byInvitation) {
      const { party, receptionId } = guests[0];
      const isShared =
        party.members.filter((member) => {
          const status = member.statusByReception[receptionId];
          return status && status !== "NOT_SELECTED";
        }).length > 1;
      const label = isShared ? (party.partyName ?? defaultPartyName(party, receptionId)) : null;
      sections.push({ key, label, guests });
    }
    return (
      <div className="flex flex-col gap-1.5" role="list" aria-label="Khách theo trạng thái RSVP">
        {sections.map(({ key, label, guests }) => (
          <div
            key={key}
            role={label ? "group" : "presentation"}
            aria-label={label ?? undefined}
            className={
              "divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-card" +
              (label ? " my-1" : "")
            }
          >
            {label && (
              <div className="bg-rose-50/50 px-3 py-2 text-sm font-medium text-foreground [overflow-wrap:anywhere] sm:px-4 dark:bg-muted/30">
                {label}
              </div>
            )}
            {guests.map(({ party, member, receptionId }) => (
              <div role="listitem" key={party.id + ":" + receptionId + ":" + member.key}>
                <GuestMemberButton
                  member={member}
                  party={party}
                  receptionId={receptionId}
                  receptionName={
                    scope ? undefined : receptions.find((r) => r.id === receptionId)?.name
                  }
                  onManage={onManage}
                  rsvpActions={rsvpActions}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-xs">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th className="min-w-64 p-4">Nhóm / Thành viên</th>
              {receptions.map((r) => (
                <th key={r.id} className="min-w-40 p-4 text-center">
                  {r.name}
                  <button
                    type="button"
                    disabled={!onReceptionSelect}
                    className={`mx-auto mt-2 inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-medium ${phaseTone(r.rsvpPhase ?? "NOT_OPEN")}`}
                    onClick={() => onReceptionSelect?.(r.id)}
                  >
                    {r.rsvpPhase === "OPEN" && (
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full bg-emerald-500 animate-pulse"
                      />
                    )}
                    {phaseLabels[r.rsvpPhase ?? "NOT_OPEN"]}
                  </button>
                </th>
              ))}
              <th className="min-w-44 p-4">{t("delivery.columnHeader")}</th>
              <th className="w-20 p-4">
                <span className="sr-only">Thao tác</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((party) => {
              const label = party.partyName ?? defaultPartyName(party, selectedReceptionId);
              const open = expanded.has(party.id) || Boolean(search.trim());
              const members = selectedReceptionId
                ? party.members.filter((member) =>
                    Object.hasOwn(member.statusByReception, selectedReceptionId),
                  )
                : party.members;
              const hasUnnamedSlots = party.receptions.some(
                (r) =>
                  (!selectedReceptionId || r.receptionId === selectedReceptionId) &&
                  r.unnamedSlots > 0,
              );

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
                        {label}
                      </button>
                      <p className="mt-1 pl-6 text-xs text-muted-foreground">
                        {members.length} thành viên ·{" "}
                        {sideLabels[party.side as keyof typeof sideLabels] ?? party.side} ·{" "}
                        {groupLabels[party.group]}
                      </p>
                      {(party.phone || party.email) && (
                        <p className="mt-0.5 pl-6 text-xs text-muted-foreground">
                          {[party.phone, party.email].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      {statusFilter === "INCOMPLETE_RSVP" && (
                        <p className="mt-1 pl-6 text-xs font-medium text-sky-700">
                          Chưa phản hồi:{" "}
                          {party.receptions
                            .filter(
                              (r) =>
                                r.receptionInvitationId &&
                                (r.phase === "OPEN" ||
                                  r.phase === "LOCKED" ||
                                  r.phase === "EXPIRED") &&
                                (r.rsvpStatus === null || r.rsvpStatus === "PENDING"),
                            )
                            .map(
                              (r) =>
                                receptionLabels[r.receptionType as keyof typeof receptionLabels] ??
                                r.receptionType,
                            )
                            .join(", ")}
                        </p>
                      )}
                    </td>
                    {receptions.map((rec) => {
                      const info = party.receptions.find((r) => r.receptionId === rec.id);
                      return (
                        <td key={rec.id} className="p-4 text-center">
                          {info?.receptionInvitationId ? (
                            <>
                              <p className="font-semibold">{info.expectedPeople} khách</p>
                              <p className="mt-1 text-xs text-emerald-700">
                                {info.confirmedPartySize} xác nhận đi
                              </p>
                            </>
                          ) : (
                            <p className="text-xs text-muted-foreground">Chưa mời</p>
                          )}
                          {info?.receptionInvitationId && info.lockedSeparately && (
                            <button
                              type="button"
                              onClick={() => onManage(party, rec.id)}
                              className={`mt-2 rounded-full border px-2 py-1 text-[11px] ${phaseTone(info.phase)}`}
                            >
                              Khóa riêng
                            </button>
                          )}
                        </td>
                      );
                    })}
                    <td className="p-4">
                      <GuestDeliveryCell
                        party={party}
                        receptions={receptions}
                        t={t}
                        canToggleHandDelivery={canToggleHandDelivery}
                        onToggleHandDelivery={onToggleHandDelivery}
                        pendingHandDeliveryId={pendingHandDeliveryId}
                      />
                    </td>
                    <td className="p-3">
                      {(() => {
                        const targetReceptionInfo = selectedReceptionId
                          ? party.receptions.find((r) => r.receptionId === selectedReceptionId)
                          : receptions.length === 1
                            ? party.receptions.find((r) => r.receptionId === receptions[0]?.id)
                            : undefined;
                        const effectiveInvitationPath =
                          targetReceptionInfo?.invitationPath ?? party.invitationPath ?? null;
                        const targetRecId = targetReceptionInfo?.receptionId;
                        return (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              aria-label={`Quản lý nhóm ${label}`}
                              title="Quản lý nhóm khách"
                              onClick={() => onManage(party, targetRecId)}
                              className="rounded-lg p-2 hover:bg-muted"
                            >
                              <MoreHorizontal className="size-4" />
                            </button>
                            {effectiveInvitationPath && (
                              <button
                                type="button"
                                aria-label={`Sao chép lời mời ${label}`}
                                onClick={() => onCopyLink(effectiveInvitationPath)}
                                className="rounded-lg p-2 hover:bg-muted"
                              >
                                <Copy className="size-4" />
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                  {open &&
                    members.map((member) => (
                      <tr key={member.key} className="border-t border-border/60">
                        <td className="py-3 pl-10 pr-4">
                          <button
                            type="button"
                            className="flex items-center gap-2 hover:underline"
                            onClick={() => onManage(party, selectedReceptionId, member.key)}
                          >
                            <User className="size-3.5 text-muted-foreground" />
                            {member.fullName}
                          </button>
                        </td>
                        {receptions.map((rec) => {
                          const invited = party.receptions.some(
                            (r) => r.receptionId === rec.id && r.receptionInvitationId,
                          );
                          const status = member.statusByReception[rec.id];
                          return (
                            <td
                              key={rec.id}
                              className={`p-3 text-center text-xs ${status === "ATTENDING" ? "text-emerald-700" : status === "DECLINED" ? "text-red-600" : status === "MAYBE" ? "text-amber-700" : "text-muted-foreground"}`}
                            >
                              {invited
                                ? status && status !== "NOT_SELECTED"
                                  ? attendanceLabels[status]
                                  : "Không mời"
                                : "—"}
                            </td>
                          );
                        })}
                        <td />
                        <td />
                      </tr>
                    ))}
                  {open && hasUnnamedSlots && (
                    <tr className="border-t border-border/60 bg-muted/10">
                      <td className="py-3 pl-10 text-xs text-muted-foreground">
                        <span className="flex items-center gap-2">
                          <Armchair className="size-3.5" />
                          Người đi cùng
                        </span>
                      </td>
                      {receptions.map((rec) => {
                        const info = party.receptions.find((r) => r.receptionId === rec.id);
                        return (
                          <td
                            key={rec.id}
                            className="p-3 text-center text-xs text-muted-foreground"
                          >
                            {info?.receptionInvitationId ? (
                              info.unnamedSlots ? (
                                <>
                                  {info.unnamedSlots} chưa tên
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
                      <td />
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
