"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCurrentUser } from "@/features/auth";
import { useRuntime } from "@/core/config/runtime";
import { SavedInvitation, getInvitationDesign } from "@/features/template-studio";
import { InvitationMessaging } from "@/features/invitations";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { Button } from "@/shared/ui/button";
import { ReceptionDesignCopy } from "./reception-design-copy";

export function InvitationManagement({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("invitations");
  const { api } = useRuntime();
  const { user } = useCurrentUser();
  const { language } = useLocale();
  const scope = useReceptionScope();
  const selectedReception = scope?.weddingId === weddingId ? scope : null;
  const design = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  return (
    <>
      {selectedReception && (
        <section className="flex flex-col gap-4 rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              {t("receptionWorkspace.current")}
            </p>
            <h2 className="mt-1 font-display text-xl font-semibold text-foreground">
              {selectedReception.type
                ? t(`receptionWorkspace.types.${selectedReception.type}`)
                : t("receptionWorkspace.loading")}
            </h2>
            <div className="mt-3 flex flex-col gap-x-5 gap-y-2 text-sm text-muted-foreground sm:flex-row sm:flex-wrap">
              <p className="flex items-start gap-2">
                <CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                {selectedReception.startsAt
                  ? formatDate(selectedReception.startsAt, language, {
                      dateStyle: "full",
                      timeStyle: "short",
                      timeZone: selectedReception.timezone ?? "Asia/Ho_Chi_Minh",
                    })
                  : t("receptionWorkspace.dateNotSet")}
              </p>
              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                {[selectedReception.venueName, selectedReception.venueAddress]
                  .filter(Boolean)
                  .join(" · ") || t("receptionWorkspace.venueNotSet")}
              </p>
            </div>
          </div>
          <Button asChild variant="outline" className="min-h-11 shrink-0 rounded-xl">
            <Link href={`/weddings/${encodeURIComponent(weddingId)}/invitations`}>
              {t("receptionWorkspace.chooseAnother")}
            </Link>
          </Button>
        </section>
      )}
      <ReceptionDesignCopy weddingId={weddingId} />
      <SavedInvitation weddingId={weddingId} />
      <InvitationMessaging
        key={`${weddingId}:${user?.id ?? "session"}`}
        weddingId={weddingId}
        storageUserId={user?.id}
        isPublished={design.data?.status === "PUBLISHED"}
      />
    </>
  );
}
