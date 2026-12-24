"use client";

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Eye,
  EyeOff,
  Gift,
  Globe,
  Heart,
  MessageCircle,
  MessageSquareHeart,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/shared/feedback/confirm-dialog";
import { formatCurrency, formatDate } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import type { UnifiedWishItem, WishSourceFilter } from "../lib/gift-hub-utils";

export function GiftWishesTab({
  wishes,
  isPending,
  isOwner,
  deletingWishId,
  onDeleteWebsiteWish,
}: {
  wishes: readonly UnifiedWishItem[];
  isPending: boolean;
  isOwner: boolean;
  deletingWishId: string | null;
  onDeleteWebsiteWish: (wishId: string) => void;
}) {
  const { t } = useTranslation("gifts");
  const { language } = useLocale();

  const [sourceFilter, setSourceFilter] = useState<WishSourceFilter>("ALL");
  const [search, setSearch] = useState("");
  const [hideAmounts, setHideAmounts] = useState(true);

  const giftCount = useMemo(() => wishes.filter((w) => w.source === "GIFT").length, [wishes]);
  const websiteCount = useMemo(() => wishes.filter((w) => w.source === "WEBSITE").length, [wishes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return wishes.filter((wish) => {
      if (sourceFilter !== "ALL" && wish.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        wish.authorName.toLowerCase().includes(q) ||
        wish.message.toLowerCase().includes(q) ||
        (wish.receptionName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [wishes, sourceFilter, search]);

  return (
    <section className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "ALL" as const, label: t("hub.wishes.filterAll", { count: wishes.length }) },
              { key: "GIFT" as const, label: t("hub.wishes.filterGift", { count: giftCount }) },
              {
                key: "WEBSITE" as const,
                label: t("hub.wishes.filterWebsite", { count: websiteCount }),
              },
            ] as const
          ).map((item) => {
            const active = sourceFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSourceFilter(item.key)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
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
          <div className="relative min-w-52 flex-1 sm:flex-initial">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              aria-label={t("hub.wishes.searchPlaceholder")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("hub.wishes.searchPlaceholder")}
              className="h-9 w-full rounded-full border border-border bg-background pl-8 pr-8 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {search && (
              <button
                type="button"
                aria-label={t("hub.filters.clearSearch")}
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            aria-pressed={hideAmounts}
            onClick={() => setHideAmounts((prev) => !prev)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
              hideAmounts
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-border bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            {hideAmounts ? (
              <EyeOff className="size-3.5" aria-hidden="true" />
            ) : (
              <Eye className="size-3.5" aria-hidden="true" />
            )}
            <span>
              {hideAmounts ? t("hub.wishes.keepsakeModeOn") : t("hub.wishes.keepsakeModeOff")}
            </span>
          </button>
        </div>
      </div>

      {/* Wishes Grid */}
      {isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, idx) => (
            <div key={idx} className="h-44 animate-pulse rounded-2xl bg-muted/60" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-rose-200 bg-rose-50/30 px-6 py-14 text-center">
          <MessageSquareHeart className="mx-auto size-9 text-rose-300" aria-hidden="true" />
          <p className="mt-3 font-serif text-lg font-medium text-foreground">
            {t("hub.wishes.emptyTitle")}
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
            {t("hub.wishes.emptyHint")}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((wish) => (
            <article
              key={wish.id}
              className="flex flex-col justify-between rounded-2xl border border-rose-100/90 bg-gradient-to-br from-[#fffdf9] via-card to-rose-50/30 p-5 shadow-2xs transition hover:border-rose-200 hover:shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      wish.source === "WEBSITE"
                        ? "bg-sky-50 text-sky-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {wish.source === "WEBSITE" ? (
                      <Globe className="size-3" aria-hidden="true" />
                    ) : (
                      <Gift className="size-3" aria-hidden="true" />
                    )}
                    {wish.source === "WEBSITE"
                      ? t("hub.wishes.sourceWebsite")
                      : t("hub.wishes.sourceGift")}
                  </span>

                  {isOwner && wish.source === "WEBSITE" && wish.websiteWishId && (
                    <ConfirmDialog
                      trigger={
                        <button
                          type="button"
                          disabled={deletingWishId === wish.websiteWishId}
                          aria-label={t("hub.wishes.deleteWish")}
                          className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      }
                      title={t("hub.wishes.deleteTitle")}
                      description={t("hub.wishes.deleteDescription", { name: wish.authorName })}
                      confirmLabel={t("delete")}
                      cancelLabel={t("confirmEnvelopeCancel")}
                      onConfirm={() => {
                        if (wish.websiteWishId) onDeleteWebsiteWish(wish.websiteWishId);
                      }}
                    />
                  )}
                </div>

                <p className="mt-3.5 whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-foreground">
                  “{wish.message}”
                </p>
              </div>

              <footer className="mt-4 space-y-2 border-t border-rose-100/80 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {wish.authorName}
                  </p>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {formatDate(wish.createdAt, language, { dateStyle: "medium" })}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="truncate">
                    {wish.receptionName ||
                      (wish.source === "WEBSITE"
                        ? t("hub.wishes.websiteGuestbook")
                        : t("hub.wishes.giftCardLabel"))}
                  </span>

                  {wish.source === "WEBSITE" ? (
                    <span className="inline-flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-1">
                        <Heart className="size-3 text-rose-500" aria-hidden="true" />
                        {wish.likeCount ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageCircle className="size-3" aria-hidden="true" />
                        {wish.commentCount ?? 0}
                      </span>
                    </span>
                  ) : !hideAmounts ? (
                    <span className="font-semibold tabular-nums text-emerald-700">
                      {wish.giftItemLabel ??
                        (wish.giftAmount != null
                          ? formatCurrency(wish.giftAmount, language)
                          : t("desk.sealed"))}
                    </span>
                  ) : null}
                </div>
              </footer>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
