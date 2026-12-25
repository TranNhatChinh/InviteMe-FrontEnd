"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  BookOpen,
  CheckCircle2,
  Gift,
  PackageCheck,
  QrCode,
  Radio,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { usePermission } from "@/shared/components/permission-guard";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { useLocale } from "@/i18n/language-context";
import { formatNumber } from "@/i18n/format";
import {
  cancelGift,
  getReceptionGifts,
  receiveDeclaredGift,
  recordGift,
  searchDeskGuests,
  type ReceptionGift,
  type RecordGiftInput,
} from "../api/gifts.api";
import { DemoGiftPanel } from "./demo-gift-panel";
import { GiftDeskForm, type DeskGiver, type DeskMethod } from "./gift-desk-form";
import { GiftDeskLedger } from "./gift-desk-ledger";
import {
  assignDeskSequenceNumbers,
  attemptKeyFor,
  computeDeskStats,
  countActiveGiftsByGuest,
  filterDeskGifts,
  findDuplicateDeskGifts,
  formatSequenceNumber,
  isDeclaredPendingItem,
  playDeskBeep,
  type DeskFilter,
  type DeskAttempt,
} from "../utils/gift-desk-utils";

const deskKey = (weddingId: string, receptionId?: string) =>
  ["gift-desk", weddingId, receptionId] as const;

/**
 * The reception gift desk: whoever sits there (the couple or a co-host with GIFT_RECORD) writes down each sealed envelope
 * or present handed over at the desk without recording money amounts, confirms pre-declared guest presents in one tap,
 * and sees realtime updates across devices so nothing is entered twice.
 */
