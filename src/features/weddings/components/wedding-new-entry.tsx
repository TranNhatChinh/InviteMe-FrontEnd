"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
// eslint-disable-next-line architecture/boundaries -- /weddings/new checks the signed-in user's workspace resolution to enforce one owned wedding per account.
import { useCurrentUser } from "@/features/auth";
import { SessionLoading } from "@/shared/feedback/session-loading";
import { useWeddingWorkspace } from "../hooks/use-wedding-workspace";
import { shouldRequireWeddingOnboarding } from "../lib/wedding-onboarding";
import { WeddingSetupForm } from "./wedding-setup-form";

export function WeddingNewEntry({ invitationTemplate }: { invitationTemplate?: string }) {
  const router = useRouter();
  const { user } = useCurrentUser();
  const accountKey = user?.id ?? user?.email ?? "";
  const workspace = useWeddingWorkspace(accountKey || undefined, { coHostInviteFlow: true });

  const ownedWedding = workspace.workspaces.find((w) => w.isOwner) ?? null;

  useEffect(() => {
    if (!ownedWedding) return;
    const needsOnboarding = shouldRequireWeddingOnboarding(ownedWedding);
    const target = needsOnboarding
      ? `/weddings/${encodeURIComponent(ownedWedding.id)}/onboarding`
      : `/weddings/${encodeURIComponent(ownedWedding.id)}/overview`;
    router.replace(target);
  }, [ownedWedding, router]);

  if (!accountKey || workspace.isPending || ownedWedding) {
    return <SessionLoading />;
  }

  return <WeddingSetupForm invitationTemplate={invitationTemplate} />;
}
