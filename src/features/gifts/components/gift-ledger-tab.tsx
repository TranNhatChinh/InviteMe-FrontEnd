"use client";

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  Download,
  Gift,
  Landmark,
  Plus,
  QrCode,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { formatCurrency, formatDate, formatNumber } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import { isDemoGiftMessage } from "@/shared/api/demo-workflows.api";
import {
  filterLedgerByStatus,
  giftWaitingTextKey,
  senderInitials,
  type GiftLedgerItem,
  type GiftStatusFilter,
} from "../lib/gift-hub-utils";

type ReceptionOption = { id: string; name: string; status: "ACTIVE" | "DELETING" | "FINALIZED" };

function StatusBadge({ gift }: { gift: GiftLedgerItem }) {
  const { t } = useTranslation("gifts");
  const { status, amountMismatch: mismatch } = gift;
  if (mismatch) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
        <AlertTriangle className="size-3" aria-hidden="true" />
        {t("hub.status.mismatch")}
      </span>
    );
  }
  if (status === "PAID") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="size-3" aria-hidden="true" />
        {t("paid")}
      </span>
    );
  }
  if (status === "CLAIMED") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
        <Clock className="size-3" aria-hidden="true" />
        {t(giftWaitingTextKey(gift))}
      </span>
    );
  }
  if (status === "PENDING") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
        <Clock className="size-3" aria-hidden="true" />
        {t(giftWaitingTextKey(gift))}
      </span>
    );
  }
  return (
    <span className="inline-flex whitespace-nowrap rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
      {t(`desk.status.${status}`, { defaultValue: status })}
    </span>
  );
}

function MethodPill({ method }: { method: string }) {
  const { t } = useTranslation("gifts");
  if (method === "QR") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
        <QrCode className="size-3" aria-hidden="true" />
        {t("hub.methods.QR")}
      </span>
    );
  }
  if (method === "CASH") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
        <Banknote className="size-3" aria-hidden="true" />
        {t("hub.methods.CASH")}
      </span>
    );
  }
  if (method === "ITEM") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700">
        <Gift className="size-3" aria-hidden="true" />
        {t("hub.methods.ITEM")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
      <Landmark className="size-3" aria-hidden="true" />
      {t("hub.methods.TRANSFER")}
    </span>
  );
}

