import { OverviewAccessRestricted, WeddingOverview } from "@/features/weddings";
import { PermissionGuard } from "@/shared/components/permission-guard";

export default async function Page({ params }: { params: Promise<{ weddingId: string }> }) {
  const { weddingId } = await params;
  return (
    <PermissionGuard permission="WEDDING_VIEW" fallback={<OverviewAccessRestricted />}>
      <WeddingOverview weddingId={weddingId} />
    </PermissionGuard>
  );
}
