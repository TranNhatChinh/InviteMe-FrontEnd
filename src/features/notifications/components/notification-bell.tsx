"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Armchair,
  Bell,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Crown,
  Flag,
  Gift,
  PlusCircle,
  ShieldAlert,
  Sparkles,
  UserCheck,
  UserRoundCheck,
  UserX,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import {
  countUnreadNotifications,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationCategories,
  notificationKeys,
  type AppNotification,
  type NotificationCategory,
} from "../api/notifications.api";
import {
  notificationCtaLabel,
  notificationDecision,
  notificationHref,
  notificationReceptionLabel,
  notificationStatusMeta,
  notificationText,
  notificationTitle,
  type NotificationStatusTone,
} from "../utils/notification-text";

const PAGE_SIZE = 20;
// The bell also refreshes on wedding realtime events (RSVP / gift changes) while a wedding page is open.
const POLL_MS = 60_000;

function NotificationIcon({ item }: { item: AppNotification }) {
  switch (item.type) {
    case "RSVP_CHANGE_REQUESTED":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ClipboardList className="size-4" aria-hidden="true" />
        </span>
      );
    case "RSVP_OVER_LIMIT":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400">
          <AlertTriangle className="size-4" aria-hidden="true" />
        </span>
      );
    case "RSVP_SUBMITTED":
    case "RSVP_UPDATED": {
      const decision = notificationDecision(item);
      if (decision === "DECLINED") {
        return (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <UserX className="size-4" aria-hidden="true" />
          </span>
        );
      }
      if (decision === "MAYBE") {
        return (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400">
            <Clock className="size-4" aria-hidden="true" />
          </span>
        );
      }
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
          <UserCheck className="size-4" aria-hidden="true" />
        </span>
      );
    }
    case "GIFT_RECEIVED":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" aria-hidden="true" />
        </span>
      );
    case "GIFT_UNMATCHED":
    case "ARRIVAL_PENDING_REVIEW":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400">
          <AlertTriangle className="size-4" aria-hidden="true" />
        </span>
      );
    case "RECEPTION_STARTED":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
          <Sparkles className="size-4" aria-hidden="true" />
        </span>
      );
    case "VIP_GUEST_ARRIVED":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400">
          <Crown className="size-4" aria-hidden="true" />
        </span>
      );
    case "CHECKIN_NO_SEAT":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-400">
          <Armchair className="size-4" aria-hidden="true" />
        </span>
      );
    case "RESERVE_TABLE_OPENED":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-400">
          <PlusCircle className="size-4" aria-hidden="true" />
        </span>
      );
    case "CAPACITY_EXCEEDED":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-destructive/15 text-destructive">
          <AlertTriangle className="size-4" aria-hidden="true" />
        </span>
      );
    case "ARRIVAL_MILESTONE":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
          <Flag className="size-4" aria-hidden="true" />
        </span>
      );
    case "EXCEPTION_ARRIVAL":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/15 text-orange-700 dark:text-orange-400">
          <UserRoundCheck className="size-4" aria-hidden="true" />
        </span>
      );
    case "DUPLICATE_QR_ALERT":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-400">
          <ShieldAlert className="size-4" aria-hidden="true" />
        </span>
      );
    case "GIFT_CLAIMED":
    case "GIFT_DESK_PENDING":
    case "GIFT_ITEM_DECLARED":
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Gift className="size-4" aria-hidden="true" />
        </span>
      );
    default:
      return (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Bell className="size-4" aria-hidden="true" />
        </span>
      );
  }
}

const STATUS_BADGE_CLASSES: Record<NotificationStatusTone, string> = {
  pending: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  success: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  danger: "bg-destructive/10 text-destructive",
  muted: "bg-muted text-muted-foreground",
};

