import type { ReactNode } from "react";
import { ReceptionWorkspaceProvider } from "@/features/weddings";

export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ weddingId: string; receptionId: string }>;
}) {
  const { weddingId, receptionId } = await params;
  return (
    <ReceptionWorkspaceProvider
      key={`${weddingId}:${receptionId}`}
      weddingId={weddingId}
      receptionId={receptionId}
    >
      {children}
    </ReceptionWorkspaceProvider>
  );
}
