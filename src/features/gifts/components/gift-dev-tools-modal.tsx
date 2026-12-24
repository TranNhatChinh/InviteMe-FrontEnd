"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FlaskConical, QrCode, Send } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { formatCurrency } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import { decodeVietQrImage } from "../utils/parse-vietqr";
import { DemoGiftPanel } from "./demo-gift-panel";
import type { GiftBankAccount } from "../api/gifts.api";
import type { GiftLedgerItem } from "../lib/gift-hub-utils";

export function GiftDevToolsModal({
  open,
  weddingId,
  accounts,
  pendingGifts,
  sendingWebhook,
  onClose,
  onSendWebhook,
}: {
  open: boolean;
  weddingId: string;
  accounts: readonly GiftBankAccount[];
  pendingGifts: readonly GiftLedgerItem[];
  sendingWebhook: boolean;
  onClose: () => void;
  onSendWebhook: (payload: { accountId: string; content: string; amount: number }) => void;
}) {
  const { t } = useTranslation("gifts");
  const { language } = useLocale();
  const [section, setSection] = useState<"webhook" | "demo">("webhook");
  const [transferAccountId, setTransferAccountId] = useState("");
  const [transferContent, setTransferContent] = useState("");
  const [transferAmount, setTransferAmount] = useState("500000");
  const [qrScanStatus, setQrScanStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleQrFile(file: File | Blob) {
    try {
      const parsed = await decodeVietQrImage(file);
      const matched = accounts.find(
        (acc) =>
          parsed.accountNumber &&
          acc.accountNumber === parsed.accountNumber &&
          (!parsed.bankBin || acc.bankBin === parsed.bankBin),
      );
      if (matched) setTransferAccountId(matched.id);
      if (parsed.content) setTransferContent(parsed.content);
      if (parsed.amount) setTransferAmount(parsed.amount);
      setQrScanStatus({
        ok: true,
        text: `Đã đọc QR${matched ? ` · ${matched.bankName} ${matched.accountNumber}` : ""}${
          parsed.content ? ` · Nội dung: ${parsed.content}` : ""
        }${parsed.amount ? ` · ${parsed.amount}đ` : ""}`,
      });
    } catch (err) {
      setQrScanStatus({
        ok: false,
        text: err instanceof Error ? err.message : "Không đọc được mã QR từ ảnh.",
      });
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={t("hub.devTools.title")}>
      <div className="space-y-4">
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
          <FlaskConical className="mt-0.5 size-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>{t("hub.devTools.notice")}</span>
        </p>

        <div className="flex gap-1.5 rounded-xl bg-muted/60 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setSection("webhook")}
            className={`flex-1 rounded-lg px-3 py-1.5 transition ${
              section === "webhook"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("hub.devTools.webhookTab")}
          </button>
          <button
            type="button"
            onClick={() => setSection("demo")}
            className={`flex-1 rounded-lg px-3 py-1.5 transition ${
              section === "demo"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("hub.devTools.demoTab")}
          </button>
        </div>

        {section === "webhook" ? (
          <form
            className="space-y-4"
            onPaste={(event) => {
              const imageItem = Array.from(event.clipboardData.items).find((item) =>
                item.type.startsWith("image/"),
              );
              const file = imageItem?.getAsFile();
              if (file) {
                event.preventDefault();
                void handleQrFile(file);
              }
            }}
            onSubmit={(event) => {
              event.preventDefault();
              const amount = Number(transferAmount);
              if (!transferAccountId || !Number.isFinite(amount) || amount <= 0) return;
              onSendWebhook({
                accountId: transferAccountId,
                content: transferContent.trim(),
                amount,
              });
            }}
          >
            <label
              className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/30 p-3 text-center text-xs text-muted-foreground hover:border-primary hover:bg-muted/50"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const file = event.dataTransfer.files?.[0];
                if (file) void handleQrFile(file);
              }}
            >
              <QrCode className="size-4 text-primary" aria-hidden="true" />
              <span className="font-medium text-foreground">{t("hub.devTools.dropQrTitle")}</span>
              <span>{t("hub.devTools.dropQrHint")}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleQrFile(file);
                  event.target.value = "";
                }}
              />
            </label>

            {qrScanStatus && (
              <p
                className={`rounded-lg px-3 py-2 text-xs ${
                  qrScanStatus.ok
                    ? "bg-emerald-500/10 text-emerald-700"
                    : "bg-destructive/10 text-destructive"
                }`}
              >
                {qrScanStatus.text}
              </p>
            )}

            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">{t("recipientAccount")}</span>
              <select
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
                value={transferAccountId}
                onChange={(event) => setTransferAccountId(event.target.value)}
                required
              >
                <option value="">{t("chooseAccount")}</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.bankName} · {acc.accountNumber} ({acc.label || acc.accountName})
                    {acc.bankHubLinked ? " · SePay" : ""}
                  </option>
                ))}
              </select>
            </label>

            {pendingGifts.length > 0 && (
              <label className="grid gap-1.5 text-sm">
                <span className="font-medium">{t("hub.devTools.pickPending")}</span>
                <select
                  className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
                  defaultValue=""
                  onChange={(event) => {
                    const selected = pendingGifts.find((g) => g.id === event.target.value);
                    if (!selected) return;
                    if (selected.code) setTransferContent(selected.code);
                    if (selected.amountExpected) setTransferAmount(String(selected.amountExpected));
                  }}
                >
                  <option value="">{t("hub.devTools.pickPendingPlaceholder")}</option>
                  {pendingGifts.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.giverName} · {g.code}
                      {g.amountExpected ? ` · ${formatCurrency(g.amountExpected, language)}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">{t("qrPresentation.transferContent")}</span>
              <input
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
                placeholder="IM-..."
                value={transferContent}
                onChange={(event) => setTransferContent(event.target.value)}
                required
              />
            </label>

            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">{t("hub.record.amountLabel")}</span>
              <input
                type="number"
                min={1000}
                step={1000}
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
                value={transferAmount}
                onChange={(event) => setTransferAmount(event.target.value)}
                required
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                {t("confirmEnvelopeCancel")}
              </Button>
              <Button type="submit" size="sm" disabled={sendingWebhook || accounts.length === 0}>
                <Send className="mr-1.5 size-3.5" aria-hidden="true" />
                {sendingWebhook ? t("hub.devTools.sending") : t("hub.devTools.sendWebhook")}
              </Button>
            </div>
          </form>
        ) : (
          <div className="pt-1">
            <DemoGiftPanel weddingId={weddingId} compact />
          </div>
        )}
      </div>
    </Modal>
  );
}
