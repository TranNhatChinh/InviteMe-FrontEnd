import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";
import type { PrintCard } from "@/shared/print-card/document";
import type { CardFormat } from "@/shared/print-card/geometry";
import { printDocumentSchema, storedCard } from "./print-design";

/** One unreadable layout must not hide the rest of the catalogue. */
const layout = z.unknown().transform((value) => {
  const parsed = printDocumentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
});

const publicTemplateSchema = z
  .array(z.object({ id: z.string(), name: z.string(), slug: z.string(), document: layout }))
  .transform((items) =>
    items.flatMap(({ document, ...item }) => (document ? [{ ...item, document }] : [])),
  );
export type PublicPrintTemplate = z.infer<typeof publicTemplateSchema>[number];

const summary = {
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  isVisible: z.boolean(),
  publishedVersion: z.number().int(),
  hasUnpublishedChanges: z.boolean(),
  updatedAt: z.string(),
};
const listSchema = z.array(
  z.object({ ...summary, layoutCount: z.number().int(), preview: layout.nullish() }),
);
export type AdminPrintTemplateSummary = z.infer<typeof listSchema>[number];

export const adminPrintTemplateSchema = z.object({
  ...summary,
  version: z.number().int(),
  layouts: z
    .array(layout)
    .transform((items) => items.filter((item): item is PrintCard => item !== null)),
});
export type AdminPrintTemplate = z.infer<typeof adminPrintTemplateSchema>;

export const printTemplatesKey = (format: CardFormat) => [
  "print-templates",
  format.cardType,
  format.size,
];
export const listPrintTemplates = (api: ApiClient, format: CardFormat, signal?: AbortSignal) =>
  api.request(
    `/print-templates?${new URLSearchParams({ cardType: format.cardType, size: format.size })}`,
    { auth: "none", ...(signal ? { signal } : {}), schema: publicTemplateSchema },
  );

const root = "/admin/print-templates";
const path = (id: string) => `${root}/${encodeURIComponent(id)}`;

export const adminPrintTemplates = {
  key: ["admin-print-templates"],
  detailKey: (id: string) => ["admin-print-template", id],
  list: (api: ApiClient, signal?: AbortSignal) =>
    api.request(root, { ...(signal ? { signal } : {}), schema: listSchema }),
  get: (api: ApiClient, id: string, signal?: AbortSignal) =>
    api.request(path(id), { ...(signal ? { signal } : {}), schema: adminPrintTemplateSchema }),
  create: (
    api: ApiClient,
    input: { name: string; sourceId: string } | { name: string; layouts: PrintCard[] },
  ) =>
    api.request(root, {
      method: "POST",
      body: "layouts" in input ? { ...input, layouts: input.layouts.map(storedCard) } : input,
      schema: adminPrintTemplateSchema,
    }),
  save: (
    api: ApiClient,
    id: string,
    input: { name: string; layouts: PrintCard[]; expectedVersion: number },
  ) =>
    api.request(path(id), {
      method: "PUT",
      body: { ...input, layouts: input.layouts.map(storedCard) },
      schema: adminPrintTemplateSchema,
    }),
  publish: (api: ApiClient, id: string) =>
    api.request(`${path(id)}/publish`, { method: "POST", schema: adminPrintTemplateSchema }),
  setVisible: (api: ApiClient, id: string, visible: boolean) =>
    api.request(`${path(id)}/visibility`, {
      method: "PUT",
      body: { visible },
      schema: adminPrintTemplateSchema,
    }),
  upload: (api: ApiClient, id: string, file: File) => {
    const body = new FormData();
    body.set("file", file);
    return api.request(`${path(id)}/assets`, {
      method: "POST",
      body,
      schema: z.object({ src: z.string(), name: z.string() }),
    });
  },
};
