"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { skipToken, useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ApiClient } from "@/core/api/api-client";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { formatDate, formatNumber } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import type { Reception } from "@/shared/api/receptions";
import { PageHeader } from "@/shared/components/page-header";
import { usePermission } from "@/shared/components/permission-guard";
import { ReceptionIllustration } from "@/shared/components/reception-illustration";
import { EmptyState } from "@/shared/feedback/empty-state";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { canLeaveReception } from "@/shared/lib/reception-switch";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { getReceptionGifts } from "@/features/gifts";
import { getCheckInSummary, getSeatingPlan, getSeatingPublication } from "@/features/guests";
import { PlanEntitlementGate } from "@/features/plans";
import { getRsvpReminderSummary, listRsvpRequests } from "@/features/rsvp";
import {
  receptionPath,
  receptionToolAccess,
  receptionToolHref,
  useReceptionPermissionOptions,
  type ReceptionToolSection,
} from "@/features/weddings";

type Tool = Exclude<ReceptionToolSection, "rsvp">;
type ToolWithMetrics = Exclude<Tool, "guests">;
type ToolScope = {
  weddingId: string;
  tool: Tool;
  view?: "overview" | "floor" | "list";
};

const toolKeys = {
  guests: "guests",
  "rsvp/reminders": "reminders",
  waitlist: "requests",
  "check-in": "checkIn",
  "gift-desk": "gifts",
  seating: "seating",
} as const;

type ToolMetrics = {
  counts: { label: string; value: number }[];
  nextRound?: { at: string; timezone: string };
  seatingPublished?: boolean;
};

async function fetchToolMetrics(
  api: ApiClient,
  weddingId: string,
  tool: ToolWithMetrics,
  receptionId: string,
  signal: AbortSignal,
): Promise<ToolMetrics> {
  switch (tool) {
    case "rsvp/reminders": {
      const summary = await getRsvpReminderSummary(api, weddingId, signal, receptionId);
      const next = summary.autoRounds.find((round) => round.state === "UPCOMING" && round.at);
      return {
        counts: [
          { label: "eligible", value: summary.canRemindNow },
          { label: "failed", value: summary.counts.failed },
        ],
        nextRound: next?.at ? { at: next.at, timezone: summary.timezone } : undefined,
      };
    }
    case "waitlist": {
      const page = await listRsvpRequests(api, weddingId, "PENDING", 1, signal, receptionId);
      return { counts: [{ label: "pending", value: page.totalCount }] };
    }
    case "check-in": {
      const summary = await getCheckInSummary(api, weddingId, signal, receptionId);
      return {
        counts: [
          { label: "arrived", value: summary.checkedIn },
          { label: "expected", value: summary.expectedPlaces },
        ],
      };
    }
    case "seating": {
      const [plan, publication] = await Promise.all([
        getSeatingPlan(api, weddingId, signal, receptionId),
        getSeatingPublication(api, weddingId, signal, receptionId),
      ]);
      const assignedIds = new Set(plan.assignments.map(({ placeId }) => placeId));
      const assigned = plan.places.filter(({ id }) => assignedIds.has(id)).length;
      return {
        counts: [
          { label: "tables", value: plan.tables.length },
          { label: "seatsAssigned", value: assigned },
          { label: "seatsUnassigned", value: plan.places.length - assigned },
        ],
        seatingPublished: publication.published,
      };
    }
    case "gift-desk": {
      const gifts = await getReceptionGifts(api, weddingId, signal, receptionId);
      return {
        counts: [
          {
            label: "envelopes",
            value: gifts.filter((gift) => gift.method === "CASH" && gift.status !== "CANCELLED")
              .length,
          },
          {
            label: "items",
            value: gifts.filter((gift) => gift.method === "ITEM" && gift.status === "PAID").length,
          },
        ],
      };
    }
  }
}

