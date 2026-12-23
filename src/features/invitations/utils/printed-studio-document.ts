import { z } from "zod";
import { resolveMediaUrl } from "@/core/config/media-url";

export const DEFAULT_PRINTED_WORDING_TEMPLATE =
  "Trân trọng mời {{recipientLabel}} đến chung vui trong ngày cưới.";

export const printedWordingPresetSchema = z.object({
  id: z.string(),
  name: z.string(),
  content: z.string(),
  senderPronoun: z.string(),
  isDefault: z.boolean(),
  honorifics: z.array(z.string()),
});

export const wordingPresetSchema = printedWordingPresetSchema;

export type PrintedWordingPreset = z.infer<typeof printedWordingPresetSchema>;

export const printedStudioCoverSchema = z
  .object({
    enabled: z.boolean(),
    style: z.enum(["floral", "traditional", "botanical"]).optional(),
    particles: z.enum(["none", "hearts", "leaves", "happiness"]).optional(),
    opening: z.enum(["seal", "fly", "fade"]).optional(),
    names: z.string(),
    greeting: z.string().optional(),
    greetingBinding: z.literal("invitationWording").optional(),
    date: z.string(),
    background: z.string(),
    decoration: z.string().optional(),
    bindReceptionData: z.boolean().optional(),
  })
  .passthrough();

export type PrintedStudioCover = z.infer<typeof printedStudioCoverSchema>;

export const printedStudioNodePropsSchema = z
  .object({
    background: z.string().optional(),
    backgroundGradient: z.string().optional(),
    src: z.string().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    rotation: z.number().optional(),
    text: z.string().optional(),
    textBinding: z.string().optional(),
    dateFormat: z.string().optional(),
    bindReceptionData: z.boolean().optional(),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    underline: z.boolean().optional(),
    strike: z.boolean().optional(),
    uppercase: z.boolean().optional(),
    textAlign: z.enum(["left", "center", "right", "justify"]).optional(),
    lineHeight: z.number().optional(),
    opacity: z.number().optional(),
    eventDate: z.string().optional(),
    eventTime: z.string().optional(),
    timezone: z.string().optional(),
    fontFamily: z.enum(["Arial", "Georgia", "EB Garamond"]).optional(),
    objectFit: z.enum(["cover", "contain"]).optional(),
    borderRadius: z.number().optional(),
    imageShape: z.enum(["rectangle", "arch", "oval", "scallop"]).optional(),
    flipX: z.boolean().optional(),
    address: z.string().optional(),
    action: z.enum(["rsvp", "calendar", "gift"]).optional(),
    message: z.string().optional(),
    questions: z
      .array(
        z
          .object({
            question: z.string(),
            answer: z.string(),
          })
          .passthrough(),
      )
      .optional(),
    milestones: z
      .array(
        z
          .object({
            time: z.string(),
            title: z.string(),
            description: z.string(),
          })
          .passthrough(),
      )
      .optional(),
    images: z.array(z.string()).optional(),
    title: z.string().optional(),
    accent: z.string().optional(),
    fontSize: z.number().optional(),
    color: z.string().optional(),
    cover: printedStudioCoverSchema.optional(),
    revealPreset: z.string().optional(),
    revealDuration: z.number().optional(),
    revealDelay: z.number().optional(),
    gift: z.unknown().optional(),
    music: z.unknown().optional(),
    particles: z.unknown().optional(),
  })
  .passthrough();

export type PrintedStudioNodeProps = z.infer<typeof printedStudioNodePropsSchema>;

export const printedStudioNodeTypeValues = [
  "StudioFrame",
  "StudioText",
  "StudioImage",
  "StudioCalendar",
  "StudioCountdown",
  "StudioAlbum",
  "StudioMap",
  "StudioAction",
  "StudioWishes",
  "StudioInterview",
  "StudioTimeline",
] as const;

export type PrintedStudioNodeType = (typeof printedStudioNodeTypeValues)[number];

export const printedStudioNodeSchema = z
  .object({
    type: z
      .object({
        resolvedName: z.enum(printedStudioNodeTypeValues),
      })
      .passthrough(),
    isCanvas: z.boolean().optional().default(false),
    props: printedStudioNodePropsSchema,
    displayName: z.string().optional(),
    hidden: z.boolean().optional().default(false),
    nodes: z.array(z.string()).optional().default([]),
    parent: z.string().optional(),
  })
  .passthrough();

export type PrintedStudioNode = z.infer<typeof printedStudioNodeSchema>;

