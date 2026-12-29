"use client";

import { use } from "react";
import Link from "next/link";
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
      <div className="mx-auto w-full max-w-[1160px] space-y-2">
        <div className="flex justify-end">
          <Link
            href={`/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/invitations`}
            className="text-xs font-medium text-muted-foreground underline-offset-4 transition hover:text-foreground hover:underline"
          >
            Mở trang Gửi thiệp →
          </Link>
        </div>
        <GuestDashboard key={receptionId} weddingId={weddingId} />
      </div>
    </PermissionGuard>
  );
}
