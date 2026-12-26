"use client";

import { use } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { InvitationManagement } from "@/app/_components/invitation-management";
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
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="space-y-1">
            <h1 className="font-serif text-3xl">{t("pages.invitations.title")}</h1>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {t("pages.invitations.description")}
            </p>
          </div>
          <Link
            href={`/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/guests`}
            className="text-xs font-medium text-muted-foreground underline-offset-4 transition hover:text-foreground hover:underline"
          >
            ← Về Khách mời
          </Link>
        </div>
        <InvitationManagement weddingId={weddingId} />
      </section>
    </PermissionGuard>
  );
}
