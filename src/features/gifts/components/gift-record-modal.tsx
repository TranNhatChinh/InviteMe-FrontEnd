"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Banknote, Gift, Landmark } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { formatCurrency } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import type { RecordGiftInput } from "../api/gifts.api";
import { QUICK_GIFT_AMOUNTS } from "../lib/gift-hub-utils";

type ReceptionOption = { id: string; name: string; status: "ACTIVE" | "DELETING" | "FINALIZED" };
type ManualMethod = "CASH" | "TRANSFER" | "ITEM";

export function GiftRecordModal({
  open,
  receptions,
  pending,
  onClose,
  onSubmit,
}: {
  open: boolean;
  receptions: readonly ReceptionOption[];
  pending: boolean;
  onClose: () => void;
  onSubmit: (payload: { input: RecordGiftInput; receptionId?: string }) => void;
}) {
  const { t } = useTranslation("gifts");
  const { language } = useLocale();
  const [method, setMethod] = useState<ManualMethod>("CASH");
  const [receptionId, setReceptionId] = useState("");
  const [giverName, setGiverName] = useState("");
  const [amount, setAmount] = useState("");
  const [itemName, setItemName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [localError, setLocalError] = useState("");

  const activeReceptions = receptions.filter((r) => r.status !== "DELETING");

  function resetAndClose() {
    setLocalError("");
    onClose();
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLocalError("");
    const cleanName = giverName.trim();
    if (!cleanName) {
      setLocalError(t("hub.record.giverRequired"));
      return;
    }

    if (method === "ITEM") {
      const cleanItem = itemName.trim();
      if (!cleanItem) {
        setLocalError(t("desk.errors.itemName"));
        return;
      }
      const qty = Number(quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 1000) {
        setLocalError(t("desk.errors.quantity"));
        return;
      }
      onSubmit({
        input: { method: "ITEM", giverName: cleanName, itemName: cleanItem, quantity: qty },
        receptionId: receptionId || undefined,
      });
      return;
    }

    const parsedAmount = Number(amount.replace(/\D/g, ""));
    if (!Number.isSafeInteger(parsedAmount) || parsedAmount < 1000 || parsedAmount > 100_000_000) {
      setLocalError(t("confirmEnvelopeAmountError"));
      return;
    }

    onSubmit({
      input:
        method === "CASH"
          ? { method: "CASH", giverName: cleanName, amount: parsedAmount }
          : { method: "TRANSFER", giverName: cleanName, amount: parsedAmount },
      receptionId: receptionId || undefined,
    });
  }

  return (
    <Modal open={open} onClose={resetAndClose} title={t("hub.record.title")}>
      <form className="space-y-4" onSubmit={handleSubmit}>
        {/* Method Segmented Picker */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "CASH" as const, icon: Banknote, label: t("hub.methods.CASH") },
              { id: "TRANSFER" as const, icon: Landmark, label: t("hub.methods.TRANSFER") },
              { id: "ITEM" as const, icon: Gift, label: t("hub.methods.ITEM") },
            ] as const
          ).map((option) => {
            const Icon = option.icon;
            const active = method === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setMethod(option.id);
                  setLocalError("");
                }}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-medium transition ${
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                <Icon className="size-4" aria-hidden="true" />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>

        {activeReceptions.length > 0 && (
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">{t("hub.record.receptionLabel")}</span>
            <select
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
              value={receptionId}
              onChange={(event) => setReceptionId(event.target.value)}
            >
              <option value="">{t("hub.record.receptionOptional")}</option>
              {activeReceptions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">{t("hub.record.giverLabel")} *</span>
          <input
            className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
            placeholder={t("hub.record.giverPlaceholder")}
            value={giverName}
            onChange={(event) => setGiverName(event.target.value)}
            required
            maxLength={120}
          />
        </label>

        {method === "ITEM" ? (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_6rem]">
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">{t("desk.itemName")} *</span>
              <input
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
                placeholder={t("hub.record.itemPlaceholder")}
                value={itemName}
                onChange={(event) => setItemName(event.target.value)}
                required
                maxLength={120}
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">{t("desk.quantity")}</span>
              <input
                type="number"
                min={1}
                max={1000}
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </label>
          </div>
        ) : (
          <div className="space-y-2">
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">{t("hub.record.amountLabel")} *</span>
              <input
                type="number"
                min={1000}
                step={1000}
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
                placeholder="1000000"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_GIFT_AMOUNTS.map((preset) => {
                const active = amount === String(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmount(String(preset))}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums transition ${
                      active
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    {formatCurrency(preset, language)}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {localError && (
          <p
            role="alert"
            className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {localError}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={resetAndClose}>
            {t("confirmEnvelopeCancel")}
          </Button>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? t("saving") : t("hub.actions.recordGift")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
