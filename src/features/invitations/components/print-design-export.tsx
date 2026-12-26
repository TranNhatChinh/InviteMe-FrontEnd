"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileDown,
  Info,
  LoaderCircle,
  PenTool,
  Printer,
  Settings2,
  TestTube2,
  X,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { getPrintWorkspace, printDesignKey } from "@/shared/api/print-design";
import { usePermission } from "@/shared/components/permission-guard";
import { findFormat } from "@/shared/print-card/geometry";
import type { PackageMode } from "@/shared/print-card/pdf";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { exportPrintedInvitationCards } from "../api/printed-cards.api";
import { buildPaperStudioHref, formatCardSizeCm } from "../lib/template-hub";
import { PrintPackageError, buildPrintPackage } from "../utils/print-package";

const modes: PackageMode[] = ["PER_GUEST", "COMBINED", "SPLIT"];

function download(folder: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${folder}.zip`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Top status & readiness alerts for paper card printing (no finalized design / outdated / reprint / missing honorifics). */
export function PrintDesignReadinessBanner({
  weddingId,
  receptionId,
  selectedIds,
  availableIds,
  onSelect,
  onGoToDesign,
}: {
  weddingId: string;
  receptionId: string;
  selectedIds: string[];
  availableIds: string[];
  onSelect: (ids: string[]) => void;
  onGoToDesign?: (() => void) | undefined;
}) {
  const { t } = useTranslation("printCard");
  const { api } = useRuntime();
  const { can } = usePermission();
  const workspace = useQuery({
    queryKey: printDesignKey(weddingId, receptionId),
    queryFn: ({ signal }) => getPrintWorkspace(api, weddingId, receptionId, signal),
  });

  if (workspace.isPending) return null;
  if (workspace.isError) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/20 bg-destructive/5 p-4 text-sm"
      >
        <span>{t("export.loadFailed")}</span>
        <Button type="button" size="sm" variant="outline" onClick={() => void workspace.refetch()}>
          {t("export.retry")}
        </Button>
      </div>
    );
  }

  const active = workspace.data?.designs.find((design) => design.isActive);
  const ready = Boolean(active && !active.outdated);
  const studioHref = buildPaperStudioHref({ weddingId, receptionId });

  if (!ready) {
    return (
      <section
        aria-labelledby="print-design-readiness"
        className="overflow-hidden rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/80 via-card to-card p-5 shadow-2xs dark:border-amber-900/50 dark:from-amber-950/20"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
              {active?.outdated ? (
                <AlertTriangle className="size-5" aria-hidden="true" />
              ) : (
                <Printer className="size-5" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1">
              <h3 id="print-design-readiness" className="text-base font-semibold text-foreground">
                {active?.outdated ? t("export.outdatedTitle") : t("export.none")}
              </h3>
              <p className="max-w-2xl text-sm text-muted-foreground">
                {active?.outdated ? t("outdated") : t("export.emptyJourneyHint")}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {can("WEDDING_EDIT") ? (
              <Button
                asChild
                className="gap-1.5 rounded-full bg-amber-600 text-white hover:bg-amber-700"
              >
                <Link href={studioHref}>
                  <PenTool className="size-4" aria-hidden="true" />
                  <span>{active ? t("summary.edit") : t("summary.create")}</span>
                </Link>
              </Button>
            ) : (
              onGoToDesign && (
                <Button type="button" size="sm" className="rounded-full" onClick={onGoToDesign}>
                  <PenTool className="size-4" aria-hidden="true" />
                  {t("export.goDesign")}
                </Button>
              )
            )}
          </div>
        </div>

        {!active && (
          <ol className="mt-4 grid gap-2 border-t border-amber-200/60 pt-4 text-xs sm:grid-cols-3 dark:border-amber-900/40">
            {(
              [
                ["1", t("export.journeySteps.design")],
                ["2", t("export.journeySteps.export")],
                ["3", t("export.journeySteps.handover")],
              ] as const
            ).map(([num, label]) => (
              <li
                key={num}
                className="flex items-center gap-2.5 rounded-xl bg-background/80 px-3 py-2 text-muted-foreground ring-1 ring-amber-200/50"
              >
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-amber-100 text-[11px] font-bold text-amber-900">
                  {num}
                </span>
                <span className="font-medium text-foreground">{label}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    );
  }

  const reprint = (workspace.data?.reprintGuestIds ?? []).filter((id) => availableIds.includes(id));
  const plainNames = (workspace.data?.guests ?? [])
    .filter((guest) => selectedIds.includes(guest.id) && !guest.honorific?.trim())
    .map((guest) => guest.recipientName);

  if (reprint.length === 0 && plainNames.length === 0) return null;

  return (
    <div className="space-y-2">
      {reprint.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 sm:text-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{t("export.reprint", { count: reprint.length })}</span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 rounded-full border-amber-300 bg-background text-xs"
            onClick={() => onSelect(reprint)}
          >
            {t("export.selectReprint")}
          </Button>
        </div>
      )}
      {plainNames.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
          <Info className="mt-0.5 size-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            {t("export.noHonorific", {
              count: plainNames.length,
              names: plainNames.slice(0, 5).join(", "),
            })}
          </span>
        </p>
      )}
    </div>
  );
}

/** Sticky export action dock placed right below the guest list in Step 1. */
export function PrintDesignExport({
  weddingId,
  receptionId,
  selectedIds,
  availableIds,
  onClearSelection,
  onGoToHandover,
}: {
  weddingId: string;
  receptionId: string;
  selectedIds: string[];
  availableIds: string[];
  onClearSelection?: () => void;
  onGoToHandover?: () => void;
}) {
  const { t } = useTranslation("printCard");
  const { api } = useRuntime();
  const cache = useQueryClient();
  const cancelled = useRef(false);
  const [mode, setMode] = useState<PackageMode>("PER_GUEST");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);
  const [message, setMessage] = useState<{
    tone: "ok" | "error";
    text: string;
    canProceedToHandover?: boolean;
  } | null>(null);

  const workspace = useQuery({
    queryKey: printDesignKey(weddingId, receptionId),
    queryFn: ({ signal }) => getPrintWorkspace(api, weddingId, receptionId, signal),
  });
  const active = workspace.data?.designs.find((design) => design.isActive);
  const format = active && findFormat(active.cardType, active.size);
  const ready = Boolean(active && format && !active.outdated);

  if (workspace.isPending || workspace.isError || !ready || !active || !format) {
    return null;
  }

  function buildPrintInstructions(cardCount: number): string[] {
    if (!format) return [];
    return [
      t("export.sheet.title"),
      t("export.sheet.size", {
        open: `${format.width} × ${format.height}`,
        bleed: `${format.width + 6} × ${format.height + 6}`,
      }),
      t("export.sheet.cut"),
      ...(format.cardType === "FLAT"
        ? []
        : [t("export.sheet.fold", { count: format.panels.shared.length - 1 })]),
      t("export.sheet.flip"),
      t("export.sheet.scale"),
      t("export.sheet.quantity", { count: cardCount }),
      t("export.sheet.colour"),
      t("export.sheet.test"),
    ];
  }

  function describe(error: unknown) {
    if (error instanceof PrintPackageError)
      return t(`export.errors.${error.reason}`, { names: error.names.slice(0, 5).join(", ") });
    const known = [
      "PRINT_DESIGN_OUTDATED",
      "PRINT_DESIGN_NOT_FINALIZED",
      "INVITATION_NOT_PUBLISHED",
      "GIFT_QR_UNAVAILABLE",
      "GUEST_NOT_FOUND",
    ];
    const code = error instanceof ApiError ? error.backendCode : undefined;
    return t(code && known.includes(code) ? `export.errors.${code}` : "export.errors.generic");
  }

  async function run(test: boolean) {
    const guestIds = test
      ? [selectedIds[0] ?? availableIds[0]].filter((id): id is string => Boolean(id))
      : selectedIds;
    if (!format || guestIds.length === 0) return;
    cancelled.current = false;
    setOptionsOpen(false);
    setMessage(null);
    setProgress({ label: t("export.preparing"), pct: 8 });
    try {
      const request = (markAsExported: boolean) =>
        exportPrintedInvitationCards(api, weddingId, receptionId, {
          guestIds,
          usePrintDesign: true,
          markAsExported,
        });
      // Cards are marked as exported only after the files are really made.
      const batch = await request(false);
      const instructions = buildPrintInstructions(batch.cards.length);
      const finished = await buildPrintPackage({
        batch,
        mode: test ? "COMBINED" : mode,
        instructions,
        groupLabel: (card) => t(`invitations:printedCards.groups.${card.group}`),
        onProgress: (current, total) =>
          setProgress({
            label: t("export.progress", { current, total }),
            pct: Math.min(98, Math.max(10, Math.round((current / Math.max(1, total)) * 100))),
          }),
        onZip: (folder, bytes) => download(test ? `${folder}-in-thu` : folder, bytes),
        isCancelled: () => cancelled.current,
      });
      if (!finished) {
        setMessage({ tone: "ok", text: t("export.cancelled") });
        return;
      }
      if (!test) {
        await request(true);
        for (const queryKey of [
          ["printed-card-targets", weddingId],
          ["invitation-delivery-summary", weddingId],
          ["guest-planning", weddingId],
          printDesignKey(weddingId, receptionId),
        ]) {
          void cache.invalidateQueries({ queryKey });
        }
      }
      setMessage({
        tone: "ok",
        text: t(test ? "export.testDone" : "export.done", { count: batch.cards.length }),
        canProceedToHandover: !test,
      });
    } catch (error) {
      setMessage({ tone: "error", text: describe(error) });
      void workspace.refetch();
    } finally {
      setProgress(null);
    }
  }

  const guideLines = buildPrintInstructions(Math.max(1, selectedIds.length || availableIds.length));

  return (
    <section
      aria-labelledby="print-design-export"
      className="sticky bottom-3 z-10 space-y-3 rounded-2xl border border-amber-200/90 bg-card/95 p-3.5 shadow-lg backdrop-blur-sm sm:p-4 dark:border-amber-900/50"
    >
      <h3 id="print-design-export" className="sr-only">
        {t("export.title")}
      </h3>

      {/* Collapsible PDF Layout Chooser — hidden by default to keep UI clean */}
      {optionsOpen && (
        <div className="space-y-2.5 rounded-xl border border-border bg-muted/30 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">{t("export.mode")}</span>
            <button
              type="button"
              onClick={() => setOptionsOpen(false)}
              className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={t("export.closeOptions")}
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
          <fieldset className="grid gap-2 sm:grid-cols-3" disabled={progress !== null}>
            <legend className="sr-only">{t("export.mode")}</legend>
            {modes.map((value) => (
              <label
                key={value}
                className="flex cursor-pointer gap-2 rounded-xl border bg-background p-2.5 text-xs transition has-[:checked]:border-primary has-[:checked]:bg-primary/5"
              >
                <input
                  type="radio"
                  name="print-package"
                  checked={mode === value}
                  onChange={() => setMode(value)}
                  className="mt-0.5 size-3.5 accent-primary"
                />
                <span className="space-y-0.5">
                  <span className="block font-semibold text-foreground">
                    {t(`export.modes.${value}.title`)}
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    {t(`export.modes.${value}.hint`)}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        </div>
      )}

      {/* Active generation progress bar */}
      {progress && (
        <div role="status" className="space-y-1.5 rounded-xl bg-amber-50/80 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-amber-950">
            <span className="inline-flex items-center gap-1.5">
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              {progress.label}
            </span>
            <button
              type="button"
              onClick={() => {
                cancelled.current = true;
              }}
              className="font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-950"
            >
              {t("export.cancel")}
            </button>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-200/70">
            <div
              className="h-full rounded-full bg-amber-600 transition-all duration-200"
              style={{ width: `${progress.pct}%` }}
            />
          </div>
        </div>
      )}

      {/* Feedback & smooth handoff to Step 2 */}
      {!progress && message && (
        <div
          role={message.tone === "error" ? "alert" : "status"}
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm ${
            message.tone === "ok"
              ? "border border-emerald-200 bg-emerald-50 text-emerald-950"
              : "border border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            {message.tone === "ok" && (
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
            )}
            <span>{message.text}</span>
          </span>
          {message.canProceedToHandover && onGoToHandover && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onGoToHandover}
              className="h-8 gap-1 rounded-full border-emerald-300 bg-background text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <span>{t("export.goHandoverAfterExport")}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      {/* Main Dock Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 font-semibold tabular-nums ${
              selectedIds.length > 0
                ? "bg-primary/10 text-primary"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {t("invitations:printedCards.selectedCountPill", { count: selectedIds.length })}
          </span>

          {selectedIds.length > 0 && onClearSelection && (
            <button
              type="button"
              onClick={onClearSelection}
              className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              {t("invitations:printedCards.clearSelection")}
            </button>
          )}

          <span className="hidden text-border sm:inline" aria-hidden="true">
            |
          </span>

          <button
            type="button"
            disabled={progress !== null}
            onClick={() => setOptionsOpen((open) => !open)}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground transition hover:bg-muted/60 disabled:opacity-50"
          >
            <Settings2 className="size-3 text-muted-foreground" aria-hidden="true" />
            <span>{t(`export.modes.${mode}.title`)}</span>
          </button>

          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-muted-foreground transition hover:bg-muted/60 hover:text-foreground"
          >
            <Info className="size-3" aria-hidden="true" />
            <span>{t("export.printShopGuide")}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 rounded-full text-xs"
            disabled={progress !== null || availableIds.length === 0}
            onClick={() => void run(true)}
          >
            <TestTube2 className="size-3.5" aria-hidden="true" />
            <span>{t("export.test")}</span>
          </Button>

          <Button
            type="button"
            size="sm"
            className="h-9 gap-1.5 rounded-full px-4 text-xs font-semibold shadow-xs"
            disabled={progress !== null || selectedIds.length === 0}
            onClick={() => void run(false)}
          >
            <FileDown className="size-4" aria-hidden="true" />
            <span>{t("export.download", { count: selectedIds.length })}</span>
          </Button>
        </div>
      </div>

      {guideOpen && (
        <Modal
          open={guideOpen}
          onClose={() => setGuideOpen(false)}
          size="small"
          eyebrow={`${t(`types.${active.cardType}`)} · ${formatCardSizeCm(active.size)}`}
          title={t("export.sheet.title")}
          description={t("export.printShopGuideSubtitle")}
        >
          <ul className="space-y-2.5 text-sm text-foreground">
            {guideLines.slice(1).map((line, index) => (
              <li
                key={index}
                className="flex items-start gap-2.5 rounded-xl border bg-muted/25 px-3.5 py-2.5 text-xs leading-relaxed sm:text-sm"
              >
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-amber-100 text-[11px] font-bold text-amber-900">
                  {index + 1}
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </section>
  );
}
