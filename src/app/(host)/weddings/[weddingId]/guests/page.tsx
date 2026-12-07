import { GuestDashboard } from "@/features/guests";
import { PermissionGuard } from "@/shared/components/permission-guard";
import { EmptyState } from "@/shared/feedback/empty-state";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ weddingId: string }>;
  searchParams: Promise<{ reception?: string }>;
}) {
  const [{ weddingId }, { reception }] = await Promise.all([params, searchParams]);
  const initialReceptionId =
    typeof reception === "string" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(reception)
      ? reception
      : undefined;
  return (
    <PermissionGuard
      permission="GUEST_VIEW"
      fallback={
        <EmptyState
          title="Access restricted"
          description="You do not have permission to view this section."
        />
      }
    >
      <GuestDashboard
        key={`${weddingId}:${initialReceptionId ?? ""}`}
        weddingId={weddingId}
        initialReceptionId={initialReceptionId}
      />
    </PermissionGuard>
  );
}
