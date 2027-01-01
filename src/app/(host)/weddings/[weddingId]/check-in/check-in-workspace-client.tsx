"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Armchair, BarChart3, CheckCircle2, Gift, Play, QrCode, Square, Users } from "lucide-react";
import { FinalizeReceptionModal, receptionToolHref } from "@/features/weddings";
import { Modal } from "@/shared/ui/modal";
import { Button } from "@/shared/ui/button";
import { usePhoneScreen } from "@/shared/hooks/use-phone-screen";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { invitationWorkspaceBase } from "@/shared/lib/invitation-scope";
import { PlanEntitlementGate } from "@/features/plans";
import { canLeaveReception } from "@/shared/lib/reception-switch";
import { useLocale } from "@/i18n/language-context";
import { formatNumber } from "@/i18n/format";
import { getReception, receptionKeys, startReception } from "@/shared/api/receptions";
import { ApiError } from "@/core/api/api-error";
import { getRsvpSettings, hostRsvpKeys } from "@/features/rsvp";
import {
  CheckInOverview,
  CheckInPermissionFallback,
  DemoCheckInPanel,
  getCheckInSummary,
  SeatLookupCounter,
  UnansweredGuestPolicy,
  useReceptionRoom,
  WalkInDesk,
  WalkInRoomSummary,
  type UnansweredPolicy,
} from "@/features/guests";
import { usePermission } from "@/shared/components/permission-guard";
import { useRuntime } from "@/core/config/runtime";

type CheckInView = "desk" | "overview";

