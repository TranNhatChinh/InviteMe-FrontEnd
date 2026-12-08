import { ReceptionManagementView } from "@/app/_components/reception-management-view";

export default async function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return (
    <ReceptionManagementView
      key={`${weddingId}:${receptionId}`}
      weddingId={weddingId}
      receptionId={receptionId}
    />
  );
}
