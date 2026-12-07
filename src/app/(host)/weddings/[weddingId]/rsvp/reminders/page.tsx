import { PermissionGuard } from "@/shared/components/permission-guard";
import { ReceptionToolOverview } from "@/app/_components/reception-tool-workspace";
import { RsvpPermissionFallback, RsvpReminderCenter } from "@/features/rsvp";

export default async function Page({ params }: { params: Promise<{ weddingId: string }> }) {
  const { weddingId } = await params;
  return (
    <ReceptionToolOverview
      weddingId={weddingId}
      tool="rsvp/reminders"
      legacy={
        <PermissionGuard
          permission="RSVP_VIEW"
          fallback={<RsvpPermissionFallback section="reminders" />}
        >
          <RsvpReminderCenter weddingId={weddingId} />
        </PermissionGuard>
      }
    />
  );
}
