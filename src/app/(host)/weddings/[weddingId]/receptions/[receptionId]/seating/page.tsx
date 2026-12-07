import { PlanningSeating } from "@/features/guests";
import { DemoRsvpPanel } from "@/features/rsvp";
import { ReceptionSelector } from "@/features/weddings";
import { PermissionGuard } from "@/shared/components/permission-guard";
import { EmptyState } from "@/shared/feedback/empty-state";

export default async function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return (
    <PermissionGuard
      permission="SEATING_VIEW"
      fallback={
        <EmptyState
          title="Access restricted"
          description="You do not have permission to view this section."
        />
      }
    >
      <PlanningSeating
        key={`${weddingId}:${receptionId}`}
        weddingId={weddingId}
        receptionId={receptionId}
        headerAction={
          <>
            <ReceptionSelector weddingId={weddingId} selectedId={receptionId} />
            <DemoRsvpPanel weddingId={weddingId} compact />
          </>
        }
      />
    </PermissionGuard>
  );
}
