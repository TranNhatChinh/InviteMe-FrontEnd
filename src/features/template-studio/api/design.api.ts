import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
import { prepareInvitationWidgets, studioDocumentSchema } from "../schemas/document";
import { invitationBindingContextSchema } from "../utils/invitation-bindings";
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
  mapMedia(
    prepareInvitationWidgets(document),
    (src) => resolveMediaUrl(toStoredSource(src)) ?? src,
  );
export const storedInvitationDocument = (document: StudioDocument) =>
  mapMedia(prepareInvitationWidgets(document), toStoredSource);
const resolveDesign = <
  T extends { document: StudioDocument | null; sharedDocument?: StudioDocument | null },
>(
  design: T,
): T => ({
  ...design,
  document: design.document ? resolveInvitationDocument(design.document) : null,
  ...(design.sharedDocument !== undefined
    ? {
        sharedDocument: design.sharedDocument
          ? resolveInvitationDocument(design.sharedDocument)
          : null,
      }
    : {}),
});

export const invitationDesignSchema = z.object({
  music: invitationMusicSchema.nullish(),
  version: z.number().int().nonnegative(),
  document: studioDocumentSchema.nullable(),
  sharedDocument: studioDocumentSchema.nullish(),
  status: z.enum(["DRAFT", "PUBLISHED"]),
  hasUnpublishedChanges: z.boolean(),
  wordingVersion: z.number().int().nonnegative(),
  warnings: z.array(z.string()),
  effectivePublished: z.boolean().optional(),
  designMode: z.enum(["SHARED", "CUSTOM"]).optional().default("SHARED"),
  pinnedSharedVersion: z.number().int().nonnegative().nullish(),
  latestSharedVersion: z.number().int().nonnegative().optional().default(0),
  hasSavedCustomDraft: z.boolean().optional().default(false),
  bindingContext: invitationBindingContextSchema.nullish(),
});

export const receptionDesignStatusSchema = z.object({
  receptionId: z.string().uuid(),
  name: z.string(),
  invitationTitle: z.string(),
  startsAt: z.string().nullish(),
  venueName: z.string().nullish(),
  designMode: z.enum(["SHARED", "CUSTOM"]),
  effectivePublished: z.boolean(),
  hasSavedCustomDraft: z.boolean(),
  pinnedSharedVersion: z.number().int().nonnegative().nullish(),
  latestSharedVersion: z.number().int().nonnegative(),
  readyForPublish: z.boolean(),
});
export type ReceptionDesignStatus = z.infer<typeof receptionDesignStatusSchema>;

export const weddingInvitationDesignOverviewSchema = z.object({
  sharedVersion: z.number().int().nonnegative(),
  sharedStatus: z.enum(["DRAFT", "PUBLISHED"]),
  hasUnpublishedSharedChanges: z.boolean(),
  receptions: z.array(receptionDesignStatusSchema),
});
export type WeddingInvitationDesignOverview = z.infer<typeof weddingInvitationDesignOverviewSchema>;

export const resolvedInvitationPreviewSchema = z.object({
  document: studioDocumentSchema.nullable(),
  content: z.string(),
  recipientLabel: z.string().nullish(),
  bindingContext: invitationBindingContextSchema,
  music: invitationMusicSchema.nullish(),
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
  bindingContext: invitationBindingContextSchema.nullish(),
});
const path = (id: string) => `/weddings/${encodeURIComponent(id)}/invitation-design`;
export const publishInvitationDesign = (
  api: ApiClient,
  id: string,
  expectedVersion: number,
  expectedWordingVersion: number,
  targetReceptionIds?: string[] | null,
) =>
  api
    .request(`${path(id)}/publish`, {
      method: "POST",
      body: {
        expectedVersion,
        expectedWordingVersion,
        ...(targetReceptionIds !== undefined ? { targetReceptionIds } : {}),
      },
      schema: invitationDesignSchema,
    })
    .then(resolveDesign);

export function getInvitationDesignOverview(
  api: ApiClient,
  weddingId: string,
  signal?: AbortSignal,
) {
  return api.request(`/weddings/${encodeURIComponent(weddingId)}/invitation-design-overview`, {
    signal,
    schema: weddingInvitationDesignOverviewSchema,
  });
}

export function setReceptionDesignMode(
  api: ApiClient,
  weddingId: string,
  input: { mode: "SHARED" | "CUSTOM"; expectedVersion: number; confirmSwitch?: boolean },
) {
  return api
    .request(`${path(weddingId)}/mode`, {
      method: "POST",
      body: input,
      schema: invitationDesignSchema,
    })
    .then(resolveDesign);
}

export function getResolvedInvitationPreview(
  api: ApiClient,
  weddingId: string,
  params: { receptionId?: string | null; guestId?: string | null } = {},
  signal?: AbortSignal,
) {
  const search = new URLSearchParams();
  if (params.receptionId) search.set("receptionId", params.receptionId);
  if (params.guestId) search.set("guestId", params.guestId);
  const query = search.toString();
  return api
    .request(`${path(weddingId)}/resolved-preview${query ? `?${query}` : ""}`, {
      signal,
      schema: resolvedInvitationPreviewSchema,
    })
    .then((res) => ({
      ...res,
      document: res.document ? resolveInvitationDocument(res.document) : null,
    }));
}

export const unpublishInvitationDesign = (api: ApiClient, id: string, expectedVersion: number) =>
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
