"use client";

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useRuntime } from "@/core/config/runtime";
import { useCurrentUser } from "@/features/auth";
import {
  InvitationMessaging,
  PrintedQrCardsPanel,
  type ReceptionDesignCheckResult,
} from "@/features/invitations";
import { SavedInvitation, getInvitationDesign } from "@/features/template-studio";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";

const receptionDesignPublicationSchema = z.object({
  status: z.enum(["DRAFT", "PUBLISHED"]),
  document: z.unknown().nullable(),
  effectivePublished: z.boolean().optional(),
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
        effectivePublished: recDesign.effectivePublished,
      };
    },
    [api, weddingId],
  );
  const isPublished = design.data?.status === "PUBLISHED";
  const printedCardsPublished = scope
    ? Boolean(design.data && (design.data.effectivePublished ?? design.data.status === "PUBLISHED"))
    : Boolean(design.data && (design.data.effectivePublished ?? isPublished));
  const printedCardsDesignLoading = design.isPending;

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
        isPublished={printedCardsPublished}
        isDesignLoading={printedCardsDesignLoading}
        checkReceptionDesign={scope ? undefined : checkReceptionDesign}
      />
    </>
  );
}
