"use client";

import { use } from "react";
import { WeddingOnboardingWizard } from "@/features/weddings";

export default function WeddingOnboardingPage({
  params,
  searchParams,
}: {
  params: Promise<{ weddingId: string }>;
  searchParams: Promise<{ invitationTemplate?: string; paperTemplate?: string }>;
}) {
  const { weddingId } = use(params);
  const { invitationTemplate, paperTemplate } = use(searchParams);
  return (
    <WeddingOnboardingWizard
      weddingId={weddingId}
      invitationTemplate={invitationTemplate}
      paperTemplate={paperTemplate}
    />
  );
}
