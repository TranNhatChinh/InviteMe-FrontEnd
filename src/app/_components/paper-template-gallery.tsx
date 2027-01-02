"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { PrintCardThumbnail } from "@/features/template-studio";
import { listPrintTemplates, printTemplatesKey } from "@/shared/api/print-templates";
import { cardFormats, defaultFormat, type CardFormat } from "@/shared/print-card/geometry";
import { sampleFacts, sampleFamily, sampleGift } from "@/shared/print-card/sample";
import { applyTemplate } from "@/shared/print-card/template";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import styles from "./invitation-category-preview.module.css";

const gifts = [sampleGift];
const formatKey = (format: CardFormat) => `${format.cardType}:${format.size}`;

export function usePaperTemplates(format: CardFormat = defaultFormat, enabled = true) {
  const { api } = useRuntime();
  return useQuery({
    queryKey: printTemplatesKey(format),
    queryFn: ({ signal }) => listPrintTemplates(api, format, signal),
    staleTime: 60_000,
    enabled,
  });
}

/** Three real covers for the paper card group on the home page. */
export function PaperCategoryPreview() {
  const { t } = useTranslation("landing");
  const templates = usePaperTemplates();
  // The boldest cover goes last, on top of the pile.
  const preferred = ["hoa-dao-hong", "cam-tu-cau-xanh", "long-phung-do"];
  const all = templates.data ?? [];
  const known = preferred.flatMap((slug) => all.filter((template) => template.slug === slug));
  const selected = [...all.filter((template) => !known.includes(template)), ...known].slice(-3);
  return (
    <div className={styles.preview} aria-label={t("paperTitle")}>
      {selected.length ? (
        <div className={styles.collage} aria-hidden="true">
          {selected.map((template, index) => (
            <div key={template.id} className={`${styles.paper} ${styles[`paper${index}`]}`}>
              <PrintCardThumbnail
                card={template.document}
                facts={sampleFacts}
                label={template.name}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.placeholder} role="status">
          {templates.isError ? (
            <button type="button" onClick={() => void templates.refetch()}>
              {t("templatePreviewRetry")}
            </button>
          ) : (
            t(templates.isPending ? "templatePreviewLoading" : "paperTitle")
          )}
        </div>
      )}
    </div>
  );
}

export function PaperTemplateGallery({
  onUse,
  hideHeading = false,
  maxItems,
}: {
  onUse: (id: string) => void;
  hideHeading?: boolean;
  maxItems?: number;
}) {
  const { t } = useTranslation("ui", { keyPrefix: "catalog" });
  const templates = usePaperTemplates();
  const [opened, setOpened] = useState<{ id: string; name: string } | null>(null);
  if (templates.isPending) return <p role="status">{t("loadingPaper")}</p>;
  if (templates.isError)
    return (
      <p role="alert">
        {t("paperLoadError")}{" "}
        <button type="button" className="underline" onClick={() => void templates.refetch()}>
          {t("retry")}
        </button>
      </p>
    );
  if (templates.data.length === 0)
    return <p className="mt-8 text-center text-sm text-muted-foreground">{t("noPaper")}</p>;
  const visibleTemplates =
    typeof maxItems === "number" && maxItems > 0
      ? templates.data.slice(0, maxItems)
      : templates.data;
  return (
    <section
      aria-labelledby={hideHeading ? undefined : "paper-templates"}
      className={hideHeading ? "mt-2" : "mt-8 mb-7"}
    >
      {!hideHeading && (
        <>
          <h2 id="paper-templates" className="font-display text-2xl">
            {t("paperTab")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("paperHelp")}</p>
        </>
      )}
      <ul
        className={
          hideHeading
            ? "grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4 lg:gap-x-6"
            : "mt-5 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4 lg:gap-x-6"
        }
      >
        {visibleTemplates.map((template) => (
          <li key={template.id} className="flex flex-col gap-3">
            <button
              type="button"
              className="block w-full rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4"
              aria-label={t("viewTemplateAria", { name: template.name })}
              onClick={() => setOpened(template)}
            >
              <PrintCardThumbnail
                card={template.document}
                facts={sampleFacts}
                gifts={gifts}
                label={template.name}
              />
            </button>
            <h3 className="font-semibold break-words">{template.name}</h3>
            <div className="mt-auto flex flex-wrap gap-2">
              <Button size="sm" onClick={() => onUse(template.id)}>
                {t("useTemplate")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setOpened(template)}>
                {t("viewDemo")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Modal
        open={opened !== null}
        onClose={() => setOpened(null)}
        title={opened?.name ?? t("paperTab")}
        description={t("previewSample")}
        size="wide"
      >
        {opened && <PaperPreview template={opened} onUse={() => onUse(opened.id)} />}
      </Modal>
    </section>
  );
}

/** Cover and inside of one template, in whichever size the couple is thinking of. */
function PaperPreview({
  template,
  onUse,
}: {
  template: { id: string; name: string };
  onUse: () => void;
}) {
  const { t } = useTranslation("ui", { keyPrefix: "catalog" });
  const { t: card } = useTranslation("printCard");
  const [format, setFormat] = useState<CardFormat>(defaultFormat);
  const templates = usePaperTemplates(format);
  const blank = templates.data?.find((item) => item.id === template.id)?.document;
  const document = useMemo(
    () => blank && applyTemplate(blank, sampleFacts, gifts, sampleFamily),
    [blank],
  );
  return (
    <div className="space-y-5">
      <label className="flex flex-wrap items-center gap-3 text-sm">
        {t("paperSize")}
        <select
          className="h-10 rounded-lg border bg-background px-3 text-sm"
          value={formatKey(format)}
          onChange={(event) => {
            const next = cardFormats.find((item) => formatKey(item) === event.target.value);
            if (next) setFormat(next);
          }}
        >
          {cardFormats.map((item) => (
            <option key={formatKey(item)} value={formatKey(item)}>
              {card(`types.${item.cardType}`)},{" "}
              {item.size
                .split("x")
                .map((mm) => Number(mm) / 10)
                .join(" × ")}{" "}
              cm
            </option>
          ))}
        </select>
      </label>
      {document ? (
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start sm:justify-center">
          {(["cover", "inside"] as const).map((show) => (
            <figure
              key={show}
              className={
                show === "cover"
                  ? "w-full max-w-64 sm:w-1/3"
                  : format.cardType === "FLAT"
                    ? "w-full max-w-64 sm:w-1/3"
                    : "w-full min-w-0 sm:flex-1"
              }
            >
              <PrintCardThumbnail
                key={formatKey(format)}
                card={document}
                facts={sampleFacts}
                gifts={gifts}
                show={show}
                label={`${template.name}, ${t(show === "cover" ? "paperCover" : "paperInside")}`}
              />
              <figcaption className="mt-2 text-center text-sm text-muted-foreground">
                {t(show === "cover" ? "paperCover" : "paperInside")}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <p role="status" className="py-16 text-center text-sm text-muted-foreground">
          {templates.isPending
            ? t("loadingPaper")
            : templates.isError
              ? t("paperLoadError")
              : card("paperTemplates.empty")}
        </p>
      )}
      <div className="flex justify-end">
        <Button onClick={onUse}>
          {t("useTemplate")} <ArrowRight size={16} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