export function CheckInDeskWorkspace({
  weddingId,
  walkInOnly,
  giftDeskHref,
  phone,
}: {
  weddingId: string;
  walkInOnly: boolean;
  giftDeskHref?: string;
  phone: boolean;
}) {
  const { api, realtime } = useRuntime();
  const { language } = useLocale();
  const router = useRouter();
  const [startOpen, setStartOpen] = useState(false);
  const [allowWalkIns, setAllowWalkIns] = useState(true);
  const [unansweredPolicy, setUnansweredPolicy] = useState<UnansweredPolicy>("OPTIONAL");
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const scope = useReceptionScope();
  const { isOwner, can } = usePermission();
  const cache = useQueryClient();
  const receptionId = scope?.receptionId;

  const reception = useQuery({
    queryKey: receptionKeys.detail(weddingId, receptionId ?? ""),
    queryFn: ({ signal }) => getReception(api, weddingId, receptionId ?? "", signal),
    enabled: Boolean(receptionId),
  });

  const liveSummary = useQuery({
    queryKey: ["check-in-summary", weddingId],
    queryFn: ({ signal }) => getCheckInSummary(api, weddingId, signal),
    enabled: can("CHECKIN_MANAGE") || can("RSVP_VIEW"),
    staleTime: 10_000,
  });

  useEffect(
    () =>
      realtime.onPlanningChange((change) => {
        if (
          receptionId &&
          change.entityId === receptionId &&
          (change.type === "ReceptionStarted" ||
            change.type === "ReceptionFinalized" ||
            change.type === "ReceptionDataChanged")
        ) {
          void cache.invalidateQueries({ queryKey: receptionKeys.detail(weddingId, receptionId) });
        }
        if (
          [
            "GuestCheckedIn",
            "GuestCheckInVoided",
            "PlanningWalkInAdded",
            "ReceptionArrivalChanged",
          ].includes(change.type)
        ) {
          void cache.invalidateQueries({ queryKey: ["check-in-summary", weddingId] });
        }
      }),
    [cache, realtime, receptionId, weddingId],
  );

  const start = useMutation({
    mutationFn: () => {
      if (!receptionId || !reception.data) throw new Error("Reception is unavailable.");
      return startReception(
        api,
        weddingId,
        receptionId,
        reception.data.version,
        allowWalkIns,
        unansweredPolicy,
      );
    },
    onSuccess: async (result) => {
      cache.setQueryData(receptionKeys.detail(weddingId, result.id), result);
      setStartOpen(false);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["reception-arrivals", weddingId, result.id] }),
        cache.invalidateQueries({ queryKey: hostRsvpKeys.settings(weddingId) }),
      ]);
    },
  });

  const settings = useQuery({
    queryKey: hostRsvpKeys.settings(weddingId),
    queryFn: ({ signal }) => getRsvpSettings(api, weddingId, signal),
  });

  const room = useReceptionRoom(weddingId, receptionId ?? "", startOpen && Boolean(receptionId));

  const confirmedArrivals = liveSummary.data?.confirmedGuestsCheckedIn ?? 0;
  const confirmedCount = liveSummary.data?.confirmedGuestCount ?? 0;
  const arrivalPct =
    confirmedCount > 0 ? Math.min(100, Math.round((confirmedArrivals / confirmedCount) * 100)) : 0;

  const phase =
    reception.data?.status === "FINALIZED"
      ? "finalized"
      : reception.data?.receptionStartedAt
        ? "receiving"
        : "preparing";

  // While guests are at the desk, phones show the counter first and the other actions below it.
  const receivingNow = phase === "receiving";

  // Beside the status on wider screens, under the counter on phones. Rendered in one place only, in
  // the order it appears, so keyboard and screen-reader order match the layout.
  const controlsBelow = receivingNow && phone;
  const ownerControls = (
    <>
      <DemoCheckInPanel weddingId={weddingId} receptionId={scope?.receptionId} compact />

      {receptionId &&
        reception.data &&
        isOwner &&
        reception.data.status === "ACTIVE" &&
        !reception.data.receptionStartedAt && (
          <Button
            size="sm"
            className="gap-1.5 rounded-full"
            disabled={start.isPending}
            onClick={() => {
              start.reset();
              setStartOpen(true);
            }}
          >
            <Play className="size-3.5" aria-hidden="true" />
            Bắt đầu đón khách
          </Button>
        )}
      {receptionId &&
        reception.data &&
        isOwner &&
        reception.data.receptionStartedAt &&
        reception.data.status === "ACTIVE" && (
          <Button
            size="sm"
            variant="outline"
            className={`gap-1.5 rounded-full ${controlsBelow ? "" : "ml-6"}`}
            onClick={() => setFinalizeOpen(true)}
          >
            <Square className="size-3" aria-hidden="true" />
            Kết thúc tiệc
          </Button>
        )}
      {receptionId && reception.data?.status === "FINALIZED" && (
        <Button asChild size="sm" variant="outline" className="gap-1.5 rounded-full">
          <Link href={`/weddings/${weddingId}/receptions/${receptionId}/summary`}>
            <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden="true" />
            Xem tổng kết tiệc
          </Link>
        </Button>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Compact Unified Status & Live Pulse Strip */}
      {(receptionId && reception.data) || liveSummary.data ? (
        <section
          aria-label="Trạng thái đón khách"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-2xs ${
            receivingNow ? "max-md:contents" : ""
          }`}
        >
          <div className="flex flex-wrap items-center gap-3">
            {receptionId && reception.data && (
              <span
                className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${
                  phase === "receiving"
                    ? "bg-emerald-50 text-emerald-800"
                    : phase === "finalized"
                      ? "bg-slate-100 text-slate-700"
                      : "bg-amber-50 text-amber-900"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`size-2 rounded-full ${
                    phase === "receiving"
                      ? "animate-pulse bg-emerald-500"
                      : phase === "finalized"
                        ? "bg-slate-400"
                        : "bg-amber-500"
                  }`}
                />
                {phase === "finalized"
                  ? "Đã kết thúc tiệc"
                  : phase === "receiving"
                    ? "Đang đón khách"
                    : "Đang chuẩn bị đón khách"}
              </span>
            )}

            {liveSummary.data && (
              <div className="flex items-center gap-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-foreground tabular-nums">
                  <Users className="size-3.5 text-primary-hover" aria-hidden="true" />
                  Đã đến {formatNumber(liveSummary.data.checkedIn, language)}
                  {confirmedCount > 0 && (
                    <span className="text-muted-foreground">
                      · Trong nhóm đã xác nhận {formatNumber(confirmedArrivals, language)} /{" "}
                      {formatNumber(confirmedCount, language)} ({arrivalPct}%)
                    </span>
                  )}
                </span>
                {confirmedCount > 0 && (
                  <div
                    className="hidden h-2 w-24 overflow-hidden rounded-full bg-muted sm:block"
                    aria-hidden="true"
                  >
                    <span
                      className="block h-full rounded-full bg-emerald-500 transition-[width] duration-500"
                      style={{ width: `${arrivalPct}%` }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {!controlsBelow && (
            <div className="flex flex-wrap items-center gap-2">{ownerControls}</div>
          )}
        </section>
      ) : (
        <div className="flex justify-end empty:hidden">
          <DemoCheckInPanel weddingId={weddingId} receptionId={scope?.receptionId} compact />
        </div>
      )}

      {startOpen && (
        <Modal
          open
          onClose={() => {
            if (!start.isPending) setStartOpen(false);
          }}
          title="Bắt đầu đón khách"
        >
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Sau khi bắt đầu, khách không đổi câu trả lời trên thiệp được nữa, tiệc cũng ngừng mời
              thêm và xếp bàn tự động. Tất cả bàn dự phòng sẽ mở cho khách vãng lai.
            </p>
            {!settings.data?.allowWalkIns && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={allowWalkIns}
                  onChange={(event) => setAllowWalkIns(event.target.checked)}
                />
                Cho quầy nhận khách vãng lai
              </label>
            )}
            {receptionId && (
              <WalkInRoomSummary
                weddingId={weddingId}
                receptionId={receptionId}
                requestsHref={`${invitationWorkspaceBase(weddingId, scope)}/waitlist`}
              />
            )}
            <UnansweredGuestPolicy
              value={unansweredPolicy}
              people={room.data?.unansweredPeople ?? 0}
              onChange={setUnansweredPolicy}
            />
            {start.isError && (
              <p role="alert" className="text-sm text-destructive">
                {start.error instanceof ApiError
                  ? start.error.message
                  : "Chưa bắt đầu được. Hãy tải lại và thử lại."}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button
                variant="outline"
                disabled={start.isPending}
                onClick={() => setStartOpen(false)}
              >
                Quay lại
              </Button>
              <Button disabled={start.isPending} onClick={() => start.mutate()}>
                {start.isPending ? "Đang bắt đầu…" : "Xác nhận bắt đầu"}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {finalizeOpen && reception.data && (
        <FinalizeReceptionModal
          weddingId={weddingId}
          reception={reception.data}
          onClose={() => setFinalizeOpen(false)}
          onFinalized={() =>
            router.push(`/weddings/${weddingId}/receptions/${receptionId}/summary`)
          }
        />
      )}

      <SeatLookupCounter
        weddingId={weddingId}
        walkInOnly={walkInOnly}
        giftDeskHref={giftDeskHref}
        arrivalDesk={
          receptionId && can("CHECKIN_MANAGE") ? (
            <WalkInDesk weddingId={weddingId} receptionId={receptionId} />
          ) : undefined
        }
        receiving={Boolean(reception.data?.receptionStartedAt)}
        walkInSettings={
          settings.data
            ? {
                rsvpCheckInPolicy: settings.data.rsvpCheckInPolicy,
                allowWalkIns: settings.data.allowWalkIns,
              }
            : null
        }
        walkInSettingsLoading={settings.isPending}
        walkInSettingsFailed={settings.isError}
      />

      {controlsBelow && (
        <div className="flex flex-wrap items-center justify-between gap-4">{ownerControls}</div>
      )}
    </div>
  );
}

export function CheckInWorkspaceClient({
  weddingId,
  initialView,
  showHeader = true,
}: {
  weddingId: string;
  initialView: CheckInView;
  showHeader?: boolean;
}) {
  const { t } = useTranslation("guests");
  const router = useRouter();
  const scope = useReceptionScope();
  const { language } = useLocale();
  const { can } = usePermission();
  const phone = usePhoneScreen();
  const canManageCheckIn = can("CHECKIN_MANAGE");
  const canUseDesk = canManageCheckIn || can("WALK_IN_MANAGE");
  const canViewOverview = canManageCheckIn || can("RSVP_VIEW");
  if (!canUseDesk && !canViewOverview) return <CheckInPermissionFallback />;

  const currentView: CheckInView =
    canViewOverview && (!canUseDesk || initialView === "overview") ? "overview" : "desk";

  const giftDeskHref =
    scope && can("GIFT_RECORD")
      ? receptionToolHref(weddingId, "gift-desk", scope.receptionId)
      : undefined;
  const seatingHref =
    scope && can("SEATING_VIEW")
      ? receptionToolHref(weddingId, "seating", scope.receptionId)
      : undefined;

  function selectView(view: CheckInView) {
    if (currentView === view || !canLeaveReception(t("receptionTools.discardChanges"))) return;
    const path = `${invitationWorkspaceBase(weddingId, scope)}/check-in`;
    router.replace(view === "overview" ? `${path}?view=overview` : path, { scroll: false });
  }

  return (
    <div
      data-desk-page={showHeader ? undefined : ""}
      className="flex flex-col gap-4 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0"
    >
      {scope && showHeader && (
        <section
          className="rounded-2xl border border-border bg-card p-4 shadow-2xs"
          aria-label={t("reception.currentReception")}
        >
          <p className="text-xs font-medium text-muted-foreground">
            {t("reception.currentReception")}
          </p>
          <h2 className="mt-0.5 font-display text-lg font-semibold">{scope.name ?? "Tiệc cưới"}</h2>
          <p className="mt-0.5 break-words text-xs text-muted-foreground">
            {scope.startsAt && Number.isFinite(Date.parse(scope.startsAt)) && (
              <time dateTime={scope.startsAt}>
                {new Intl.DateTimeFormat(language === "vi" ? "vi-VN" : "en-US", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: scope.timezone ?? "Asia/Ho_Chi_Minh",
                }).format(new Date(scope.startsAt))}
                {" · "}
              </time>
            )}
            {[scope.venueName, scope.venueAddress].filter(Boolean).join(" · ")}
          </p>
        </section>
      )}

      {/* Top View & Quick Tools Bar */}
      {(canUseDesk && canViewOverview) || giftDeskHref || seatingHref ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {canUseDesk && canViewOverview ? (
            <div
              role="tablist"
              aria-label={t("checkIn.viewsLabel")}
              className="inline-flex max-w-full gap-1 self-start rounded-full border border-border bg-muted/50 p-1"
            >
              {(
                [
                  ["desk", t("checkIn.deskTab"), QrCode],
                  ["overview", t("checkIn.overviewTab"), BarChart3],
                ] as const
              ).map(([view, label, Icon]) => {
                const active = currentView === view;
                return (
                  <button
                    key={view}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition max-md:px-3 sm:text-sm ${
                      active
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    onClick={() => selectView(view)}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <span className={currentView === "desk" ? "max-md:hidden" : undefined} />
          )}

          <div className="flex flex-wrap items-center gap-2">
            {giftDeskHref && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="gap-1.5 rounded-full px-3 text-xs max-md:size-10 max-md:justify-center max-md:px-0"
              >
                <Link
                  href={giftDeskHref}
                  title="Quầy ghi quà"
                  onClick={(event) => {
                    if (!canLeaveReception(t("receptionTools.discardChanges")))
                      event.preventDefault();
                  }}
                >
                  <Gift className="size-3.5 text-primary-hover" aria-hidden="true" />
                  <span className="max-md:sr-only">Quầy ghi quà</span>
                </Link>
              </Button>
            )}
            {seatingHref && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="gap-1.5 rounded-full px-3 text-xs max-md:size-10 max-md:justify-center max-md:px-0"
              >
                <Link
                  href={seatingHref}
                  title={t("receptionTools.sections.seating.open")}
                  onClick={(event) => {
                    if (!canLeaveReception(t("receptionTools.discardChanges")))
                      event.preventDefault();
                  }}
                >
                  <Armchair className="size-3.5 text-primary-hover" aria-hidden="true" />
                  <span className="max-md:sr-only">
                    {t("receptionTools.sections.seating.open")}
                  </span>
                </Link>
              </Button>
            )}
          </div>
        </div>
      ) : null}

      <div role="tabpanel">
        {currentView === "overview" && canViewOverview ? (
          <PlanEntitlementGate weddingId={weddingId} entitlement="checkin">
            <div className="space-y-6">
              <CheckInOverview
                weddingId={weddingId}
                receptionId={scope?.receptionId}
                showHeader={showHeader}
                seatingHref={seatingHref}
              />
              <DemoCheckInPanel weddingId={weddingId} receptionId={scope?.receptionId} />
            </div>
          </PlanEntitlementGate>
        ) : canUseDesk ? (
          <PlanEntitlementGate weddingId={weddingId} entitlement="checkin">
            <CheckInDeskWorkspace
              phone={phone}
              key={(scope?.receptionId ?? weddingId) + canManageCheckIn}
              weddingId={weddingId}
              walkInOnly={!canManageCheckIn}
              giftDeskHref={giftDeskHref}
            />
          </PlanEntitlementGate>
        ) : (
          <CheckInPermissionFallback />
        )}
      </div>
    </div>
  );
}
