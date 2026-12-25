"use client";

import type { ReactNode } from "react";
import { LoaderCircle, Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { toMarks } from "../lib/thank-you-pronouns";

type DuplicateGroupMember = {
  id: string;
  recipientName: string;
  receptionName?: string | null;
  email?: string | null;
};

export function ThankYouConfirmModal({
  open,
  onClose,
  preparingSend,
  effectiveRecipientCount,
  sendChannels,
  duplicateContactGroups,
  duplicateStrategy,
  onDuplicateStrategyChange,
  duplicateSourceChoice,
  onDuplicateSourceChoiceChange,
  pronounNotices,
  content,
  smsPreviewText,
  smsPreviewMaxSegments,
  selectedGuestNames,
  confirmedReceptionsEnded,
  onConfirmedReceptionsEndedChange,
  onConfirmAndSend,
}: {
  open: boolean;
  onClose: () => void;
  preparingSend: boolean;
  effectiveRecipientCount: number;
  sendChannels: readonly string[];
  duplicateContactGroups: ReadonlyArray<{
    key: string;
    members: readonly DuplicateGroupMember[];
  }>;
  duplicateStrategy: "SINGLE" | "SEPARATE";
  onDuplicateStrategyChange: (strategy: "SINGLE" | "SEPARATE") => void;
  duplicateSourceChoice: Readonly<Record<string, string>>;
  onDuplicateSourceChoiceChange: (groupKey: string, guestId: string) => void;
  pronounNotices: ReactNode;
  content: string;
  smsPreviewText?: string;
  smsPreviewMaxSegments?: number;
  selectedGuestNames: readonly string[];
  confirmedReceptionsEnded: boolean;
  onConfirmedReceptionsEndedChange: (checked: boolean) => void;
  onConfirmAndSend: () => void;
}) {
  const { t } = useTranslation("thankYou");

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!preparingSend) onClose();
      }}
      title={t("reviewSendTitle")}
      description={t("reviewSendDescription")}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/80 bg-muted/30 p-3.5 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">{t("flow.confirmRecipientsLabel")}</p>
            <p className="mt-0.5 font-semibold text-foreground">
              {t("audienceCount", { count: effectiveRecipientCount })}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("flow.confirmChannelsLabel")}</p>
            <p className="mt-0.5 font-semibold text-foreground">{sendChannels.join(" + ")}</p>
          </div>
        </div>

        {duplicateContactGroups.length > 0 && (
          <div
            data-testid="thank-you-duplicate-decision"
            className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950"
          >
            <p className="font-semibold">
              {t("duplicates.detectedTitle", { count: duplicateContactGroups.length })}
            </p>
            <p className="leading-relaxed">{t("duplicates.detectedHint")}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${duplicateStrategy === "SINGLE" ? "border-primary bg-white font-medium" : "border-amber-200 bg-white/60"}`}
              >
                <input
                  type="radio"
                  name="thank-you-duplicate-strategy"
                  checked={duplicateStrategy === "SINGLE"}
                  onChange={() => onDuplicateStrategyChange("SINGLE")}
                  className="mt-0.5 accent-primary"
                />
                <span>{t("duplicates.strategySingle")}</span>
              </label>
              <label
                className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${duplicateStrategy === "SEPARATE" ? "border-primary bg-white font-medium" : "border-amber-200 bg-white/60"}`}
              >
                <input
                  type="radio"
                  name="thank-you-duplicate-strategy"
                  checked={duplicateStrategy === "SEPARATE"}
                  onChange={() => onDuplicateStrategyChange("SEPARATE")}
                  className="mt-0.5 accent-primary"
                />
                <span>{t("duplicates.strategySeparate")}</span>
              </label>
            </div>
            {duplicateStrategy === "SINGLE" && (
              <div className="space-y-2 pt-1">
                {duplicateContactGroups.map((group) => {
                  const chosenId =
                    group.members.find((m) => m.id === duplicateSourceChoice[group.key])?.id ??
                    group.members[0]?.id ??
                    "";
                  return (
                    <div
                      key={group.key}
                      className="space-y-1.5 rounded-lg border border-amber-200 bg-white p-2.5"
                    >
                      <p className="font-medium text-foreground">
                        {t("duplicates.chooseSourceFor", {
                          names: group.members.map((m) => m.recipientName).join(" / "),
                        })}
                      </p>
                      <select
                        aria-label={t("duplicates.sourceSelectAria")}
                        value={chosenId}
                        onChange={(event) =>
                          onDuplicateSourceChoiceChange(group.key, event.target.value)
                        }
                        className="h-9 w-full rounded-md border bg-background px-2.5 text-xs text-foreground"
                      >
                        {group.members.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.recipientName}
                            {member.receptionName ? ` — ${member.receptionName}` : ""}
                            {member.email ? ` (${member.email})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950">
          {t("flow.confirmOnceWarning")}
        </p>

        {pronounNotices}

        {sendChannels.includes("EMAIL") && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">
              {t("flow.confirmEmailPreview")}
            </p>
            <div className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl border bg-muted/25 p-3.5 text-xs leading-6">
              {toMarks(content)
                .replaceAll("{{GuestName}}", t("illustrativeGuest"))
                .replaceAll("{{GiftThanks}}", t("giftThanksPreview"))}
            </div>
            <p className="text-[11px] text-muted-foreground">{t("reviewPersonalization")}</p>
          </div>
        )}

        {sendChannels.includes("SMS") && smsPreviewText && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">
              {t("flow.confirmSmsPreview")}
            </p>
            <div className="rounded-xl border bg-muted/25 p-3 text-xs">
              <p className="whitespace-pre-wrap break-words">{smsPreviewText}</p>
              {smsPreviewMaxSegments !== undefined && (
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  {t("smsMaxSegments", { count: smsPreviewMaxSegments })}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="max-h-24 overflow-y-auto rounded-xl border bg-background p-2.5 text-xs leading-relaxed text-muted-foreground">
          {selectedGuestNames.join(", ")}
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-primary/25 bg-primary/[0.04] p-3 text-xs sm:text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            checked={confirmedReceptionsEnded}
            disabled={preparingSend}
            onChange={(event) => onConfirmedReceptionsEndedChange(event.target.checked)}
          />
          <span>{t("confirmReceptionsEnded")}</span>
        </label>

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={preparingSend} onClick={onClose}>
            {t("cancelSend")}
          </Button>
          <Button
            type="button"
            disabled={preparingSend || !confirmedReceptionsEnded}
            onClick={onConfirmAndSend}
          >
            {preparingSend ? (
              <LoaderCircle className="mr-1.5 size-4 animate-spin" />
            ) : (
              <Send className="mr-1.5 size-4" />
            )}
            {t("confirmApproveAndSend")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
