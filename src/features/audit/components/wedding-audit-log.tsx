"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Calendar, Filter, RotateCcw, User, X } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { PageHeader } from "@/shared/components/page-header";
import { EmptyState } from "@/shared/feedback/empty-state";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { listWeddingAuditLogs, type AuditLogFilters } from "../api/audit.api";
import {
  AUDIT_FILTER_GROUPS,
  getAuditActionsForEntity,
  getAuditGroupForEntity,
  getGroupedAuditActions,
  resolveQuickDatePreset,
  type QuickDatePreset,
} from "../utils/audit-filter-catalog";
import { useLocale } from "@/i18n/language-context";
import { formatDate, formatNumber } from "@/i18n/format";

function metadataText(metadata: unknown, key: string): string | undefined {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return undefined;

  const record = metadata as Record<string, unknown>;
  const value = Object.entries(record).find(
    ([name]) => name.toLowerCase() === key.toLowerCase(),
  )?.[1];
  return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
}

function dateBound(value: string, endOfDay: boolean) {
  if (!value) return undefined;
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00"}`);
  return date.toISOString();
}

const selectClassName =
  "h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm text-foreground shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const QUICK_DATE_PRESETS: readonly QuickDatePreset[] = [
  "ALL",
  "TODAY",
  "LAST_7_DAYS",
  "LAST_30_DAYS",
];

