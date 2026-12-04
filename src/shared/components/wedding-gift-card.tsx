"use client";

import { useState } from "react";
import Image from "next/image";
import { Copy, Heart, ImageDown, Landmark } from "lucide-react";
import { useTranslation } from "react-i18next";

export type WeddingGiftAccount = {
  id: string;
  label: string;
  qrUrl?: string | null;
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  transferContent?: string;
};

export function WeddingGiftCard({
  accounts,
  initialAccountId,
}: {
  accounts: WeddingGiftAccount[];
  initialAccountId?: string;
}) {
  const { t } = useTranslation("gifts");
  const [selected, setSelected] = useState(initialAccountId);
  const active = accounts.find((account) => account.id === selected) ?? accounts[0];
  if (!active) return null;
  return (
    <section
      className="relative isolate mx-auto w-full max-w-md overflow-hidden rounded-[1.5rem] border border-[#ecd8c8] bg-[#fffaf2] px-5 py-4 text-center text-[#573b30] shadow-sm sm:px-7"
      aria-label={t("qrPresentation.label")}
    >
      <Image
        src="/images/gifts/daisy-bow.png"
        width={260}
        height={70}
        alt=""
        draggable={false}
        className="pointer-events-none mx-auto mb-2 h-10 w-52 select-none object-contain"
      />
      <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#9d604c]">
        {t("qrPresentation.label")}
      </p>
      <h3 className="mt-2 font-serif text-[1.75rem] leading-tight text-[#8a4936]">
        {t("qrPresentation.title")}
      </h3>
      <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[#795f51]">
        {t("qrPresentation.thanks")}
      </p>
      {accounts.length > 1 && (
        <div
          className="mt-2 flex gap-1 rounded-xl border border-[#e8cdbd] bg-white/60 p-1"
          role="group"
          aria-label={t("qrPresentation.recipient")}
        >
          {accounts.map((account) => (
            <button
              key={account.id}
              type="button"
              aria-pressed={active.id === account.id}
              onClick={() => setSelected(account.id)}
              className={`min-h-10 min-w-0 flex-1 break-words rounded-lg px-3 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a45c44] ${active.id === account.id ? "bg-[#b7684e] text-white shadow-sm" : "text-[#79503e] hover:bg-[#f8e9db]"}`}
            >
              {account.label}
            </button>
          ))}
        </div>
      )}
      <GiftAccountDetails key={`${active.id}:${active.qrUrl ?? ""}`} account={active} />
      <div
        className="mt-2 flex items-center justify-center gap-3 text-[#be8169]"
        aria-hidden="true"
      >
        <span className="h-px w-12 bg-[#e8cdbd]" />
        <Heart className="size-4" />
        <span className="h-px w-12 bg-[#e8cdbd]" />
      </div>
      <p className="mt-2 font-serif text-base italic leading-6 text-[#8a604e]">
        {t("qrPresentation.footer")}
      </p>
    </section>
  );
}

function GiftAccountDetails({ account }: { account: WeddingGiftAccount }) {
  const { t } = useTranslation("gifts");
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState("");
  const [copyError, setCopyError] = useState(false);
  async function copy(value: string, field: string) {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(field);
    } catch {
      setCopyError(true);
    }
  }
  return (
    <div data-gift-qr-account={account.id}>
      <p className="mt-2 font-serif text-xl font-semibold">{account.label}</p>
      {account.qrUrl && !failed ? (
        <div className="mx-auto mt-2 w-full max-w-[192px] overflow-hidden rounded-xl border border-[#f0e4d9] bg-white p-3">
          <Image
            src={account.qrUrl}
            alt={t("giftQrAlt")}
            width={192}
            height={192}
            unoptimized
            onError={() => setFailed(true)}
            className="h-auto max-h-[30dvh] w-full object-contain"
          />
        </div>
      ) : (
        <p
          role="status"
          className="mt-2 rounded-xl border border-dashed border-[#dbc3b1] p-5 text-sm"
        >
          {t("qrPresentation.unavailable")}
        </p>
      )}
      {(account.bankName || account.accountName || account.accountNumber) && (
        <div className="mt-2 space-y-1 break-words text-sm">
          {account.bankName && (
            <p className="flex items-center justify-center gap-2 font-medium">
              <Landmark className="size-4 shrink-0" aria-hidden="true" />
              {account.bankName}
            </p>
          )}
          {account.accountName && <p className="font-semibold">{account.accountName}</p>}
          {account.accountNumber && (
            <p className="select-all break-all font-mono tracking-wider">{account.accountNumber}</p>
          )}
        </div>
      )}
      <div className="mt-2 grid gap-2">
        {account.qrUrl && !failed && (
          <a
            href={account.qrUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#b7684e] px-4 text-sm font-semibold text-white hover:bg-[#9a543d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a45c44]"
          >
            <ImageDown className="size-4" aria-hidden="true" />
            {t("qrPresentation.openImage")}
          </a>
        )}
        {account.accountNumber && (
          <button
            type="button"
            onClick={() => void copy(account.accountNumber ?? "", "account")}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d8af98] bg-white/50 px-4 text-sm font-medium hover:bg-[#f8e9db] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a45c44]"
          >
            <Copy className="size-4" aria-hidden="true" />
            {copied === "account" ? t("copied") : t("qrPresentation.copyAccount")}
          </button>
        )}
      </div>
      {account.transferContent && (
        <div className="mt-2 rounded-xl border border-[#ecdbce] bg-white/60 p-3 text-sm">
          <p className="text-xs text-[#795f51]">{t("qrPresentation.transferContent")}</p>
          <p className="mt-1 select-all break-all font-mono">{account.transferContent}</p>
          <button
            type="button"
            onClick={() => void copy(account.transferContent ?? "", "content")}
            className="mt-2 min-h-9 underline underline-offset-4"
          >
            {copied === "content" ? t("copied") : t("qrPresentation.copyContent")}
          </button>
        </div>
      )}
      <p role="status" className="mt-2 text-xs text-[#79503e]">
        {copyError ? t("copyFailed") : copied ? t("copied") : ""}
      </p>
    </div>
  );
}
