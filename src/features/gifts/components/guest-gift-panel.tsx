"use client";
import { GiftCardsPreview } from "./gift-settings-panel";
import { WeddingGiftCard } from "@/shared/components/wedding-gift-card";
import { useQuery } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { useTranslation } from "react-i18next";
import { getGuestGiftPage } from "../api/gifts.api";

export function GuestGiftPanel({ token }: { token: string }) {
  const { t } = useTranslation("gifts");
  const { api } = useRuntime();
  const page = useQuery({
    queryKey: ["guest-gifts", token],
    queryFn: ({ signal }) => getGuestGiftPage(api, token, signal),
    refetchInterval: 10000,
  });
  if (page.isPending) return <p role="status">{t("loadingAccounts")}</p>;
  if (page.isError)
    return (
      <p role="alert" className="text-sm text-red-700">
        {t("loadFailed")}
      </p>
    );
  const data = page.data;
  if (data.mode === "MANUAL")
    return (
      <GiftCardsPreview
        settings={{
          mode: "MANUAL",
          recipients: data.manualQrCards.map((r) => ({
            role: r.role,
            enabled: true,
            bankBin: r.bankBin,
            accountNumber: r.accountNumber,
            accountName: r.accountName,
          })),
        }}
        banks={data.manualQrCards.map((r) => ({ bin: r.bankBin, name: r.bankName }))}
      />
    );
  if (data.mode === "UPLOADED")
    return (
      <GiftCardsPreview
        settings={{
          mode: "UPLOADED",
          recipients: data.uploadedQrCards.map((r) => ({ ...r, enabled: true })),
        }}
      />
    );
  return (
    <div className="space-y-4 text-left">
      <p className="text-sm text-muted-foreground">{t("instantQrHelp")}</p>
      {!data.qrEnabled ? (
        <p className="rounded-lg bg-muted p-3 text-sm">{t("qrUnavailable")}</p>
      ) : !data.qrCards.length ? (
        <p className="rounded-lg bg-muted p-3 text-sm">{t("noAccounts")}</p>
      ) : (
        <WeddingGiftCard
          accounts={data.qrCards.map((card) => ({
            id: card.account.id,
            label: card.account.label || card.account.accountName,
            qrUrl: card.qrImageUrl,
            bankName: card.account.bankName,
            accountName: card.account.accountName,
            accountNumber: card.account.accountNumber,
            transferContent: card.transferContent,
          }))}
        />
      )}
    </div>
  );
}
