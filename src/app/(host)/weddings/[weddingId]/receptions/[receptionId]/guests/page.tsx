import { redirect } from "next/navigation";

export default async function Page({
  params,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  redirect(
    `/weddings/${encodeURIComponent(weddingId)}/guests?reception=${encodeURIComponent(receptionId)}`,
  );
}
