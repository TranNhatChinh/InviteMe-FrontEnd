"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueries } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileEdit,
  LayoutGrid,
  Pencil,
  Plus,
  Printer,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import {
  buildPaperStudioHref,
  buildTemplatePickerHref,
  formatCardSizeCm,
  resolvePrintDesignState,
  type PrintDesignState,
} from "@/features/invitations";
import { PrintCardThumbnail } from "@/features/template-studio";
import { receptionPath } from "@/features/weddings";
import { getPrintWorkspace, printDesignKey } from "@/shared/api/print-design";
import type { Reception } from "@/shared/api/receptions";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { PaperTemplateGallery } from "./paper-template-gallery";

function stateBadgeClass(state: PrintDesignState): string {
  switch (state) {
    case "ready":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300";
    case "outdated":
    case "changed":
      return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200";
    case "draft":
      return "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

export function WeddingPrintCardsSection({
  weddingId,
  receptions,
}: {
  weddingId: string;
  receptions: readonly Reception[];
}) {
  const { t } = useTranslation("invitations");
  const { t: tPrint } = useTranslation("printCard");
  const { api } = useRuntime();
  const { can } = usePermission();
  const router = useRouter();

  const canEdit = can("WEDDING_EDIT");
  const weddingBase = `/weddings/${encodeURIComponent(weddingId)}`;

  const printWorkspaces = useQueries({
    queries: receptions.map((rec) => ({
      queryKey: printDesignKey(weddingId, rec.id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getPrintWorkspace(api, weddingId, rec.id, signal),
      staleTime: 30_000,
    })),
  });

  function handleUsePaperTemplate(templateId: string) {
    const singleReceptionId = receptions.length === 1 ? receptions[0]?.id : null;
    router.push(
      buildPaperStudioHref({
        weddingId,
        receptionId: singleReceptionId,
        paperTemplate: templateId,
      }),
    );
  }

  return (
    <section
      data-testid="wedding-print-cards-section"
      aria-labelledby="template-hub-print-heading"
      className="space-y-6 rounded-3xl border border-amber-200/80 bg-gradient-to-b from-amber-50/35 via-card to-card p-5 shadow-2xs sm:p-6 dark:border-amber-900/50 dark:from-amber-950/15"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-amber-200/60 pb-5 dark:border-amber-900/40">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-amber-100/80 px-2.5 py-0.5 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
            <Printer className="size-3.5" aria-hidden="true" />
            <span>{t("templateHub.print.badge")}</span>
          </div>
          <h2
            id="template-hub-print-heading"
            className="font-display text-xl font-semibold text-foreground sm:text-2xl"
          >
            {t("templateHub.print.title")}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("templateHub.print.description")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 rounded-full">
            <Link href={buildTemplatePickerHref(weddingBase, "print")}>
              <LayoutGrid className="size-3.5 text-amber-700" aria-hidden="true" />
              <span>{t("templateHub.print.browseCatalog")}</span>
            </Link>
          </Button>
          {canEdit && receptions.length > 0 && (
            <Button
              asChild
              size="sm"
              className="h-9 gap-1.5 rounded-full bg-amber-600 text-white hover:bg-amber-700"
            >
              <Link
                href={buildPaperStudioHref({
                  weddingId,
                  receptionId: receptions.length === 1 ? receptions[0]?.id : null,
                })}
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                <span>{t("templateHub.print.openStudio")}</span>
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Per-Reception Print Card Status */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            {t("templateHub.print.byReceptionTitle")}
          </h3>
          <p className="text-xs text-muted-foreground">{t("templateHub.print.byReceptionHint")}</p>
        </div>

        {receptions.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-amber-300/80 bg-card/80 p-5">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                {t("templateHub.print.noReceptionsTitle")}
              </p>
              <p className="max-w-xl text-xs text-muted-foreground">
                {t("templateHub.print.noReceptionsDescription")}
              </p>
            </div>
            <Button asChild size="sm" className="h-9 gap-1.5 rounded-full">
              <Link href={`${receptionPath(weddingId)}?create=1`}>
                <Plus className="size-4" aria-hidden="true" />
                <span>{t("templateHub.createFirstReception")}</span>
              </Link>
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {receptions.map((rec, index) => {
              const query = printWorkspaces[index];
              const data = query?.data;
              const design = data?.designs.find((item) => item.isActive) ?? data?.designs[0];
              const state = resolvePrintDesignState(design);
              const facts = {
                coupleNames: data?.coupleNames,
                invitationTitle: data?.invitationTitle ?? "",
                startsAt: data?.startsAt,
                timezone: data?.timezone ?? rec.timezone ?? "Asia/Ho_Chi_Minh",
                venueName: data?.venueName ?? rec.venueName,
                venueAddress: data?.venueAddress ?? rec.venueAddress,
              };

              return (
                <article
                  key={rec.id}
                  data-print-overview-reception={rec.id}
                  className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-2xs sm:flex-row"
                >
                  <div className="grid h-36 w-full shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted/40 p-2.5 sm:h-auto sm:w-32">
                    {query?.isPending ? (
                      <div className="size-full animate-pulse rounded-lg bg-muted" />
                    ) : design ? (
                      <PrintCardThumbnail
                        card={design.document}
                        facts={facts}
                        label={`${rec.name} · ${tPrint("summary.title")}`}
                      />
                    ) : (
                      <Printer className="size-8 text-muted-foreground/60" aria-hidden="true" />
                    )}
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="truncate text-sm font-semibold text-foreground">
                          {rec.name}
                        </h4>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${stateBadgeClass(state)}`}
                        >
                          {state === "ready" ? (
                            <CheckCircle2 className="size-3" aria-hidden="true" />
                          ) : state === "outdated" || state === "changed" ? (
                            <AlertTriangle className="size-3" aria-hidden="true" />
                          ) : (
                            <FileEdit className="size-3" aria-hidden="true" />
                          )}
                          <span>{tPrint(`summary.${state}`)}</span>
                        </span>
                      </div>

                      <p className="text-xs text-muted-foreground">
                        {design
                          ? `${tPrint(`types.${design.cardType}`)} · ${formatCardSizeCm(design.size)}`
                          : t("templateHub.print.notConfiguredHint")}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {canEdit && (
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1.5 rounded-full border-amber-300/80 bg-amber-50/70 px-3 text-xs font-medium text-amber-950 hover:bg-amber-100"
                        >
                          <Link href={buildPaperStudioHref({ weddingId, receptionId: rec.id })}>
                            <Pencil className="size-3" aria-hidden="true" />
                            <span>{tPrint(design ? "summary.edit" : "summary.create")}</span>
                          </Link>
                        </Button>
                      )}
                      <Button
                        asChild
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground"
                      >
                        <Link href={`${receptionPath(weddingId, rec.id)}/invitations?tab=print`}>
                          <span>{t("templateHub.print.openExportTab")}</span>
                          <ArrowRight className="size-3" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Paper Template Gallery Strip */}
      <div className="space-y-3 border-t border-amber-200/60 pt-5 dark:border-amber-900/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              {t("templateHub.print.quickGalleryTitle")}
            </h3>
            <p className="text-xs text-muted-foreground">
              {t("templateHub.print.quickGallerySubtitle")}
            </p>
          </div>
        </div>
        <PaperTemplateGallery hideHeading onUse={handleUsePaperTemplate} />
      </div>
    </section>
  );
}
