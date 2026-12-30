import { ReceptionInvitationsRsvpTabs } from "@/app/_components/reception-invitations-rsvp-tabs";
import { ReceptionToolDetail } from "@/app/_components/reception-tool-workspace";
import { RsvpReminderCenter } from "@/features/rsvp";

export default async function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return (
    <ReceptionToolDetail weddingId={weddingId} receptionId={receptionId} tool="rsvp/reminders">
      <ReceptionInvitationsRsvpTabs
        weddingId={weddingId}
        receptionId={receptionId}
        active="reminders"
      />
      <RsvpReminderCenter key={receptionId} weddingId={weddingId} showHeader={false} />
    </ReceptionToolDetail>
  );
}
