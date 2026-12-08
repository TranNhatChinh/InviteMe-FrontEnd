"use client";

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useCurrentUser } from "@/features/auth";
import { useRuntime } from "@/core/config/runtime";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { SavedInvitation, getInvitationDesign } from "@/features/template-studio";
import {
  InvitationMessaging,
  PrintedQrCardsPanel,
  type ReceptionDesignCheckResult,
} from "@/features/invitations";

const receptionDesignPublicationSchema = z.object({
  status: z.enum(["DRAFT", "PUBLISHED"]),
  document: z.unknown().nullable(),
});

export function InvitationManagement({ weddingId }: { weddingId: string }) {
  const { api } = useRuntime();
  const { user } = useCurrentUser();
  const scope = useReceptionScope();
  const design = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  const checkReceptionDesign = useCallback(
    async (receptionId: string, signal?: AbortSignal): Promise<ReceptionDesignCheckResult> => {
      const recDesign = await api.request(
        `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/invitation-design`,
        {
          ...(signal ? { signal } : {}),
          schema: receptionDesignPublicationSchema,
        },
      );
      return {
        status: recDesign.status,
        hasCustomDraft: recDesign.document !== null,
      };
    },
    [api, weddingId],
  );
  const isPublished = design.data?.status === "PUBLISHED";

  return (
    <>
      <SavedInvitation weddingId={weddingId} />
      <InvitationMessaging
        key={`${weddingId}:${user?.id ?? "session"}`}
        weddingId={weddingId}
        storageUserId={user?.id}
        isPublished={isPublished}
      />
      <PrintedQrCardsPanel
        weddingId={weddingId}
        isPublished={isPublished}
        isDesignLoading={design.isPending}
        checkReceptionDesign={scope ? undefined : checkReceptionDesign}
      />
    </>
  );
}
