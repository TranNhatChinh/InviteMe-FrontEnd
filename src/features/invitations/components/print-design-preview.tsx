"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Eye, Maximize2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { getPrintWorkspace, printDesignKey } from "@/shared/api/print-design";
import { cardImages, guestLabel } from "@/shared/print-card/document";
import { BLEED_MM, findFormat, type CardSideName } from "@/shared/print-card/geometry";
import { drawPreview, loadPrintFonts, loadPrintImages } from "@/shared/print-card/render";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { formatCardSizeCm } from "../lib/template-hub";

const sides: CardSideName[] = ["shared", "personal"];
const PX_PER_MM = 6;
const ZOOM_PX_PER_MM = 8;

type Guest = { id: string; honorific?: string | null | undefined; recipientName: string };

/** The finalised paper card state. It shares its query with the export panel. */
export function usePrintDesignState(weddingId: string, receptionId: string, enabled: boolean) {
  const { api } = useRuntime();
  const query = useQuery({
    queryKey: printDesignKey(weddingId, receptionId),
    queryFn: ({ signal }) => getPrintWorkspace(api, weddingId, receptionId, signal),
    enabled,
  });
  const workspace = query.data;
  const design = workspace?.designs.find((value) => value.isActive);
  return {
    active: workspace && design ? { workspace, design } : null,
    isLoaded: Boolean(workspace),
    isError: query.isError,
    refetch: query.refetch,
  };
}

/** The finalised paper card. It shares its query with the export panel. */
export function useActivePrintDesign(weddingId: string, receptionId: string, enabled: boolean) {
  return usePrintDesignState(weddingId, receptionId, enabled).active;
}