function ReceptionToolCard({
  weddingId,
  tool,
  view,
  reception,
  canReadStats,
  scopedSeating,
}: ToolScope & { reception: Reception; canReadStats: boolean; scopedSeating: boolean }) {
  const { t } = useTranslation("guests", { keyPrefix: "receptionTools" });
  const { t: tCohost } = useTranslation("cohost");
  const { language } = useLocale();
  const { api, session, realtime } = useRuntime();
  const generation = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.getGeneration(),
    () => 0,
  );
  const stats = useQuery({
    queryKey: ["reception-tool-summary", weddingId, reception.id, tool, generation],
    queryFn:
      tool === "guests"
        ? skipToken
        : ({ signal }) => fetchToolMetrics(api, weddingId, tool, reception.id, signal),
    enabled: canReadStats,
    staleTime: 0,
    refetchInterval: tool === "seating" ? false : 30_000,
    retry: false,
  });
  const { refetch } = stats;
  useEffect(() => {
    if (tool !== "seating") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refetch({ cancelRefetch: false }), 350);
    };
    const offChange = realtime.onPlanningChange(({ type, entityId }) => {
      if (
        (type === "ReceptionDataChanged" && entityId === reception.id) ||
        type.startsWith("PlanningSeating") ||
        type.startsWith("PlanningGuest") ||
        type === "PlanningWalkInAdded" ||
        type === "GuestCheckInVoided"
      )
        refresh();
    });
    const offResync = realtime.onResync(refresh);
    return () => {
      clearTimeout(timer);
      offChange();
      offResync();
    };
  }, [realtime, reception.id, refetch, tool]);
  const title = tCohost(`receptionTypes.${reception.type}`);
  const action = t(`sections.${toolKeys[tool]}.open`);
  return (
    <article
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-2xl border bg-card p-5",
        tool === "seating" && "max-w-sm flex-[1_1_18rem] rounded-3xl shadow-sm",
      )}
    >
      {tool === "seating" && <ReceptionIllustration type={reception.type} />}
      <div>
        <h2 className="break-words font-display text-xl">{title}</h2>
        {reception.startsAt && (
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDate(reception.startsAt, language, {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: reception.timezone,
            })}
          </p>
        )}
        {(reception.venueName || reception.venueAddress) && (
          <p className="mt-1 break-words text-sm text-muted-foreground">
            {reception.venueName || reception.venueAddress}
          </p>
        )}
      </div>
      {tool === "guests" ? null : canReadStats ? (
        <>
          {stats.isPending && <LoadingState label={t("loadingStats")} />}
          {stats.isError && (
            <div className="space-y-2 text-sm">
              <p role="status">{t("statsError")}</p>
              <Button variant="outline" size="sm" onClick={() => void stats.refetch()}>
                {t("retry")}
              </Button>
            </div>
          )}
          {stats.isSuccess && (
            <>
              <dl
                className={`grid gap-3 border-t pt-4 ${tool === "seating" ? "grid-cols-3" : "grid-cols-2"}`}
              >
                {stats.data.counts.map(({ label, value }) => (
                  <div key={label}>
                    <dt className="text-sm text-muted-foreground">{t(`metrics.${label}`)}</dt>
                    <dd
                      className={
                        label === "pending" && value > 0
                          ? "mt-1 text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-300"
                          : "mt-1 text-2xl font-semibold tabular-nums"
                      }
                    >
                      {formatNumber(value, language)}
                    </dd>
                  </div>
                ))}
              </dl>
              {tool === "seating" && (
                <div className="space-y-1 text-sm">
                  <p>
                    {t(stats.data.seatingPublished ? "seatingPublished" : "seatingUnpublished")}
                  </p>
                  {scopedSeating && <p className="text-muted-foreground">{t("seatingScope")}</p>}
                </div>
              )}
              {tool === "rsvp/reminders" && (
                <p className="text-sm text-muted-foreground">
                  {stats.data.nextRound
                    ? t("nextRound", {
                        date: formatDate(stats.data.nextRound.at, language, {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: stats.data.nextRound.timezone,
                        }),
                      })
                    : t("noUpcomingRound")}
                </p>
              )}
            </>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t("walkInAccess")}</p>
      )}
      <Button asChild variant="outline" className="mt-auto w-full justify-between">
        <Link
          href={receptionToolHref(weddingId, tool, reception.id, view)}
          aria-label={t("openReception", { action, reception: title })}
        >
          {action} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </Button>
    </article>
  );
}

