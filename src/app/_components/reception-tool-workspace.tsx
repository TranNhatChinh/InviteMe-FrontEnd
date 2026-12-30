"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { skipToken, useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarClock, Eye, EyeOff, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ApiClient } from "@/core/api/api-client";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { formatDate, formatNumber } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import type { Reception } from "@/shared/api/receptions";
import { PageHeader } from "@/shared/components/page-header";
import { usePermission } from "@/shared/components/permission-guard";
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

type Tool = Exclude<ReceptionToolSection, "rsvp" | "invitations">;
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
  seatingAssigned?: number;
  seatingTotal?: number;
  seatingHasBaseline?: boolean;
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
        seatingAssigned: assigned,
        seatingTotal: plan.places.length,
        seatingHasBaseline: Boolean(plan.baseline),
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
  const title = reception.name;
  const action = t(`sections.${toolKeys[tool]}.open`);
  const seatingTotal = stats.data?.seatingTotal ?? 0;
  const seatingAssigned = stats.data?.seatingAssigned ?? 0;
  const seatingPct = seatingTotal > 0 ? Math.round((seatingAssigned / seatingTotal) * 100) : 0;
  const seatingComplete = seatingTotal > 0 && seatingAssigned >= seatingTotal;
  const hasUnassigned =
    tool === "seating" &&
    Boolean(stats.data?.counts.some((c) => c.label === "seatsUnassigned" && c.value > 0));

  return (
    <article
      data-testid={`reception-tool-card-${reception.id}`}
      className={cn(
        "group flex min-w-0 flex-col gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-2xs transition hover:border-primary/40 hover:shadow-md",
      )}
    >
      {/* Header: Reception name + Seating visibility badge */}
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2.5">
          <h2 className="min-w-0 break-words font-display text-xl font-semibold leading-snug text-foreground">
            {title}
          </h2>
          {tool === "seating" && stats.isSuccess && (
            <span
              data-testid="seating-visibility-badge"
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                stats.data.seatingPublished
                  ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {stats.data.seatingPublished ? (
                <Eye className="size-3" aria-hidden="true" />
              ) : (
                <EyeOff className="size-3" aria-hidden="true" />
              )}
              <span>
                {t(stats.data.seatingPublished ? "seatingPublished" : "seatingUnpublished")}
              </span>
            </span>
          )}
        </div>

        {(reception.startsAt || reception.venueName || reception.venueAddress) && (
          <div className="space-y-1 text-xs text-muted-foreground">
            {reception.startsAt && (
              <p className="flex items-center gap-1.5">
                <CalendarClock className="size-3.5 shrink-0 text-primary/70" aria-hidden="true" />
                <span>
                  {formatDate(reception.startsAt, language, {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: reception.timezone,
                  })}
                </span>
              </p>
            )}
            {(reception.venueName || reception.venueAddress) && (
              <p className="flex items-center gap-1.5">
                <MapPin className="size-3.5 shrink-0 text-primary/70" aria-hidden="true" />
                <span className="truncate">{reception.venueName || reception.venueAddress}</span>
              </p>
            )}
          </div>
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
            <div className="space-y-3.5 border-t border-border/60 pt-3.5">
              {tool === "seating" && seatingTotal > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-muted-foreground">
                      {t("seatingProgress")}
                    </span>
                    <span className="font-semibold text-foreground tabular-nums">
                      {seatingPct}% ·{" "}
                      <span className="font-normal text-muted-foreground">
                        {t("seatingProgressRatio", {
                          assigned: formatNumber(seatingAssigned, language),
                          total: formatNumber(seatingTotal, language),
                        })}
                      </span>
                    </span>
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                    aria-hidden="true"
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-300",
                        seatingComplete ? "bg-emerald-500" : "bg-primary",
                      )}
                      style={{ width: `${Math.min(100, seatingPct)}%` }}
                    />
                  </div>
                </div>
              )}

              <dl className={`grid gap-2 ${tool === "seating" ? "grid-cols-3" : "grid-cols-2"}`}>
                {stats.data.counts.map(({ label, value }) => {
                  const highlightAmber =
                    (label === "pending" && value > 0) ||
                    (label === "seatsUnassigned" && value > 0);
                  return (
                    <div
                      key={label}
                      className={cn(
                        "rounded-xl px-3 py-2.5",
                        highlightAmber
                          ? "bg-amber-50/80 ring-1 ring-amber-200/70 dark:bg-amber-950/20"
                          : "bg-muted/30",
                      )}
                    >
                      <dt className="truncate text-[11px] font-medium text-muted-foreground">
                        {t(`metrics.${label}`)}
                      </dt>
                      <dd
                        className={cn(
                          "mt-1 text-xl font-semibold leading-none tabular-nums",
                          highlightAmber ? "text-amber-700 dark:text-amber-300" : "text-foreground",
                        )}
                      >
                        {formatNumber(value, language)}
                      </dd>
                    </div>
                  );
                })}
              </dl>

              {tool === "seating" && (stats.data.seatingHasBaseline || scopedSeating) && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {stats.data.seatingHasBaseline && (
                    <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      {t("seatingBaselineReady")}
                    </span>
                  )}
                  {scopedSeating && <span>{t("seatingScope")}</span>}
                </div>
              )}

              {tool === "rsvp/reminders" && (
                <p className="text-xs text-muted-foreground">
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
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t("walkInAccess")}</p>
      )}

      <Button
        asChild
        variant={hasUnassigned ? "default" : "outline"}
        className={cn(
          "mt-auto h-10 w-full justify-between rounded-xl px-4 text-xs font-semibold sm:text-sm",
          !hasUnassigned &&
            "group-hover:border-primary/50 group-hover:bg-primary/5 group-hover:text-primary",
        )}
      >
        <Link
          href={receptionToolHref(weddingId, tool, reception.id, view)}
          aria-label={t("openReception", { action, reception: title })}
        >
          <span>{action}</span>
          <ArrowRight
            size={15}
            className="transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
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
  const enabled = env.multiReception;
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
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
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
  const { can, isWeddingWide } = usePermission();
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
  const receptionName = scope?.name ?? null;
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

  // On phones the banner above already names the reception and switches it; the desk needs the space.
  const compactOnPhone =
    (tool === "check-in" || tool === "gift-desk") && hasAccess && Boolean(scope?.name);

  return (
    <section className="space-y-6">
      {compactOnPhone && <h1 className="sr-only md:hidden">{title}</h1>}
      <div className={compactOnPhone ? "max-md:hidden" : undefined}>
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
                        {row.name}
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
            </div>
          }
        />
      </div>
      {receptions.error && (
        <Button variant="outline" size="sm" onClick={receptions.retry}>
          {t("retryReceptions")}
        </Button>
      )}
      {hasAccess ? children : <ReceptionToolAccessNotice />}
    </section>
  );
}
