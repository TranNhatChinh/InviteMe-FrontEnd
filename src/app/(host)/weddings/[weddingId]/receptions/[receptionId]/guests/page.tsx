import { GuestDashboard } from "@/features/guests";
import { PermissionGuard } from "@/shared/components/permission-guard";
import { SharedGuestQuota } from "@/features/plans";
import { EmptyState } from "@/shared/feedback/empty-state";

export default async function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return (
    <PermissionGuard
      permission="GUEST_VIEW"
      fallback={
        <EmptyState
          title="Không có quyền xem khách mời"
          description="Bạn chưa được cấp quyền truy cập mục này."
        />
      }
    >
      <SharedGuestQuota weddingId={weddingId} />
      <GuestDashboard key={`${weddingId}:${receptionId}`} weddingId={weddingId} />
    </PermissionGuard>
  );
}
