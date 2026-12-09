import { PostReceptionDashboard } from "@/features/weddings/components/post-reception-dashboard";

export default async function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return (
    <PostReceptionDashboard
      key={`${weddingId}:${receptionId}:summary`}
      weddingId={weddingId}
      receptionId={receptionId}
    />
  );
}
