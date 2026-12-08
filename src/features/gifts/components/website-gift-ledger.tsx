"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { useLocale } from "@/i18n/language-context";
import { formatCurrency, formatDate } from "@/i18n/format";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import {
  assignGiftTransfer,
  confirmGift,
  dismissGiftTransfer,
  getGiftReview,
  getGiftLedger,
  linkWebsiteGiftGuest,
  searchWebsiteGiftGuests,
  websiteGiftAmount,
  type GiftLedger,
} from "../api/gifts.api";

type Gift = GiftLedger["items"][number];
type Transaction = Awaited<ReturnType<typeof getGiftReview>>[number];
const field = "min-h-10 w-full rounded-xl border bg-background px-3 text-sm";

export function GiftReviewPanel({
  weddingId,
  count,
  editable,
  refresh,
}: {
  weddingId: string;
  count?: number;
  editable: boolean;
  refresh: () => Promise<void>;
}) {
  const { t } = useTranslation("gifts");
  const { api } = useRuntime();
  const { language } = useLocale();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Transaction | null>(null);
  const review = useQuery({
    queryKey: ["gift-review", weddingId],
    queryFn: ({ signal }) => getGiftReview(api, weddingId, signal),
    enabled: open,
    refetchInterval: open ? 30_000 : false,
  });
  return (
    <section className="rounded-xl border">
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 p-3 text-left text-sm font-semibold"
        onClick={() => setOpen(!open)}
      >
        {t("website.review.title")}
        <span className="text-muted-foreground">{count ?? review.data?.length ?? ""}</span>
      </button>
      {open && (
        <div className="space-y-2 border-t p-3 text-sm">
          {review.isPending && <p role="status">{t("loadingLedger")}</p>}
          {review.isError && <p role="alert">{t("loadGiftsFailed")}</p>}
          {review.data?.length === 0 && (
            <p className="text-muted-foreground">{t("website.review.empty")}</p>
          )}
          {review.data?.map((transaction) => (
            <div
              key={transaction.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 p-3"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {transaction.websiteGiverName || t("website.review.unknown")} ·{" "}
                  {formatCurrency(transaction.amount, language)}
                </p>
                <p className="text-muted-foreground">
                  {t(
                    `website.review.reason.${transaction.reviewReason ?? (transaction.status === "DUPLICATE" ? "DUPLICATE" : "UNKNOWN")}`,
                  )}
                  {" · "}
                  {formatDate(transaction.transactionAt, language, {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </p>
              </div>
              {editable && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelected(transaction)}
                >
                  {t("website.review.open")}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {selected && (
        <ReviewTransferDialog
          key={selected.id}
          weddingId={weddingId}
          transaction={selected}
          close={() => setSelected(null)}
          refresh={refresh}
        />
      )}
    </section>
  );
}

function ReviewTransferDialog({
  weddingId,
  transaction,
  close,
  refresh,
}: {
  weddingId: string;
  transaction: Transaction;
  close: () => void;
  refresh: () => Promise<void>;
}) {
  const { api } = useRuntime();
  const { language } = useLocale();
  const { t } = useTranslation("gifts");
  const duplicate = transaction.status === "DUPLICATE" || transaction.reviewReason === "DUPLICATE";
  const candidate =
    transaction.status === "UNMATCHED" && !duplicate && transaction.reviewReason !== "CANCELLED"
      ? transaction.giftId
      : null;
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState("");
  const [giver, setGiver] = useState("");
  const options = useQuery({
    queryKey: ["gift-review-candidates", weddingId, search.trim()],
    queryFn: ({ signal }) => getGiftLedger(api, weddingId, 1, search.trim(), signal, 25, true),
    enabled: !candidate && !duplicate && search.trim().length >= 2,
    select: (data) => data.items.filter((gift) => ["PENDING", "EXPIRED"].includes(gift.status)),
  });
  const save = useMutation({
    mutationFn: (action: "assign" | "dismiss") =>
      action === "dismiss"
        ? dismissGiftTransfer(api, weddingId, transaction.id)
        : assignGiftTransfer(
            api,
            weddingId,
            transaction.id,
            candidate || chosen ? { giftId: candidate ?? chosen } : { giverName: giver.trim() },
          ),
    onSuccess: async () => {
      await refresh();
      close();
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!save.isPending && (candidate || chosen || giver.trim())) save.mutate("assign");
  }
  return (
    <Modal open onClose={close} title={t("website.review.title")}>
      <form className="grid gap-3 text-sm" onSubmit={submit}>
        {transaction.websiteGiverName && (
          <p className="font-medium">{transaction.websiteGiverName}</p>
        )}
        {transaction.websiteAmountExpected != null && (
          <p>
            {t("website.review.expected", {
              amount: formatCurrency(transaction.websiteAmountExpected, language),
            })}
          </p>
        )}
        <p className="font-semibold">
          {t("website.review.received", { amount: formatCurrency(transaction.amount, language) })}
        </p>
        <p className="break-words text-muted-foreground">
          {transaction.gateway} · •••• {transaction.accountNumber.slice(-4)}
          {transaction.code && ` · ${transaction.code}`}
        </p>
        {!candidate && (
          <>
            {duplicate ? (
              <p>{t("website.review.duplicateHelp")}</p>
            ) : (
              <label className="grid gap-1">
                {t("website.review.findGift")}
                <input
                  className={field}
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setChosen("");
                  }}
                />
              </label>
            )}
            {options.isError && <p role="alert">{t("loadGiftsFailed")}</p>}
            {options.data && (
              <select
                className={field}
                aria-label={t("website.review.findGift")}
                value={chosen}
                onChange={(event) => {
                  setChosen(event.target.value);
                  setGiver("");
                }}
              >
                <option value="">{t("website.review.chooseGift")}</option>
                {options.data.map((gift) => (
                  <option key={gift.id} value={gift.id}>
                    {gift.giverName} · {formatCurrency(gift.amountExpected ?? 0, language)} ·{" "}
                    {gift.code}
                  </option>
                ))}
              </select>
            )}
            {!chosen && (
              <label className="grid gap-1">
                {t("website.review.newGiver")}
                <input
                  className={field}
                  value={giver}
                  maxLength={150}
                  onChange={(event) => setGiver(event.target.value)}
                />
              </label>
            )}
          </>
        )}
        {save.isError && (
          <p role="alert" className="text-destructive">
            {t("website.review.saveFailed")}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => save.mutate("dismiss")}
          >
            {t("website.review.dismiss")}
          </Button>
          <Button type="submit" disabled={save.isPending || !(candidate || chosen || giver.trim())}>
            {t("website.review.confirm")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function WebsiteGiftLedgerDialog({
  gift,
  weddingId,
  refresh,
  close,
}: {
  gift: Gift;
  weddingId: string;
  refresh: () => Promise<void>;
  close: () => void;
}) {
  const { api } = useRuntime();
  const { t } = useTranslation("gifts");
  const [search, setSearch] = useState(gift.giverName);
  const [guestId, setGuestId] = useState("");
  const [amount, setAmount] = useState("");
  const link = gift.status === "PAID";
  const guests = useQuery({
    queryKey: ["website-gift-guests", weddingId, search.trim()],
    queryFn: ({ signal }) => searchWebsiteGiftGuests(api, weddingId, search.trim(), signal),
    enabled: link && search.trim().length >= 2,
  });
  const save = useMutation({
    mutationFn: () =>
      link
        ? linkWebsiteGiftGuest(api, weddingId, gift.id, guestId)
        : confirmGift(api, weddingId, gift.id, Number(amount)),
    onSuccess: async () => {
      await refresh();
      close();
    },
  });
  return (
    <Modal open onClose={close} title={t(link ? "website.linkGuest" : "confirmReceived")}>
      <form
        className="grid gap-3 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          if (!save.isPending) save.mutate();
        }}
      >
        <p className="font-medium">{gift.giverName}</p>
        {link ? (
          <>
            <label className="grid gap-1">
              {t("website.searchGuest")}
              <input
                className={field}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setGuestId("");
                }}
              />
            </label>
            {guests.isError && <p role="alert">{t("loadGiftsFailed")}</p>}
            {guests.data?.length === 0 && <p>{t("website.noGuests")}</p>}
            {Boolean(guests.data?.length) && (
              <select
                className={field}
                value={guestId}
                required
                aria-label={t("website.linkGuest")}
                onChange={(event) => setGuestId(event.target.value)}
              >
                <option value="">{t("website.linkGuest")}</option>
                {guests.data?.map((guest) => (
                  <option key={guest.guestId} value={guest.guestId}>
                    {guest.name}
                    {guest.receptionType
                      ? ` · ${t(`website.reception.${guest.receptionType}`)}`
                      : ""}
                    {guest.phoneTail ? ` · •••• ${guest.phoneTail}` : ""}
                  </option>
                ))}
              </select>
            )}
          </>
        ) : (
          <label className="grid gap-1">
            {t("website.manualAmount")}
            <input
              className={field}
              type="number"
              inputMode="numeric"
              min={1}
              max={websiteGiftAmount.max}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
            <span className="text-xs text-muted-foreground">{t("website.manualHelp")}</span>
          </label>
        )}
        {save.isError && (
          <p role="alert" className="text-destructive">
            {t("website.ledgerSaveFailed")}
          </p>
        )}
        <Button type="submit" disabled={save.isPending || !(link ? guestId : Number(amount) >= 1)}>
          {t(link ? "website.linkGuest" : "confirmReceived")}
        </Button>
      </form>
    </Modal>
  );
}
