"use client";

import { useRef, useState, type FormEvent } from "react";
import { skipToken, useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { useLocale } from "@/i18n/language-context";
import { formatCurrency } from "@/i18n/format";
import { WeddingGiftCard, type WeddingGiftAccount } from "@/shared/components/wedding-gift-card";
import { Button } from "@/shared/ui/button";
import { createWebsiteGift, getWebsiteGiftStatus, websiteGiftAmount } from "../api/gifts.api";

type WebsiteRecipient = WeddingGiftAccount & {
  id: "bride" | "groom";
  bankBin: string;
  accountNumber: string;
};

export function WebsiteGiftPayment({
  account,
  slug,
}: {
  account: WebsiteRecipient;
  slug?: string;
}) {
  const { t } = useTranslation("gifts");
  const { language } = useLocale();
  const { api } = useRuntime();
  const [giverName, setGiverName] = useState("");
  const [amount, setAmount] = useState("");
  const requestKey = useRef<string | null>(null);
  const create = useMutation({
    mutationFn: async (siteSlug: string) => {
      const key =
        requestKey.current ??
        Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
      requestKey.current = key;
      const gift = await createWebsiteGift(api, siteSlug, key, {
        role: account.id,
        bankBin: account.bankBin,
        accountNumber: account.accountNumber,
        giverName: giverName.trim(),
        amount: Number(amount),
      });
      return { gift, key };
    },
  });
  const intent = create.data;
  const latest = useQuery({
    queryKey: ["website-gift-status", intent?.gift.id],
    queryFn: intent
      ? ({ signal }) => getWebsiteGiftStatus(api, intent.gift.id, intent.key, signal)
      : skipToken,
    initialData: intent ? { status: intent.gift.status } : undefined,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: (query) =>
      query.state.data?.status === "PENDING" || query.state.data?.status === "REVIEW"
        ? 10_000
        : false,
  });
  const status = latest.data?.status;

  function edit() {
    requestKey.current = null;
    create.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (slug && giverName.trim() && !create.isPending) create.mutate(slug);
  }

  const fieldClass =
    "min-h-11 w-full rounded-xl border border-[#e2c7b8] bg-white px-3 text-[#573b30]";
  const accountChanged =
    create.error instanceof ApiError && [404, 409, 422].includes(create.error.status);
  if (intent) {
    return (
      <div className="space-y-3">
        <div className="text-center">
          <p className="text-sm">{account.label}</p>
          <p className="mt-1 text-xl font-semibold">
            {formatCurrency(intent.gift.amount, language)}
          </p>
          <p role="status" className="mt-1 text-sm">
            {t(`website.status.${status ?? "PENDING"}`)}
          </p>
        </div>
        {status === "PENDING" && (
          <WeddingGiftCard
            accounts={[
              {
                ...account,
                qrUrl: intent.gift.qrImageUrl,
                transferContent: intent.gift.transferContent,
              },
            ]}
          />
        )}
        {(status === "PENDING" || status === "REVIEW") && (
          <div className="space-y-2 text-center text-sm">
            {latest.isError && <p role="alert">{t("website.statusCheckFailed")}</p>}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={latest.isFetching}
              onClick={() => void latest.refetch()}
            >
              {t("website.checkStatus")}
            </Button>
          </div>
        )}
        {(status === "EXPIRED" || status === "CANCELLED") && (
          <div className="flex justify-center">
            <Button type="button" variant="outline" onClick={edit}>
              {t("website.newQr")}
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="grid gap-4 rounded-2xl border border-[#ecd8c8] bg-white/60 p-4 sm:p-6"
    >
      <div>
        <p className="text-xs font-medium">{account.label}</p>
        <p className="mt-1 font-serif text-2xl font-semibold">{t("website.title")}</p>
        <p className="mt-1 text-sm">{t("website.formHelp")}</p>
      </div>
      <label className="grid gap-1 text-sm font-medium">
        {t("website.giverName")}
        <input
          className={fieldClass}
          type="text"
          autoComplete="name"
          required
          maxLength={150}
          value={giverName}
          disabled={create.isPending}
          onChange={(event) => {
            edit();
            setGiverName(event.target.value);
          }}
        />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        {t("website.amount")}
        <input
          className={fieldClass}
          type="number"
          inputMode="numeric"
          required
          min={websiteGiftAmount.min}
          max={websiteGiftAmount.max}
          step={1}
          value={amount}
          disabled={create.isPending}
          onChange={(event) => {
            edit();
            setAmount(event.target.value);
          }}
        />
      </label>
      {!slug && <p className="text-xs">{t("website.preview")}</p>}
      {create.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t(accountChanged ? "website.accountChanged" : "website.createFailed")}
        </p>
      )}
      <Button type="submit" disabled={!slug || !giverName.trim() || create.isPending}>
        {t(create.isPending ? "website.creating" : "website.create")}
      </Button>
    </form>
  );
}
