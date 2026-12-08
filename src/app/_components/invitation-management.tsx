"use client";

import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { createApiClient } from "@/core/api/api-client";
import { env } from "@/core/config/env";
import { useRuntime } from "@/core/config/runtime";
import { useCurrentUser } from "@/features/auth";
import {
  InvitationMessaging,
  PrintedQrCardsPanel,
  resolveEffectiveReceptionPublished,
  type ReceptionDesignCheckResult,
} from "@/features/invitations";
import { SavedInvitation, getInvitationDesign } from "@/features/template-studio";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";

const receptionDesignPublicationSchema = z.object({
  status: z.enum(["DRAFT", "PUBLISHED"]),
  document: z.unknown().nullable(),
});

export function InvitationManagement({ weddingId }: { weddingId: string }) {
  const { api, session } = useRuntime();
  const unscopedApi = useMemo(() => createApiClient(env.apiUrl, session), [session]);
  const { user } = useCurrentUser();
  const scope = useReceptionScope();
  const design = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  const inheritsWeddingDesign = Boolean(
    scope && design.data && design.data.status !== "PUBLISHED" && design.data.document === null,
  );
  const weddingDesign = useQuery({
    queryKey: ["invitation-design-wedding-root", weddingId],
    queryFn: ({ signal }) =>
      unscopedApi.request(`/weddings/${encodeURIComponent(weddingId)}/invitation-design`, {
        signal,
        schema: receptionDesignPublicationSchema,
      }),
    enabled: inheritsWeddingDesign,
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
  const printedCardsPublished = scope
    ? design.data
      ? resolveEffectiveReceptionPublished(
          {
            status: design.data.status,
            hasCustomDraft: design.data.document !== null,
          },
          weddingDesign.data?.status === "PUBLISHED",
        )
      : false
    : isPublished;
  const printedCardsDesignLoading =
    design.isPending || (inheritsWeddingDesign && weddingDesign.isPending);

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
