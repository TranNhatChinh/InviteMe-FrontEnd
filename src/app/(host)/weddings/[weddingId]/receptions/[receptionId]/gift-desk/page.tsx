import { GiftDesk } from "@/features/gifts";
import { ReceptionToolDetail } from "@/app/_components/reception-tool-workspace";

export default async function GiftDeskPage({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return (
    <ReceptionToolDetail weddingId={weddingId} receptionId={receptionId} tool="gift-desk">
      <GiftDesk
        key={receptionId}
        weddingId={weddingId}
        receptionId={receptionId}
        showHeader={false}
      />
    </ReceptionToolDetail>
  );
}
