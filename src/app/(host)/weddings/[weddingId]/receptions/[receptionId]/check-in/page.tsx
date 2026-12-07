import { CheckInWorkspaceClient } from "../../../check-in/check-in-workspace-client";
import { ReceptionToolDetail } from "@/app/_components/reception-tool-workspace";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const [{ weddingId, receptionId }, query] = await Promise.all([params, searchParams]);
  const requestedView = Array.isArray(query.view) ? query.view[0] : query.view;
  return (
    <ReceptionToolDetail
      weddingId={weddingId}
      receptionId={receptionId}
      tool="check-in"
      view={requestedView === "overview" ? "overview" : undefined}
    >
      <CheckInWorkspaceClient
        key={receptionId}
        weddingId={weddingId}
        initialView={requestedView === "overview" ? "overview" : "desk"}
        showHeader={false}
      />
    </ReceptionToolDetail>
  );
}
