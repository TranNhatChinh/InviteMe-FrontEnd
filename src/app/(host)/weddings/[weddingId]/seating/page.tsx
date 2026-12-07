import {
  ReceptionToolAccessNotice,
  ReceptionToolOverview,
} from "@/app/_components/reception-tool-workspace";
import { PlanningSeating } from "@/features/guests";
import { PermissionGuard } from "@/shared/components/permission-guard";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ weddingId: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const [{ weddingId }, { view }] = await Promise.all([params, searchParams]);
  const initialView = view === "floor" || view === "list" ? view : undefined;
  return (
    <ReceptionToolOverview
      weddingId={weddingId}
      tool="seating"
      view={initialView}
      legacy={
        <PermissionGuard permission="SEATING_VIEW" fallback={<ReceptionToolAccessNotice />}>
          <PlanningSeating key={weddingId} weddingId={weddingId} initialView={initialView} />
        </PermissionGuard>
      }
    />
  );
}