function ZoomedSidesStage({
  active: { workspace, design },
  name,
  wording,
  gifts,
  labels,
}: {
  active: NonNullable<ReturnType<typeof useActivePrintDesign>>;
  name: string;
  wording: string;
  gifts: Array<
    NonNullable<ReturnType<typeof useActivePrintDesign>>["workspace"]["giftOptions"][number] & {
      qrSvg?: string | null | undefined;
    }
  >;
  labels: "flat" | "folded";
}) {
  const { t } = useTranslation("printCard");
  const canvases = useRef<Partial<Record<CardSideName, HTMLCanvasElement | null>>>({});
  const card = design.document;
  const format = findFormat(card.cardType, card.size);

  useEffect(() => {
    let current = true;
    void Promise.all([
      loadPrintImages([
        ...cardImages(card),
        ...gifts.map((gift) => gift.imageUrl).filter((src): src is string => Boolean(src)),
      ]),
      loadPrintFonts(card),
    ]).then(({ 0: { images } }) => {
      if (!current) return;
      for (const side of sides) {
        const canvas = canvases.current[side];
        if (canvas) {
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
            ZOOM_PX_PER_MM,
          );
        }
      }
    });
    return () => {
      current = false;
    };
  }, [card, gifts, name, wording, workspace]);

  if (!format) return null;

  return (
    <div className="space-y-4">
      <div className="grid gap-6 lg:grid-cols-2">
        {sides.map((side) => (
          <figure key={side} className="space-y-2">
            <figcaption className="text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t(`sides.${labels}.${side}`)}
            </figcaption>
            <div className="rounded-2xl bg-stone-100/90 p-4 sm:p-5 dark:bg-stone-900/50">
              <div
                className="relative mx-auto w-full overflow-hidden rounded-md bg-white shadow-[0_14px_34px_-12px_rgba(28,25,23,0.3)] ring-1 ring-black/5"
                style={{
                  aspectRatio: `${format.width} / ${format.height}`,
                  maxWidth: card.cardType === "FLAT" ? 420 : undefined,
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
            </div>
          </figure>
        ))}
      </div>
      <p className="text-center text-xs text-muted-foreground">{t("preview.sampleCodes")}</p>
    </div>
  );
}

/** Both sides of the paper card for one guest, drawn by the same code that makes the print files. */
export function PrintDesignPreview({
  active: { workspace, design },
  guest,
  guestPosition,
  totalGuests = 0,
  onNavigateGuest,
  compact = false,
}: {
  active: NonNullable<ReturnType<typeof useActivePrintDesign>>;
  guest: Guest | null;
  guestPosition?: number;
  totalGuests?: number;
  onNavigateGuest?: (direction: "prev" | "next") => void;
  compact?: boolean;
}) {
  const { t } = useTranslation("printCard");
  const canvases = useRef<Partial<Record<CardSideName, HTMLCanvasElement | null>>>({});
  const [drawn, setDrawn] = useState<"loading" | "ready" | "failed">("loading");
  const [activeSide, setActiveSide] = useState<CardSideName>("shared");
  const [zoomOpen, setZoomOpen] = useState(false);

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
          if (canvas) {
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
  const canNavigate = Boolean(onNavigateGuest && totalGuests > 1);

  return (
    <section
      aria-labelledby="print-design-preview"
      className="space-y-3.5 rounded-2xl border border-amber-200/70 bg-gradient-to-b from-amber-50/45 via-stone-50/70 to-card p-4 shadow-2xs dark:border-amber-900/40 dark:from-amber-950/15 dark:via-card dark:to-card"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="print-design-preview" className="text-sm font-semibold text-foreground">
              {t("preview.title")}
            </h3>
            <span className="inline-flex items-center rounded-full border border-amber-200/80 bg-amber-100/70 px-2 py-0.5 text-[11px] font-medium text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
              {t(`types.${card.cardType}`)} · {formatCardSizeCm(card.size)}
            </span>
          </div>
          <p className="truncate text-xs text-muted-foreground">{t("preview.guest", { name })}</p>
        </div>

        {!compact && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setZoomOpen(true)}
            className="h-8 shrink-0 gap-1.5 rounded-full bg-background px-2.5 text-xs"
            aria-label={t("preview.zoomButton")}
          >
            <Maximize2 className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t("preview.zoomButton")}</span>
          </Button>
        )}
      </div>

      {/* Instant side switcher — both canvases stay mounted for instant 0ms flip */}
      <div
        role="tablist"
        aria-label={t("side")}
        className="grid grid-cols-2 gap-1 rounded-xl bg-stone-200/70 p-1 dark:bg-muted/70"
      >
        {sides.map((side) => {
          const isActive = activeSide === side;
          return (
            <button
              key={side}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveSide(side)}
              className={`inline-flex h-8 items-center justify-center rounded-lg px-3 text-xs font-semibold transition ${
                isActive
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t(`sides.${labels}.${side}`)}
            </button>
          );
        })}
      </div>

      {design.hasUnfinalizedChanges && (
        <p className="rounded-xl border border-amber-200/80 bg-amber-50/90 px-3 py-2 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          {t("preview.unfinalized")}
        </p>
      )}
      {drawn === "failed" && (
        <p
          role="alert"
          className="rounded-xl border border-amber-200/80 bg-amber-50/90 px-3 py-2 text-xs text-amber-950"
        >
          {t("preview.failed")}
        </p>
      )}

      {/* Tactile warm paper showcase stage */}
      <div className="rounded-2xl border border-stone-200/80 bg-stone-100/85 p-3.5 sm:p-4 dark:border-border dark:bg-stone-900/40">
        {sides.map((side) => (
          <figure key={side} className={activeSide === side ? "space-y-1.5" : "hidden"}>
            <figcaption className="sr-only">{t(`sides.${labels}.${side}`)}</figcaption>
            {/* Shows the card after cutting, so the bleed is left out. */}
            <div
              className="relative mx-auto w-full overflow-hidden rounded-md bg-white shadow-[0_14px_34px_-12px_rgba(28,25,23,0.28)] ring-1 ring-black/5"
              style={{
                aspectRatio: `${format.width} / ${format.height}`,
                maxWidth: card.cardType === "FLAT" ? 290 : undefined,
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
      </div>

      {/* Guest stepper bar */}
      {canNavigate ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-card px-2 py-1.5">
          <button
            type="button"
            onClick={() => onNavigateGuest?.("prev")}
            aria-label={t("preview.prevGuest")}
            className="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <div className="min-w-0 text-center">
            <p className="truncate text-xs font-semibold text-foreground">{name}</p>
            {guestPosition !== undefined && (
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {guestPosition} / {totalGuests}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigateGuest?.("next")}
            aria-label={t("preview.nextGuest")}
            className="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Eye className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{t("preview.sampleCodes")}</span>
        </div>
      )}

      {canNavigate && (
        <p className="text-[11px] text-muted-foreground">{t("preview.sampleCodes")}</p>
      )}

      {zoomOpen && (
        <Modal
          open={zoomOpen}
          onClose={() => setZoomOpen(false)}
          size="wide"
          eyebrow={`${t(`types.${card.cardType}`)} · ${formatCardSizeCm(card.size)}`}
          title={t("preview.zoomTitle", { name })}
        >
          <ZoomedSidesStage
            active={{ workspace, design }}
            name={name}
            wording={wording}
            gifts={gifts}
            labels={labels}
          />
        </Modal>
      )}
    </section>
  );
}
