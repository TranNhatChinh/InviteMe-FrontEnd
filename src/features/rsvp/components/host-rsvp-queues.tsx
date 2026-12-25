"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  LoaderCircle,
  MessageSquareQuote,
  RefreshCw,
  UserPlus,
  Users,
  Utensils,
  X,
} from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import { useLocale } from "@/i18n/language-context";
import { formatDate, formatNumber } from "@/i18n/format";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/ui/button";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { EmptyState } from "@/shared/feedback/empty-state";
import { hostRsvpKeys, listRsvpRequests, resolveRsvpRequest } from "../api/host-rsvp.api";

type QueueStatus = "PENDING" | "APPROVED" | "REJECTED";

const QUEUE_TABS: readonly QueueStatus[] = ["PENDING", "APPROVED", "REJECTED"];

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0]?.slice(0, 2).toUpperCase() ?? "?";
  const first = words[0]?.[0] ?? "";
  const last = words[words.length - 1]?.[0] ?? "";
  return `${first}${last}`.toUpperCase();
}

function statusPillClass(status: string): string {
  if (status === "APPROVED") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (status === "REJECTED") return "border-rose-200 bg-rose-50 text-rose-800";
  if (status === "PENDING") return "border-amber-200 bg-amber-50 text-amber-900";
  return "border-border bg-muted text-muted-foreground";
}

function reasonPillClass(reason: string): string {
  if (reason === "EXTRA_PEOPLE") return "border-primary/25 bg-primary/10 text-primary-hover";
  if (reason === "DEADLINE_PASSED") return "border-amber-200/80 bg-amber-50/70 text-amber-900";
  return "border-border bg-muted/60 text-muted-foreground";
}

function decisionSummaryClass(decision: string): string {
  if (decision === "ATTENDING") return "border-emerald-200/80 bg-emerald-50/70 text-emerald-800";
  if (decision === "MAYBE") return "border-amber-200/80 bg-amber-50/70 text-amber-900";
  return "border-border bg-muted/60 text-muted-foreground";
}

function attendeeDecisionClass(decision: string): string {
  if (decision === "ATTENDING") return "text-emerald-700";
  if (decision === "MAYBE") return "text-amber-700";
  return "text-muted-foreground";
}

