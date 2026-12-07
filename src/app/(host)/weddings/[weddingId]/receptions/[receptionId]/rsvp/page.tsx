import { RsvpReceptionDetail } from "@/app/_components/rsvp-reception-workspace";

export default async function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return <RsvpReceptionDetail weddingId={weddingId} receptionId={receptionId} />;
}
