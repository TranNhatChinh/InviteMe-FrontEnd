import { ReceptionManagement } from "@/features/weddings";

export default async function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return (
    <ReceptionManagement
      key={`${weddingId}:${receptionId}`}
      weddingId={weddingId}
      receptionId={receptionId}
    />
  );
}
