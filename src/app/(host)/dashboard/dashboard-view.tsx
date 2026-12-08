"use client";

import { useCurrentUser } from "@/features/auth";
import { useWeddingPlan } from "@/features/plans";
import { HostDashboard } from "@/features/weddings";

export function DashboardView() {
  const { user } = useCurrentUser();
  return <HostDashboard user={user} GuestCount={DashboardGuestCount} />;
}

function DashboardGuestCount({ weddingId, count }: { weddingId: string; count: number }) {
  const { data } = useWeddingPlan(weddingId);
  return data ? `${count} / ${data.limits.guestPlaces ?? "∞"}` : count;
}
