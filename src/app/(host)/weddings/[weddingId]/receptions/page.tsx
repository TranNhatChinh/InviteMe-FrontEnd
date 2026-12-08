import { ReceptionManagementView } from "@/app/_components/reception-management-view";

export default async function Page({ params }: { params: Promise<{ weddingId: string }> }) {
  const { weddingId } = await params;
  return <ReceptionManagementView weddingId={weddingId} />;
}
