import { HostRsvpQueues } from "@/features/rsvp";
import { ReceptionToolDetail } from "@/app/_components/reception-tool-workspace";

export default async function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return (
    <ReceptionToolDetail weddingId={weddingId} receptionId={receptionId} tool="waitlist">
      <HostRsvpQueues key={receptionId} weddingId={weddingId} showHeader={false} />
    </ReceptionToolDetail>
  );
}
