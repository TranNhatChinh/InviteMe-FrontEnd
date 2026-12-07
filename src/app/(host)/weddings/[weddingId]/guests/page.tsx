import {
  ReceptionToolAccessNotice,
  ReceptionToolOverview,
} from "@/app/_components/reception-tool-workspace";
import { GuestDashboard } from "@/features/guests";
import { PermissionGuard } from "@/shared/components/permission-guard";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ weddingId: string }>;
  searchParams: Promise<{ reception?: string }>;
}) {
  const [{ weddingId }, { reception }] = await Promise.all([params, searchParams]);
  const initialReceptionId =
    typeof reception === "string" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(reception)
      ? reception
      : undefined;
  return (
    <ReceptionToolOverview
      weddingId={weddingId}
      tool="guests"
      preferredReceptionId={initialReceptionId}
      legacy={
        <PermissionGuard permission="GUEST_VIEW" fallback={<ReceptionToolAccessNotice />}>
          <GuestDashboard
            key={`${weddingId}:${initialReceptionId ?? ""}`}
            weddingId={weddingId}
            initialReceptionId={initialReceptionId}
          />
        </PermissionGuard>
      }
    />
  );
}
