"use client";

import { use } from "react";
import { WeddingOnboardingWizard } from "@/features/weddings";

export default function WeddingOnboardingPage({
  params,
}: {
  params: Promise<{ weddingId: string }>;
}) {
  const { weddingId } = use(params);
  return <WeddingOnboardingWizard weddingId={weddingId} />;
}
