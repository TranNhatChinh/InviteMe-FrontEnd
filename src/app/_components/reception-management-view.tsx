"use client";

import { useWeddingPlan } from "@/features/plans";
import { ReceptionManagement } from "@/features/weddings";

export function ReceptionManagementView(props: { weddingId: string; receptionId?: string }) {
  const { data } = useWeddingPlan(props.weddingId);
  return <ReceptionManagement {...props} plan={data} />;
}
