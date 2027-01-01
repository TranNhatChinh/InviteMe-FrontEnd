"use client";

import type { FormEvent, RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Banknote,
  Check,
  Gift,
  Loader2,
  Minus,
  Plus,
  Search,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/lib/utils";
import { formatDate, formatNumber } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import type { DeskGuestSearchResult, ReceptionGift } from "../api/gifts.api";
import { DESK_ITEM_PRESET_KEYS } from "../utils/gift-desk-utils";
import { senderInitials } from "../lib/gift-hub-utils";

export type DeskMethod = "CASH" | "ITEM";
export type DeskGiver = {
  receptionInvitationId: string;
  giverGuestId?: string;
  name: string;
  side?: string;
} | null;

export function GiftDeskForm({
  formId,
  giverInputRef,
  method,
  giver,
  giverName,
  search,
  itemName,
  quantity,
  errors,
  isSaving,
  canSearchGuests,
  isSearchingGuests,
  guestSuggestions,
  guestGiftCounts,
  duplicateMatches,
  onMethodChange,
  onSelectGiver,
  onClearGiver,
  onGiverInputChange,
  onItemNameChange,
  onQuantityChange,
  onSubmit,
}: {
  formId: string;
  giverInputRef: RefObject<HTMLInputElement | null>;
  method: DeskMethod;
  giver: DeskGiver;
  giverName: string;
  search: string;
  itemName: string;
  quantity: string;
  errors: Record<string, string>;
  isSaving: boolean;
  canSearchGuests: boolean;
  isSearchingGuests: boolean;
  guestSuggestions: readonly DeskGuestSearchResult[];
  guestGiftCounts: ReadonlyMap<string, number>;
  duplicateMatches: readonly ReceptionGift[];
  onMethodChange: (method: DeskMethod) => void;
  onSelectGiver: (guest: DeskGuestSearchResult, fullName: string) => void;
  onClearGiver: () => void;
  onGiverInputChange: (value: string) => void;
  onItemNameChange: (value: string) => void;
  onQuantityChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  const { t } = useTranslation("gifts", { keyPrefix: "desk" });
  const { language } = useLocale();

  const describedBy = (key: string) => (errors[key] ? `${formId}-${key}-error` : undefined);
  const fieldError = (key: string) =>
    errors[key] ? (
      <p id={`${formId}-${key}-error`} className="text-xs font-medium text-destructive">
        {errors[key]}
      </p>
    ) : null;

  const parsedQty = Math.max(1, Math.min(1000, Number(quantity) || 1));
  const latestDuplicate = duplicateMatches[0];

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby={`${formId}-title`}
      className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-2xs"
      noValidate
    >
      <h2 id={`${formId}-title`} className="text-base font-semibold text-foreground">
        {t("formTitle")}
      </h2>

      {/* Method Segmented Control (Strictly CASH & ITEM only) */}
      <fieldset className="space-y-2">
        <legend className="sr-only">{t("method")}</legend>
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/70 p-1.5">
          {(["CASH", "ITEM"] as const).map((value) => {
            const active = method === value;
            return (
              <label
                key={value}
                className={cn(
                  "flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium transition-all",
                  "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  active
                    ? value === "CASH"
                      ? "bg-background text-rose-700 shadow-xs ring-1 ring-rose-200 dark:text-rose-300"
                      : "bg-background text-violet-700 shadow-xs ring-1 ring-violet-200 dark:text-violet-300"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name={`${formId}-method`}
                  aria-label={t(`methods.${value}`)}
                  className="sr-only"
                  checked={active}
                  onChange={() => onMethodChange(value)}
                />
                {value === "CASH" ? (
                  <Banknote className="size-4 shrink-0 lg:max-xl:hidden" aria-hidden="true" />
                ) : (
                  <Gift className="size-4 shrink-0 lg:max-xl:hidden" aria-hidden="true" />
                )}
                <span className="text-center leading-tight">{t(`methods.${value}`)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Giver Field with Debounced Guest Search */}
      <div className="space-y-2">
        <label htmlFor={`${formId}-giver`} className="block text-sm font-medium text-foreground">
          {t("giver")}
        </label>

        {giver ? (
          <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary-hover">
                {senderInitials(giver.name)}
              </span>
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-foreground">{giver.name}</p>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <UserCheck className="size-3 text-emerald-600" aria-hidden="true" />
                  <span>
                    {giver.side
                      ? t(`sides.${giver.side}`, { defaultValue: t("ui.fromGuestList") })
                      : t("ui.fromGuestList")}
                  </span>
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0 rounded-full text-xs"
              onClick={onClearGiver}
            >
              {t("changeGiver")}
            </Button>
          </div>
        ) : canSearchGuests ? (
          <div className="space-y-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                ref={giverInputRef}
                id={`${formId}-giver`}
                value={search || giverName}
                autoComplete="off"
                placeholder={t("ui.giverPlaceholder")}
                className="h-11 rounded-xl pl-10 pr-11"
                aria-describedby={describedBy("giver")}
                onChange={(event) => onGiverInputChange(event.target.value)}
              />
              {isSearchingGuests ? (
                <Loader2
                  className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
                  aria-hidden="true"
                />
              ) : (search || giverName).length > 0 ? (
                <button
                  type="button"
                  aria-label={t("ui.clearInput")}
                  onClick={() => onGiverInputChange("")}
                  className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {guestSuggestions.length > 0 && (
              <ul
                className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-background shadow-xs"
                role="listbox"
                aria-label={t("ui.guestSuggestions")}
              >
                {guestSuggestions.slice(0, 6).map((guest) => {
                  const fullName = [guest.honorific, guest.recipientName].filter(Boolean).join(" ");
                  const recordedCount = guestGiftCounts.get(guest.receptionInvitationId) ?? 0;
                  const sideLabel = t(`sides.${guest.side}`, { defaultValue: "" });
                  return (
                    <li key={guest.giverGuestId ?? guest.receptionInvitationId}>
                      <button
                        type="button"
                        className="flex min-h-11 w-full items-center justify-between gap-2.5 px-3.5 py-2 text-left text-sm transition hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                        onClick={() => onSelectGiver(guest, fullName)}
                      >
                        <span className="min-w-0 break-words font-medium text-foreground">
                          {fullName}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {recordedCount > 0 && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                              {t("ui.alreadyRecordedCount", {
                                count: formatNumber(recordedCount, language),
                              })}
                            </span>
                          )}
                          {sideLabel && (
                            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                              {sideLabel}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {!isSearchingGuests && search.trim().length >= 2 && guestSuggestions.length === 0 && (
              <p className="inline-flex items-center gap-1.5 rounded-lg bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground">
                <Sparkles className="size-3.5 shrink-0 text-primary-hover" aria-hidden="true" />
                <span>{t("ui.useCustomNameHint", { name: search.trim() })}</span>
              </p>
            )}
          </div>
        ) : (
          <Input
            ref={giverInputRef}
            id={`${formId}-giver`}
            value={giverName}
            autoComplete="off"
            placeholder={t("ui.giverPlaceholder")}
            className="h-11 rounded-xl"
            aria-describedby={describedBy("giver")}
            onChange={(event) => onGiverInputChange(event.target.value)}
          />
        )}
        {fieldError("giver")}
      </div>

      {/* Duplicate Guard Banner */}
      {latestDuplicate && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="font-semibold">
              {t("ui.duplicateWarningTitle", {
                count: formatNumber(duplicateMatches.length, language),
              })}
            </p>
            <p className="text-amber-900/90 dark:text-amber-200/90">
              {t("ui.duplicateWarningDetail", {
                method:
                  latestDuplicate.method === "ITEM"
                    ? latestDuplicate.itemName || t("methods.ITEM")
                    : t(`methods.${latestDuplicate.method}`, {
                        defaultValue: latestDuplicate.method,
                      }),
                time: formatDate(latestDuplicate.createdAt, language, {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              })}
            </p>
          </div>
        </div>
      )}

      {/* Method-Specific Inputs */}
      {method === "ITEM" ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <label htmlFor={`${formId}-item`} className="block text-sm font-medium text-foreground">
              {t("itemName")}
            </label>
            <Input
              id={`${formId}-item`}
              value={itemName}
              maxLength={150}
              placeholder={t("ui.itemPlaceholder")}
              className="h-11 rounded-xl"
              aria-describedby={describedBy("itemName")}
              onChange={(event) => onItemNameChange(event.target.value)}
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {DESK_ITEM_PRESET_KEYS.map((presetKey) => {
                const label = t(`ui.presets.${presetKey}`);
                const selected =
                  itemName.trim().toLocaleLowerCase("vi") === label.toLocaleLowerCase("vi");
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => onItemNameChange(label)}
                    className={cn(
                      "inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-xs font-medium transition sm:min-h-8",
                      selected
                        ? "border-violet-400 bg-violet-50 text-violet-800 dark:bg-violet-950/40 dark:text-violet-200"
                        : "border-border bg-background text-muted-foreground hover:border-violet-300 hover:text-foreground",
                    )}
                  >
                    {selected && <Check className="size-3" aria-hidden="true" />}
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            {fieldError("itemName")}
          </div>

          <div className="space-y-2">
            <label htmlFor={`${formId}-qty`} className="block text-sm font-medium text-foreground">
              {t("quantity")}
            </label>
            <div className="inline-flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 rounded-xl"
                aria-label={t("ui.decreaseQuantity")}
                disabled={parsedQty <= 1}
                onClick={() => onQuantityChange(String(Math.max(1, parsedQty - 1)))}
              >
                <Minus className="size-4" aria-hidden="true" />
              </Button>
              <Input
                id={`${formId}-qty`}
                inputMode="numeric"
                className="h-11 w-24 rounded-xl text-center font-semibold tabular-nums"
                value={quantity}
                aria-describedby={describedBy("quantity")}
                onChange={(event) => onQuantityChange(event.target.value.replace(/\D/g, ""))}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 rounded-xl"
                aria-label={t("ui.increaseQuantity")}
                disabled={parsedQty >= 1000}
                onClick={() => onQuantityChange(String(Math.min(1000, parsedQty + 1)))}
              >
                <Plus className="size-4" aria-hidden="true" />
              </Button>
            </div>
            {fieldError("quantity")}
          </div>
        </div>
      ) : null}

      {errors.form && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
        >
          {errors.form}
        </p>
      )}

      <Button
        type="submit"
        className="h-12 w-full rounded-xl text-sm font-semibold shadow-xs"
        disabled={isSaving}
      >
        {isSaving ? (
          <>
            <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
            {t("saving")}
          </>
        ) : (
          <>
            {method === "CASH" ? (
              <Banknote className="mr-2 size-4" aria-hidden="true" />
            ) : (
              <Gift className="mr-2 size-4" aria-hidden="true" />
            )}
            {t(`submit.${method}`)}
          </>
        )}
      </Button>
    </form>
  );
}
