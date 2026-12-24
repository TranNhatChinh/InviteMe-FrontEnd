"use client";

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock,
  Gift,
  Heart,
  Landmark,
  Link2,
  MessageSquareHeart,
  QrCode,
  Sparkles,
} from "lucide-react";
import { Button } from "@/shared/ui/button";
import { formatCurrency, formatDate } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import { isDemoGiftMessage } from "@/shared/api/demo-workflows.api";
import type { GiftBankAccount } from "../api/gifts.api";
import {
  isActionableGift,
  mapAccountsByRole,
  maskAccountNumber,
  senderInitials,
  type GiftLedgerItem,
  type UnifiedWishItem,
} from "../lib/gift-hub-utils";

function MethodBadge({ method }: { method: string }) {
  const { t } = useTranslation("gifts");
  if (method === "QR") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700">
        <QrCode className="size-3" aria-hidden="true" />
        {t("hub.methods.QR")}
      </span>
    );
  }
  if (method === "CASH") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
        <Banknote className="size-3" aria-hidden="true" />
        {t("hub.methods.CASH")}
      </span>
    );
  }
  if (method === "ITEM") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-medium text-violet-700">
        <Gift className="size-3" aria-hidden="true" />
        {t("hub.methods.ITEM")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-700">
      <Landmark className="size-3" aria-hidden="true" />
      {t("hub.methods.TRANSFER")}
    </span>
  );
}

