import { HostRsvpDashboard, RsvpPermissionFallback } from "@/features/rsvp";
import { PermissionGuard } from "@/shared/components/permission-guard";

export default async function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return (
    <PermissionGuard
      permission="RSVP_VIEW"
      fallback={<RsvpPermissionFallback section="responses" />}
    >
      <HostRsvpDashboard key={`${weddingId}:${receptionId}`} weddingId={weddingId} />
    </PermissionGuard>
  );
}
