"use client";

import { use } from "react";
import { useTranslation } from "react-i18next";
import { env } from "@/core/config/env";
import { redirect } from "next/navigation";
import { GuestDashboard } from "@/features/guests";
import { PermissionGuard, usePermission } from "@/shared/components/permission-guard";
import { EmptyState } from "@/shared/feedback/empty-state";

export default function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = use(params);
  const { t } = useTranslation("weddingEditor");
  const { access } = usePermission();

  if (!env.multiReception && access && access.receptionIds == null) {
    redirect(
      `/weddings/${encodeURIComponent(weddingId)}/guests?reception=${encodeURIComponent(receptionId)}`,
    );
  }

  return (
    <PermissionGuard
      permission="GUEST_VIEW"
      fallback={
        <EmptyState
          title={t("pages.accessRestrictedTitle")}
          description={t("pages.accessRestrictedDescription")}
        />
      }
    >
      <GuestDashboard key={receptionId} weddingId={weddingId} />
    </PermissionGuard>
  );
}