export function GiftOverviewTab({
  ledgerItems,
  ledgerPending,
  ledgerError,
  wishes,
  accounts,
  editable,
  confirmPending,
  onConfirmGift,
  onSelectGift,
  onOpenTransactions,
  onOpenWishes,
  onOpenAccounts,
}: {
  ledgerItems: readonly GiftLedgerItem[];
  ledgerPending: boolean;
  ledgerError: boolean;
  wishes: readonly UnifiedWishItem[];
  accounts: readonly GiftBankAccount[];
  editable: boolean;
  confirmPending: boolean;
  onConfirmGift: (gift: GiftLedgerItem) => void;
  onSelectGift: (gift: GiftLedgerItem) => void;
  onOpenTransactions: (status?: "ALL" | "PENDING_ACTION" | "MISMATCH") => void;
  onOpenWishes: () => void;
  onOpenAccounts: () => void;
}) {
  const { t } = useTranslation("gifts");
  const { language } = useLocale();

  const actionable = useMemo(() => ledgerItems.filter(isActionableGift).slice(0, 5), [ledgerItems]);
  const recentConfirmed = useMemo(
    () =>
      ledgerItems
        .filter((gift) => gift.status === "PAID" || (gift.amountReceived ?? 0) > 0)
        .slice(0, 7),
    [ledgerItems],
  );
  const recentWishes = useMemo(() => wishes.slice(0, 4), [wishes]);
  const roleAccounts = useMemo(() => mapAccountsByRole(accounts), [accounts]);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* LEFT COLUMN (7/12): Action Needed + Recent Confirmed Gifts */}
      <div className="space-y-6 lg:col-span-7">
        {/* Needs Action Card */}
        {actionable.length > 0 && (
          <section className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-xl bg-amber-100 text-amber-800">
                  <AlertTriangle className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    {t("hub.overview.needsActionTitle")}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {t("hub.overview.needsActionSubtitle")}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-xs text-amber-900 hover:bg-amber-100/70"
                onClick={() => onOpenTransactions("PENDING_ACTION")}
              >
                {t("hub.overview.viewAll")}
                <ArrowRight className="ml-1 size-3.5" aria-hidden="true" />
              </Button>
            </div>

            <div className="mt-4 divide-y divide-amber-200/60 rounded-xl border border-amber-200/70 bg-card">
              {actionable.map((gift) => {
                const isSealed =
                  gift.method !== "ITEM" &&
                  gift.amountExpected == null &&
                  gift.amountReceived == null;
                return (
                  <div
                    key={gift.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectGift(gift)}
                      className="min-w-0 flex-1 text-left hover:opacity-80"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {gift.giverName}
                        </span>
                        <MethodBadge method={gift.method} />
                        {isDemoGiftMessage(gift.message) && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {t("demoGifts.demoTag")}
                          </span>
                        )}
                        {gift.amountMismatch && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                            {t("hub.status.mismatch")}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {isSealed
                          ? t("desk.sealed")
                          : gift.method === "ITEM"
                            ? gift.itemName || t("hub.methods.ITEM")
                            : formatCurrency(
                                gift.amountReceived ?? gift.amountExpected ?? 0,
                                language,
                              )}
                        {gift.receptionName ? ` · ${gift.receptionName}` : ""}
                      </p>
                    </button>

                    {editable && ["PENDING", "CLAIMED"].includes(gift.status) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="shrink-0 rounded-full border-amber-300 bg-white text-xs text-amber-950 hover:bg-amber-50"
                        disabled={confirmPending}
                        onClick={() => onConfirmGift(gift)}
                      >
                        <CheckCircle2
                          className="mr-1.5 size-3.5 text-emerald-600"
                          aria-hidden="true"
                        />
                        {isSealed ? t("hub.overview.enterEnvelopeAmount") : t("confirmReceived")}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Recent Incoming Gifts */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                {t("hub.overview.recentGiftsTitle")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t("hub.overview.recentGiftsSubtitle")}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full text-xs"
              onClick={() => onOpenTransactions("ALL")}
            >
              {t("hub.overview.openFullLedger")}
              <ArrowRight className="ml-1 size-3.5" aria-hidden="true" />
            </Button>
          </div>

          {ledgerPending ? (
            <div className="space-y-2.5">
              {Array.from({ length: 4 }, (_, idx) => (
                <div key={idx} className="h-14 animate-pulse rounded-xl bg-muted/60" />
              ))}
            </div>
          ) : ledgerError ? (
            <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
              {t("loadGiftsFailed")}
            </p>
          ) : recentConfirmed.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
              <Sparkles className="mx-auto size-7 text-muted-foreground/50" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-foreground">
                {t("hub.overview.emptyGiftsTitle")}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("hub.overview.emptyGiftsHint")}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border/80">
              {recentConfirmed.map((gift) => {
                const isDemo = isDemoGiftMessage(gift.message);
                const wishText = gift.message && !isDemo ? gift.message : null;
                return (
                  <li key={gift.id}>
                    <button
                      type="button"
                      onClick={() => onSelectGift(gift)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-muted/40"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                          {senderInitials(gift.giverName)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {gift.giverName}
                            </span>
                            <MethodBadge method={gift.method} />
                            {isDemo && (
                              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                {t("demoGifts.demoTag")}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            {wishText
                              ? `“${wishText}”`
                              : gift.receptionName ||
                                formatDate(gift.paidAt || gift.createdAt, language, {
                                  dateStyle: "medium",
                                  timeStyle: "short",
                                })}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {gift.method === "ITEM"
                            ? gift.itemName || t("hub.methods.ITEM")
                            : `+${formatCurrency(
                                gift.amountReceived ?? gift.amountExpected ?? 0,
                                language,
                              )}`}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {formatDate(gift.paidAt || gift.createdAt, language, {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* RIGHT COLUMN (5/12): Latest Wishes Preview + QR Accounts Readiness */}
      <div className="space-y-6 lg:col-span-5">
        {/* Latest Wishes Card */}
        <section className="rounded-2xl border border-rose-200/70 bg-gradient-to-b from-rose-50/40 via-card to-card p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 pb-4">
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-xl bg-rose-100 text-rose-700">
                <MessageSquareHeart className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  {t("hub.overview.recentWishesTitle")}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {t("hub.overview.recentWishesCount", { count: wishes.length })}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-full text-xs text-primary"
              onClick={onOpenWishes}
            >
              {t("hub.overview.viewAll")}
              <ArrowRight className="ml-1 size-3.5" aria-hidden="true" />
            </Button>
          </div>

          {recentWishes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-rose-200/80 bg-white/70 px-4 py-8 text-center">
              <Heart className="mx-auto size-6 text-rose-300" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-foreground">
                {t("hub.overview.emptyWishesTitle")}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("hub.overview.emptyWishesHint")}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {recentWishes.map((wish) => (
                <article
                  key={wish.id}
                  className="rounded-xl border border-rose-100 bg-white/90 p-3.5 shadow-2xs"
                >
                  <p className="line-clamp-3 text-sm leading-relaxed text-foreground">
                    “{wish.message}”
                  </p>
                  <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="truncate font-semibold text-foreground">
                      — {wish.authorName}
                    </span>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium">
                      {wish.source === "WEBSITE"
                        ? t("hub.wishes.sourceWebsite")
                        : t("hub.wishes.sourceGift")}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Receiving Accounts Status Summary */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 pb-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                {t("hub.overview.accountsTitle")}
              </h2>
              <p className="text-xs text-muted-foreground">{t("hub.overview.accountsSubtitle")}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full text-xs"
              onClick={onOpenAccounts}
            >
              {t("hub.overview.configureAccounts")}
            </Button>
          </div>

          <div className="space-y-2.5">
            {(["BRIDE", "GROOM"] as const).map((role) => {
              const slot = roleAccounts[role];
              const activeAccount = slot.linked ?? slot.unlinked;
              const isLinked = Boolean(slot.linked);
              return (
                <div
                  key={role}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/20 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {role === "BRIDE" ? t("bride") : t("groom")}
                      </span>
                      {isLinked ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          <Link2 className="size-3" aria-hidden="true" />
                          {t("bankHub.autoConfirmed")}
                        </span>
                      ) : activeAccount ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-700">
                          <Clock className="size-3" aria-hidden="true" />
                          {t("hub.accounts.manualBadge")}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {activeAccount
                        ? `${activeAccount.bankName} · ${maskAccountNumber(activeAccount.accountNumber)}`
                        : t("hub.accounts.notConfigured")}
                    </p>
                  </div>
                  <span
                    className={`size-2.5 shrink-0 rounded-full ${
                      activeAccount ? "bg-emerald-500" : "bg-muted-foreground/30"
                    }`}
                    aria-hidden="true"
                  />
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
