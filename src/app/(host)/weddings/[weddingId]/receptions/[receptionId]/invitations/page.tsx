"use client";

import { use } from "react";
import { useTranslation } from "react-i18next";
import { InvitationManagement } from "@/app/_components/invitation-management";
import { ReceptionInvitationsRsvpTabs } from "@/app/_components/reception-invitations-rsvp-tabs";
import { PermissionGuard } from "@/shared/components/permission-guard";
import { EmptyState } from "@/shared/feedback/empty-state";
export default function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = use(params);
  const { t } = useTranslation("weddingEditor");
  return (
    <PermissionGuard
      permission="INVITATION_SEND"
      fallback={
        <EmptyState
          title={t("pages.accessRestrictedTitle")}
          description={t("pages.accessRestrictedDescription")}
        />
      }
    >
      <section className="mx-auto w-full max-w-[1160px] space-y-4">
        <ReceptionInvitationsRsvpTabs
          weddingId={weddingId}
          receptionId={receptionId}
          active="invitations"
        />
        <div className="space-y-1">
          <h1 className="font-serif text-3xl">{t("pages.invitations.title")}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("pages.invitations.description")}
          </p>
        </div>
        <InvitationManagement weddingId={weddingId} />
      </section>
    </PermissionGuard>
  );
}
