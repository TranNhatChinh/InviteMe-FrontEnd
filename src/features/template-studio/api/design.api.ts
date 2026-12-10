import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
import { studioDocumentSchema } from "../schemas/document";
import { resolveMediaUrl } from "@/core/config/media-url";
import { env } from "@/core/config/env";
import { invitationMusicSchema } from "@/shared/api/music.api";

type StudioDocument = z.infer<typeof studioDocumentSchema>;
function mapMedia(document: StudioDocument, mapper: (src: string) => string): StudioDocument {
  return {
    ...document,
    ...(document.pages
      ? { pages: document.pages.map((page) => ({ ...page, imageUrl: mapper(page.imageUrl) })) }
      : {}),
    nodes: Object.fromEntries(
      Object.entries(document.nodes).map(([id, node]) => [
        id,
        {
          ...node,
          props: {
            ...node.props,
            ...(node.props.gift
              ? {
                  gift: {
                    ...node.props.gift,
                    recipients: node.props.gift.recipients.map((recipient) => ({
                      ...recipient,
                      ...(recipient.imageUrl ? { imageUrl: mapper(recipient.imageUrl) } : {}),
                    })),
                  },
                }
              : {}),
            ...(node.props.src ? { src: mapper(node.props.src) } : {}),
            ...(node.props.images ? { images: node.props.images.map(mapper) } : {}),
            ...(node.props.cover?.decoration
              ? { cover: { ...node.props.cover, decoration: mapper(node.props.cover.decoration) } }
              : {}),
          },
        },
      ]),
    ),
  };
}

function toStoredSource(src: string) {
  try {
    const url = new URL(src);
    if (
      url.pathname.startsWith("/media/") &&
      (url.hostname === "localhost" ||
        url.hostname === "127.0.0.1" ||
        (env.apiUrl && url.origin === new URL(env.apiUrl).origin))
    )
      return url.pathname;
  } catch {
    /* Relative asset paths are already portable. */
  }
  return src;
}
export const resolveInvitationDocument = (document: StudioDocument) =>
  mapMedia(document, (src) => resolveMediaUrl(toStoredSource(src)) ?? src);
export const storedInvitationDocument = (document: StudioDocument) =>
  mapMedia(document, toStoredSource);
const resolveDesign = <T extends { document: StudioDocument | null }>(design: T): T => ({
  ...design,
  document: design.document ? resolveInvitationDocument(design.document) : null,
});

export const invitationDesignSchema = z.object({
  music: invitationMusicSchema.nullish(),
  version: z.number().int().nonnegative(),
  document: studioDocumentSchema.nullable(),
  status: z.enum(["DRAFT", "PUBLISHED"]),
  hasUnpublishedChanges: z.boolean(),
  wordingVersion: z.number().int().nonnegative(),
  warnings: z.array(z.string()),
  effectivePublished: z.boolean().optional(),
});
export function getInvitationDesign(api: ApiClient, id: string, signal?: AbortSignal) {
  return api
    .request(`/weddings/${encodeURIComponent(id)}/invitation-design`, {
      signal,
      schema: invitationDesignSchema,
    })
    .then(resolveDesign);
}
export function saveInvitationDesign(
  api: ApiClient,
  id: string,
  expectedVersion: number,
  serialized: string,
) {
  return api
    .request(`/weddings/${encodeURIComponent(id)}/invitation-design`, {
      method: "PUT",
      body: {
        expectedVersion,
        document: storedInvitationDocument(studioDocumentSchema.parse(JSON.parse(serialized))),
      },
      schema: invitationDesignSchema,
    })
    .then(resolveDesign);
}
export const publicInvitationSchema = z.object({
  recipientLabel: z.string().nullish(),
  music: invitationMusicSchema.nullish(),
  document: studioDocumentSchema,
  content: z.string(),
  brandingBadge: z.boolean().default(false),
});
const path = (id: string) => `/weddings/${encodeURIComponent(id)}/invitation-design`;
export const publishInvitationDesign = (
  api: ApiClient,
  id: string,
  expectedVersion: number,
  expectedWordingVersion: number,
) =>
  api
    .request(`${path(id)}/publish`, {
      method: "POST",
      body: { expectedVersion, expectedWordingVersion },
      schema: invitationDesignSchema,
    })
    .then(resolveDesign);

export const unpublishInvitationDesign = (
  api: ApiClient,
  id: string,
  expectedVersion: number,
) =>
  api
    .request(`${path(id)}/unpublish`, {
      method: "POST",
      body: { expectedVersion },
      schema: invitationDesignSchema,
    })
    .then(resolveDesign);

export async function copyInvitationDesign(
  api: ApiClient,
  weddingId: string,
  sourceReceptionId: string,
  expectedVersion: number,
) {
  return resolveDesign(
    await api.request(`/weddings/${encodeURIComponent(weddingId)}/invitation-design/copy`, {
      method: "POST",
      body: { sourceReceptionId, expectedVersion },
      schema: invitationDesignSchema,
    }),
  );
}
