"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePermission } from "@/shared/components/permission-guard";
import { SessionLoading } from "@/shared/feedback/session-loading";
import { useWeddingSetup } from "../hooks/use-wedding-setup";
import { shouldRequireWeddingOnboarding } from "../lib/wedding-onboarding";

export function WeddingOnboardingGate({
  weddingId,
  children,
}: {
  weddingId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { isOwner } = usePermission();
  const onboardingPath = `/weddings/${encodeURIComponent(weddingId)}/onboarding`;
  const isOnOnboardingPage =
    pathname === onboardingPath || pathname.startsWith(`${onboardingPath}/`);

  const setup = useWeddingSetup(weddingId, isOwner && !isOnOnboardingPage);
  const mustOnboard =
    isOwner &&
    !isOnOnboardingPage &&
    Boolean(setup.data) &&
    shouldRequireWeddingOnboarding({
      isOwner,
      setupCompleted: setup.data?.setupCompleted,
      slug: setup.data?.slug,
    });

  useEffect(() => {
    if (mustOnboard) {
      router.replace(onboardingPath);
    }
  }, [mustOnboard, onboardingPath, router]);

  if (isOwner && !isOnOnboardingPage && setup.isPending) {
    return <SessionLoading />;
  }
  if (mustOnboard) {
    return <SessionLoading />;
  }
  return <>{children}</>;
}
