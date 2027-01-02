"use client";

import { use } from "react";
import { useTranslation } from "react-i18next";
import { InvitationEntry } from "@/app/_components/invitation-entry";
import { PermissionGuard } from "@/shared/components/permission-guard";
import { EmptyState } from "@/shared/feedback/empty-state";

export default function Page({ params }: { params: Promise<{ weddingId: string }> }) {
  const { weddingId } = use(params);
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
      <InvitationEntry weddingId={weddingId} />
    </PermissionGuard>
  );
}
