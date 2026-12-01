"use client";

import Link from "next/link";
import { ArrowRight, CalendarDays, CalendarHeart, MapPin } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { env } from "@/core/config/env";
import { useRuntime } from "@/core/config/runtime";
import { ErrorState } from "@/shared/feedback/error-state";
import { Button } from "@/shared/ui/button";
import { formatDate } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import { listReceptions, receptionKeys, type Reception } from "@/features/weddings/api/reception.api";
import { receptionPath } from "@/features/weddings/lib/reception-navigation";
import { InvitationManagement } from "./invitation-management";

export function InvitationEntry({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("invitations");
  const { api } = useRuntime();
  const receptions = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: env.multiReception,
  });

  if (
    !env.multiReception ||
    (!receptions.isPending && !receptions.isError && !receptions.data?.length)
  )
    return <InvitationManagement weddingId={weddingId} />;

  if (receptions.isPending)
    return (
      <p role="status" className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
        {t("receptionWorkspace.loading")}
      </p>
    );
  if (receptions.isError)
    return <ErrorState error={receptions.error} retry={() => void receptions.refetch()} />;

  const active = receptions.data.filter((reception) => reception.status === "ACTIVE");
  if (!active.length)
    return (
      <section className="rounded-2xl border border-dashed border-border bg-card p-6 text-center">
        <h2 className="font-display text-xl font-semibold text-foreground">
          {t("receptionWorkspace.noActiveTitle")}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
          {t("receptionWorkspace.noActiveDescription")}
        </p>
        <Button asChild variant="outline" className="mt-4">
          <Link href={receptionPath(weddingId)}>{t("receptionWorkspace.manageReceptions")}</Link>
        </Button>
      </section>
    );

  return <InvitationReceptionPicker weddingId={weddingId} receptions={active} />;
}

function InvitationReceptionPicker({
  weddingId,
  receptions,
}: {
  weddingId: string;
  receptions: Reception[];
}) {
  const { t } = useTranslation("invitations");
  const { language } = useLocale();

  return (
    <section className="space-y-5 rounded-3xl border border-[#eadfe0] bg-white p-5 shadow-sm sm:p-7">
      <header className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          {t("receptionWorkspace.eyebrow")}
        </p>
        <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {t("receptionWorkspace.chooseTitle")}
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {t("receptionWorkspace.chooseDescription")}
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {receptions.map((reception) => {
          const href = `${receptionPath(weddingId, reception.id)}/invitations`;
          const typeKey = `receptionWorkspace.types.${reception.type}`;
          const date = reception.startsAt
            ? formatDate(reception.startsAt, language, {
                dateStyle: "full",
                timeStyle: "short",
                timeZone: reception.timezone,
              })
            : t("receptionWorkspace.dateNotSet");
          const venue = [reception.venueName, reception.venueAddress].filter(Boolean).join(" · ");

          return (
            <article
              key={reception.id}
              className="flex min-h-full flex-col rounded-2xl border border-[#eee3e4] bg-[#fffafb] p-5 transition hover:border-primary/40 hover:shadow-sm"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <CalendarHeart className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-semibold text-foreground">{t(typeKey)}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{t("receptionWorkspace.individualInvite")}</p>
                </div>
              </div>

              <dl className="my-5 space-y-3 text-sm">
                <div className="flex items-start gap-2.5">
                  <CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("receptionWorkspace.dateLabel")}</dt>
                    <dd className="mt-0.5 font-medium text-foreground">{date}</dd>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("receptionWorkspace.venueLabel")}</dt>
                    <dd className="mt-0.5 break-words font-medium text-foreground">
                      {venue || t("receptionWorkspace.venueNotSet")}
                    </dd>
                  </div>
                </div>
              </dl>

              <Button asChild className="mt-auto min-h-11 w-full justify-between rounded-xl">
                <Link href={href}>
                  {t("receptionWorkspace.compose")}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </article>
          );
        })}
      </div>

      <p className="rounded-xl bg-[#fff4f6] px-4 py-3 text-sm leading-6 text-muted-foreground">
        {t("receptionWorkspace.multipleInviteNotice")}
      </p>
    </section>
  );
}
