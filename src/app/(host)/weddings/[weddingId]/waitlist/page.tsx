import { PermissionGuard } from "@/shared/components/permission-guard";
import { ReceptionToolOverview } from "@/app/_components/reception-tool-workspace";
import { HostRsvpQueues, RsvpPermissionFallback } from "@/features/rsvp";
export default async function Page({ params }: { params: Promise<{ weddingId: string }> }) {
  const { weddingId } = await params;
  return (
    <ReceptionToolOverview
      weddingId={weddingId}
      tool="waitlist"
      legacy={
        <PermissionGuard
          permission="RSVP_VIEW"
          fallback={<RsvpPermissionFallback section="requests" />}
        >
          <HostRsvpQueues weddingId={weddingId} />
        </PermissionGuard>
      }
    />
  );
}
