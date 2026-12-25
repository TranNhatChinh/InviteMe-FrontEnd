"use client";

import { Check, Mail, MessageSquareText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/language-context";
import { formatNumber } from "@/i18n/format";
import { cn } from "@/shared/lib/utils";
import type { InvitationChannel } from "../api/invitation-messaging.api";

export type ChannelQuota = {
  limit: number | null;
  used: number;
  remaining: number | null;
  feature: string;
};

/** Compact 1-row channel toggle pills: Email & SMS with contact count + remaining quota. */
export function MessagingChannelSelector({
  channels,
  onToggleChannel,
  quotaFor,
  totalEmailContacts,
  totalSmsContacts,
  disabled,
}: {
  channels: readonly InvitationChannel[];
  onToggleChannel: (channel: InvitationChannel, checked: boolean) => void;
  quotaFor: (channel: InvitationChannel) => ChannelQuota | null;
  totalEmailContacts: number;
  totalSmsContacts: number;
  disabled: boolean;
}) {
  const { t } = useTranslation("invitations");
  const { language } = useLocale();

  const items: {
    channel: InvitationChannel;
    label: string;
    contacts: number;
    icon: typeof Mail;
    activeClass: string;
  }[] = [
    {
      channel: "EMAIL",
      label: "Email",
      contacts: totalEmailContacts,
      icon: Mail,
      activeClass:
        "border-sky-300 bg-sky-50 text-sky-900 ring-1 ring-sky-200 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
    },
    {
      channel: "SMS",
      label: "SMS",
      contacts: totalSmsContacts,
      icon: MessageSquareText,
      activeClass:
        "border-emerald-300 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
    },
  ];

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label={t("deliveryChannels")}
    >
      <span className="text-xs font-medium text-muted-foreground">
        {t("messagingUi.compact.sendVia")}
      </span>
      {items.map((item) => {
        const Icon = item.icon;
        const quota = quotaFor(item.channel);
        const included = channels.includes(item.channel);
        const lockedOut = quota?.remaining === 0 && !included;
        const pillDisabled = disabled || lockedOut;

        return (
          <label
            key={item.channel}
            data-testid={`channel-card-${item.channel.toLowerCase()}`}
            className={cn(
              "inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-xs font-semibold transition",
              included
                ? item.activeClass
                : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
              pillDisabled && "cursor-not-allowed opacity-55",
            )}
          >
            <input
              type="checkbox"
              className="sr-only"
              checked={included}
              disabled={pillDisabled}
              onChange={(event) => onToggleChannel(item.channel, event.target.checked)}
            />
            <span
              className={cn(
                "grid size-4 shrink-0 place-items-center rounded-full border",
                included
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-muted-foreground/40 bg-background",
              )}
              aria-hidden="true"
            >
              {included && <Check className="size-2.5" />}
            </span>
            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
            <span className="font-normal opacity-80 tabular-nums">
              · {formatNumber(item.contacts, language)}
              {quota && quota.remaining !== null
                ? ` (${t("messagingUi.compact.quotaShort", { remaining: formatNumber(quota.remaining, language) })})`
                : ""}
            </span>
          </label>
        );
      })}
      {channels.length === 0 && (
        <span role="alert" className="text-xs font-medium text-destructive">
          {t("selectAtLeastOneChannel")}
        </span>
      )}
    </div>
  );
}
