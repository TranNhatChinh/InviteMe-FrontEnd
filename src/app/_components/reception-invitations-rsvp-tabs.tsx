"use client";

import Link from "next/link";
import { ArrowLeft, BellRing, CalendarCheck2, Send, UserCheck } from "lucide-react";
import { useTranslation } from "react-i18next";

type MergedTab = "rsvp" | "invitations" | "waitlist" | "reminders";

export function ReceptionInvitationsRsvpTabs({
  weddingId,
  receptionId,
  active,
}: {
  weddingId: string;
  receptionId: string;
  active: MergedTab;
}) {
  const { t } = useTranslation("invitations");
  const base = `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}`;
  const tabs: { id: MergedTab; label: string; href: string; icon: typeof Send }[] = [
    { id: "rsvp", label: t("hub.receptionTabs.rsvp"), href: `${base}/rsvp`, icon: CalendarCheck2 },
    {
      id: "invitations",
      label: t("hub.receptionTabs.invitations"),
      href: `${base}/invitations`,
      icon: Send,
    },
    {
      id: "waitlist",
      label: t("hub.receptionTabs.waitlist"),
      href: `${base}/waitlist`,
      icon: UserCheck,
    },
    {
      id: "reminders",
      label: t("hub.receptionTabs.reminders"),
      href: `${base}/rsvp/reminders`,
      icon: BellRing,
    },
  ];

  return (
    <div
      data-rsvp-dashboard
      className="mx-auto mb-4 flex w-full max-w-[1160px] flex-wrap items-center justify-between gap-2 border-b border-border pb-3"
    >
      <nav
        aria-label={t("hub.receptionTabs.navLabel")}
        className="flex flex-wrap items-center gap-1 rounded-2xl bg-muted/60 p-1"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = active === tab.id;
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition sm:text-sm ${
                isActive
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:bg-background/60 hover:text-foreground"
              }`}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      <Link
        href={`${base}/guests`}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground underline-offset-4 transition hover:text-foreground hover:underline"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        <span>{t("hub.receptionTabs.backToGuests")}</span>
      </Link>
    </div>
  );
}
