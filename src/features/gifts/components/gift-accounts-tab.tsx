"use client";

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, Eye, Landmark, Link2, ShieldCheck, Sparkles, User } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { WeddingGiftCard } from "@/shared/components/wedding-gift-card";
import { manualGiftQrUrl } from "@/shared/api/invitation-gift-settings";
import type { GiftBankAccount } from "../api/gifts.api";
import { mapAccountsByRole, maskAccountNumber, type GiftAccountRole } from "../lib/gift-hub-utils";

export function GiftAccountsTab({
  accounts,
  editable,
  qrEnabled,
  openingHub,
  syncingHub,
  savingDisplay,
  onLinkBankHub,
  onManageLinked,
  onOpenUnlinkedModal,
  onToggleDisplay,
}: {
  accounts: readonly GiftBankAccount[];
  editable: boolean;
  qrEnabled: boolean;
  openingHub: boolean;
  syncingHub: boolean;
  savingDisplay: boolean;
  onLinkBankHub: () => void;
  onManageLinked: (role: GiftAccountRole, account: GiftBankAccount) => void;
  onOpenUnlinkedModal: (role: GiftAccountRole, existing?: GiftBankAccount) => void;
  onToggleDisplay: (account: GiftBankAccount, nextShow: boolean) => void;
}) {
  const { t } = useTranslation("gifts");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const roleAccounts = useMemo(() => mapAccountsByRole(accounts), [accounts]);

  const previewAccounts = useMemo(() => {
    if (!qrEnabled) return [];
    const visible = accounts.filter((acc) => acc.showInInvitation);
    const source = visible.length > 0 ? visible : accounts;
    return source.map((acc) => ({
      id: acc.id,
      label: acc.label || acc.accountName,
      qrUrl: manualGiftQrUrl(acc.bankBin, acc.accountNumber, acc.accountName),
      bankName: acc.bankName,
      accountName: acc.accountName,
      accountNumber: acc.accountNumber,
    }));
  }, [accounts, qrEnabled]);

  async function copyAccountNumber(account: GiftBankAccount) {
    try {
      await navigator.clipboard.writeText(account.accountNumber);
      setCopiedId(account.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === account.id ? null : current));
      }, 2000);
    } catch {
      /* Clipboard may be restricted in non-HTTPS contexts. */
    }
  }

  return (
    <div
      className={
        qrEnabled ? "grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]" : "space-y-4"
      }
    >
      {/* LEFT COLUMN: Bride & Groom Account Cards */}
      <div className="space-y-4">
        <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/40 p-4 text-xs leading-relaxed text-emerald-950">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <p className="font-semibold">{t("hub.accounts.trustTitle")}</p>
              <p className="mt-0.5 text-emerald-900/80">{t("hub.accounts.trustDescription")}</p>
            </div>
          </div>
        </div>

        {(["BRIDE", "GROOM"] as const).map((role) => {
          const roleLabel = role === "BRIDE" ? t("bride") : t("groom");
          const linked = roleAccounts[role].linked;
          const unlinked = roleAccounts[role].unlinked;

          return (
            <article
              key={role}
              className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xs"
            >
              <header className="flex items-center justify-between gap-2 border-b border-border/80 bg-muted/25 px-5 py-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <span className="grid size-7 place-items-center rounded-full bg-primary/10 text-primary">
                    <User className="size-3.5" aria-hidden="true" />
                  </span>
                  <span>{roleLabel}</span>
                </div>
                <span className="text-xs text-muted-foreground">
                  {linked
                    ? t("hub.accounts.autoReady")
                    : unlinked
                      ? t("hub.accounts.manualReady")
                      : t("hub.accounts.notConfigured")}
                </span>
              </header>

              <div className="divide-y divide-border/80 p-5">
                {/* SePay Linked Slot */}
                <div className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-foreground">
                        {t("hub.accounts.linkedTitle")}
                      </p>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <Link2 className="size-3" aria-hidden="true" />
                        {t("bankHub.autoConfirmed")}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>
                        {linked
                          ? `${linked.bankName} · ${linked.accountName} · ${maskAccountNumber(linked.accountNumber)}`
                          : t("hub.accounts.linkedEmpty")}
                      </span>
                      {linked && (
                        <button
                          type="button"
                          onClick={() => void copyAccountNumber(linked)}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                        >
                          {copiedId === linked.id ? (
                            <>
                              <Check className="size-3" aria-hidden="true" />
                              {t("copied")}
                            </>
                          ) : (
                            <>
                              <Copy className="size-3" aria-hidden="true" />
                              {t("hub.accounts.copyStk")}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{t("hub.accounts.linkedHint")}</p>
                    {linked && editable && qrEnabled && (
                      <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
                        <input
                          type="checkbox"
                          className="size-3.5 accent-primary"
                          checked={linked.showInInvitation}
                          disabled={savingDisplay}
                          onChange={(event) => onToggleDisplay(linked, event.target.checked)}
                        />
                        <span>{t("showAccountQr")}</span>
                      </label>
                    )}
                  </div>

                  {editable && (
                    <div className="shrink-0">
                      {linked ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="rounded-full"
                          onClick={() => onManageLinked(role, linked)}
                        >
                          {t("hub.accounts.manage")}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          className="rounded-full"
                          disabled={openingHub || syncingHub}
                          onClick={onLinkBankHub}
                        >
                          {openingHub
                            ? t("bankHub.opening")
                            : syncingHub
                              ? t("bankHub.syncing")
                              : t("hub.accounts.linkNow")}
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* Manual Unlinked Slot */}
                <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-foreground">
                        {t("hub.accounts.unlinkedTitle")}
                      </p>
                      <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-700">
                        <Landmark className="size-3" aria-hidden="true" />
                        {t("hub.accounts.manualBadge")}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>
                        {unlinked
                          ? `${unlinked.bankName} · ${unlinked.accountName} · ${maskAccountNumber(unlinked.accountNumber)}`
                          : t("hub.accounts.notConfigured")}
                      </span>
                      {unlinked && (
                        <button
                          type="button"
                          onClick={() => void copyAccountNumber(unlinked)}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                        >
                          {copiedId === unlinked.id ? (
                            <>
                              <Check className="size-3" aria-hidden="true" />
                              {t("copied")}
                            </>
                          ) : (
                            <>
                              <Copy className="size-3" aria-hidden="true" />
                              {t("hub.accounts.copyStk")}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t("hub.accounts.unlinkedHint")}
                    </p>
                    {unlinked && editable && qrEnabled && (
                      <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
                        <input
                          type="checkbox"
                          className="size-3.5 accent-primary"
                          checked={unlinked.showInInvitation}
                          disabled={savingDisplay}
                          onChange={(event) => onToggleDisplay(unlinked, event.target.checked)}
                        />
                        <span>{t("showAccountQr")}</span>
                      </label>
                    )}
                  </div>

                  {editable && (
                    <div className="shrink-0">
                      {unlinked ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="rounded-full"
                          onClick={() => onOpenUnlinkedModal(role, unlinked)}
                        >
                          {t("hub.accounts.edit")}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="rounded-full"
                          onClick={() => onOpenUnlinkedModal(role)}
                        >
                          {t("hub.accounts.setup")}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* RIGHT COLUMN: Sticky Live Guest QR Preview */}
      {qrEnabled && (
        <aside className="space-y-3 xl:sticky xl:top-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <Eye className="size-3.5 text-primary" aria-hidden="true" />
            <span>{t("hub.accounts.livePreviewTitle")}</span>
          </div>

          {previewAccounts.length > 0 ? (
            <div className="space-y-3">
              <WeddingGiftCard accounts={previewAccounts} />
              <p className="rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-center text-xs text-muted-foreground">
                {t("hub.accounts.livePreviewHint")}
              </p>
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-border bg-card px-5 py-12 text-center">
              <Sparkles className="mx-auto size-8 text-muted-foreground/40" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-semibold text-foreground">
                {t("hub.accounts.emptyPreviewTitle")}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {t("hub.accounts.emptyPreviewHint")}
              </p>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
