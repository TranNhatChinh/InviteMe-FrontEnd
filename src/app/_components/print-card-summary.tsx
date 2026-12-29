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
      className="overflow-hidden rounded-2xl border border-border/80 bg-card"
    >
      {/* Minimalist Channel Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-5 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-0.5 text-xs font-medium text-foreground">
            <Printer className="size-3 text-muted-foreground" aria-hidden="true" />
            <span>{tInv("templateHub.print.badge")}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {tInv("templateHub.print.receptionChannelHint")}
          </span>
        </div>

        <Button
          asChild
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 rounded-lg bg-background px-3 text-xs font-medium"
        >
          <Link href={buildTemplatePickerHref(receptionBase, "print")}>
            <LayoutGrid className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>{tInv("templateHub.print.browseCatalog")}</span>
          </Link>
        </Button>
      </div>

      <div className="grid md:grid-cols-[260px_1fr]">
        <div className="grid min-h-52 place-items-center border-b border-border/60 bg-muted/20 p-6 md:border-r md:border-b-0">
          {design ? (
            <PrintCardThumbnail card={design.document} facts={facts} label={t("summary.title")} />
          ) : (
            <div className="flex flex-col items-center gap-2.5 text-center text-muted-foreground">
              <svg
                width="108"
                height="92"
                viewBox="0 0 108 92"
                fill="none"
                aria-hidden="true"
                className="text-muted-foreground/60"
              >
                {/* Left card */}
                <g transform="rotate(-11 38 48)">
                  <rect
                    x="14"
                    y="16"
                    width="48"
                    height="64"
                    rx="4"
                    fill="#fff"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  />
                  {/* Minimalist leaf sprig */}
                  <path
                    d="M28 60C30 48 34 38 39 28"
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeLinecap="round"
                  />
                  <path
                    d="M32 49C27 47 24 44 23 41C27 41 30 44 32 49Z"
                    stroke="currentColor"
                    strokeWidth="0.9"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M35 41C40 39 43 36 44 33C40 33 37 36 35 41Z"
                    stroke="currentColor"
                    strokeWidth="0.9"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M30 56C35 55 38 53 40 50C36 49 32 52 30 56Z"
                    stroke="currentColor"
                    strokeWidth="0.9"
                    strokeLinejoin="round"
                  />
                  {/* Tiny QR placeholder */}
                  <rect
                    x="42"
                    y="60"
                    width="12"
                    height="12"
                    rx="1.5"
                    stroke="currentColor"
                    strokeWidth="1"
                  />
                  <rect x="44.5" y="62.5" width="3" height="3" fill="currentColor" />
                  <rect x="49" y="62.5" width="2.5" height="2.5" fill="currentColor" />
                  <rect x="44.5" y="67" width="2.5" height="2.5" fill="currentColor" />
                  <rect x="48.5" y="66.5" width="3" height="3" fill="currentColor" />
                </g>
                {/* Right card */}
                <g transform="rotate(8 72 48)">
                  <rect
                    x="48"
                    y="15"
                    width="48"
                    height="64"
                    rx="4"
                    fill="#fff"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  />
                  {/* Interlocking rings */}
                  <circle cx="69" cy="34" r="5" stroke="currentColor" strokeWidth="1" />
                  <circle cx="75" cy="34" r="5" stroke="currentColor" strokeWidth="1" />
                  {/* Delicate text lines */}
                  <path
                    d="M58 48H86M62 54H82M65 60H79"
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeLinecap="round"
                  />
                  <path
                    d="M61 68H83"
                    stroke="currentColor"
                    strokeWidth="0.9"
                    strokeLinecap="round"
                    opacity="0.55"
                  />
                </g>
              </svg>
              <span className="text-xs font-medium">{t("summary.none")}</span>
            </div>
          )}
        </div>
        <div className="flex flex-col justify-between gap-5 p-5 sm:p-6">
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

          <div className="flex flex-wrap gap-2.5 border-t border-border/60 pt-4">
            {can("WEDDING_EDIT") && (
              <Button
                asChild
                size="sm"
                className="h-9 gap-1.5 rounded-lg bg-foreground px-4 text-xs font-medium text-background hover:bg-foreground/90"
              >
                <Link href={buildPaperStudioHref({ weddingId, receptionId })}>
                  <Pencil className="size-3.5" aria-hidden="true" />
                  {t(design ? "summary.edit" : "summary.create")}
                </Link>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 rounded-lg px-4 text-xs font-medium"
              onClick={onExport}
            >
              <Printer className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>
                {design?.isActive && !design.outdated
                  ? t("summary.export")
                  : tInv("templateHub.print.openExportTab")}
              </span>
              <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
