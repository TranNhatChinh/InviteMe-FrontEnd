"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, QrCode, Volume2, VolumeX } from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { usePhoneScreen } from "@/shared/hooks/use-phone-screen";
import { usePermission } from "@/shared/components/permission-guard";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/ui/button";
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
export function GiftDesk(props: { weddingId: string; receptionId?: string; showHeader?: boolean }) {
  return <GiftDeskView {...props} phone={usePhoneScreen()} />;
}

export function GiftDeskView({
  weddingId,
  receptionId,
  showHeader = true,
  phone,
}: {
  weddingId: string;
  receptionId?: string;
  showHeader?: boolean;
  phone: boolean;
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
  const [notice, setNotice] = useState<{ text: string; label?: string } | null>(null);
  const [lastRecordedId, setLastRecordedId] = useState<string | null>(null);

  const [filter, setFilter] = useState<DeskFilter>("ALL");
  const [ledgerQuery, setLedgerQuery] = useState("");
  const [ledgerPage, setLedgerPage] = useState(1);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const canSearchGuests = Boolean(receptionId) || can("CHECKIN_MANAGE");
  // Only the couple can take a wrong entry back, from either desk.
  const canCancel = can("GIFT_EDIT");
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
        receptionInvitationId: giver?.receptionInvitationId ?? null,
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
        label: gift.deskNumber
          ? t(`ui.writeNumber.${method}`, { number: formatSequenceNumber(gift.deskNumber) })
          : undefined,
      });
      setLastRecordedId(gift.id);
      setLedgerPage(1);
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
      setLedgerPage(1);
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
      ? { receptionInvitationId: giver.receptionInvitationId, giverGuestId: giver.giverGuestId }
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

  return (
    <div
      data-desk-page={showHeader ? undefined : ""}
      className="flex flex-col gap-4 pb-8"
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
                })
              : t("description")
          }
          action={<DemoGiftPanel weddingId={weddingId} receptionId={receptionId} compact />}
        />
      )}

      {/* Split-View 2-Column Desk */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Stays in view below the 4rem app header while the list scrolls, and scrolls by itself on a
            short screen so the save button stays reachable. Phones: controls, form, the list, then the demo. */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-20 lg:col-span-5 lg:-m-1 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:p-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-10 rounded-full"
              aria-label={soundEnabled ? t("ui.soundOn") : t("ui.soundOff")}
              title={soundEnabled ? t("ui.soundOn") : t("ui.soundOff")}
              onClick={() => setSoundEnabled((prev) => !prev)}
            >
              {soundEnabled ? (
                <Volume2 className="size-4 text-primary-hover" aria-hidden="true" />
              ) : (
                <VolumeX className="size-4 text-muted-foreground" aria-hidden="true" />
              )}
            </Button>

            {canOpenCheckIn && (
              <Button asChild variant="outline" size="sm" className="rounded-full px-3 text-xs">
                <Link href={checkInHref}>
                  <QrCode className="mr-1.5 size-3.5 text-primary-hover" aria-hidden="true" />
                  {t("ui.openCheckIn")}
                </Link>
              </Button>
            )}

            {!showHeader && !phone && (
              <DemoGiftPanel weddingId={weddingId} receptionId={receptionId} compact />
            )}
          </div>
          {notice && (
            <div
              role="status"
              className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-100"
            >
              <p className="flex items-center gap-2 text-sm">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                {notice.text}
              </p>
              {notice.label && <p className="mt-1 text-lg font-bold">{notice.label}</p>}
            </div>
          )}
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
            isSearchingGuests={guests.isFetching}
            guestSuggestions={guests.data ?? []}
            guestGiftCounts={guestGiftCounts}
            duplicateMatches={duplicateMatches}
            onMethodChange={(nextMethod) => {
              setMethod(nextMethod);
              setErrors({});
            }}
            onSelectGiver={(guest, fullName) => {
              setGiver({
                receptionInvitationId: guest.receptionInvitationId,
                giverGuestId: guest.giverGuestId ?? undefined,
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
            page={ledgerPage}
            onPageChange={setLedgerPage}
            onFilterChange={(next) => {
              setFilter(next);
              setLedgerPage(1);
            }}
            onSearchQueryChange={(next) => {
              setLedgerQuery(next);
              setLedgerPage(1);
            }}
            onRetry={() => void gifts.refetch()}
            onCancelGift={(giftId) => cancel.mutate(giftId)}
            onReceiveDeclared={(gift) => receiveDeclared.mutate(gift)}
          />
        </div>
      </div>

      {!showHeader && phone && (
        <div className="flex empty:hidden">
          <DemoGiftPanel weddingId={weddingId} receptionId={receptionId} compact />
        </div>
      )}
    </div>
  );
}