export function GiftLedgerTab({
  items,
  totalCount,
  pageNumber,
  pageSize,
  isPending,
  isError,
  receptions,
  receptionFilter,
  methodFilter,
  statusFilter,
  search,
  editable,
  canExport,
  exporting,
  exportTooltip,
  confirmPending,
  selectedGift,
  onReceptionFilterChange,
  onMethodFilterChange,
  onStatusFilterChange,
  onSearchChange,
  onPageChange,
  onExport,
  onOpenRecord,
  onConfirmGift,
  onSelectGift,
}: {
  items: readonly GiftLedgerItem[];
  totalCount: number;
  pageNumber: number;
  pageSize: number;
  isPending: boolean;
  isError: boolean;
  receptions: readonly ReceptionOption[];
  receptionFilter: string;
  methodFilter: string;
  statusFilter: GiftStatusFilter;
  search: string;
  editable: boolean;
  canExport: boolean;
  exporting: boolean;
  exportTooltip?: string;
  confirmPending: boolean;
  selectedGift: GiftLedgerItem | null;
  onReceptionFilterChange: (value: string) => void;
  onMethodFilterChange: (value: string) => void;
  onStatusFilterChange: (value: GiftStatusFilter) => void;
  onSearchChange: (value: string) => void;
  onPageChange: (page: number) => void;
  onExport: () => void;
  onOpenRecord: () => void;
  onConfirmGift: (gift: GiftLedgerItem) => void;
  onSelectGift: (gift: GiftLedgerItem | null) => void;
}) {
  const { t } = useTranslation("gifts");
  const { language } = useLocale();

  const visibleItems = useMemo(
    () => filterLedgerByStatus(items, statusFilter),
    [items, statusFilter],
  );

  function renderAmount(gift: GiftLedgerItem) {
    if (gift.method === "ITEM") {
      return gift.itemName
        ? `${gift.itemName}${gift.itemQuantity && gift.itemQuantity > 1 ? ` × ${gift.itemQuantity}` : ""}`
        : "—";
    }
    if (gift.amountReceived == null && gift.amountExpected == null) {
      return <span className="italic text-muted-foreground">{t("desk.sealed")}</span>;
    }
    return formatCurrency(gift.amountReceived ?? gift.amountExpected ?? 0, language);
  }

  return (
    <section className="space-y-4">
      {/* Filter Toolbar */}
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-2xs">
        {/* Reception Filter Pills + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 pb-3">
          <div data-testid="gift-reception-filter" className="flex flex-wrap items-center gap-1.5">
            {[
              { key: "ALL", label: t("hub.filters.allReceptions") },
              ...receptions
                .filter((r) => r.status !== "DELETING")
                .map((r) => ({ key: r.id, label: r.name })),
              { key: "UNASSIGNED", label: t("hub.filters.unassigned") },
            ].map((item) => {
              const active = receptionFilter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onReceptionFilterChange(item.key)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full text-xs"
              disabled={exporting || !canExport}
              title={exportTooltip}
              onClick={onExport}
            >
              <Download className="mr-1.5 size-3.5" aria-hidden="true" />
              {exporting ? t("exporting") : t("exportExcel")}
            </Button>
            {editable && (
              <Button
                type="button"
                size="sm"
                className="rounded-full text-xs"
                onClick={onOpenRecord}
              >
                <Plus className="mr-1 size-3.5" aria-hidden="true" />
                {t("hub.actions.recordGift")}
              </Button>
            )}
          </div>
        </div>

        {/* Search + Method Chips + Status Select */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              aria-label={t("searchTransaction")}
              className="h-10 w-full rounded-full border border-border bg-background pl-10 pr-9 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder={t("hub.filters.searchPlaceholder")}
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
            />
            {search && (
              <button
                type="button"
                aria-label={t("hub.filters.clearSearch")}
                onClick={() => onSearchChange("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div data-testid="gift-method-filter" className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "ALL", label: t("hub.filters.allMethods") },
                  { key: "QR", label: t("hub.methods.QR") },
                  { key: "CASH", label: t("hub.methods.CASH") },
                  { key: "TRANSFER", label: t("hub.methods.TRANSFER") },
                  { key: "ITEM", label: t("hub.methods.ITEM") },
                ] as const
              ).map((m) => {
                const active = methodFilter === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => onMethodFilterChange(m.key)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      active
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <select
              aria-label={t("hub.filters.statusLabel")}
              value={statusFilter}
              onChange={(event) => onStatusFilterChange(event.target.value as GiftStatusFilter)}
              className="h-9 rounded-full border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="ALL">{t("hub.filters.allStatuses")}</option>
              <option value="PAID">{t("paid")}</option>
              <option value="PENDING_ACTION">{t("hub.filters.pendingAction")}</option>
              <option value="MISMATCH">{t("hub.filters.needsReview")}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Ledger Data */}
      {isPending ? (
        <div className="space-y-2.5 rounded-2xl border border-border bg-card p-5">
          {Array.from({ length: 5 }, (_, idx) => (
            <div key={idx} className="h-12 animate-pulse rounded-xl bg-muted/60" />
          ))}
        </div>
      ) : isError ? (
        <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">
          {t("loadGiftsFailed")}
        </p>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <Gift className="mx-auto size-8 text-muted-foreground/40" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-foreground">{t("noTransactions")}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t("hub.ledger.emptyHint")}</p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-border bg-card shadow-2xs md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-3 py-3 font-medium">{t("sender")}</th>
                  <th className="px-3 py-3 font-medium">{t("hub.ledger.reception")}</th>
                  <th className="px-3 py-3 font-medium">{t("method")}</th>
                  <th className="px-3 py-3 font-medium">{t("status")}</th>
                  <th className="px-3 py-3 text-right font-medium">{t("amount")}</th>
                  <th className="px-3 py-3 font-medium">{t("wish")}</th>
                  <th className="px-3 py-3 font-medium">{t("time")}</th>
                  <th className="px-3 py-3 text-right font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/80">
                {visibleItems.map((gift) => (
                  <tr
                    key={gift.id}
                    onClick={() => onSelectGift(gift)}
                    className="cursor-pointer transition hover:bg-muted/30"
                  >
                    <td className="px-3 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                          {senderInitials(gift.giverName)}
                        </span>
                        <div className="min-w-0">
                          <p className="min-w-40 font-medium text-foreground">{gift.giverName}</p>
                          {gift.code && (
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {gift.code}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-xs text-muted-foreground">
                      {gift.receptionName || t("hub.filters.unassigned")}
                    </td>
                    <td className="px-3 py-3.5">
                      <MethodPill method={gift.method} />
                    </td>
                    <td className="px-3 py-3.5">
                      <StatusBadge gift={gift} />
                    </td>
                    <td className="min-w-28 px-3 py-3.5 text-right font-semibold tabular-nums text-foreground">
                      {renderAmount(gift)}
                    </td>
                    <td className="max-w-52 truncate px-3 py-3.5 text-xs text-muted-foreground">
                      {isDemoGiftMessage(gift.message)
                        ? t("demoGifts.demoTag")
                        : gift.message || "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-xs text-muted-foreground">
                      {formatDate(gift.paidAt || gift.createdAt, language, {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </td>
                    <td
                      className="px-3 py-3.5 text-right"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {editable && ["PENDING", "CLAIMED"].includes(gift.status) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="rounded-full text-xs"
                          disabled={confirmPending}
                          onClick={() => onConfirmGift(gift)}
                        >
                          {t("confirmReceived")}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {visibleItems.map((gift) => (
              <article
                key={gift.id}
                onClick={() => onSelectGift(gift)}
                className="cursor-pointer space-y-2.5 rounded-2xl border border-border bg-card p-4 shadow-2xs transition active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{gift.giverName}</p>
                    <p className="text-xs text-muted-foreground">
                      {gift.receptionName || t("hub.filters.unassigned")} ·{" "}
                      {formatDate(gift.paidAt || gift.createdAt, language, {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                    {renderAmount(gift)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <MethodPill method={gift.method} />
                  <StatusBadge gift={gift} />
                </div>
                {gift.message && !isDemoGiftMessage(gift.message) && (
                  <p className="line-clamp-2 rounded-xl bg-muted/40 px-3 py-2 text-xs italic text-muted-foreground">
                    “{gift.message}”
                  </p>
                )}
                {editable && ["PENDING", "CLAIMED"].includes(gift.status) && (
                  <div className="pt-1" onClick={(event) => event.stopPropagation()}>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full rounded-xl text-xs"
                      disabled={confirmPending}
                      onClick={() => onConfirmGift(gift)}
                    >
                      {t("confirmReceived")}
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </>
      )}

      {/* Pagination */}
      {totalCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>{t("transactionCount", { count: formatNumber(totalCount, language) })}</span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              disabled={pageNumber <= 1}
              onClick={() => onPageChange(pageNumber - 1)}
            >
              {t("previous")}
            </Button>
            <span className="px-2 text-xs font-medium text-foreground">
              {t("page", { page: formatNumber(pageNumber, language) })}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              disabled={pageNumber * pageSize >= totalCount}
              onClick={() => onPageChange(pageNumber + 1)}
            >
              {t("next")}
            </Button>
          </div>
        </div>
      )}

      {/* Transaction Detail Modal */}
      <Modal
        open={selectedGift !== null}
        onClose={() => onSelectGift(null)}
        title={t("hub.detail.title")}
      >
        {selectedGift && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start justify-between gap-3 rounded-2xl border border-border bg-muted/30 p-4">
              <div className="min-w-0">
                <p className="text-base font-semibold text-foreground">{selectedGift.giverName}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {selectedGift.receptionName || t("hub.filters.unassigned")}
                </p>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold tabular-nums text-foreground">
                  {renderAmount(selectedGift)}
                </p>
                <div className="mt-1 flex justify-end gap-1.5">
                  <MethodPill method={selectedGift.method} />
                  <StatusBadge gift={selectedGift} />
                </div>
              </div>
            </div>

            {selectedGift.amountMismatch && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                <p className="font-semibold">{t("hub.detail.mismatchNotice")}</p>
                <p className="mt-1">
                  {t("hub.detail.expectedVsReceived", {
                    expected: formatCurrency(selectedGift.amountExpected ?? 0, language),
                    received: formatCurrency(selectedGift.amountReceived ?? 0, language),
                  })}
                </p>
              </div>
            )}

            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border p-3.5 text-xs">
              <div>
                <dt className="text-muted-foreground">{t("time")}</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {formatDate(selectedGift.paidAt || selectedGift.createdAt, language, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </dd>
              </div>
              {selectedGift.code && (
                <div>
                  <dt className="text-muted-foreground">{t("hub.detail.referenceCode")}</dt>
                  <dd className="mt-0.5 font-mono font-medium text-foreground">
                    {selectedGift.code}
                  </dd>
                </div>
              )}
            </dl>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("wish")}
              </p>
              <div className="rounded-xl border border-rose-100 bg-rose-50/40 p-4 text-sm leading-relaxed text-foreground">
                {isDemoGiftMessage(selectedGift.message)
                  ? t("demoGifts.demoTag")
                  : selectedGift.message || (
                      <span className="italic text-muted-foreground">{t("hub.detail.noWish")}</span>
                    )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {editable && ["PENDING", "CLAIMED"].includes(selectedGift.status) && (
                <Button
                  type="button"
                  size="sm"
                  disabled={confirmPending}
                  onClick={() => {
                    const target = selectedGift;
                    onSelectGift(null);
                    onConfirmGift(target);
                  }}
                >
                  <CheckCircle2 className="mr-1.5 size-4" aria-hidden="true" />
                  {t("confirmReceived")}
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => onSelectGift(null)}>
                {t("hub.detail.close")}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
