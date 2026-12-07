"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowRight, CalendarDays } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { useLocale } from "@/i18n/language-context";
import { formatDate, formatNumber } from "@/i18n/format";
import { usePermission, PermissionGuard } from "@/shared/components/permission-guard";
import { PageHeader } from "@/shared/components/page-header";
import { EmptyState } from "@/shared/feedback/empty-state";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import type { Reception } from "@/shared/api/receptions";
import { canLeaveReception } from "@/shared/lib/reception-switch";
import { Button } from "@/shared/ui/button";
import {
  getRsvpDashboard,
  hostRsvpKeys,
  HostRsvpDashboard,
  RsvpPermissionFallback,
} from "@/features/rsvp";
import { receptionPath, useReceptionPermissionOptions } from "@/features/weddings";

const overviewPath = (weddingId: string) => `/weddings/${encodeURIComponent(weddingId)}/rsvp`;
const responsePath = (weddingId: string, receptionId: string) =>
  `${receptionPath(weddingId, receptionId)}/rsvp`;

const phaseTone = {
  NOT_OPEN: "bg-muted text-muted-foreground",
  OPEN: "bg-emerald-50 text-emerald-800",
  LOCKED: "bg-amber-50 text-amber-900",
  EXPIRED: "bg-muted text-muted-foreground",
  CLOSED: "bg-muted text-muted-foreground",
} satisfies Record<NonNullable<Reception["rsvpPhase"]>, string>;

