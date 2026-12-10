"use client";

import Link from "next/link";
import { receptionToolHref } from "@/features/weddings";
import { Button } from "@/shared/ui/button";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { invitationWorkspaceBase } from "@/shared/lib/invitation-scope";
import { SharedGuestQuota } from "@/features/plans";

import { canLeaveReception } from "@/shared/lib/reception-switch";
import { useLocale } from "@/i18n/language-context";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getRsvpSettings, hostRsvpKeys } from "@/features/rsvp";
import {
  CheckInOverview,
  CheckInPermissionFallback,
  DemoCheckInPanel,
  SeatLookupCounter,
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
  const { api } = useRuntime();
  const settings = useQuery({
    queryKey: hostRsvpKeys.settings(weddingId),
    queryFn: ({ signal }) => getRsvpSettings(api, weddingId, signal),
  });

  return (
    <SeatLookupCounter
      weddingId={weddingId}
      walkInOnly={walkInOnly}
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
          <h2 className="mt-1 text-lg font-semibold">
            {t(`reception.receptionTypes.${scope.type ?? "UNCLASSIFIED"}`)}
          </h2>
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
