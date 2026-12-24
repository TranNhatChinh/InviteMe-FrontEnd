"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { resolveMediaUrl } from "@/core/config/media-url";
import { PrintStudio } from "@/features/template-studio";
import { adminPrintTemplates, type AdminPrintTemplate } from "@/shared/api/print-templates";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { createDefaultCard } from "@/shared/print-card/default-layout";
import type { PrintCard } from "@/shared/print-card/document";
import { emptyFamily } from "@/shared/print-card/family";
import { defaultFormat, findFormat, type CardFormat } from "@/shared/print-card/geometry";
import { sampleFacts, sampleGift, sampleQrSvg } from "@/shared/print-card/sample";

const gifts = [sampleGift];
const formatKey = (card: { cardType: string; size: string }) => `${card.cardType}:${card.size}`;

/** The couples' paper studio, opened on a template of the catalogue with an invented wedding. */
export function AdminPrintCardStudio({ id }: { id: string }) {
  const { api } = useRuntime();
  const [format, setFormat] = useState<CardFormat | null>(null);
  const [name, setName] = useState<string>();
  const template = useQuery({
    queryKey: adminPrintTemplates.detailKey(id),
    queryFn: ({ signal }) => adminPrintTemplates.get(api, id, signal),
  });
  if (template.isPending) return <LoadingState />;
  if (template.isError)
    return <ErrorState error={template.error} retry={() => void template.refetch()} />;
  const first = template.data.layouts[0];
  const current = format ?? (first && findFormat(first.cardType, first.size)) ?? defaultFormat;
  return (
    <Editor
      key={formatKey(current)}
      template={template.data}
      format={current}
      name={name ?? template.data.name}
      onName={setName}
      onFormat={setFormat}
    />
  );
}

/** A size nobody has drawn yet starts from the plain layout in the colours of the template. */
function startingCard(template: AdminPrintTemplate, format: CardFormat): PrintCard {
  const like = template.layouts[0]?.sides.personal;
  const color = like?.items.find((item) => item.type === "wording" && item.color)?.color;
  return createDefaultCard(
    format,
    {
      background: like?.background.color ?? "#ffffff",
      text: color ?? "#2b2b2b",
      font: "EB Garamond",
    },
    sampleFacts,
    gifts,
    emptyFamily,
  );
}

function Editor({
  template,
  format,
  name,
  onName,
  onFormat,
}: {
  template: AdminPrintTemplate;
  format: CardFormat;
  name: string;
  onName: (name: string) => void;
  onFormat: (format: CardFormat) => void;
}) {
  const { api } = useRuntime();
  const { t } = useTranslation("printCard");
  const cache = useQueryClient();
  const existing = template.layouts.find((layout) => formatKey(layout) === formatKey(format));
  const [initialCard] = useState(() => existing ?? startingCard(template, format));
  // Kept from the moment the layout was opened, so a colleague's later save is not overwritten.
  const [version, setVersion] = useState(template.version);

  function accept(saved: AdminPrintTemplate) {
    setVersion(saved.version);
    cache.setQueryData(adminPrintTemplates.detailKey(template.id), saved);
    void cache.invalidateQueries({ queryKey: adminPrintTemplates.key });
  }
  function friendly(error: unknown) {
    const known = [
      "PRINT_TEMPLATE_CONFLICT",
      "PRINT_TEMPLATE_INVALID",
      "PRINT_TEMPLATE_MEDIA_NOT_SHARED",
    ];
    if (error instanceof ApiError && error.backendCode === "PRINT_TEMPLATE_HAS_ISSUES")
      return new Error(error.message);
    const code = error instanceof ApiError ? error.backendCode : undefined;
    return new Error(t(code && known.includes(code) ? `errors.${code}` : "errors.generic"));
  }
  async function save(card: PrintCard) {
    try {
      accept(
        await adminPrintTemplates.save(api, template.id, {
          name: name.trim(),
          layouts: [card],
          expectedVersion: version,
        }),
      );
    } catch (error) {
      throw friendly(error);
    }
  }
  const status = !template.publishedVersion
    ? "neverPublished"
    : template.hasUnpublishedChanges
      ? "changed"
      : template.isVisible
        ? "visible"
        : "hidden";
  return (
    <PrintStudio
      initialCard={initialCard}
      saved={Boolean(existing)}
      status={{ finalized: false, outdated: false, unfinalized: false }}
      facts={sampleFacts}
      guests={[]}
      gifts={gifts}
      checkInSvg={sampleQrSvg}
      onlinePublished
      title={t("catalogue.sampleData")}
      backHref="/admin/print-templates"
      exportHref="/admin/print-templates"
      modeTabs={null}
      copySources={[]}
      onCopy={async () => undefined}
      onlineTexts={[]}
      onlineImages={[]}
      family={emptyFamily}
      paperTemplates={[]}
      catalogue={{
        name,
        onName,
        layouts: template.layouts.map(formatKey),
        statusText: t(`catalogue.status.${status}`),
      }}
      onFormat={(cardType, size) => {
        const next = findFormat(cardType, size);
        if (next) onFormat(next);
      }}
      onSave={save}
      onFinalize={async (card) => {
        await save(card);
        try {
          accept(await adminPrintTemplates.publish(api, template.id));
          void cache.invalidateQueries({ queryKey: ["print-templates"] });
        } catch (error) {
          throw friendly(error);
        }
      }}
      onUploadImage={async (file) => {
        const asset = await adminPrintTemplates.upload(api, template.id, file);
        return { ...asset, src: resolveMediaUrl(asset.src) ?? asset.src };
      }}
      loadImages={async () => []}
    />
  );
}
