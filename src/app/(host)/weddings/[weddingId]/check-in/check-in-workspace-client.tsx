"use client";

import Link from "next/link";
import { FinalizeReceptionModal, receptionToolHref } from "@/features/weddings";
import { Modal } from "@/shared/ui/modal";
import { useEffect, useState } from "react";
import { Button } from "@/shared/ui/button";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { invitationWorkspaceBase } from "@/shared/lib/invitation-scope";
import { SharedGuestQuota } from "@/features/plans";

import { canLeaveReception } from "@/shared/lib/reception-switch";
import { useLocale } from "@/i18n/language-context";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getReception, receptionKeys, startReception } from "@/shared/api/receptions";
import { ApiError } from "@/core/api/api-error";
import { useTranslation } from "react-i18next";
import { getRsvpSettings, hostRsvpKeys } from "@/features/rsvp";
import {
  CheckInOverview,
  CheckInPermissionFallback,
  DemoCheckInPanel,
  SeatLookupCounter,
  WalkInDesk,
} from "@/features/guests";
import { PlanEntitlementGate } from "@/features/plans";
import { usePermission } from "@/shared/components/permission-guard";
import { useRuntime } from "@/core/config/runtime";

type CheckInView = "desk" | "overview";

function CheckInDeskWorkspace({
  weddingId,
  walkInOnly,
}: {
  weddingId: string;
  walkInOnly: boolean;
}) {
  const { api, realtime } = useRuntime();
  const router = useRouter();
  const [startOpen, setStartOpen] = useState(false);
  const [allowWalkIns, setAllowWalkIns] = useState(true);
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
      }),
    [cache, realtime, receptionId, weddingId],
  );
  const start = useMutation({
    mutationFn: () => {
      if (!receptionId || !reception.data) throw new Error("Reception is unavailable.");
      return startReception(api, weddingId, receptionId, reception.data.version, allowWalkIns);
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

  return (
    <div className="space-y-3">
      {receptionId && reception.data && (
        <section
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-4 py-3"
          aria-label="Trạng thái đón khách"
        >
          <p className="text-sm font-semibold">
            {reception.data.status === "FINALIZED"
              ? "Đã kết thúc tiệc"
              : reception.data.receptionStartedAt
                ? "Đang đón khách"
                : "Đang chuẩn bị đón khách"}
          </p>
          {isOwner && reception.data.status === "ACTIVE" && !reception.data.receptionStartedAt && (
            <Button
              disabled={start.isPending}
              onClick={() => {
                start.reset();
                setStartOpen(true);
              }}
            >
              Bắt đầu đón khách
            </Button>
          )}
          {isOwner && reception.data.receptionStartedAt && reception.data.status === "ACTIVE" && (
            <Button variant="outline" onClick={() => setFinalizeOpen(true)}>
              Kết thúc tiệc
            </Button>
          )}
          {reception.data.status === "FINALIZED" && (
            <Button asChild variant="outline">
              <Link href={`/weddings/${weddingId}/receptions/${receptionId}/summary`}>
                Xem tổng kết tiệc
              </Link>
            </Button>
          )}
        </section>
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
              RSVP online, cấp suất mời và xếp bàn tự động của tiệc này sẽ đóng. Tất cả bàn dự phòng
              sẽ mở để tiếp nhận khách vãng lai.
            </p>
            {!settings.data?.allowWalkIns && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={allowWalkIns}
                  onChange={(event) => setAllowWalkIns(event.target.checked)}
                />
                Bật tiếp nhận khách vãng lai tại quầy
              </label>
            )}
            {start.isError && (
              <p role="alert" className="text-sm text-red-800">
                {start.error instanceof ApiError
                  ? start.error.message
                  : "Chưa bắt đầu được. Hãy tải lại và thử lại."}
              </p>
            )}
            <div className="flex justify-end gap-2">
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
  const canManageCheckIn = can("CHECKIN_MANAGE");
  const canUseDesk = canManageCheckIn || can("WALK_IN_MANAGE");
  const canViewOverview = canManageCheckIn || can("RSVP_VIEW");
  if (!canUseDesk && !canViewOverview) return <CheckInPermissionFallback />;

  const currentView: CheckInView =
    canViewOverview && (!canUseDesk || initialView === "overview") ? "overview" : "desk";

  function selectView(view: CheckInView) {
    if (currentView === view || !canLeaveReception(t("receptionTools.discardChanges"))) return;
    const path = `${invitationWorkspaceBase(weddingId, scope)}/check-in`;
    router.replace(view === "overview" ? `${path}?view=overview` : path, { scroll: false });
  }

  return (
    <div className="space-y-5">
      {scope && showHeader && (
        <section
          className="rounded-xl border bg-card p-4"
          aria-label={t("reception.currentReception")}
        >
          <p className="text-xs text-muted-foreground">{t("reception.currentReception")}</p>
          <h2 className="mt-1 text-lg font-semibold">{scope.name ?? "Tiệc cưới"}</h2>
          <p className="mt-1 break-words text-sm text-muted-foreground">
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
      <SharedGuestQuota weddingId={weddingId} />
      {(canUseDesk && canViewOverview) || (scope && can("SEATING_VIEW")) ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {canUseDesk && canViewOverview ? (
            <div
              role="tablist"
              aria-label={t("checkIn.viewsLabel")}
              className="inline-flex max-w-full gap-1 rounded-xl border bg-muted/40 p-1"
            >
              {(
                [
                  ["desk", t("checkIn.deskTab")],
                  ["overview", t("checkIn.overviewTab")],
                ] as const
              ).map(([view, label]) => (
                <button
                  key={view}
                  type="button"
                  role="tab"
                  aria-selected={currentView === view}
                  className={`min-h-10 rounded-lg px-4 text-sm font-medium transition-colors ${
                    currentView === view
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  onClick={() => selectView(view)}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap items-center gap-2">
            {scope && can("GIFT_RECORD") && (
              <Button asChild variant="outline" size="sm">
                <Link
                  href={receptionToolHref(weddingId, "gift-desk", scope.receptionId)}
                  onClick={(event) => {
                    if (!canLeaveReception(t("receptionTools.discardChanges")))
                      event.preventDefault();
                  }}
                >
                  Quầy ghi quà
                </Link>
              </Button>
            )}
            {scope && can("SEATING_VIEW") && (
              <Button asChild variant="outline" size="sm">
                <Link
                  href={receptionToolHref(weddingId, "seating", scope.receptionId)}
                  onClick={(event) => {
                    if (!canLeaveReception(t("receptionTools.discardChanges")))
                      event.preventDefault();
                  }}
                >
                  {t("receptionTools.sections.seating.open")}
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
              <DemoCheckInPanel weddingId={weddingId} receptionId={scope?.receptionId} />
              <CheckInOverview
                weddingId={weddingId}
                receptionId={scope?.receptionId}
                showHeader={showHeader}
                seatingHref={
                  scope && can("SEATING_VIEW")
                    ? receptionToolHref(weddingId, "seating", scope.receptionId)
                    : undefined
                }
              />
            </div>
          </PlanEntitlementGate>
        ) : canUseDesk ? (
          <PlanEntitlementGate weddingId={weddingId} entitlement="checkin">
            <div className="mb-4 flex justify-end empty:hidden">
              <DemoCheckInPanel weddingId={weddingId} receptionId={scope?.receptionId} compact />
            </div>
            <CheckInDeskWorkspace
              key={(scope?.receptionId ?? weddingId) + canManageCheckIn}
              weddingId={weddingId}
              walkInOnly={!canManageCheckIn}
            />
          </PlanEntitlementGate>
        ) : (
          <CheckInPermissionFallback />
        )}
      </div>
    </div>
  );
}
