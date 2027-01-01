import { ReceptionToolOverview } from "@/app/_components/reception-tool-workspace";

export default async function Page({ params }: { params: Promise<{ weddingId: string }> }) {
  const { weddingId } = await params;
  return <ReceptionToolOverview weddingId={weddingId} tool="rsvp/reminders" />;
}
