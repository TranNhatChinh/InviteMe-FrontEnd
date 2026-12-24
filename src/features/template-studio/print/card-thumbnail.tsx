"use client";

import { useEffect, useRef, useState } from "react";
import {
  cardImages,
  type PrintCard,
  type PrintFacts,
  type PrintGift,
} from "@/shared/print-card/document";
import { BLEED_MM, findFormat } from "@/shared/print-card/geometry";
import { drawPreview, loadPrintFonts, loadPrintImages } from "@/shared/print-card/render";
import { sampleGuest, sampleQrSvg } from "@/shared/print-card/sample";

const none: PrintGift[] = [];

/** The front cover, or the whole inside, drawn by the same code that prints it. Scales with its container. */
export function PrintCardThumbnail({
  card,
  facts,
  label,
  gifts = none,
  show = "cover",
}: {
  card: PrintCard;
  facts: PrintFacts;
  label: string;
  gifts?: PrintGift[];
  show?: "cover" | "inside";
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const format = findFormat(card.cardType, card.size);
  const front = format?.panels.shared.find((panel) => panel.role === "front");
  const area = !format
    ? null
    : show === "inside"
      ? { x: 0, width: format.width }
      : front
        ? { x: front.x, width: front.width }
        : null;
  useEffect(() => {
    let current = true;
    const pictures = gifts.flatMap((gift) => (gift.imageUrl ? [gift.imageUrl] : []));
    void Promise.all([
      loadPrintImages([...cardImages(card), ...pictures]),
      loadPrintFonts(card),
    ]).then(([{ images }]) => {
      if (!current || !canvas.current) return;
      drawPreview(
        canvas.current,
        card,
        show === "inside" ? "personal" : "shared",
        { facts, guest: sampleGuest, gifts, images, checkInSvg: sampleQrSvg },
        4,
      );
      setReady(true);
    });
    return () => {
      current = false;
    };
  }, [card, facts, gifts, show]);
  if (!format || !area) return null;
  // Percentages of the visible part, so the drawing follows whatever width the page gives it.
  const across = (mm: number) => `${(mm / area.width) * 100}%`;
  const down = (mm: number) => `${(mm / format.height) * 100}%`;
  return (
    <div
      role="img"
      aria-label={label}
      className="relative w-full overflow-hidden rounded-sm bg-white shadow-md"
      style={{ aspectRatio: `${area.width} / ${format.height}` }}
    >
      <canvas
        ref={canvas}
        className={`absolute max-w-none transition-opacity motion-reduce:transition-none ${ready ? "opacity-100" : "opacity-0"}`}
        style={{
          left: across(-(area.x + BLEED_MM)),
          top: down(-BLEED_MM),
          width: across(format.width + 2 * BLEED_MM),
          height: down(format.height + 2 * BLEED_MM),
        }}
      />
    </div>
  );
}