function RsvpReceptionCard({ weddingId, reception }: { weddingId: string; reception: Reception }) {
  const { api, session } = useRuntime();
  const { language } = useLocale();
  const { t } = useTranslation("guests", { keyPrefix: "hostRsvp.workspace" });
  const { t: tCohost } = useTranslation("cohost");
  const generation = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.getGeneration(),
    () => 0,
  );
  const summary = useQuery({
    queryKey: [...hostRsvpKeys.all(weddingId), "reception-summary", reception.id, generation],
    queryFn: ({ signal }) =>
      getRsvpDashboard(api, weddingId, undefined, undefined, signal, reception.id),
    staleTime: 0,
    retry: false,
  });
  const phase = reception.rsvpPhase ?? "NOT_OPEN";
  const title = tCohost(`receptionTypes.${reception.type}`);
  const stats = summary.isSuccess ? summary.data.invitations : null;
  const startsAt = reception.startsAt
    ? formatDate(reception.startsAt, language, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: reception.timezone,
      })
    : null;
  return (
    <article className="flex min-w-0 flex-col gap-5 rounded-2xl border bg-card p-5 sm:p-6">
      <div className="space-y-2">
        <span
          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${phaseTone[phase]}`}
        >
          {t(`phase.${phase}`)}
        </span>
        <h2 className="break-words font-display text-xl">{title}</h2>
        {startsAt && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarDays size={16} aria-hidden="true" /> {startsAt}
          </p>
        )}
      </div>
      {summary.isPending && <LoadingState label={t("loadingSummary")} />}
      {summary.isError && (
        <div className="space-y-2 text-sm">
          <p role="status">{t("summaryUnavailable")}</p>
          <Button variant="outline" size="sm" onClick={() => void summary.refetch()}>
            {t("retry")}
          </Button>
        </div>
      )}
      {stats && (
        <dl className="grid grid-cols-2 gap-3 border-t pt-4">
          <div>
            <dt className="text-sm text-muted-foreground">{t("responded")}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {formatNumber(stats.invited - stats.notResponded, language)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("unanswered")}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {formatNumber(stats.notResponded, language)}
            </dd>
          </div>
        </dl>
      )}
      <Button asChild variant="outline" className="mt-auto w-full justify-between">
        <Link
          href={responsePath(weddingId, reception.id)}
          aria-label={t("viewReception", { reception: title })}
        >
          {t("viewResponses")} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </Button>
    </article>
  );
}

export function RsvpReceptionOverview({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("guests");
  const router = useRouter();
  const { access, can, isOwner } = usePermission();
  const receptions = useReceptionPermissionOptions(weddingId, "RSVP_VIEW", {
    enabled: env.multiReception,
  });
  const [firstReception] = receptions.options;
  const singleHref =
    firstReception && receptions.options.length === 1 && !receptions.pending && !receptions.error
      ? responsePath(weddingId, firstReception.id)
      : null;
  useEffect(() => {
    if (singleHref) router.replace(singleHref);
  }, [router, singleHref]);

  if (!env.multiReception) {
    return (
      <PermissionGuard
        permission="RSVP_VIEW"
        fallback={<RsvpPermissionFallback section="responses" />}
      >
        <HostRsvpDashboard weddingId={weddingId} />
      </PermissionGuard>
    );
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title={t("hostRsvp.title")}
        description={t("hostRsvp.workspace.overviewDescription")}
      />
      {(receptions.pending || singleHref) && (
        <LoadingState
          label={t(
            singleHref
              ? "hostRsvp.workspace.openingReception"
              : "hostRsvp.workspace.loadingReceptions",
          )}
        />
      )}
      {receptions.error && <ErrorState error={receptions.error} retry={receptions.retry} />}
      {!receptions.pending &&
        !receptions.error &&
        receptions.options.length === 0 &&
        (receptions.hasActiveReceptions || access?.receptionIds || !can("RSVP_VIEW") ? (
          <RsvpPermissionFallback section="responses" />
        ) : (
          <div className="space-y-3">
            <EmptyState
              title={t("hostRsvp.workspace.noReceptions")}
              description={t("hostRsvp.workspace.createReceptionHelp")}
            />
            {isOwner && (
              <Button asChild variant="outline">
                <Link href={receptionPath(weddingId)}>
                  {t("hostRsvp.workspace.manageReceptions")}
                </Link>
              </Button>
            )}
          </div>
        ))}
      {!singleHref && receptions.options.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {receptions.options.map((reception) => (
            <RsvpReceptionCard key={reception.id} weddingId={weddingId} reception={reception} />
          ))}
        </div>
      )}
    </section>
  );
}

export function RsvpReceptionDetail({
  weddingId,
  receptionId,
}: {
  weddingId: string;
  receptionId: string;
}) {
  const { t } = useTranslation("guests", { keyPrefix: "hostRsvp.workspace" });
  const { t: tTools } = useTranslation("guests", { keyPrefix: "receptionTools" });
  const { t: tCohost } = useTranslation("cohost");
  const router = useRouter();
  const { can, isWeddingWide } = usePermission();
  const receptions = useReceptionPermissionOptions(weddingId, "RSVP_VIEW");
  const current = receptions.options.find((row) => row.id === receptionId);
  const canOpenQueue = isWeddingWide("RSVP_VIEW");
  const base = receptionPath(weddingId, receptionId);
  const requestsHref = `${base}/waitlist`;
  function guardLink(event: MouseEvent) {
    if (!canLeaveReception(tTools("discardChanges"))) event.preventDefault();
  }
  const navigation = (
    <nav
      aria-label={t("navigation")}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between"
    >
      <div className="min-w-0">
        {current && (
          <p className="text-sm font-semibold">
            {t("currentReception", { reception: tCohost(`receptionTypes.${current.type}`) })}
          </p>
        )}
        {receptions.options.length > 1 && (
          <label className="mt-2 grid gap-1 text-sm">
            {t("switchReception")}
            <select
              className="min-h-10 w-full rounded-lg border bg-background px-3 sm:w-auto"
              value={current?.id ?? ""}
              onChange={(event) => {
                const nextId = event.target.value;
                if (nextId === receptionId || !receptions.options.some((row) => row.id === nextId))
                  return;
                if (!canLeaveReception(tTools("discardChanges"))) return;
                router.push(responsePath(weddingId, nextId));
              }}
            >
              {!current && (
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
        {receptions.pending && (
          <p role="status" className="text-sm text-muted-foreground">
            {t("loadingReceptions")}
          </p>
        )}
        {receptions.error && (
          <button className="text-sm underline" type="button" onClick={receptions.retry}>
            {t("retryReceptions")}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(receptions.options.length > 1 || !can("RSVP_VIEW")) && (
          <Button asChild size="sm" variant="outline">
            <Link href={overviewPath(weddingId)} onClick={guardLink}>
              {t("overview")}
            </Link>
          </Button>
        )}
        {canOpenQueue && (
          <>
            <Button asChild size="sm" variant="outline">
              <Link href={`${base}/rsvp/reminders`} onClick={guardLink}>
                {t("reminders")}
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={requestsHref} onClick={guardLink}>
                {t("requests")}
              </Link>
            </Button>
          </>
        )}
      </div>
    </nav>
  );
  return (
    <PermissionGuard
      permission="RSVP_VIEW"
      fallback={
        <div className="space-y-4">
          {navigation}
          <RsvpPermissionFallback section="responses" />
        </div>
      }
    >
      <HostRsvpDashboard
        key={receptionId}
        weddingId={weddingId}
        navigation={navigation}
        requestsHref={requestsHref}
      />
    </PermissionGuard>
  );
}
