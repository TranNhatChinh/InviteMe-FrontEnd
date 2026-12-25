"use client";

import { useState } from "react";
import {
  ChevronDown,
  Clock3,
  LoaderCircle,
  Mail,
  MessageSquareText,
  RefreshCw,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { resolveReceptionLabel } from "@/shared/api/receptions";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import type { ThankYouBatch, ThankYouBatchSummary } from "../api/thank-you.api";

export function ThankYouHistoryTab({
  batches,
  batchesLoading,
  activeBatchId,
  onSelectBatch,
  batch,
  batchPending,
  batchError,
  batchRefreshing,
  onRefresh,
  retryPending,
  onRetryFailed,
  recipientNameById,
  onStartCompose,
  statusTone,
}: {
  batches: readonly ThankYouBatchSummary[];
  batchesLoading: boolean;
  activeBatchId: string;
  onSelectBatch: (id: string) => void;
  batch: ThankYouBatch | undefined;
  batchPending: boolean;
  batchError: string;
  batchRefreshing: boolean;
  onRefresh: () => void;
  retryPending: boolean;
  onRetryFailed: () => void;
  recipientNameById: ReadonlyMap<string, string>;
  onStartCompose: () => void;
  statusTone: (status: string) => string;
}) {
  const { t } = useTranslation("thankYou");
  const { language } = useLocale();
  const [showJobs, setShowJobs] = useState(true);
  const [visibleJobs, setVisibleJobs] = useState(50);

  if (!batchesLoading && batches.length === 0 && !activeBatchId) {
    return (
      <section className="rounded-2xl border bg-card px-6 py-12 text-center">
        <Clock3 className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-foreground">{t("compact.noHistoryTitle")}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t("compact.noHistoryDescription")}</p>
        <Button type="button" size="sm" className="mt-4 rounded-full px-4" onClick={onStartCompose}>
          {t("compact.composeTab")}
        </Button>
      </section>
    );
  }

  const acceptedCount = batch?.acceptedCount ?? 0;
  const unknownCount = batch?.unknownCount ?? 0;
  const simulatedCount = batch?.simulatedCount ?? 0;
  const effectiveBatchStatus = batch
    ? batch.status === "PENDING" && batch.pendingCount === 0 && acceptedCount > 0
      ? "ACCEPTED"
      : batch.status
    : "PENDING";
  const batchChannels = batch ? [...new Set(batch.jobs.map((job) => job.channel))] : [];

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3.5">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            {t("compact.historyHeading", { count: batches.length })}
          </h2>
          <p className="text-xs text-muted-foreground">{t("compact.historySubtitle")}</p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 rounded-full px-3 text-xs"
          disabled={batchRefreshing}
          onClick={onRefresh}
        >
          <RefreshCw className={`mr-1.5 size-3.5 ${batchRefreshing ? "animate-spin" : ""}`} />
          {t("deliveryCard.refresh")}
        </Button>
      </div>

      {/* Server batch list */}
      {batches.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {batches.map((item) => {
            const selected = item.id === activeBatchId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectBatch(item.id);
                  setVisibleJobs(50);
                }}
                className={cn(
                  "rounded-xl border p-3 text-left text-xs transition",
                  selected
                    ? "border-primary bg-primary/5 ring-1 ring-primary/25"
                    : "border-border bg-muted/20 hover:bg-muted/40",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusTone(item.status)}`}
                  >
                    {t(`statuses.${item.status}`, { defaultValue: item.status })}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {item.channels.join(" + ")}
                  </span>
                </div>
                <p className="mt-1.5 font-medium text-foreground">
                  {formatDate(item.createdAt, language, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {t("deliveryCard.sent")}: {item.sentCount}/{item.totalCount}
                  {item.failedCount > 0
                    ? ` · ${t("deliveryCard.failed")}: ${item.failedCount}`
                    : ""}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Active batch details */}
      {batchPending ? (
        <p role="status" className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          {t("loadingProgress")}
        </p>
      ) : batchError ? (
        <div role="alert" className="rounded-xl bg-destructive/5 p-3.5 text-xs text-destructive">
          {batchError}
        </div>
      ) : batch ? (
        <div className="space-y-4 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/25 p-3.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${statusTone(effectiveBatchStatus)}`}
              >
                {t(`statuses.${effectiveBatchStatus}`, { defaultValue: effectiveBatchStatus })}
              </span>
              <span className="font-medium text-foreground">
                {formatDate(batch.createdAt, language, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </span>
              {batchChannels.length > 0 && (
                <span className="text-muted-foreground">· {batchChannels.join(" + ")}</span>
              )}
              {batch.receptionTypeSnapshot && (
                <span className="text-muted-foreground">
                  ·{" "}
                  {t("batchReception", {
                    reception: resolveReceptionLabel(batch.receptionTypeSnapshot),
                  })}
                </span>
              )}
              {simulatedCount > 0 && (
                <span className="text-muted-foreground">
                  · {t("deliveryCard.simulated")}: {simulatedCount}
                </span>
              )}
            </div>

            {batch.failedCount > 0 && (
              <Button
                type="button"
                size="sm"
                className="h-8 rounded-full px-3 text-xs"
                disabled={retryPending}
                onClick={onRetryFailed}
              >
                <RefreshCw className={`mr-1.5 size-3.5 ${retryPending ? "animate-spin" : ""}`} />
                {t("retryFailed")}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: t("deliveryCard.total"), value: batch.totalCount, tone: "text-foreground" },
              {
                label: t("deliveryCard.sent"),
                value: batch.sentCount,
                tone: batch.sentCount > 0 ? "text-emerald-700" : "text-foreground",
              },
              batch.pendingCount === 0 && acceptedCount > 0
                ? {
                    label: t("deliveryCard.accepted"),
                    value: acceptedCount,
                    tone: "text-amber-800",
                  }
                : {
                    label: t("deliveryCard.inProgress"),
                    value: batch.pendingCount,
                    tone: batch.pendingCount > 0 ? "text-sky-700" : "text-foreground",
                  },
              unknownCount > 0 && batch.failedCount === 0
                ? {
                    label: t("deliveryCard.needsReview"),
                    value: unknownCount,
                    tone: "text-amber-800",
                  }
                : {
                    label: t("deliveryCard.failed"),
                    value: batch.failedCount,
                    tone: batch.failedCount > 0 ? "text-rose-700" : "text-foreground",
                  },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border bg-muted/20 px-3.5 py-2.5">
                <p className="text-[11px] text-muted-foreground">{card.label}</p>
                <p className={`mt-0.5 text-lg font-semibold tabular-nums ${card.tone}`}>
                  {card.value}
                </p>
              </div>
            ))}
          </div>

          {unknownCount > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
              {t("deliveryCard.needsReviewHint")}
            </p>
          )}
          {batch.pendingCount === 0 && acceptedCount > 0 && unknownCount === 0 && (
            <p className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-3 py-2 text-xs text-amber-950">
              {t("deliveryCard.acceptedHint")}
            </p>
          )}

          <div>
            <button
              type="button"
              aria-expanded={showJobs}
              onClick={() => setShowJobs((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-hover hover:underline"
            >
              <ChevronDown
                className={`size-4 transition-transform ${showJobs ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
              {showJobs
                ? t("deliveryCard.hideRecipients")
                : t("deliveryCard.showRecipients", { count: batch.jobs.length })}
            </button>

            {showJobs && (
              <div className="mt-2.5">
                <div className="max-h-80 divide-y divide-border/60 overflow-y-auto rounded-xl border bg-background">
                  {batch.jobs.slice(0, visibleJobs).map((job) => (
                    <div
                      key={job.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium text-foreground">
                          {recipientNameById.get(job.guestId) ?? job.recipient}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {job.channel === "EMAIL" ? (
                            <Mail className="size-3" aria-hidden="true" />
                          ) : (
                            <MessageSquareText className="size-3" aria-hidden="true" />
                          )}
                          {job.channel}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusTone(job.status)}`}
                      >
                        {t(`statuses.${job.status}`, { defaultValue: job.status })}
                      </span>
                    </div>
                  ))}
                </div>
                {batch.jobs.length > visibleJobs && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="mt-2 h-7 text-xs"
                    onClick={() => setVisibleJobs((count) => count + 50)}
                  >
                    {t("loadMore")}
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