export function GiftDesk({
  weddingId,
  receptionId,
  showHeader = true,
}: {
  weddingId: string;
  receptionId?: string;
  showHeader?: boolean;
}) {
  const { t } = useTranslation("gifts", { keyPrefix: "desk" });
  const { language } = useLocale();
  const { api, realtime } = useRuntime();
  const { can } = usePermission();
  const queryClient = useQueryClient();
  const formId = useId();
  const attempt = useRef<DeskAttempt | null>(null);
  const giverInputRef = useRef<HTMLInputElement | null>(null);

  const [method, setMethod] = useState<DeskMethod>("CASH");
  const [giver, setGiver] = useState<DeskGiver>(null);
  const [giverName, setGiverName] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [itemName, setItemName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ text: string; seq?: string } | null>(null);
  const [lastRecordedId, setLastRecordedId] = useState<string | null>(null);

  const [filter, setFilter] = useState<DeskFilter>("ALL");
  const [ledgerQuery, setLedgerQuery] = useState("");
  const [soundEnabled, setSoundEnabled] = useState(true);

  const canSearchGuests = Boolean(receptionId) || can("CHECKIN_MANAGE");
  // Only the couple can take a wrong entry back, from either desk.
  const canCancel = can("GIFT_EDIT");
  const canViewGiftBook = can("GIFT_VIEW");
  const canOpenCheckIn = can("CHECKIN_MANAGE");

  // Debounce guest search input for smooth rapid typing at the desk
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed.length < 2) {
      const clearTimer = setTimeout(() => setDebouncedSearch(""), 0);
      return () => clearTimeout(clearTimer);
    }
    const timer = setTimeout(() => setDebouncedSearch(trimmed), 280);
    return () => clearTimeout(timer);
  }, [search]);

  // Auto-clear recent row highlight after 6 seconds
  useEffect(() => {
    if (!lastRecordedId) return;
    const timer = setTimeout(() => setLastRecordedId(null), 6000);
    return () => clearTimeout(timer);
  }, [lastRecordedId]);

  const gifts = useQuery({
    queryKey: deskKey(weddingId, receptionId),
    queryFn: ({ signal }) => getReceptionGifts(api, weddingId, signal, receptionId),
    refetchInterval: 30_000,
  });

  // Realtime sync across multiple receptionists sharing the same desk
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: deskKey(weddingId, receptionId) });
      }, 250);
    };
    const offChange = realtime.onPlanningChange((change) => {
      if (change.type === "GiftReceived" || change.type === "GiftChanged") {
        scheduleRefresh();
      }
    });
    const offResync = realtime.onResync(scheduleRefresh);
    return () => {
      clearTimeout(timer);
      offChange();
      offResync();
    };
  }, [queryClient, realtime, receptionId, weddingId]);

  const guests = useQuery({
    queryKey: ["gift-desk-guests", weddingId, receptionId, debouncedSearch],
    queryFn: ({ signal }) => searchDeskGuests(api, weddingId, debouncedSearch, signal, receptionId),
    enabled: canSearchGuests && !giver && debouncedSearch.length >= 2,
    staleTime: 30_000,
  });

  const giftList = useMemo(() => gifts.data ?? [], [gifts.data]);
  const stats = useMemo(() => computeDeskStats(giftList), [giftList]);
  const sequenceNumbers = useMemo(() => assignDeskSequenceNumbers(giftList), [giftList]);
  const guestGiftCounts = useMemo(() => countActiveGiftsByGuest(giftList), [giftList]);
  const pendingDeclared = useMemo(() => giftList.filter(isDeclaredPendingItem), [giftList]);
  const filteredGifts = useMemo(
    () => filterDeskGifts(giftList, filter, ledgerQuery, sequenceNumbers),
    [filter, giftList, ledgerQuery, sequenceNumbers],
  );
  const duplicateMatches = useMemo(
    () =>
      findDuplicateDeskGifts(giftList, {
        guestId: giver?.guestId ?? null,
        giverName: giver ? giver.name : giverName,
      }),
    [giftList, giver, giverName],
  );

  function resetForm(focusInput = false) {
    setGiver(null);
    setGiverName("");
    setSearch("");
    setDebouncedSearch("");
    setItemName("");
    setQuantity("1");
    setErrors({});
    attempt.current = null;
    if (focusInput) {
      requestAnimationFrame(() => {
        giverInputRef.current?.focus();
      });
    }
  }

  const record = useMutation({
    mutationFn: async (input: RecordGiftInput) => {
      // One key per attempt: a retry after a timeout cannot write the same envelope twice.
      attempt.current = attemptKeyFor(attempt.current, input, () => crypto.randomUUID());
      return recordGift(api, weddingId, input, attempt.current.key, true, receptionId);
    },
    onSuccess: async (gift) => {
      setNotice({
        text: t(`recorded.${method}`, { name: gift.giverName }),
        seq: gift.deskNumber ? formatSequenceNumber(gift.deskNumber) : undefined,
      });
      setLastRecordedId(gift.id);
      if (soundEnabled) playDeskBeep();
      resetForm(true);
      await queryClient.invalidateQueries({ queryKey: deskKey(weddingId, receptionId) });
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        if (error.code === "network") {
          setErrors({ form: t("errors.network") });
          // The gift may have been saved without us hearing back: show it in the list as soon as we can.
          void queryClient.invalidateQueries({ queryKey: deskKey(weddingId, receptionId) });
          return;
        }
        if (error.backendCode === "RECEPTION_GUEST_REQUIRED") {
          setErrors({ giver: t("errors.receptionGuest") });
          return;
        }
        if (error.code === "validation") {
          const fieldKeys = Object.keys(error.fieldErrors);
          setErrors({
            form:
              fieldKeys.length > 0
                ? `${t("errors.validation")} (${fieldKeys.join(", ")})`
                : t("errors.validation"),
          });
          return;
        }
      }
      setErrors({ form: t("errors.failed") });
    },
  });

  const receiveDeclared = useMutation({
    mutationFn: (gift: ReceptionGift) => receiveDeclaredGift(api, weddingId, gift.id, receptionId),
    onSuccess: async (gift) => {
      setNotice({
        text: t("ui.declaredReceived", { name: gift.giverName }),
      });
      setLastRecordedId(gift.id);
      if (soundEnabled) playDeskBeep();
      await queryClient.invalidateQueries({ queryKey: deskKey(weddingId, receptionId) });
    },
    onError: () => {
      setErrors({ form: t("errors.failed") });
    },
  });

  const cancel = useMutation({
    mutationFn: (giftId: string) => cancelGift(api, weddingId, giftId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: deskKey(weddingId, receptionId) }),
    onError: () => setErrors({ form: t("errors.cancel") }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    const next: Record<string, string> = {};
    const who = giver
      ? { guestId: giver.guestId, participantId: giver.participantId }
      : { giverName: giverName.trim() };
    if (!giver && !giverName.trim()) next.giver = t("errors.giver");

    let input: RecordGiftInput | null = null;
    if (method === "ITEM") {
      const qty = Number(quantity);
      if (!itemName.trim()) next.itemName = t("errors.itemName");
      if (!Number.isInteger(qty) || qty < 1 || qty > 1000) next.quantity = t("errors.quantity");
      input = {
        method,
        itemName: itemName.trim(),
        quantity: qty,
        ...who,
      };
    } else {
      input = { method: "CASH", ...who };
    }
    setErrors(next);
    if (Object.keys(next).length || !input) return;

    record.mutate(input);
  }

  const checkInHref = receptionId
    ? `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/check-in`
    : `/weddings/${encodeURIComponent(weddingId)}/check-in`;
  const giftBookHref = `/weddings/${encodeURIComponent(weddingId)}/gifts`;

  return (
    <div
      className="space-y-6 pb-8"
      data-reception-saving={record.isPending || cancel.isPending || receiveDeclared.isPending}
      data-reception-dirty={Boolean(giver || giverName.trim() || itemName.trim())}
    >
      {showHeader && (
        <PageHeader
          title={t("title")}
          description={
            gifts.data
              ? t("summary", {
                  cash: formatNumber(stats.cash, language),
                  items: formatNumber(stats.items, language),
                  transfers: formatNumber(stats.transfers, language),
                })
              : t("description")
          }
          action={<DemoGiftPanel weddingId={weddingId} receptionId={receptionId} compact />}
        />
      )}

      {/* Unified Live Desk Command & KPI Strip */}
      <section className="rounded-2xl border border-primary/15 bg-gradient-to-br from-card via-card to-rose-50/35 p-4 shadow-2xs dark:to-rose-950/15">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <Radio className="size-3 animate-pulse" aria-hidden="true" />
              <span>{t("ui.liveSync")}</span>
            </span>
            <span className="text-xs text-muted-foreground">{t("ui.blindRulePill")}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 rounded-full px-3 text-xs"
              aria-pressed={soundEnabled}
              onClick={() => setSoundEnabled((prev) => !prev)}
            >
              {soundEnabled ? (
                <Volume2 className="mr-1.5 size-3.5 text-primary" aria-hidden="true" />
              ) : (
                <VolumeX className="mr-1.5 size-3.5 text-muted-foreground" aria-hidden="true" />
              )}
              {soundEnabled ? t("ui.soundOn") : t("ui.soundOff")}
            </Button>

            {canOpenCheckIn && (
              <Button asChild variant="outline" size="sm" className="h-8 rounded-full px-3 text-xs">
                <Link href={checkInHref}>
                  <QrCode className="mr-1.5 size-3.5 text-primary" aria-hidden="true" />
                  {t("ui.openCheckIn")}
                </Link>
              </Button>
            )}

            {canViewGiftBook && (
              <Button asChild variant="outline" size="sm" className="h-8 rounded-full px-3 text-xs">
                <Link href={giftBookHref}>
                  <BookOpen className="mr-1.5 size-3.5 text-primary" aria-hidden="true" />
                  {t("ui.openGiftBook")}
                </Link>
              </Button>
            )}

            {!showHeader && (
              <DemoGiftPanel weddingId={weddingId} receptionId={receptionId} compact />
            )}
          </div>
        </div>

        {/* 4 Live KPI Cards */}
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setFilter((prev) => (prev === "CASH" ? "ALL" : "CASH"))}
            className={cn(
              "flex items-center justify-between rounded-xl border bg-background/80 px-3.5 py-3 text-left transition hover:border-rose-300",
              filter === "CASH" ? "border-rose-400 ring-1 ring-rose-200" : "border-border/80",
            )}
          >
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {t("ui.kpi.envelopes")}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                {formatNumber(stats.cash, language)}
              </p>
            </div>
            <span className="grid size-9 place-items-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300">
              <Banknote className="size-4" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFilter((prev) => (prev === "ITEM" ? "ALL" : "ITEM"))}
            className={cn(
              "flex items-center justify-between rounded-xl border bg-background/80 px-3.5 py-3 text-left transition hover:border-violet-300",
              filter === "ITEM" ? "border-violet-400 ring-1 ring-violet-200" : "border-border/80",
            )}
          >
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {t("ui.kpi.items")}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                {formatNumber(stats.items, language)}
              </p>
            </div>
            <span className="grid size-9 place-items-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300">
              <Gift className="size-4" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              stats.pendingDeclared > 0
                ? setFilter((prev) => (prev === "PENDING_DECLARED" ? "ALL" : "PENDING_DECLARED"))
                : setFilter("ALL")
            }
            className={cn(
              "flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition",
              stats.pendingDeclared > 0
                ? "border-amber-300/90 bg-amber-50/70 hover:border-amber-400 dark:border-amber-800/70 dark:bg-amber-950/25"
                : "border-border/80 bg-background/80 hover:border-primary/30",
              filter === "PENDING_DECLARED" && "ring-1 ring-amber-300",
            )}
          >
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {t("ui.kpi.pendingDeclared")}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                {formatNumber(stats.pendingDeclared, language)}
              </p>
            </div>
            <span
              className={cn(
                "grid size-9 place-items-center rounded-xl",
                stats.pendingDeclared > 0
                  ? "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200"
                  : "bg-muted text-muted-foreground",
              )}
            >
              <PackageCheck className="size-4" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFilter("ALL")}
            className={cn(
              "flex items-center justify-between rounded-xl border bg-background/80 px-3.5 py-3 text-left transition hover:border-primary/40",
              filter === "ALL" ? "border-primary/40" : "border-border/80",
            )}
          >
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {t("ui.kpi.totalRecorded")}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                {formatNumber(stats.activeTotal, language)}
              </p>
            </div>
            <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
              <Sparkles className="size-4" aria-hidden="true" />
            </span>
          </button>
        </div>
      </section>

      {/* Instant Confirmation Banner */}
      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-100"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <span className="font-medium">{notice.text}</span>
          </div>
          {notice.seq && (
            <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 font-mono text-xs font-bold text-white tabular-nums">
              {t("ui.writeNumberOnEnvelope", { number: notice.seq })}
            </span>
          )}
        </div>
      )}

      {/* Split-View 2-Column Desk */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-5">
          <GiftDeskForm
            formId={formId}
            giverInputRef={giverInputRef}
            method={method}
            giver={giver}
            giverName={giverName}
            search={search}
            itemName={itemName}
            quantity={quantity}
            errors={errors}
            isSaving={record.isPending}
            canSearchGuests={canSearchGuests}
            receptionScoped={Boolean(receptionId)}
            isSearchingGuests={guests.isFetching}
            guestSuggestions={guests.data ?? []}
            guestGiftCounts={guestGiftCounts}
            duplicateMatches={duplicateMatches}
            nextEnvelopeNumber={stats.nextEnvelopeNumber}
            onMethodChange={(nextMethod) => {
              setMethod(nextMethod);
              setErrors({});
            }}
            onSelectGiver={(guest, fullName) => {
              setGiver({
                guestId: guest.guestId,
                participantId: guest.participantId ?? undefined,
                name: fullName,
                side: guest.side,
              });
              setSearch("");
              setDebouncedSearch("");
              setGiverName("");
              setErrors((prev) => {
                if (!prev.giver) return prev;
                const copy = { ...prev };
                delete copy.giver;
                return copy;
              });
            }}
            onClearGiver={() => {
              setGiver(null);
              requestAnimationFrame(() => giverInputRef.current?.focus());
            }}
            onGiverInputChange={(value) => {
              setSearch(value);
              setGiverName(value);
            }}
            onItemNameChange={setItemName}
            onQuantityChange={setQuantity}
            onSubmit={submit}
          />
        </div>

        <div className="lg:col-span-7">
          <GiftDeskLedger
            listHeadingId={`${formId}-list`}
            gifts={giftList}
            pendingDeclared={pendingDeclared}
            filteredGifts={filteredGifts}
            sequenceNumbers={sequenceNumbers}
            stats={stats}
            filter={filter}
            searchQuery={ledgerQuery}
            isLoading={gifts.isPending}
            isError={gifts.isError}
            canCancel={canCancel}
            cancellingId={cancel.isPending ? (cancel.variables ?? null) : null}
            receivingId={receiveDeclared.isPending ? (receiveDeclared.variables?.id ?? null) : null}
            lastRecordedId={lastRecordedId}
            onFilterChange={setFilter}
            onSearchQueryChange={setLedgerQuery}
            onRetry={() => void gifts.refetch()}
            onCancelGift={(giftId) => cancel.mutate(giftId)}
            onReceiveDeclared={(gift) => receiveDeclared.mutate(gift)}
          />
        </div>
      </div>
    </div>
  );
}
