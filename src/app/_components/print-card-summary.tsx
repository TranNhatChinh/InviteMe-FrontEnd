"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileEdit,
  LayoutGrid,
  Pencil,
  Printer,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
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
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";

function statusTone(state: PrintDesignState): string {
  switch (state) {
    case "ready":
      return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300";
    case "outdated":
    case "changed":
      return "border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200";
    case "draft":
      return "border-sky-200 bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

/** Paper card entry next to the online design, with clear channel framing and actions. */
export function PrintCardSummary({
  weddingId,
  receptionId,
  onExport,
}: {
  weddingId: string;
  receptionId: string;
  onExport: () => void;
}) {
  const { t } = useTranslation("printCard");
  const { t: tInv } = useTranslation("invitations");
  const { api } = useRuntime();
  const { can } = usePermission();
  const workspace = useQuery({
    queryKey: printDesignKey(weddingId, receptionId),
    queryFn: ({ signal }) => getPrintWorkspace(api, weddingId, receptionId, signal),
  });
  const data = workspace.data;
  const design = data?.designs.find((value) => value.isActive) ?? data?.designs[0];
  const facts = useMemo(
    () => ({
      coupleNames: data?.coupleNames,
      invitationTitle: data?.invitationTitle ?? "",
      startsAt: data?.startsAt,
      timezone: data?.timezone ?? "Asia/Ho_Chi_Minh",
      venueName: data?.venueName,
      venueAddress: data?.venueAddress,
    }),
    [data],
  );
  const state = resolvePrintDesignState(design);
  const receptionBase = receptionPath(weddingId, receptionId);

  return (
    <section
      aria-labelledby="print-card-summary"
      data-testid="reception-print-card-section"
      className="overflow-hidden rounded-3xl border border-amber-200/80 bg-card shadow-2xs dark:border-amber-900/50"
    >
      {/* Distinct Channel Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/60 bg-amber-50/45 px-5 py-3.5 sm:px-7 dark:border-amber-900/40 dark:bg-amber-950/20">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-amber-100/90 px-2.5 py-0.5 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-200">
            <Printer className="size-3.5" aria-hidden="true" />
            <span>{tInv("templateHub.print.badge")}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {tInv("templateHub.print.receptionChannelHint")}
          </span>
        </div>

        <Button
          asChild
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 rounded-full px-3 text-xs text-amber-950 hover:bg-amber-100/70 dark:text-amber-200"
        >
          <Link href={buildTemplatePickerHref(receptionBase, "print")}>
            <LayoutGrid className="size-3.5" aria-hidden="true" />
            <span>{tInv("templateHub.print.browseCatalog")}</span>
          </Link>
        </Button>
      </div>

      <div className="grid md:grid-cols-[304px_1fr]">
        <div className="grid min-h-60 place-items-center border-b bg-muted/40 p-6 md:border-b-0 md:border-r">
          {design ? (
            <PrintCardThumbnail card={design.document} facts={facts} label={t("summary.title")} />
          ) : (
            <div className="flex flex-col items-center gap-2 text-center text-muted-foreground">
              <Printer className="size-11 opacity-60" aria-hidden="true" />
              <span className="text-xs">{t("summary.none")}</span>
            </div>
          )}
        </div>
        <div className="flex flex-col justify-between gap-5 p-5 sm:p-7 lg:p-8">
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <h2 id="print-card-summary" className="font-display text-2xl font-semibold">
                  {t("summary.title")}
                </h2>
                <p className="text-sm text-muted-foreground">{t("summary.description")}</p>
              </div>
              {data && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(state)}`}
                >
                  {state === "ready" ? (
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  ) : state === "outdated" || state === "changed" ? (
                    <AlertTriangle className="size-3.5" aria-hidden="true" />
                  ) : (
                    <FileEdit className="size-3.5" aria-hidden="true" />
                  )}
                  <span>{t(`summary.${state}`)}</span>
                </span>
              )}
            </div>

            {workspace.isError ? (
              <p role="status" className="text-sm text-destructive">
                {t("export.loadFailed")}{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => void workspace.refetch()}
                >
                  {t("export.retry")}
                </button>
              </p>
            ) : (
              design && (
                <p className="inline-flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-1.5 text-xs font-medium text-foreground">
                  <span>{t(`types.${design.cardType}`)}</span>
                  <span className="text-muted-foreground">·</span>
                  <span>{formatCardSizeCm(design.size)}</span>
                </p>
              )
            )}
          </div>

          <div className="flex flex-wrap gap-2.5 border-t pt-4">
            {can("WEDDING_EDIT") && (
              <Button
                asChild
                className="gap-1.5 rounded-full bg-amber-600 text-white hover:bg-amber-700"
              >
                <Link href={buildPaperStudioHref({ weddingId, receptionId })}>
                  <Pencil className="size-4" aria-hidden="true" />
                  {t(design ? "summary.edit" : "summary.create")}
                </Link>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="gap-1.5 rounded-full"
              onClick={onExport}
            >
              <Printer className="size-4" aria-hidden="true" />
              <span>
                {design?.isActive && !design.outdated
                  ? t("summary.export")
                  : tInv("templateHub.print.openExportTab")}
              </span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