export function NotificationBell({ className }: { className?: string }) {
  const { t } = useTranslation("notifications");
  const { language } = useLocale();
  const { api, realtime } = useRuntime();
  const cache = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<NotificationCategory>("ALL");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refreshEvents = new Set([
      "GuestCheckedIn",
      "GuestCheckInVoided",
      "PlanningWalkInAdded",
      "PlanningSeatingChanged",
      "ReceptionArrivalChanged",
      "ReceptionStarted",
      "RsvpChanged",
      "RsvpChangeRequested",
      "RsvpOverLimit",
      "GiftChanged",
      "GiftReceived",
    ]);
    return realtime.onPlanningChange((change) => {
      if (refreshEvents.has(change.type)) {
        void cache.invalidateQueries({ queryKey: notificationKeys.all });
      }
    });
  }, [cache, realtime]);

  const unread = useQuery({
    queryKey: notificationKeys.unread(),
    queryFn: ({ signal }) => countUnreadNotifications(api, signal),
    refetchInterval: POLL_MS,
  });
  const list = useQuery({
    queryKey: notificationKeys.list(category, unreadOnly, page, PAGE_SIZE),
    queryFn: ({ signal }) => listNotifications(api, { category, unreadOnly, page, pageSize: PAGE_SIZE }, signal),
    enabled: open,
    refetchInterval: open ? POLL_MS : false,
  });

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const refresh = () => void cache.invalidateQueries({ queryKey: notificationKeys.all });

  async function openItem(item: AppNotification) {
    setOpen(false);
    if (!item.readAt) {
      try {
        await markNotificationRead(api, item.id);
      } finally {
        refresh();
      }
    }
    router.push(notificationHref(item));
  }

  async function readAll() {
    try {
      await markAllNotificationsRead(api);
    } finally {
      refresh();
    }
  }

  const byCategory = list.data?.unreadByCategory ?? unread.data;
  const count = byCategory?.count ?? unread.data?.count ?? 0;
  const tabBadge: Record<NotificationCategory, number> = {
    ALL: count,
    ACTION_REQUIRED: byCategory?.actionRequired ?? 0,
    UPDATES: byCategory?.updates ?? 0,
  };
  const totalCount = list.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <Button
        variant="ghost"
        size="icon"
        className="relative size-11"
        aria-label={count ? `${t("open")} · ${t("unread", { count })}` : t("open")}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell aria-hidden="true" />
        {count > 0 && (
          <span className="absolute right-1.5 top-1.5 flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-5 text-primary-foreground">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Button>
      {open && (
        <section
          id={panelId}
          aria-label={t("title")}
          className="absolute right-0 top-12 z-50 flex max-h-[75vh] w-[min(27rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-xl"
        >
          <header className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">{t("title")}</h2>
              {count > 0 && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {t("unread", { count })}
                </span>
              )}
            </div>
            {count > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => void readAll()}
              >
                <CheckCheck className="size-3.5" aria-hidden="true" />
                {t("markAllRead")}
              </Button>
            )}
          </header>

          <div
            role="tablist"
            aria-label={t("title")}
            className="flex items-center gap-1 border-b px-3"
          >
            {notificationCategories.map((tab) => {
              const active = category === tab;
              const badge = tabBadge[tab];
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setCategory(tab);
                    setPage(1);
                  }}
                  className={cn(
                    "relative flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span>{t(`tabs.${tab}`)}</span>
                  {badge > 0 && (
                    <span
                      className={cn(
                        "inline-flex min-w-4 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold leading-4",
                        active
                          ? "bg-primary/15 text-primary"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between border-b bg-muted/20 px-4 py-1.5">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none hover:text-foreground">
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => {
                  setUnreadOnly(e.target.checked);
                  setPage(1);
                }}
                className="size-3.5 rounded border-input accent-primary"
              />
              <span>{t("unreadOnly")}</span>
            </label>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {list.isPending && <p className="p-4 text-sm text-muted-foreground">{t("loading")}</p>}
            {list.isError && <p className="p-4 text-sm text-destructive">{t("loadFailed")}</p>}
            {list.data?.items.length === 0 && (
              <p className="p-6 text-center text-sm text-muted-foreground">
                {category === "ALL" && !unreadOnly ? t("empty") : t("emptyFiltered")}
              </p>
            )}
            <ul>
              {list.data?.items.map((item) => {
                const reception = notificationReceptionLabel(item, t);
                const statusMeta = notificationStatusMeta(item, t);
                const cta = notificationCtaLabel(item, t);
                return (
                  <li key={item.id} className="border-b last:border-b-0">
                    <button
                      type="button"
                      className={cn(
                        "flex w-full items-start gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none",
                        !item.readAt && "bg-primary/[0.04]",
                      )}
                      onClick={() => void openItem(item)}
                    >
                      <NotificationIcon item={item} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-foreground">
                            {notificationTitle(item, t)}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <span className="text-[11px] text-muted-foreground">
                              {formatDate(item.createdAt, language, {
                                dateStyle: "short",
                                timeStyle: "short",
                              })}
                            </span>
                            <span
                              aria-hidden="true"
                              className={cn(
                                "size-2 rounded-full",
                                item.readAt ? "bg-transparent" : "bg-primary",
                              )}
                            />
                          </span>
                        </span>

                        <span
                          className={cn(
                            "mt-0.5 block text-[13px] leading-snug text-foreground/90",
                            !item.readAt && "font-medium text-foreground",
                          )}
                        >
                          {notificationText(item, t, language)}
                        </span>

                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="truncate">
                            {item.weddingTitle}
                            {reception ? ` · ${reception}` : ""}
                          </span>
                          {statusMeta && (
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none",
                                STATUS_BADGE_CLASSES[statusMeta.tone],
                              )}
                            >
                              {statusMeta.label}
                            </span>
                          )}
                        </span>

                        {cta && (
                          <span className="mt-2 inline-flex items-center gap-1 rounded-md border border-primary/30 bg-background px-2.5 py-1 text-xs font-medium text-primary">
                            {cta}
                            <ChevronRight className="size-3" aria-hidden="true" />
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {totalPages > 1 && (
            <footer className="flex items-center justify-between border-t bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                disabled={page <= 1 || list.isPending}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
                {t("prevPage")}
              </Button>
              <span>{t("pageOf", { page, total: totalPages })}</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                disabled={page >= totalPages || list.isPending}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                {t("nextPage")}
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Button>
            </footer>
          )}
        </section>
      )}
    </div>
  );
}
