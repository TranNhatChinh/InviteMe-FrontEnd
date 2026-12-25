"use client";

import { Check, Mail, MessageSquareText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/language-context";
import { formatNumber } from "@/i18n/format";
import { cn } from "@/shared/lib/utils";
import type { ThankYouChannel } from "../lib/thank-you-readiness";

/** Compact 1-row channel toggle pills for Thank-You Email & SMS delivery. */
export function ThankYouChannelSelector({
  channels,
  onToggleChannel,
  emailReadyCount,
  smsReadyCount,
  disabled,
}: {
  channels: readonly string[];
  onToggleChannel: (channel: ThankYouChannel) => void;
  emailReadyCount: number;
  smsReadyCount: number;
  disabled: boolean;
}) {
  const { t } = useTranslation("thankYou");
  const { language } = useLocale();

  const items: {
    channel: ThankYouChannel;
    label: string;
    count: number;
    icon: typeof Mail;
    activeClass: string;
  }[] = [
    {
      channel: "EMAIL",
      label: "Email",
      count: emailReadyCount,
      icon: Mail,
      activeClass:
        "border-sky-300 bg-sky-50 text-sky-900 ring-1 ring-sky-200 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
    },
    {
      channel: "SMS",
      label: "SMS",
      count: smsReadyCount,
      icon: MessageSquareText,
      activeClass:
        "border-emerald-300 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
    },
  ];

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label={t("recipientPanel.channelsStep")}
    >
      <span className="text-xs font-medium text-muted-foreground">{t("compact.sendVia")}</span>
      {items.map((item) => {
        const Icon = item.icon;
        const included = channels.includes(item.channel);
        return (
          <label
            key={item.channel}
            data-testid={`thank-you-channel-${item.channel.toLowerCase()}`}
            className={cn(
              "inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-xs font-semibold transition",
              included
                ? item.activeClass
                : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
              disabled && "cursor-not-allowed opacity-55",
            )}
          >
            <input
              type="checkbox"
              className="sr-only"
              checked={included}
              disabled={disabled}
              onChange={() => onToggleChannel(item.channel)}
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
              · {formatNumber(item.count, language)}
            </span>
          </label>
        );
      })}
      {channels.length === 0 && (
        <span role="alert" className="text-xs font-medium text-destructive">
          {t("recipientPanel.chooseChannelHint")}
        </span>
      )}
    </div>
  );
}
