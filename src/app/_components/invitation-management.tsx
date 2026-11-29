"use client";
import { useQuery } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth";
import { useRuntime } from "@/core/config/runtime";
import { SavedInvitation, getInvitationDesign } from "@/features/template-studio";
import { InvitationMessaging } from "@/features/invitations";
import { ReceptionDesignCopy } from "./reception-design-copy";

export function InvitationManagement({ weddingId }: { weddingId: string }) {
  const { api } = useRuntime();
  const { user } = useCurrentUser();
  const design = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  return (
    <>
      <ReceptionDesignCopy weddingId={weddingId} />
      <SavedInvitation weddingId={weddingId} />
      <InvitationMessaging
        key={`${weddingId}:${user?.id ?? "session"}`}
        weddingId={weddingId}
        storageUserId={user?.id}
        isPublished={design.data?.status === "PUBLISHED"}
      />
    </>
  );
}
