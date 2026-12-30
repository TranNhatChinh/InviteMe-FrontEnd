import type { ReactNode } from "react";
import {
  WeddingRealtime,
  WeddingAccessProvider,
  WeddingNavigation,
  WeddingOnboardingGate,
  ReceptionSelectionGate,
} from "@/features/weddings";
export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ weddingId: string }>;
}) {
  const { weddingId } = await params;
  return (
    <WeddingAccessProvider weddingId={weddingId}>
      <div className="space-y-6 [&:has([data-invitation-studio])>[data-wedding-header]]:hidden [&:has([data-guest-dashboard])>[data-wedding-header]]:hidden [&:has([data-rsvp-dashboard])>[data-wedding-header]]:hidden [&:has([data-guest-import])>[data-wedding-header]]:hidden [&:has([data-seating-studio])>[data-wedding-header]]:hidden [&:has([data-reception-screen])>[data-wedding-header]]:hidden [&:has([data-wedding-onboarding])>[data-wedding-header]]:hidden [&:has([data-desk-page])>[data-wedding-header]]:hidden">
        <div data-wedding-header className="space-y-6">
          <WeddingRealtime weddingId={weddingId} />
          <WeddingNavigation weddingId={weddingId} />
        </div>
        <WeddingOnboardingGate weddingId={weddingId}>
          <ReceptionSelectionGate weddingId={weddingId}>{children}</ReceptionSelectionGate>
        </WeddingOnboardingGate>
      </div>
    </WeddingAccessProvider>
  );
}
