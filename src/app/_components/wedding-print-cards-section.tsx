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
      return "bg-muted text-foreground border-border";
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
      className="space-y-8"
    >
      {/* Per-Reception Print Card Status */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h2
              id="template-hub-print-heading"
              className="font-display text-xl font-semibold text-foreground"
            >
              {t("templateHub.print.byReceptionTitle")}
            </h2>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {t("templateHub.print.description")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 rounded-xl">
              <Link href={buildTemplatePickerHref(weddingBase, "print")}>
                <LayoutGrid className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span>{t("templateHub.print.browseCatalog")}</span>
              </Link>
            </Button>
            {canEdit && receptions.length > 0 && (
              <Button asChild size="sm" className="h-9 gap-1.5 rounded-xl">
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

        {receptions.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-border bg-card p-6">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                {t("templateHub.print.noReceptionsTitle")}
              </p>
              <p className="max-w-xl text-xs leading-5 text-muted-foreground">
                {t("templateHub.print.noReceptionsDescription")}
              </p>
            </div>
            <Button asChild size="sm" className="h-9 gap-1.5 rounded-xl">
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
                  className="flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-2xs transition hover:border-primary/30 sm:flex-row"
                >
                  <div className="grid h-36 w-full shrink-0 place-items-center overflow-hidden rounded-xl border border-border/70 bg-muted/25 p-2.5 sm:h-auto sm:w-32">
                    {query?.isPending ? (
                      <div className="size-full animate-pulse rounded-lg bg-muted" />
                    ) : design ? (
                      <PrintCardThumbnail
                        card={design.document}
                        facts={facts}
                        label={`${rec.name} · ${tPrint("summary.title")}`}
                      />
                    ) : (
                      <Printer className="size-8 text-muted-foreground/50" aria-hidden="true" />
                    )}
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="truncate font-display text-lg font-semibold text-foreground">
                          {rec.name}
                        </h3>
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

                    <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                      {canEdit && (
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1.5 rounded-xl px-3 text-xs font-medium"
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
                        className="h-8 gap-1 rounded-xl px-2.5 text-xs text-muted-foreground hover:text-foreground"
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

      {/* Compact Featured Paper Template Strip (4 items + View Full Catalog) */}
      <div className="space-y-4 rounded-2xl border border-border/80 bg-card p-5 shadow-2xs">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-foreground">
              {t("templateHub.print.quickGalleryTitle")}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t("templateHub.print.quickGallerySubtitle")}
            </p>
          </div>
          <Button asChild variant="ghost" size="sm" className="h-8 gap-1 rounded-xl text-xs">
            <Link href={buildTemplatePickerHref(weddingBase, "print")}>
              <span>{t("templateHub.print.viewAllCatalog")}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <PaperTemplateGallery hideHeading maxItems={4} onUse={handleUsePaperTemplate} />
      </div>
    </section>
  );
}
