"use client";

import { useTranslation } from "react-i18next";
import {
  Banknote,
  CheckCircle2,
  Clock,
  Gift,
  Landmark,
  Loader2,
  PackageCheck,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/shared/feedback/confirm-dialog";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { useLocale } from "@/i18n/language-context";
import { formatCurrency, formatDate, formatNumber } from "@/i18n/format";
import { isDemoGiftMessage } from "@/shared/api/demo-workflows.api";
import type { ReceptionGift } from "../api/gifts.api";
import {
  canCancelDeskGift,
  formatSequenceNumber,
  isDeclaredPendingItem,
  type DeskFilter,
  type DeskStats,
} from "../utils/gift-desk-utils";

export function GiftDeskLedger({
  listHeadingId,
  gifts,
  pendingDeclared,
  filteredGifts,
  sequenceNumbers,
  stats,
  filter,
  searchQuery,
  isLoading,
  isError,
  canCancel,
  cancellingId,
  receivingId,
  lastRecordedId,
  onFilterChange,
  onSearchQueryChange,
  onRetry,
  onCancelGift,
  onReceiveDeclared,
}: {
  listHeadingId: string;
  gifts: readonly ReceptionGift[];
  pendingDeclared: readonly ReceptionGift[];
  filteredGifts: readonly ReceptionGift[];
  sequenceNumbers: ReadonlyMap<string, number>;
  stats: DeskStats;
  filter: DeskFilter;
  searchQuery: string;
  isLoading: boolean;
  isError: boolean;
  canCancel: boolean;
  cancellingId: string | null;
  receivingId: string | null;
  lastRecordedId: string | null;
  onFilterChange: (next: DeskFilter) => void;
  onSearchQueryChange: (next: string) => void;
  onRetry: () => void;
  onCancelGift: (giftId: string) => void;
  onReceiveDeclared: (gift: ReceptionGift) => void;
}) {
  const { t } = useTranslation("gifts", { keyPrefix: "desk" });
  const { language } = useLocale();

  const filterTabs: { key: DeskFilter; label: string; count: number }[] = [
    { key: "ALL", label: t("ui.filters.all"), count: stats.activeTotal + stats.cancelled },
    { key: "CASH", label: t("methods.CASH"), count: stats.cash },
    { key: "ITEM", label: t("methods.ITEM"), count: stats.items },
    ...(stats.pendingDeclared > 0
      ? [
          {
            key: "PENDING_DECLARED" as const,
            label: t("ui.filters.pendingDeclared"),
            count: stats.pendingDeclared,
          },
        ]
      : []),
    ...(stats.cancelled > 0
      ? [{ key: "CANCELLED" as const, label: t("ui.filters.cancelled"), count: stats.cancelled }]
      : []),
  ];

  return (
    <div className="space-y-5">
      {/* Pre-declared guest presents waiting for handover */}
      {pendingDeclared.length > 0 && (
        <section className="rounded-2xl border border-amber-200/90 bg-amber-50/50 p-4 shadow-2xs dark:border-amber-800/60 dark:bg-amber-950/20">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                <PackageCheck className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  {t("ui.declaredTitle", {
                    count: formatNumber(pendingDeclared.length, language),
                  })}
                </h3>
                <p className="text-xs text-muted-foreground">{t("ui.declaredSubtitle")}</p>
              </div>
            </div>
          </div>

          <ul className="mt-3 divide-y divide-amber-200/70 rounded-xl border border-amber-200/70 bg-card dark:divide-amber-900/50 dark:border-amber-900/50">
            {pendingDeclared.map((gift) => {
              const receiving = receivingId === gift.id;
              return (
                <li
                  key={gift.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {gift.giverName}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {gift.itemName || t("methods.ITEM")}
                      {gift.itemQuantity && gift.itemQuantity > 1 ? ` × ${gift.itemQuantity}` : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 shrink-0 rounded-full bg-amber-600 text-xs font-semibold text-white hover:bg-amber-700"
                    disabled={receiving}
                    onClick={() => onReceiveDeclared(gift)}
                  >
                    {receiving ? (
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="mr-1.5 size-3.5" aria-hidden="true" />
                    )}
                    {t("ui.markReceived")}
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Main Desk Ledger */}
      <section aria-labelledby={listHeadingId} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={listHeadingId} className="flex items-center gap-2 text-base font-semibold">
            <span>{t("listTitle")}</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
              {formatNumber(gifts.length, language)}
            </span>
          </h2>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-3 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchQueryChange(event.target.value)}
              placeholder={t("ui.searchLedgerPlaceholder")}
              aria-label={t("ui.searchLedgerPlaceholder")}
              className="h-9 w-full rounded-full border border-border bg-background pl-9 pr-8 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label={t("ui.clearInput")}
                onClick={() => onSearchQueryChange("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {filterTabs.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onFilterChange(tab.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition",
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <span>{tab.label}</span>
                  <span className="tabular-nums opacity-75">
                    {formatNumber(tab.count, language)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Ledger Body */}
        {isLoading ? (
          <div className="space-y-2.5 rounded-2xl border border-border bg-card p-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="h-14 animate-pulse rounded-xl bg-muted/60" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-4 text-sm">
            <span className="text-destructive">{t("errors.load")}</span>
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t("retry")}
            </Button>
          </div>
        ) : gifts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
            <Sparkles className="mx-auto size-7 text-muted-foreground/45" aria-hidden="true" />
            <p className="mt-2.5 text-sm font-medium text-foreground">{t("empty")}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t("ui.emptyHint")}</p>
          </div>
        ) : filteredGifts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center">
            <p className="text-sm font-medium text-foreground">{t("ui.noFilterResults")}</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-2 rounded-full text-xs"
              onClick={() => {
                onFilterChange("ALL");
                onSearchQueryChange("");
              }}
            >
              {t("ui.resetFilters")}
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-border/75 overflow-hidden rounded-2xl border border-border bg-card shadow-2xs">
            {filteredGifts.map((gift) => (
              <DeskLedgerRow
                key={gift.id}
                gift={gift}
                sequenceNumber={sequenceNumbers.get(gift.id)}
                isJustRecorded={lastRecordedId === gift.id}
                canCancel={canCancel}
                cancelling={cancellingId === gift.id}
                receiving={receivingId === gift.id}
                onCancel={() => onCancelGift(gift.id)}
                onReceiveDeclared={() => onReceiveDeclared(gift)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function DeskLedgerRow({
  gift,
  sequenceNumber,
  isJustRecorded,
  canCancel,
  cancelling,
  receiving,
  onCancel,
  onReceiveDeclared,
}: {
  gift: ReceptionGift;
  sequenceNumber?: number;
  isJustRecorded: boolean;
  canCancel: boolean;
  cancelling: boolean;
  receiving: boolean;
  onCancel: () => void;
  onReceiveDeclared: () => void;
}) {
  const { t } = useTranslation("gifts", { keyPrefix: "desk" });
  const { t: tGifts } = useTranslation("gifts");
  const { language } = useLocale();

  const amount = gift.amountReceived ?? gift.amountExpected;
  const cancelled = gift.status === "CANCELLED";
  const isDeclaredPending = isDeclaredPendingItem(gift);
  const isDemo = isDemoGiftMessage(gift.message);
  const note = isDemo ? null : gift.message?.trim() || null;

  const what =
    gift.method === "ITEM"
      ? `${gift.itemName ?? t("methods.ITEM")}${gift.itemQuantity && gift.itemQuantity > 1 ? ` × ${gift.itemQuantity}` : ""}`
      : t(`methods.${gift.method}`, { defaultValue: gift.method });

  return (
    <li
      className={cn(
        "flex items-start gap-3 px-4 py-3.5 transition-colors",
        cancelled && "bg-muted/20 text-muted-foreground",
        isJustRecorded && "bg-emerald-50/70 dark:bg-emerald-950/20",
      )}
    >
      {/* Sequence badge / Method icon */}
      <div className="flex shrink-0 flex-col items-center gap-1 pt-0.5">
        {sequenceNumber !== undefined ? (
          <span
            className={cn(
              "grid h-9 min-w-10 place-items-center rounded-xl px-1.5 font-mono text-xs font-bold tabular-nums",
              gift.method === "ITEM"
                ? "bg-violet-50 text-violet-700 ring-1 ring-violet-200/80 dark:bg-violet-950/40 dark:text-violet-300"
                : gift.method === "TRANSFER"
                  ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200/80 dark:bg-sky-950/40 dark:text-sky-300"
                  : "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300",
            )}
          >
            {formatSequenceNumber(sequenceNumber)}
          </span>
        ) : (
          <span className="grid size-9 place-items-center rounded-xl bg-muted text-muted-foreground">
            {gift.method === "ITEM" ? (
              <Gift className="size-4" aria-hidden="true" />
            ) : gift.method === "TRANSFER" ? (
              <Landmark className="size-4" aria-hidden="true" />
            ) : (
              <Banknote className="size-4" aria-hidden="true" />
            )}
          </span>
        )}
      </div>

      {/* Main Content */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p
            className={cn(
              "truncate text-sm font-semibold text-foreground",
              cancelled && "line-through text-muted-foreground",
            )}
          >
            {gift.giverName}
          </p>
          {isJustRecorded && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
              {t("ui.justRecorded")}
            </span>
          )}
          {isDemo && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {tGifts("demoGifts.demoTag")}
            </span>
          )}
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground/80">{what}</span>
          <span>·</span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="size-3" aria-hidden="true" />
            {formatDate(gift.createdAt, language, {
              hour: "2-digit",
              minute: "2-digit",
              day: "2-digit",
              month: "2-digit",
            })}
          </span>
          {note && (
            <>
              <span>·</span>
              <span className="truncate">{note}</span>
            </>
          )}
        </p>
      </div>

      {/* Right Column: Amount/Sealed + Status + Action */}
      <div className="flex shrink-0 items-center gap-2">
        <div className="flex flex-col items-end gap-1">
          <span className="text-xs font-semibold tabular-nums text-foreground">
            {gift.method === "ITEM"
              ? gift.itemValue
                ? formatCurrency(gift.itemValue, language)
                : isDeclaredPending
                  ? t("ui.awaitingHandover")
                  : t("methods.ITEM")
              : amount
                ? formatCurrency(amount, language)
                : t("sealed")}
          </span>
          <span
            className={cn(
              "inline-flex h-5 flex-none items-center whitespace-nowrap rounded-full px-2 text-[11px] font-medium",
              gift.status === "PAID"
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                : cancelled
                  ? "bg-muted text-muted-foreground"
                  : isDeclaredPending
                    ? "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
                    : "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
            )}
          >
            {t(`status.${gift.status}`, { defaultValue: gift.status })}
          </span>
        </div>

        {isDeclaredPending && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 rounded-full border-amber-300 bg-amber-50 text-xs font-medium text-amber-950 hover:bg-amber-100"
            disabled={receiving}
            onClick={onReceiveDeclared}
          >
            {receiving ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              t("ui.markReceived")
            )}
          </Button>
        )}

        {canCancel && canCancelDeskGift(gift) && (
          <ConfirmDialog
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                disabled={cancelling}
                aria-label={t("cancel")}
                title={t("cancel")}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </Button>
            }
            title={t("cancelTitle")}
            description={t(
              gift.declaredByGuest ? "cancelDeclaredDescription" : "cancelDescription",
              {
                name: gift.giverName,
              },
            )}
            cancelLabel={t("keep")}
            confirmLabel={t("cancel")}
            onConfirm={onCancel}
          />
        )}
      </div>
    </li>
  );
}
