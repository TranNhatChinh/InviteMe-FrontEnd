import { RsvpReceptionOverview } from "@/app/_components/rsvp-reception-workspace";
export default async function Page({ params }: { params: Promise<{ weddingId: string }> }) {
  const { weddingId } = await params;
  return <RsvpReceptionOverview weddingId={weddingId} />;
}
