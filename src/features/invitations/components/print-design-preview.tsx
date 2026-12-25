"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { getPrintWorkspace, printDesignKey } from "@/shared/api/print-design";
import { cardImages, guestLabel } from "@/shared/print-card/document";
import { BLEED_MM, findFormat, type CardSideName } from "@/shared/print-card/geometry";
import { drawPreview, loadPrintFonts, loadPrintImages } from "@/shared/print-card/render";

const sides: CardSideName[] = ["shared", "personal"];
const PX_PER_MM = 6;

type Guest = { id: string; honorific?: string | null | undefined; recipientName: string };

/** The finalised paper card. It shares its query with the export panel. */
export function useActivePrintDesign(weddingId: string, receptionId: string, enabled: boolean) {
  const { api } = useRuntime();
  const workspace = useQuery({
    queryKey: printDesignKey(weddingId, receptionId),
    queryFn: ({ signal }) => getPrintWorkspace(api, weddingId, receptionId, signal),
    enabled,
  }).data;
  const design = workspace?.designs.find((value) => value.isActive);
  return workspace && design ? { workspace, design } : null;
}

/** Both sides of the paper card for one guest, drawn by the same code that makes the print files. */
export function PrintDesignPreview({
  active: { workspace, design },
  guest,
}: {
  active: NonNullable<ReturnType<typeof useActivePrintDesign>>;
  guest: Guest | null;
}) {
  const { t } = useTranslation("printCard");
  const canvases = useRef<Partial<Record<CardSideName, HTMLCanvasElement | null>>>({});
  const [drawn, setDrawn] = useState<"loading" | "ready" | "failed">("loading");
  const card = design.document;
  const format = findFormat(card.cardType, card.size);
  const shown = guest ?? workspace.guests[0] ?? null;
  const name = shown ? guestLabel(shown.honorific, shown.recipientName) : t("preview.sampleGuest");
  const wording = workspace.guests.find((value) => value.id === shown?.id)?.wordingContent ?? "";
  const gifts = useMemo(
    () =>
      workspace.giftOptions
        .filter((option) => option.available)
        .map((option) => ({ ...option, qrSvg: option.sampleQrSvg })),
    [workspace],
  );

  useEffect(() => {
    let current = true;
    void Promise.all([
      loadPrintImages([
        ...cardImages(card),
        ...gifts.map((gift) => gift.imageUrl).filter((src): src is string => Boolean(src)),
      ]),
      loadPrintFonts(card),
    ])
      .then(([{ images, failed }]) => {
        if (!current) return;
        for (const side of sides) {
          const canvas = canvases.current[side];
          if (canvas)
            drawPreview(
              canvas,
              card,
              side,
              {
                facts: workspace,
                guest: { name, wording },
                gifts,
                images,
                checkInSvg: workspace.sampleQrSvg,
              },
              PX_PER_MM,
            );
        }
        setDrawn(failed.length ? "failed" : "ready");
      })
      .catch(() => {
        if (current) setDrawn("failed");
      });
    return () => {
      current = false;
    };
  }, [card, gifts, name, wording, workspace]);

  if (!format) return null;
  const labels = card.cardType === "FLAT" ? "flat" : "folded";
  return (
    <section
      aria-labelledby="print-design-preview"
      className="space-y-3 rounded-2xl border bg-muted/20 p-4"
    >
      <div>
        <h3 id="print-design-preview" className="font-semibold">
          {t("preview.title")}
        </h3>
        <p className="text-sm text-muted-foreground">{t("preview.guest", { name })}</p>
      </div>
      {design.hasUnfinalizedChanges && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          {t("preview.unfinalized")}
        </p>
      )}
      {drawn === "failed" && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          {t("preview.failed")}
        </p>
      )}
      {sides.map((side) => (
        <figure key={side} className="space-y-1.5">
          <figcaption className="text-xs font-medium">{t(`sides.${labels}.${side}`)}</figcaption>
          {/* Shows the card after cutting, so the bleed is left out. */}
          <div
            className="relative mx-auto w-full overflow-hidden rounded-md bg-white shadow-md"
            style={{
              aspectRatio: `${format.width} / ${format.height}`,
              maxWidth: card.cardType === "FLAT" ? 300 : undefined,
            }}
          >
            <canvas
              ref={(node) => {
                canvases.current[side] = node;
              }}
              role="img"
              aria-label={`${t(`sides.${labels}.${side}`)}: ${name}`}
              className="absolute max-w-none"
              style={{
                left: `${(-BLEED_MM / format.width) * 100}%`,
                top: `${(-BLEED_MM / format.height) * 100}%`,
                width: `${((format.width + 2 * BLEED_MM) / format.width) * 100}%`,
                height: `${((format.height + 2 * BLEED_MM) / format.height) * 100}%`,
              }}
            />
          </div>
        </figure>
      ))}
      <p className="text-xs text-muted-foreground">{t("preview.sampleCodes")}</p>
    </section>
  );
}
