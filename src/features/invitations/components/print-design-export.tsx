"use client";

import { useRef, useState } from "react";
import { FileDown, PenTool, TestTube2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { getPrintWorkspace, printDesignKey } from "@/shared/api/print-design";
import { findFormat } from "@/shared/print-card/geometry";
import type { PackageMode } from "@/shared/print-card/pdf";
import { Button } from "@/shared/ui/button";
import { exportPrintedInvitationCards } from "../api/printed-cards.api";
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

/** Print files made from the couple's own paper card design. */
export function PrintDesignExport({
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
  const cache = useQueryClient();
  const cancelled = useRef(false);
  const [mode, setMode] = useState<PackageMode>("PER_GUEST");
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const workspace = useQuery({
    queryKey: printDesignKey(weddingId, receptionId),
    queryFn: ({ signal }) => getPrintWorkspace(api, weddingId, receptionId, signal),
  });
  const active = workspace.data?.designs.find((design) => design.isActive);
  const format = active && findFormat(active.cardType, active.size);
  const reprint = (workspace.data?.reprintGuestIds ?? []).filter((id) => availableIds.includes(id));

  // Names are printed with the form of address, so say which guests would come out without one.
  const plainNames = (workspace.data?.guests ?? [])
    .filter((guest) => selectedIds.includes(guest.id) && !guest.honorific?.trim())
    .map((guest) => guest.recipientName);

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
    setMessage(null);
    setProgress(t("export.preparing"));
    try {
      const request = (markAsExported: boolean) =>
        exportPrintedInvitationCards(api, weddingId, receptionId, {
          guestIds,
          usePrintDesign: true,
          markAsExported,
        });
      // Cards are marked as exported only after the files are really made.
      const batch = await request(false);
      const instructions = [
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
        t("export.sheet.quantity", { count: batch.cards.length }),
        t("export.sheet.colour"),
        t("export.sheet.test"),
      ];
      const finished = await buildPrintPackage({
        batch,
        mode: test ? "COMBINED" : mode,
        instructions,
        groupLabel: (card) => t(`invitations:printedCards.groups.${card.group}`),
        onProgress: (current, total) => setProgress(t("export.progress", { current, total })),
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
        ])
          void cache.invalidateQueries({ queryKey });
      }
      setMessage({
        tone: "ok",
        text: t(test ? "export.testDone" : "export.done", { count: batch.cards.length }),
      });
    } catch (error) {
      setMessage({ tone: "error", text: describe(error) });
      void workspace.refetch();
    } finally {
      setProgress(null);
    }
  }

  if (workspace.isPending) return null;
  if (workspace.isError)
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm"
      >
        <span>{t("export.loadFailed")}</span>
        <Button type="button" size="sm" variant="outline" onClick={() => void workspace.refetch()}>
          {t("export.retry")}
        </Button>
      </div>
    );
  const ready = Boolean(active && !active.outdated);
  return (
    <section
      className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5"
      aria-labelledby="print-design-export"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="print-design-export" className="font-semibold">
            {t("export.title")}
          </h3>
          <p className="text-sm text-muted-foreground">
            {active && format
              ? t("export.active", {
                  type: t(`types.${active.cardType}`),
                  size: active.size
                    .split("x")
                    .map((mm) => Number(mm) / 10)
                    .join(" × "),
                })
              : t("export.none")}
          </p>
        </div>
        {!ready && onGoToDesign && (
          <Button type="button" size="sm" onClick={onGoToDesign}>
            <PenTool aria-hidden="true" />
            {t("export.goDesign")}
          </Button>
        )}
      </div>
      {active?.outdated && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          {t("outdated")}
        </p>
      )}
      {ready && (
        <>
          {reprint.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
              <span>{t("export.reprint", { count: reprint.length })}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => onSelect(reprint)}>
                {t("export.selectReprint")}
              </Button>
            </div>
          )}
          {plainNames.length > 0 && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
              {t("export.noHonorific", {
                count: plainNames.length,
                names: plainNames.slice(0, 5).join(", "),
              })}
            </p>
          )}
          <fieldset className="grid gap-2 sm:grid-cols-3" disabled={progress !== null}>
            <legend className="mb-2 text-sm font-medium">{t("export.mode")}</legend>
            {modes.map((value) => (
              <label
                key={value}
                className="flex cursor-pointer gap-2 rounded-xl border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-brand-soft"
              >
                <input
                  type="radio"
                  name="print-package"
                  checked={mode === value}
                  onChange={() => setMode(value)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>
                  <span className="block font-medium">{t(`export.modes.${value}.title`)}</span>
                  <span className="text-xs text-muted-foreground">
                    {t(`export.modes.${value}.hint`)}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={progress !== null || selectedIds.length === 0}
              onClick={() => void run(false)}
            >
              <FileDown aria-hidden="true" />
              {t("export.download", { count: selectedIds.length })}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={progress !== null || availableIds.length === 0}
              onClick={() => void run(true)}
            >
              <TestTube2 aria-hidden="true" />
              {t("export.test")}
            </Button>
            {progress !== null && (
              <Button type="button" variant="ghost" onClick={() => (cancelled.current = true)}>
                {t("export.cancel")}
              </Button>
            )}
          </div>
        </>
      )}
      <div role="status" className="text-sm empty:hidden">
        {progress ??
          (message && (
            <p className={message.tone === "ok" ? "text-emerald-800" : "text-red-800"}>
              {message.text}
            </p>
          ))}
      </div>
    </section>
  );
}