export function ReceptionToolOverview({
  weddingId,
  tool,
  view,
  legacy,
  preferredReceptionId,
}: ToolScope & { legacy: ReactNode; preferredReceptionId?: string }) {
  const { t } = useTranslation("guests", { keyPrefix: "receptionTools" });
  const router = useRouter();
  const { access, can, isOwner, isWeddingWide } = usePermission();
  const policy = receptionToolAccess[tool];
  const enabled = env.multiReception && (tool !== "guests" || access?.receptionIds != null);
  const receptions = useReceptionPermissionOptions(weddingId, policy.permissions, {
    enabled,
    wideOnly: policy.wideOnly,
  });
  const target =
    receptions.options.find((reception) => reception.id === preferredReceptionId) ??
    (receptions.options.length === 1 ? receptions.options[0] : undefined);
  const destination =
    target && !receptions.pending && !receptions.error
      ? receptionToolHref(weddingId, tool, target.id, view)
      : null;
  useEffect(() => {
    if (destination) router.replace(destination);
  }, [router, destination]);

  if (!enabled) return legacy;

  const toolLabel = toolKeys[tool];
  const hasGlobalPermission = policy.permissions.some(
    (permission) => can(permission) && (!policy.wideOnly || isWeddingWide(permission)),
  );
  const cards = (
    <div
      className={
        tool === "seating"
          ? "flex flex-wrap justify-center gap-5"
          : "grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      }
    >
      {receptions.options.map((reception) => (
        <ReceptionToolCard
          key={reception.id}
          weddingId={weddingId}
          tool={tool}
          view={view}
          reception={reception}
          scopedSeating={
            tool === "seating" && !receptions.allows(reception.id, "SEATING_VIEW", true)
          }
          canReadStats={
            tool !== "check-in" ||
            receptions.allows(reception.id, "CHECKIN_MANAGE") ||
            receptions.allows(reception.id, "RSVP_VIEW")
          }
        />
      ))}
    </div>
  );
  return (
    <section className={cn("space-y-6", tool === "seating" && "mx-auto max-w-6xl")}>
      <PageHeader
        title={t(`sections.${toolLabel}.title`)}
        description={t(`sections.${toolLabel}.description`)}
        action={
          tool === "gift-desk" && isOwner ? (
            <Button variant="outline" asChild>
              <Link href={`/weddings/${encodeURIComponent(weddingId)}/gifts`}>{t("giftBook")}</Link>
            </Button>
          ) : undefined
        }
      />
      {(receptions.pending || destination) && (
        <LoadingState label={t(destination ? "opening" : "loadingReceptions")} />
      )}
      {receptions.error && <ErrorState error={receptions.error} retry={receptions.retry} />}
      {!receptions.pending &&
        !receptions.error &&
        receptions.options.length === 0 &&
        (receptions.hasActiveReceptions || access?.receptionIds || !hasGlobalPermission ? (
          <EmptyState title={t("noAccess")} description={t("noAccessHelp")} />
        ) : (
          <div className="space-y-3">
            <EmptyState title={t("noReceptions")} description={t("noReceptionsHelp")} />
            {isOwner && (
              <Button variant="outline" asChild>
                <Link href={receptionPath(weddingId)}>{t("manageReceptions")}</Link>
              </Button>
            )}
          </div>
        ))}
      {!destination &&
        receptions.options.length > 0 &&
        (tool === "check-in" ? (
          <PlanEntitlementGate weddingId={weddingId} entitlement="checkin">
            {cards}
          </PlanEntitlementGate>
        ) : (
          cards
        ))}
    </section>
  );
}

export function ReceptionToolAccessNotice() {
  const { t } = useTranslation("guests", { keyPrefix: "receptionTools" });
  return <EmptyState title={t("noAccess")} description={t("noAccessHelp")} />;
}

export function ReceptionToolDetail({
  weddingId,
  receptionId,
  tool,
  view,
  children,
}: ToolScope & { receptionId: string; children: ReactNode }) {
  const { t } = useTranslation("guests", { keyPrefix: "receptionTools" });
  const { t: tCohost } = useTranslation("cohost");
  const { can, isOwner, isWeddingWide } = usePermission();
  const scope = useReceptionScope();
  const router = useRouter();
  const { language } = useLocale();
  const policy = receptionToolAccess[tool];
  const receptions = useReceptionPermissionOptions(weddingId, policy.permissions, {
    wideOnly: policy.wideOnly,
  });
  const hasAccess = policy.permissions.some(
    (permission) => can(permission) && (!policy.wideOnly || isWeddingWide(permission)),
  );
  const overviewHref = receptionToolHref(weddingId, tool, undefined, view);
  const title = t(`sections.${toolKeys[tool]}.title`);
  const receptionName = scope?.type ? tCohost(`receptionTypes.${scope.type}`) : null;
  const startsAt = scope?.startsAt
    ? formatDate(scope.startsAt, language, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: scope.timezone,
      })
    : null;
  const receptionDescription = [
    receptionName && t("currentReception", { reception: receptionName }),
    startsAt,
    scope?.venueName || scope?.venueAddress,
  ]
    .filter(Boolean)
    .join(" · ");
  const currentIsListed = receptions.options.some((row) => row.id === receptionId);
  function guardLink(event: MouseEvent) {
    if (!canLeaveReception(t("discardChanges"))) event.preventDefault();
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title={title}
        description={receptionDescription || undefined}
        action={
          <div className="flex flex-wrap items-end gap-2">
            {(receptions.options.length > 1 ||
              (!currentIsListed && receptions.options.length > 0)) && (
              <label className="grid w-full gap-1 text-sm sm:w-auto">
                {t("switchReception")}
                <select
                  className="min-h-10 rounded-lg border bg-background px-3"
                  value={currentIsListed ? receptionId : ""}
                  onChange={(event) => {
                    const id = event.target.value;
                    if (id === receptionId || !receptions.options.some((row) => row.id === id))
                      return;
                    if (!canLeaveReception(t("discardChanges"))) return;
                    router.push(receptionToolHref(weddingId, tool, id, view));
                  }}
                >
                  {!currentIsListed && (
                    <option value="" disabled>
                      {t("switchReception")}
                    </option>
                  )}
                  {receptions.options.map((row) => (
                    <option key={row.id} value={row.id}>
                      {tCohost(`receptionTypes.${row.type}`)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(receptions.options.length > 1 || !hasAccess) && (
              <Button asChild size="sm" variant="outline">
                <Link href={overviewHref} onClick={guardLink}>
                  {t("overview")}
                </Link>
              </Button>
            )}
            {tool === "gift-desk" && isOwner && (
              <Button asChild size="sm" variant="outline">
                <Link href={`/weddings/${encodeURIComponent(weddingId)}/gifts`} onClick={guardLink}>
                  {t("giftBook")}
                </Link>
              </Button>
            )}
          </div>
        }
      />
      {receptions.error && (
        <Button variant="outline" size="sm" onClick={receptions.retry}>
          {t("retryReceptions")}
        </Button>
      )}
      {hasAccess ? children : <ReceptionToolAccessNotice />}
    </section>
  );
}
