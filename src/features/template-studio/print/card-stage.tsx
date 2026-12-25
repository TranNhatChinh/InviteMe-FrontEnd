"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import Moveable from "react-moveable";
import {
  captionHeight,
  isGuestItem,
  isQr,
  updateSide,
  type PrintCard,
  type PrintFacts,
  type PrintGift,
  type PrintGuest,
  type PrintItem,
} from "@/shared/print-card/document";
import {
  BLEED_MM,
  MIN_QR_MM,
  SAFE_MM,
  foldLines,
  type CardFormat,
  type CardSideName,
} from "@/shared/print-card/geometry";
import { drawPreview, type PrintImages } from "@/shared/print-card/render";

const round = (value: number) => Math.round(value * 100) / 100;

/** The unfolded sheet. The picture is drawn by the same code that makes the print file. */
export function CardStage({
  card,
  format,
  side,
  scale,
  selectedId,
  issues,
  facts,
  guest,
  gifts,
  images,
  checkInSvg,
  ready,
  showGuides,
  label,
  itemLabel,
  onSelect,
  onChange,
}: {
  card: PrintCard;
  format: CardFormat;
  side: CardSideName;
  /** Screen pixels per millimetre. */
  scale: number;
  selectedId: string | null;
  issues: ReadonlySet<string>;
  facts: PrintFacts;
  guest: PrintGuest;
  gifts: PrintGift[];
  images: PrintImages;
  checkInSvg: string;
  ready: boolean;
  showGuides: boolean;
  label: string;
  itemLabel: (item: PrintItem) => string;
  onSelect: (id: string | null) => void;
  onChange: (id: string, patch: Partial<PrintItem>) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const moveable = useRef<Moveable>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [live, setLive] = useState<{ id: string; patch: Partial<PrintItem> } | null>(null);

  const shown = live
    ? updateSide(card, side, (value) => ({
        ...value,
        items: value.items.map((item) => (item.id === live.id ? { ...item, ...live.patch } : item)),
      }))
    : card;
  const items = shown.sides[side].items;
  // Same order as printing: guest blocks are always on top.
  const ordered = [...items.filter((i) => !isGuestItem(i)), ...items.filter(isGuestItem)];
  const selected = items.find((item) => item.id === selectedId);

  useEffect(() => {
    if (!canvas.current || !ready) return;
    const frame = requestAnimationFrame(() => {
      if (canvas.current)
        drawPreview(
          canvas.current,
          shown,
          side,
          { facts, guest, gifts, images, checkInSvg },
          scale * Math.min(2, window.devicePixelRatio || 1),
        );
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, side, scale, facts, guest, gifts, images, checkInSvg, ready]);

  useEffect(() => {
    // Measuring again in the middle of a gesture would restart it, so the handles would stop following.
    if (!live) moveable.current?.updateRect();
  }, [card, live, scale]);

  const at = (mm: number) => (mm + BLEED_MM) * scale;
  const mm = (px: number) => round(px / scale - BLEED_MM);
  const [width, height] = [
    (format.width + 2 * BLEED_MM) * scale,
    (format.height + 2 * BLEED_MM) * scale,
  ];
  const folds = foldLines(format, side);
  const panels = format.panels[side];
  const finish = () => {
    if (live) onChange(live.id, live.patch);
    setLive(null);
  };
  const move = (patch: Partial<PrintItem>) => selected && setLive({ id: selected.id, patch });
  /** Moveable reads the element right after each step, before React has painted the new size. */
  const resize = (
    element: HTMLElement | SVGElement,
    box: { x: number; y: number; width: number; height: number },
  ) => {
    Object.assign(element.style, {
      left: `${at(box.x)}px`,
      top: `${at(box.y)}px`,
      width: `${box.width * scale}px`,
      height: `${box.height * scale}px`,
    });
    move(box);
  };
  const line = (style: CSSProperties, className: string, key: string) => (
    <span
      key={key}
      aria-hidden="true"
      className={`pointer-events-none absolute ${className}`}
      style={style}
    />
  );

  return (
    <div
      role="group"
      aria-label={label}
      className="relative mx-auto shrink-0 bg-white shadow-lg"
      style={{ width, height }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onSelect(null);
      }}
    >
      <canvas ref={canvas} className="pointer-events-none absolute inset-0 size-full" />
      {ordered.map((item) => (
        <button
          key={item.id}
          type="button"
          ref={item.id === selectedId ? setTarget : undefined}
          aria-label={itemLabel(item)}
          aria-pressed={item.id === selectedId}
          onPointerDown={() => onSelect(item.id)}
          onFocus={() => onSelect(item.id)}
          className="absolute"
          style={{
            cursor: "move",
            padding: 0,
            // The site gives every button a touch height; here the box must match the block.
            minWidth: 0,
            minHeight: 0,
            borderRadius: 0,
            background: "transparent",
            border: `1px dashed ${
              issues.has(item.id) ? "#dc2626" : item.id === selectedId ? "#cf7892" : "transparent"
            }`,
            left: at(item.x),
            top: at(item.y),
            width: item.width * scale,
            height: item.height * scale,
            transform: `rotate(${item.rotation}deg)`,
          }}
        />
      ))}
      {showGuides && (
        <>
          {line(
            {
              left: at(0),
              top: at(0),
              width: format.width * scale,
              height: format.height * scale,
            },
            "border border-red-500/70",
            "cut",
          )}
          {panels.map((panel) =>
            line(
              {
                left: at(panel.x + SAFE_MM),
                top: at(SAFE_MM),
                width: (panel.width - 2 * SAFE_MM) * scale,
                height: (format.height - 2 * SAFE_MM) * scale,
              },
              "border border-dashed border-emerald-600/50",
              `safe-${panel.role}`,
            ),
          )}
          {folds.map((x) =>
            line(
              { left: at(x), top: 0, height },
              "border-l-2 border-dashed border-sky-600/80",
              `fold-${x}`,
            ),
          )}
        </>
      )}
      {selected && target && (
        <Moveable
          ref={moveable}
          target={target}
          draggable
          resizable
          rotatable={!isQr(selected)}
          keepRatio={isQr(selected)}
          renderDirections={isQr(selected) ? ["nw", "ne", "sw", "se"] : undefined}
          origin={false}
          snappable
          snapThreshold={6}
          snapDirections={{ left: true, right: true, center: true, top: true, bottom: true }}
          verticalGuidelines={panels.flatMap((panel) => [
            at(panel.x + SAFE_MM),
            at(panel.x + panel.width / 2),
            at(panel.x + panel.width - SAFE_MM),
          ])}
          horizontalGuidelines={[at(SAFE_MM), at(format.height / 2), at(format.height - SAFE_MM)]}
          flushSync={flushSync}
          onDragStart={(event) => event.set([at(selected.x), at(selected.y)])}
          onDrag={(event) =>
            move({ x: mm(event.beforeTranslate[0] ?? 0), y: mm(event.beforeTranslate[1] ?? 0) })
          }
          onDragEnd={finish}
          onResizeStart={(event) => {
            event.setOrigin(["%", "%"]);
            if (event.dragStart) event.dragStart.set([at(selected.x), at(selected.y)]);
          }}
          onResize={(event) => {
            const [x, y] = [
              mm(event.drag.beforeTranslate[0] ?? 0),
              mm(event.drag.beforeTranslate[1] ?? 0),
            ];
            if (isQr(selected)) {
              const size = Math.max(MIN_QR_MM, round(event.width / scale));
              resize(event.target, {
                x,
                y,
                width: size,
                height: round(size + captionHeight(selected.type)),
              });
            } else
              resize(event.target, {
                x,
                y,
                width: Math.max(2, round(event.width / scale)),
                height: Math.max(selected.shape === "line" ? 0.5 : 2, round(event.height / scale)),
              });
          }}
          onResizeEnd={finish}
          onRotateStart={(event) => event.set(selected.rotation)}
          onRotate={(event) => {
            const angle = Math.round(event.beforeRotate) % 360;
            move({ rotation: Math.abs(angle) < 3 ? 0 : angle });
          }}
          onRotateEnd={finish}
        />
      )}
    </div>
  );
}
