import { PlanningSeating } from "@/features/guests";
import { DemoRsvpPanel } from "@/features/rsvp";
import { ReceptionSelector } from "@/features/weddings";
import { PermissionGuard } from "@/shared/components/permission-guard";
import { ReceptionToolAccessNotice } from "@/app/_components/reception-tool-workspace";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ weddingId: string; receptionId: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const [{ weddingId, receptionId }, { view }] = await Promise.all([params, searchParams]);
  const initialView = view === "floor" || view === "list" ? view : undefined;
  return (
    <PermissionGuard permission="SEATING_VIEW" fallback={<ReceptionToolAccessNotice />}>
      <PlanningSeating
        key={`${weddingId}:${receptionId}`}
        weddingId={weddingId}
        receptionId={receptionId}
        initialView={initialView}
        headerAction={
          <>
            <ReceptionSelector weddingId={weddingId} selectedId={receptionId} seatingStudio />
            <DemoRsvpPanel weddingId={weddingId} compact />
          </>
        }
      />
    </PermissionGuard>
  );
}
