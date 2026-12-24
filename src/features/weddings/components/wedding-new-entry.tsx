"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
// eslint-disable-next-line architecture/boundaries -- /weddings/new checks the signed-in user's workspace resolution to enforce one owned wedding per account.
import { useCurrentUser } from "@/features/auth";
import { SessionLoading } from "@/shared/feedback/session-loading";
import { useWeddingWorkspace } from "../hooks/use-wedding-workspace";
import {
  chosenTemplateStudio,
  withChosenTemplate,
  type ChosenTemplate,
} from "../lib/chosen-template";
import { shouldRequireWeddingOnboarding } from "../lib/wedding-onboarding";
import { WeddingSetupForm } from "./wedding-setup-form";

export function WeddingNewEntry({ invitationTemplate, paperTemplate }: ChosenTemplate) {
  const router = useRouter();
  const { user } = useCurrentUser();
  const accountKey = user?.id ?? user?.email ?? "";
  const workspace = useWeddingWorkspace(accountKey || undefined, { coHostInviteFlow: true });

  const ownedWedding = workspace.workspaces.find((w) => w.isOwner) ?? null;

  useEffect(() => {
    if (!ownedWedding) return;
    const needsOnboarding = shouldRequireWeddingOnboarding(ownedWedding);
    const base = `/weddings/${encodeURIComponent(ownedWedding.id)}`;
    const chosen = { invitationTemplate, paperTemplate };
    const target = needsOnboarding
      ? withChosenTemplate(`${base}/onboarding`, chosen)
      : (chosenTemplateStudio(base, chosen) ?? `${base}/overview`);
    router.replace(target);
  }, [invitationTemplate, ownedWedding, paperTemplate, router]);

  if (!accountKey || workspace.isPending || ownedWedding) {
    return <SessionLoading />;
  }

  return <WeddingSetupForm invitationTemplate={invitationTemplate} paperTemplate={paperTemplate} />;
}