export function WeddingAuditLog({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("audit");
  const { language } = useLocale();
  const { api } = useRuntime();
  const { isOwner } = usePermission();
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState({ action: "", entityType: "", from: "", to: "" });
  const [filters, setFilters] = useState<AuditLogFilters>({});
  const [activePreset, setActivePreset] = useState<QuickDatePreset>("ALL");
  const [filterError, setFilterError] = useState("");
  const query = useQuery({
    queryKey: ["wedding-audit-logs", weddingId, page, filters],
    queryFn: ({ signal }) => listWeddingAuditLogs(api, weddingId, page, filters, signal),
    enabled: isOwner,
  });

  const groupedActions = useMemo(() => getGroupedAuditActions(), []);
  const scopedActions = useMemo(
    () => getAuditActionsForEntity(draft.entityType),
    [draft.entityType],
  );

  if (!isOwner)
    return <EmptyState title={t("ownerOnlyTitle")} description={t("ownerOnlyDescription")} />;

  function commitFilters(nextDraft: typeof draft) {
    if (nextDraft.from && nextDraft.to && nextDraft.to < nextDraft.from) {
      setFilterError(t("endDateBeforeStart"));
      return;
    }
    setFilterError("");
    setPage(1);
    setFilters({
      action: nextDraft.action || undefined,
      entityType: nextDraft.entityType || undefined,
      from: dateBound(nextDraft.from, false),
      to: dateBound(nextDraft.to, true),
    });
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    commitFilters(draft);
  }

  function handleEntityChange(entityType: string) {
    const allowed = getAuditActionsForEntity(entityType);
    const keepAction = !allowed || allowed.includes(draft.action);
    const nextDraft = {
      ...draft,
      entityType,
      action: keepAction ? draft.action : "",
    };
    setDraft(nextDraft);
    commitFilters(nextDraft);
  }

  function handleActionChange(action: string) {
    const nextDraft = { ...draft, action };
    setDraft(nextDraft);
    commitFilters(nextDraft);
  }

  function handleQuickDate(preset: QuickDatePreset) {
    const { from, to } = resolveQuickDatePreset(preset);
    const nextDraft = { ...draft, from, to };
    setActivePreset(preset);
    setDraft(nextDraft);
    commitFilters(nextDraft);
  }

  function reset() {
    setDraft({ action: "", entityType: "", from: "", to: "" });
    setFilters({});
    setActivePreset("ALL");
    setFilterError("");
    setPage(1);
  }

  const hasActiveFilters = Boolean(
    filters.entityType || filters.action || filters.from || filters.to,
  );

  function entityLabel(entityType: string) {
    const groupKey = getAuditGroupForEntity(entityType);
    const fallback = groupKey ? t(`groups.${groupKey}`) : entityType;
    return t(`entities.${entityType}`, { defaultValue: fallback });
  }

  return (
    <section className="space-y-5">
      <PageHeader title={t("title")} description={t("description")} />

      <form onSubmit={apply} className="space-y-4 rounded-2xl border bg-card p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Calendar className="mr-1 size-4 text-muted-foreground" aria-hidden="true" />
            {QUICK_DATE_PRESETS.map((preset) => {
              const selected = activePreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleQuickDate(preset)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? "border-primary bg-primary/10 text-primary-hover"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  {t(`quickDates.${preset}`)}
                </button>
              );
            })}
          </div>
          {hasActiveFilters && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 text-xs text-muted-foreground"
              onClick={reset}
            >
              <RotateCcw className="size-3.5" />
              {t("clearFilters")}
            </Button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            <span>{t("entityType")}</span>
            <select
              className={selectClassName}
              value={draft.entityType}
              onChange={(event) => handleEntityChange(event.target.value)}
            >
              <option value="">{t("allEntities")}</option>
              {AUDIT_FILTER_GROUPS.map((group) => (
                <optgroup key={group.key} label={t(`groups.${group.key}`)}>
                  {group.entities.map((entity) => (
                    <option key={entity.value} value={entity.value}>
                      {t(`entities.${entity.value}`, { defaultValue: entity.value })}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            <span>{t("action")}</span>
            <select
              className={selectClassName}
              value={draft.action}
              onChange={(event) => handleActionChange(event.target.value)}
            >
              <option value="">{t("allActions")}</option>
              {scopedActions
                ? scopedActions.map((action) => (
                    <option key={action} value={action}>
                      {t(`actions.${action}`, { defaultValue: action })}
                    </option>
                  ))
                : groupedActions.map((group) => (
                    <optgroup key={group.key} label={t(`groups.${group.key}`)}>
                      {group.actions.map((action) => (
                        <option key={action} value={action}>
                          {t(`actions.${action}`, { defaultValue: action })}
                        </option>
                      ))}
                    </optgroup>
                  ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            <span>{t("fromDate")}</span>
            <Input
              type="date"
              className="h-10"
              value={draft.from}
              onChange={(event) => {
                setActivePreset("ALL");
                setDraft({ ...draft, from: event.target.value });
              }}
            />
          </label>

          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            <span>{t("toDate")}</span>
            <Input
              type="date"
              className="h-10"
              value={draft.to}
              onChange={(event) => {
                setActivePreset("ALL");
                setDraft({ ...draft, to: event.target.value });
              }}
            />
          </label>

          <div className="flex items-end gap-2">
            <Button type="submit" className="h-10 flex-1" disabled={query.isFetching}>
              <Filter className="size-4" />
              {t("filter")}
            </Button>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
            <span className="text-muted-foreground">{t("activeFiltersLabel")}</span>
            {filters.entityType && (
              <button
                type="button"
                aria-label={t("removeFilter", { label: entityLabel(filters.entityType) })}
                onClick={() => handleEntityChange("")}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-medium text-primary-hover transition-colors hover:bg-primary/15"
              >
                {entityLabel(filters.entityType)}
                <X className="size-3" />
              </button>
            )}
            {filters.action && (
              <button
                type="button"
                aria-label={t("removeFilter", {
                  label: t(`actions.${filters.action}`, { defaultValue: filters.action }),
                })}
                onClick={() => handleActionChange("")}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-medium text-primary-hover transition-colors hover:bg-primary/15"
              >
                {t(`actions.${filters.action}`, { defaultValue: filters.action })}
                <X className="size-3" />
              </button>
            )}
            {(draft.from || draft.to) && (filters.from || filters.to) && (
              <button
                type="button"
                aria-label={t("removeFilter", {
                  label: `${draft.from || "…"} → ${draft.to || "…"}`,
                })}
                onClick={() => handleQuickDate("ALL")}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-medium text-primary-hover transition-colors hover:bg-primary/15"
              >
                {draft.from || "…"} → {draft.to || "…"}
                <X className="size-3" />
              </button>
            )}
          </div>
        )}
      </form>

      {filterError && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
        >
          {filterError}
        </p>
      )}

      {query.isPending && <LoadingState label={t("loading")} />}
      {query.isError && <ErrorState error={query.error} retry={() => void query.refetch()} />}
      {query.data && (
        <>
          {!query.data.items.length ? (
            <EmptyState title={t("noMatches")} description={t("noMatchesHint")} />
          ) : (
            <div className="divide-y rounded-2xl border bg-card shadow-xs">
              {query.data.items.map((entry) => {
                const actor =
                  entry.actorName ||
                  entry.actorEmail ||
                  t(`actors.${entry.actorType}`, { defaultValue: t("actors.unknown") });
                const channel = metadataText(entry.metadata, "channel")?.toUpperCase();
                const channelLabel =
                  channel === "SMS" || channel === "EMAIL" ? t(`channels.${channel}`) : undefined;
                const badgeText = entityLabel(entry.entityType);

                return (
                  <article
                    key={entry.id}
                    className="flex flex-col gap-2 p-4 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold text-foreground sm:text-base">
                          {t(`actions.${entry.action}`, { defaultValue: t("unknownAction") })}
                        </h2>
                        <button
                          type="button"
                          title={t("filterByEntityHint")}
                          onClick={() => handleEntityChange(entry.entityType)}
                          className="rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                        >
                          {badgeText}
                        </button>
                        {channelLabel && (
                          <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary-hover">
                            {channelLabel}
                          </span>
                        )}
                      </div>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <User className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{actor}</span>
                      </p>
                    </div>
                    <time
                      className="shrink-0 text-xs text-muted-foreground tabular-nums sm:text-sm"
                      dateTime={entry.createdAt}
                    >
                      {formatDate(entry.createdAt, language, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </time>
                  </article>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {t("activityCount", { count: formatNumber(query.data.totalCount, language) })} ·{" "}
              {t("pageOf", {
                current: query.data.page,
                total: Math.max(query.data.totalPages, 1),
              })}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1 || query.isFetching}
                onClick={() => setPage((current) => current - 1)}
              >
                {t("previous", { ns: "common" })}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= query.data.totalPages || query.isFetching}
                onClick={() => setPage((current) => current + 1)}
              >
                {t("next", { ns: "common" })}
              </Button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