export const printedImportedPageSchema = z
  .object({
    id: z.string(),
    imageUrl: z.string(),
    width: z.number().positive(),
    height: z.number().positive(),
    order: z.number().int().nonnegative(),
  })
  .passthrough();

export type PrintedImportedPage = z.infer<typeof printedImportedPageSchema>;

export const printedImportedWidgetSchema = z
  .object({
    id: z.string(),
    pageId: z.string(),
    type: z.enum(["RSVP", "GIFT"]),
    enabled: z.boolean(),
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    label: z.string(),
    backgroundColor: z.string(),
    textColor: z.string(),
  })
  .passthrough();

export type PrintedImportedWidget = z.infer<typeof printedImportedWidgetSchema>;

export const printedStudioDocumentSchema = z
  .object({
    schemaVersion: z.literal(1),
    kind: z.enum(["TEMPLATE", "IMPORTED"]).optional(),
    templateId: z.string().optional(),
    pages: z.array(printedImportedPageSchema).optional(),
    widgets: z.array(printedImportedWidgetSchema).optional(),
    nodes: z.record(z.string(), printedStudioNodeSchema),
  })
  .passthrough();

export type PrintedStudioDocument = z.infer<typeof printedStudioDocumentSchema>;

function mapMediaPath(src: string): string {
  return resolveMediaUrl(src) ?? src;
}

export function resolvePrintedStudioDocumentMedia(
  document: PrintedStudioDocument,
): PrintedStudioDocument {
  const resolvedPages = document.pages?.map((page) => ({
    ...page,
    imageUrl: mapMediaPath(page.imageUrl),
  }));

  const resolvedNodes: Record<string, PrintedStudioNode> = {};
  for (const [id, node] of Object.entries(document.nodes)) {
    const nextProps: PrintedStudioNodeProps = {
      ...node.props,
      ...(node.props.src !== undefined ? { src: mapMediaPath(node.props.src) } : {}),
      ...(node.props.images !== undefined
        ? { images: node.props.images.map((item) => mapMediaPath(item)) }
        : {}),
      ...(node.props.cover !== undefined
        ? {
            cover: {
              ...node.props.cover,
              ...(node.props.cover.decoration !== undefined
                ? { decoration: mapMediaPath(node.props.cover.decoration) }
                : {}),
            },
          }
        : {}),
    };

    resolvedNodes[id] = {
      ...node,
      props: nextProps,
    };
  }

  return {
    ...document,
    ...(resolvedPages !== undefined ? { pages: resolvedPages } : {}),
    nodes: resolvedNodes,
  };
}

function cleanWordingSegment(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

function honorificKey(value: string): string {
  return cleanWordingSegment(value).toUpperCase();
}

export function renderClientWordingPreview(
  presets: ReadonlyArray<PrintedWordingPreset>,
  guest: { recipientName: string; honorific?: string | null },
): { content: string; recipientLabel: string } {
  const cleanHonorific = guest.honorific ? cleanWordingSegment(guest.honorific) : "";
  const cleanName = cleanWordingSegment(guest.recipientName);
  const effectiveName = cleanName || "Quý khách";
  const recipientLabel = cleanName
    ? `${cleanHonorific ? `${cleanHonorific.toLowerCase()} ` : ""}${cleanName}`
    : "Quý khách";

  const targetHonorificKey = cleanHonorific ? honorificKey(cleanHonorific) : "";
  const matchedPreset =
    targetHonorificKey.length > 0
      ? presets.find((preset) =>
          preset.honorifics.some((candidate) => {
            const candidateKey = honorificKey(candidate);
            return candidateKey.length > 0 && candidateKey === targetHonorificKey;
          }),
        )
      : undefined;

  const selectedPreset = matchedPreset ?? presets.find((preset) => preset.isDefault) ?? presets[0];
  const templateContent = selectedPreset
    ? selectedPreset.content.trim() || DEFAULT_PRINTED_WORDING_TEMPLATE
    : DEFAULT_PRINTED_WORDING_TEMPLATE;
  const senderPronoun = selectedPreset ? cleanWordingSegment(selectedPreset.senderPronoun) : "";

  const values: Record<string, string> = {
    recipientName: effectiveName,
    recipientLabel,
    honorific: cleanHonorific,
    senderPronoun,
  };

  // Single replacement pass: guest-provided text is never re-interpreted as a template.
  const content = templateContent.replace(
    /\{\{(recipientName|recipientLabel|honorific|senderPronoun)\}\}/g,
    (_match, placeholderKey: string) => values[placeholderKey] ?? "",
  );

  return { content, recipientLabel };
}