export function HostRsvpQueues({
  weddingId,
  showHeader = true,
}: {
  weddingId: string;
  showHeader?: boolean;
}) {
  const { t } = useTranslation("guests");
  const { language } = useLocale();
  const { api } = useRuntime();
  const cache = useQueryClient();
  const { can, isWeddingWide } = usePermission();
  const canView = can("RSVP_VIEW") && isWeddingWide("RSVP_VIEW");
  const editable = can("GUEST_EDIT") && isWeddingWide("GUEST_EDIT");
  const [statusTab, setStatusTab] = useState<QueueStatus>("PENDING");
  const [requestPage, setRequestPage] = useState(1);
  const [busyAction, setBusyAction] = useState<{
    id: string;
    decision: "approve" | "reject";
  } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const pendingCountQuery = useQuery({
    queryKey: hostRsvpKeys.requests(weddingId, "PENDING", 1),
    queryFn: ({ signal }) => listRsvpRequests(api, weddingId, "PENDING", 1, signal),
    enabled: canView,
  });
  const approvedCountQuery = useQuery({
    queryKey: hostRsvpKeys.requests(weddingId, "APPROVED", 1),
    queryFn: ({ signal }) => listRsvpRequests(api, weddingId, "APPROVED", 1, signal),
    enabled: canView,
  });
  const rejectedCountQuery = useQuery({
    queryKey: hostRsvpKeys.requests(weddingId, "REJECTED", 1),
    queryFn: ({ signal }) => listRsvpRequests(api, weddingId, "REJECTED", 1, signal),
    enabled: canView,
  });

  const activeRequestsQuery = useQuery({
    queryKey: hostRsvpKeys.requests(weddingId, statusTab, requestPage),
    queryFn: ({ signal }) => listRsvpRequests(api, weddingId, statusTab, requestPage, signal),
    enabled: canView,
  });

  const tabCounts: Record<QueueStatus, number | undefined> = {
    PENDING: pendingCountQuery.data?.totalCount,
    APPROVED: approvedCountQuery.data?.totalCount,
    REJECTED: rejectedCountQuery.data?.totalCount,
  };

  async function decide(id: string, recipientName: string, decision: "approve" | "reject") {
    if (!canView || !editable || busyAction) return;
    setBusyAction({ id, decision });
    setError("");
    setNotice("");
    try {
      await resolveRsvpRequest(api, weddingId, id, decision);
      await Promise.all([
        cache.invalidateQueries({ queryKey: hostRsvpKeys.all(weddingId) }),
        cache.invalidateQueries({ queryKey: ["guest-planning", weddingId] }),
        cache.invalidateQueries({ queryKey: ["guest-planning-detail", weddingId] }),
        cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] }),
        cache.invalidateQueries({ queryKey: ["planning-seating", weddingId] }),
      ]);
      setNotice(
        t(decision === "approve" ? "queues.approvedNotice" : "queues.rejectedNotice", {
          name: recipientName,
        }),
      );
    } catch (cause) {
      setError(
        sharedGuestQuotaError(cause, language) ??
          (cause instanceof ApiError ? cause.message : t("queues.errors.generic")),
      );
    } finally {
      setBusyAction(null);
    }
  }

  function refreshAll() {
    void activeRequestsQuery.refetch();
    void pendingCountQuery.refetch();
    void approvedCountQuery.refetch();
    void rejectedCountQuery.refetch();
  }

  if (!canView)
    return (
      <EmptyState
        title={t("queues.weddingWideTitle")}
        description={t("queues.weddingWideDescription")}
      />
    );

  const items = activeRequestsQuery.data?.items ?? [];

  return (
    <div className="space-y-5" data-reception-saving={Boolean(busyAction)}>
      {showHeader && <PageHeader title={t("queues.title")} description={t("queues.description")} />}

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            aria-label={t("queues.dismiss")}
            onClick={() => setError("")}
            className="rounded p-0.5 text-destructive/70 transition hover:text-destructive"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            aria-label={t("queues.dismiss")}
            onClick={() => setNotice("")}
            className="rounded p-0.5 text-emerald-700/70 transition hover:text-emerald-900"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Toolbar: Status tabs + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={t("queues.tabsLabel")}
          className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border bg-muted/40 p-1"
        >
          {QUEUE_TABS.map((tab) => {
            const active = statusTab === tab;
            const count = tabCounts[tab];
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatusTab(tab);
                  setRequestPage(1);
                }}
                className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{t(`queues.tabs.${tab}`)}</span>
                {count !== undefined && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                      tab === "PENDING" && count > 0
                        ? "bg-amber-100 text-amber-900"
                        : active
                          ? "bg-muted text-foreground"
                          : "bg-background/70 text-muted-foreground"
                    }`}
                  >
                    {formatNumber(count, language)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={activeRequestsQuery.isFetching}
          onClick={refreshAll}
        >
          <RefreshCw className={activeRequestsQuery.isFetching ? "animate-spin" : ""} />
          {t("queues.refresh")}
        </Button>
      </div>

      {/* Request list */}
      <section className="space-y-4" aria-label={t("queues.changeRequests")}>
        {activeRequestsQuery.isPending && <LoadingState label={t("queues.loadingRequests")} />}
        {activeRequestsQuery.isError && (
          <ErrorState
            error={activeRequestsQuery.error}
            retry={() => void activeRequestsQuery.refetch()}
          />
        )}

        {!activeRequestsQuery.isPending && !activeRequestsQuery.isError && items.length === 0 && (
          <div className="rounded-2xl border bg-card px-6 py-12 text-center shadow-xs">
            <CheckCircle2 className="mx-auto size-8 text-emerald-600/80" aria-hidden="true" />
            <p className="mt-3 text-base font-semibold text-foreground">
              {statusTab === "PENDING"
                ? t("queues.noRequests")
                : statusTab === "APPROVED"
                  ? t("queues.noApproved")
                  : t("queues.noRejected")}
            </p>
            {statusTab === "PENDING" && (
              <p className="mt-1 text-sm text-muted-foreground">{t("queues.noPendingHint")}</p>
            )}
          </div>
        )}

        {items.map((item) => {
          const isApproving = busyAction?.id === item.id && busyAction.decision === "approve";
          const isRejecting = busyAction?.id === item.id && busyAction.decision === "reject";
          const extraIds = new Set(
            (item.extraAttendees ?? [])
              .map((person) => person.guestId ?? person.participantId ?? person.fullName ?? "")
              .filter(Boolean),
          );
          const extraCount = item.extraAttendees?.length ?? 0;
          const attendees = item.change.attendees ?? [];

          return (
            <article
              key={item.id}
              className="overflow-hidden rounded-2xl border bg-card shadow-xs transition-colors hover:border-primary/30"
            >
              {/* Card Header: Guest identity + status + desktop actions */}
              <div className="flex flex-col gap-3 border-b bg-muted/20 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/12 text-sm font-semibold text-primary-hover"
                    aria-hidden="true"
                  >
                    {initialsOf(item.recipientName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-base font-semibold text-foreground">
                        {item.recipientName}
                      </h3>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${reasonPillClass(item.reason)}`}
                      >
                        {t(`queues.reasons.${item.reason}`, { defaultValue: item.reason })}
                      </span>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {formatDate(item.requestedAt, language, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                      {item.resolvedAt && (
                        <span>
                          ·{" "}
                          {t("queues.resolvedAt", {
                            time: formatDate(item.resolvedAt, language, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }),
                          })}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${statusPillClass(item.status)}`}
                  >
                    {t(`queues.statuses.${item.status}`, { defaultValue: item.status })}
                  </span>
                  {statusTab === "PENDING" && editable && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={Boolean(busyAction)}
                        onClick={() => void decide(item.id, item.recipientName, "approve")}
                      >
                        {isApproving ? (
                          <LoaderCircle className="animate-spin" />
                        ) : (
                          <Check className="size-4" />
                        )}
                        {isApproving ? t("queues.processing") : t("queues.approve")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={Boolean(busyAction)}
                        onClick={() => void decide(item.id, item.recipientName, "reject")}
                      >
                        {isRejecting ? (
                          <LoaderCircle className="animate-spin" />
                        ) : (
                          <X className="size-4" />
                        )}
                        {isRejecting ? t("queues.processing") : t("queues.reject")}
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {/* Card Body: Request summary, attendees, notes */}
              <div className="space-y-4 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold ${decisionSummaryClass(item.change.decision)}`}
                  >
                    <Users className="size-3.5" aria-hidden="true" />
                    {t(
                      item.change.decision === "ATTENDING"
                        ? "queues.wantsAttend"
                        : item.change.decision === "MAYBE"
                          ? "queues.wantsMaybe"
                          : "queues.wantsDecline",
                    )}
                    {item.change.partySize
                      ? ` · ${t("queues.people", { count: item.change.partySize })}`
                      : ""}
                  </span>
                  {item.reason === "EXTRA_PEOPLE" && extraCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-primary/25 bg-primary/8 px-2.5 py-1 text-xs font-medium text-primary-hover">
                      <UserPlus className="size-3.5" aria-hidden="true" />
                      {t("queues.extraPeopleBadge", {
                        count: formatNumber(extraCount, language),
                      })}
                    </span>
                  )}
                </div>

                {attendees.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">
                      {t("queues.attendeesHeading", {
                        count: formatNumber(attendees.length, language),
                      })}
                    </p>
                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {attendees.map((person, index) => {
                        const key = person.guestId ?? person.participantId ?? person.fullName ?? "";
                        const isExtra = Boolean(key && extraIds.has(key));
                        return (
                          <li
                            key={person.participantId ?? person.guestId ?? index}
                            className="flex items-center justify-between gap-2 rounded-xl border bg-muted/20 px-3 py-2 text-sm"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-medium text-foreground">
                                {person.fullName || t("queues.unnamedGuest", { index: index + 1 })}
                              </span>
                              {isExtra && (
                                <span className="shrink-0 rounded bg-primary/12 px-1.5 py-0.5 text-[10px] font-semibold text-primary-hover">
                                  {t("queues.extraAttendeeTag")}
                                </span>
                              )}
                            </div>
                            <span
                              className={`shrink-0 text-xs font-medium ${attendeeDecisionClass(person.decision)}`}
                            >
                              {t(`rsvp.ux.choice.${person.decision}`)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {(item.change.note || item.change.dietaryNote) && (
                  <div className="space-y-2">
                    {item.change.note && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-rose-100 bg-rose-50/40 px-3.5 py-2.5 text-sm text-foreground">
                        <MessageSquareQuote
                          className="mt-0.5 size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <p className="leading-relaxed">
                          <span className="font-medium text-muted-foreground">
                            {t("queues.note")}:
                          </span>{" "}
                          {item.change.note}
                        </p>
                      </div>
                    )}
                    {item.change.dietaryNote && (
                      <div className="flex items-start gap-2.5 rounded-xl border bg-muted/25 px-3.5 py-2 text-xs text-muted-foreground">
                        <Utensils className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        <p>
                          <span className="font-medium text-foreground">
                            {t("queues.dietaryNote")}:
                          </span>{" "}
                          {item.change.dietaryNote}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </article>
          );
        })}

        {activeRequestsQuery.data && (
          <Pager
            page={requestPage}
            total={activeRequestsQuery.data.totalCount}
            pageSize={activeRequestsQuery.data.pageSize}
            onChange={setRequestPage}
          />
        )}
      </section>
    </div>
  );
}

function Pager({
  page,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const { t } = useTranslation("guests");
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (last <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 pt-1 text-sm">
      <span className="text-muted-foreground">{t("queues.page", { page, last })}</span>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          {t("queues.previous")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= last}
          onClick={() => onChange(page + 1)}
        >
          {t("queues.next")}
        </Button>
      </div>
    </div>
  );
}
