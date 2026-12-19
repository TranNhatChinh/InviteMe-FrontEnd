import type { PrintedInvitationCard, PrintedInvitationCardBatch } from "../api/printed-cards.api";
import { formatSharedArtworkFileName, formatSharedFrontCardFileName } from "./printed-card-zip";
import type { PrintedStudioCover } from "./printed-studio-document";
import {
  DEFAULT_COVER_DECORATION_URL,
  type PlannedBackdropItem,
  type PlannedForegroundItem,
  type PlannedImageItem,
  type PlannedPrintedInvitation,
  type PlannedStaticScheduleItem,
  type PlannedStaticVenueItem,
  type PlannedTemplateInvitation,
  type PlannedTextItem,
  type PrintedQrFooterSpec,
  type StudioFontFamily,
} from "./printed-studio-layout";

export const PRINTED_CARD_WIDTH = 1200;
export const PRINTED_CARD_HEIGHT = 840;

export const DESIGNED_PRINTED_CARD_WIDTH = 1200;
export const DESIGNED_PRINTED_CARD_HEIGHT = 1800;

const QR_IMAGE_SIZE = 300;
const TEMPLATE_FOOTER_QR_SIZE = 260;
const IMPORTED_BACK_QR_SIZE = 280;

const SERIF_FONT = '"Noto Serif", Georgia, serif';
const GARAMOND_FONT = '"EB Garamond", "Noto Serif", Georgia, serif';
const SANS_FONT = '"Be Vietnam Pro", sans-serif';

export type PrintedCardDisplayModel = {
  weddingTitle: string;
  receptionLabel: string;
  invitationHeading: string;
  guestDisplayName: string;
  expectedPeopleLabel: string;
  timeLabel: string;
  venueNameLabel: string;
  venueAddressLabel: string;
  qrCaption: string;
};

export type PrintedCardReceptionType = PrintedInvitationCardBatch["receptionType"];

export type PrintedImageCache = ReadonlyMap<string, HTMLImageElement | null>;

export type PrintedCardBatchMeta = {
  weddingTitle: string;
  receptionType: PrintedCardReceptionType;
  startsAt: string | null;
  endsAt?: string | null;
  timezone: string;
  venueName: string | null;
  venueAddress: string | null;
};

export type PrintedCardGuestMeta = {
  honorific: string | null;
  recipientName: string;
  expectedPeople: number;
  wordingContent?: string;
  recipientLabel?: string;
  invitationUrl?: string;
};

export type RenderedPrintedCardPage = {
  suffix: string;
  label: string;
  width: number;
  height: number;
  data: Uint8Array;
};

export const RECEPTION_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
  GROOM: { vi: "Tiệc nhà trai", en: "Groom's reception" },
  BRIDE: { vi: "Tiệc nhà gái", en: "Bride's reception" },
  JOINT: { vi: "Tiệc chung", en: "Wedding reception" },
  UNCLASSIFIED: { vi: "Tiệc cưới", en: "Wedding reception" },
};

function resolvePrintedReceptionLabel(raw: string, language: "vi" | "en"): string {
  const known = RECEPTION_TYPE_LABELS[raw];
  if (known) return known[language];
  const trimmed = raw.trim();
  return trimmed || (language === "vi" ? "Tiệc cưới" : "Wedding reception");
}

function resolveCanvasFontStack(fontFamily: StudioFontFamily | "Be Vietnam Pro"): string {
  if (fontFamily === "EB Garamond") return GARAMOND_FONT;
  if (fontFamily === "Georgia") return 'Georgia, "Noto Serif", serif';
  if (fontFamily === "Be Vietnam Pro") return SANS_FONT;
  return `Arial, ${SANS_FONT}`;
}

function formatReceptionStartTime(
  startsAt: string | null,
  timezone: string,
  language: "vi" | "en",
): string {
  const trimmedStartsAt = startsAt?.trim() ?? "";
  if (!trimmedStartsAt) {
    return language === "vi" ? "Thời gian sẽ thông báo sau" : "Time to be announced";
  }

  const parsed = new Date(trimmedStartsAt);
  if (Number.isNaN(parsed.getTime())) {
    return language === "vi" ? "Thời gian sẽ thông báo sau" : "Time to be announced";
  }

  const locale = language === "vi" ? "vi-VN" : "en-US";
  const baseOptions: Intl.DateTimeFormatOptions = {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    weekday: "long",
  };
  const requestedZone = timezone.trim() || "Asia/Ho_Chi_Minh";

  try {
    return new Intl.DateTimeFormat(locale, {
      ...baseOptions,
      timeZone: requestedZone,
    }).format(parsed);
  } catch {
    return new Intl.DateTimeFormat(locale, {
      ...baseOptions,
      timeZone: "UTC",
    }).format(parsed);
  }
}

function formatGuestDisplayName(
  honorific: string | null | undefined,
  recipientName: string,
  language: "vi" | "en",
): string {
  const cleanHonorific = honorific?.trim() ?? "";
  const cleanRecipient = recipientName.trim();
  const combinedGuestName =
    cleanHonorific && cleanRecipient
      ? `${cleanHonorific} ${cleanRecipient}`
      : cleanHonorific || cleanRecipient;
  return combinedGuestName || (language === "vi" ? "Quý khách" : "Honored Guest");
}

function formatExpectedPeopleLabel(expectedPeople: number, language: "vi" | "en"): string {
  const expectedCount = Math.max(0, Math.trunc(expectedPeople));
  return language === "vi"
    ? `Dành cho ${expectedCount} khách`
    : expectedCount === 1
      ? "Reserved for 1 guest"
      : `Reserved for ${expectedCount} guests`;
}

export function formatPrintedCardModel(
  batch: Omit<PrintedInvitationCardBatch, "cards" | "document">,
  card: Pick<PrintedInvitationCard, "honorific" | "recipientName" | "expectedPeople">,
  language: "vi" | "en",
): PrintedCardDisplayModel {
  const weddingTitle =
    batch.weddingTitle.trim() || (language === "vi" ? "Lễ cưới" : "Wedding Celebration");
  const receptionLabel = resolvePrintedReceptionLabel(batch.receptionType, language);
  const invitationHeading = language === "vi" ? "TRÂN TRỌNG KÍNH MỜI" : "CORDIALLY INVITED";
  const guestDisplayName = formatGuestDisplayName(card.honorific, card.recipientName, language);
  const expectedPeopleLabel = formatExpectedPeopleLabel(card.expectedPeople, language);
  const timeLabel = formatReceptionStartTime(batch.startsAt, batch.timezone, language);

  const cleanVenueName = batch.venueName?.trim() ?? "";
  const venueNameLabel =
    cleanVenueName || (language === "vi" ? "Địa điểm sẽ thông báo sau" : "Venue to be announced");
  const venueAddressLabel = batch.venueAddress?.trim() ?? "";

  const qrCaption =
    language === "vi"
      ? "Quét mã QR để xác nhận tham dự & check-in"
      : "Scan QR code to RSVP & check in";

  return {
    weddingTitle,
    receptionLabel,
    invitationHeading,
    guestDisplayName,
    expectedPeopleLabel,
    timeLabel,
    venueNameLabel,
    venueAddressLabel,
    qrCaption,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const safeRadius = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, width, height, safeRadius);
    return;
  }
  ctx.moveTo(x + safeRadius, y);
  ctx.lineTo(x + width - safeRadius, y);
  ctx.arc(x + width - safeRadius, y + safeRadius, safeRadius, -Math.PI / 2, 0);
  ctx.lineTo(x + width, y + height - safeRadius);
  ctx.arc(x + width - safeRadius, y + height - safeRadius, safeRadius, 0, Math.PI / 2);
  ctx.lineTo(x + safeRadius, y + height);
  ctx.arc(x + safeRadius, y + height - safeRadius, safeRadius, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + safeRadius);
  ctx.arc(x + safeRadius, y + safeRadius, safeRadius, Math.PI, (Math.PI * 3) / 2);
  ctx.closePath();
}

function drawArchPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const radius = Math.max(0, Math.min(width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x, y + height);
  ctx.lineTo(x, y + radius);
  ctx.arc(x + radius, y + radius, radius, Math.PI, -Math.PI / 2);
  ctx.lineTo(x + width - radius, y);
  ctx.arc(x + width - radius, y + radius, radius, -Math.PI / 2, 0);
  ctx.lineTo(x + width, y + height);
  ctx.closePath();
}

function drawOvalPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  ctx.beginPath();
  if (typeof ctx.ellipse === "function") {
    ctx.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
  } else {
    const r = Math.min(width, height) / 2;
    ctx.arc(x + width / 2, y + height / 2, r, 0, Math.PI * 2);
  }
  ctx.closePath();
}

function drawScallopPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const px = (pct: number) => x + (pct / 100) * width;
  const py = (pct: number) => y + (pct / 100) * height;
  ctx.beginPath();
  ctx.moveTo(px(20), py(0));
  ctx.lineTo(px(80), py(0));
  if (typeof ctx.quadraticCurveTo === "function") {
    ctx.quadraticCurveTo(px(90), py(0), px(90), py(10));
    ctx.quadraticCurveTo(px(100), py(10), px(100), py(20));
    ctx.lineTo(px(100), py(80));
    ctx.quadraticCurveTo(px(100), py(90), px(90), py(90));
    ctx.quadraticCurveTo(px(90), py(100), px(80), py(100));
    ctx.lineTo(px(20), py(100));
    ctx.quadraticCurveTo(px(10), py(100), px(10), py(90));
    ctx.quadraticCurveTo(px(0), py(90), px(0), py(80));
    ctx.lineTo(px(0), py(20));
    ctx.quadraticCurveTo(px(0), py(10), px(10), py(10));
    ctx.quadraticCurveTo(px(10), py(0), px(20), py(0));
  } else {
    ctx.lineTo(px(100), py(20));
    ctx.lineTo(px(100), py(80));
    ctx.lineTo(px(80), py(100));
    ctx.lineTo(px(20), py(100));
    ctx.lineTo(px(0), py(80));
    ctx.lineTo(px(0), py(20));
  }
  ctx.closePath();
}

function splitLongToken(ctx: CanvasRenderingContext2D, token: string, maxWidth: number): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const char of token) {
    const next = `${current}${char}`;
    if (current.length > 0 && ctx.measureText(next).width > maxWidth) {
      chunks.push(current);
      current = char;
    } else {
      current = next;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const normalized = text.trim();
  if (!normalized || maxLines <= 0) {
    return [];
  }

  const safeWidth = Math.max(20, maxWidth);
  const rawLines: string[] = [];
  for (const paragraph of normalized.split(/\r?\n/)) {
    const trimmedPara = paragraph.trim();
    if (!trimmedPara) {
      rawLines.push("");
      continue;
    }
    const words = trimmedPara.split(/\s+/).filter(Boolean);
    let currentLine = "";

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= safeWidth) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        rawLines.push(currentLine);
        currentLine = "";
      }

      if (ctx.measureText(word).width <= safeWidth) {
        currentLine = word;
      } else {
        const broken = splitLongToken(ctx, word, safeWidth);
        for (let i = 0; i < broken.length - 1; i++) {
          const piece = broken[i];
          if (piece) {
            rawLines.push(piece);
          }
        }
        currentLine = broken[broken.length - 1] ?? "";
      }
    }

    if (currentLine) {
      rawLines.push(currentLine);
    }
  }

  while (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") {
    rawLines.pop();
  }

  if (rawLines.length <= maxLines) {
    return rawLines;
  }

  const visible = rawLines.slice(0, maxLines);
  const overflowStart = visible[maxLines - 1] ?? "";
  let truncated = overflowStart;
  while (truncated.length > 0 && ctx.measureText(`${truncated}…`).width > safeWidth) {
    truncated = truncated.slice(0, -1).trimEnd();
  }
  visible[maxLines - 1] = truncated ? `${truncated}…` : "…";
  return visible;
}

function drawCornerAccents(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  strokeColor = "#C8B28E",
): void {
  const arm = 24;
  const corners: ReadonlyArray<{ x: number; y: number; dx: number; dy: number }> = [
    { x: 46, y: 46, dx: 1, dy: 1 },
    { x: canvasWidth - 46, y: 46, dx: -1, dy: 1 },
    { x: 46, y: canvasHeight - 46, dx: 1, dy: -1 },
    { x: canvasWidth - 46, y: canvasHeight - 46, dx: -1, dy: -1 },
  ];

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2.5;
  for (const corner of corners) {
    ctx.beginPath();
    ctx.moveTo(corner.x, corner.y + corner.dy * arm);
    ctx.lineTo(corner.x, corner.y);
    ctx.lineTo(corner.x + corner.dx * arm, corner.y);
    ctx.stroke();
  }
  ctx.restore();
}

function ensureSvgDimensions(qrSvg: string, sizePx: number): string {
  const trimmed = qrSvg.trim();
  if (!trimmed) {
    throw new Error("QR SVG content must not be empty.");
  }
  return trimmed.replace(/<svg\b([^>]*)>/i, (fullMatch, attrs: string) => {
    const hasWidth = /\bwidth\s*=/i.test(attrs);
    const hasHeight = /\bheight\s*=/i.test(attrs);
    if (hasWidth && hasHeight) {
      return fullMatch;
    }
    const extraWidth = hasWidth ? "" : ` width="${sizePx}"`;
    const extraHeight = hasHeight ? "" : ` height="${sizePx}"`;
    return `<svg${extraWidth}${extraHeight}${attrs}>`;
  });
}

function loadSvgObjectUrl(url: string, sizePx: number): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.width = sizePx;
    img.height = sizePx;
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to rasterize QR SVG image."));
    img.src = url;
  });
}

async function drawRasterizedQrSvg(
  ctx: CanvasRenderingContext2D,
  qrSvg: string,
  x: number,
  y: number,
  sizePx: number,
): Promise<void> {
  const normalizedSvg = ensureSvgDimensions(qrSvg, sizePx);
  const svgBlob = new Blob([normalizedSvg], { type: "image/svg+xml;charset=utf-8" });
  const objectUrl = URL.createObjectURL(svgBlob);
  try {
    const qrImage = await loadSvgObjectUrl(objectUrl, sizePx);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrImage, x, y, sizePx, sizePx);
    ctx.restore();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function encodeCanvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Failed to export printed invitation card canvas as PNG."));
      }
    }, "image/png");
  });
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await encodeCanvasPng(canvas);
  return new Uint8Array(await blob.arrayBuffer());
}

export async function preloadPrintedCardImages(
  urls: ReadonlyArray<string>,
): Promise<PrintedImageCache> {
  const uniqueUrls: string[] = [];
  const seen = new Set<string>();
  for (const rawUrl of urls) {
    const trimmed = rawUrl.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      uniqueUrls.push(trimmed);
    }
  }

  if (typeof Image === "undefined" || uniqueUrls.length === 0) {
    const emptyMap = new Map<string, HTMLImageElement | null>();
    for (const url of uniqueUrls) {
      emptyMap.set(url, null);
    }
    return emptyMap;
  }

  const entries = await Promise.all(
    uniqueUrls.map(
      (url) =>
        new Promise<[string, HTMLImageElement | null]>((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => resolve([url, img]);
          img.onerror = () => resolve([url, null]);
          img.src = url;
        }),
    ),
  );

  return new Map<string, HTMLImageElement | null>(entries);
}

function getImageNaturalSize(img: HTMLImageElement): { width: number; height: number } {
  const naturalWidth = img.naturalWidth > 0 ? img.naturalWidth : img.width;
  const naturalHeight = img.naturalHeight > 0 ? img.naturalHeight : img.height;
  return {
    width: naturalWidth > 0 ? naturalWidth : 600,
    height: naturalHeight > 0 ? naturalHeight : 800,
  };
}

function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  objectFit: "cover" | "contain",
): void {
  const { width: sw, height: sh } = getImageNaturalSize(img);
  if (dw <= 0 || dh <= 0 || sw <= 0 || sh <= 0) return;

  if (objectFit === "contain") {
    const scale = Math.min(dw / sw, dh / sh);
    const targetW = sw * scale;
    const targetH = sh * scale;
    const targetX = dx + (dw - targetW) / 2;
    const targetY = dy + (dh - targetH) / 2;
    ctx.drawImage(img, targetX, targetY, targetW, targetH);
    return;
  }

  // objectFit === "cover"
  const scale = Math.max(dw / sw, dh / sh);
  const cropW = dw / scale;
  const cropH = dh / scale;
  const cropX = Math.max(0, (sw - cropW) / 2);
  const cropY = Math.max(0, (sh - cropH) / 2);
  ctx.drawImage(img, cropX, cropY, cropW, cropH, dx, dy, dw, dh);
}

function drawSoftPlaceholderFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 8,
): void {
  ctx.save();
  drawRoundedRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = "rgba(180, 160, 140, 0.14)";
  ctx.fill();
  ctx.strokeStyle = "rgba(160, 138, 114, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function darkenHex(hex: string, factor: number): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return "#2A1812";
  const r = Math.max(0, Math.round(Number.parseInt(match[1] ?? "0", 16) * (1 - factor)));
  const g = Math.max(0, Math.round(Number.parseInt(match[2] ?? "0", 16) * (1 - factor)));
  const b = Math.max(0, Math.round(Number.parseInt(match[3] ?? "0", 16) * (1 - factor)));
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function drawTemplateBleedBackground(
  ctx: CanvasRenderingContext2D,
  plan: PlannedTemplateInvitation,
  imageCache: PrintedImageCache,
): void {
  const width = DESIGNED_PRINTED_CARD_WIDTH;
  const height = DESIGNED_PRINTED_CARD_HEIGHT;

  ctx.save();
  ctx.fillStyle = plan.background;
  ctx.fillRect(0, 0, width, height);

  if (plan.backgroundGradient && typeof ctx.createLinearGradient === "function") {
    const gradMatch = /^linear-gradient\(135deg,\s*(#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)$/i.exec(
      plan.backgroundGradient.trim(),
    );
    if (gradMatch) {
      const startColor = gradMatch[1];
      const endColor = gradMatch[2];
      if (startColor && endColor) {
        const gradient = ctx.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, startColor);
        gradient.addColorStop(1, endColor);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
      }
    }
  }

  if (plan.backgroundSrc) {
    const bgImg = imageCache.get(plan.backgroundSrc);
    if (bgImg) {
      ctx.save();
      ctx.globalAlpha = plan.isDarkBackground ? 0.22 : 0.45;
      drawFittedImage(ctx, bgImg, 0, 0, width, height, "cover");
      ctx.restore();
    }
  }

  ctx.restore();
}

function drawBackdropItems(
  ctx: CanvasRenderingContext2D,
  backdrops: ReadonlyArray<PlannedBackdropItem>,
  imageCache: PrintedImageCache,
): void {
  for (const backdrop of backdrops) {
    ctx.save();
    ctx.globalAlpha = backdrop.opacity;
    drawRoundedRectPath(
      ctx,
      backdrop.renderedX,
      backdrop.renderedY,
      backdrop.renderedWidth,
      backdrop.renderedHeight,
      backdrop.renderedBorderRadius,
    );

    if (backdrop.kind === "panel") {
      if (backdrop.background && backdrop.background !== "transparent") {
        ctx.fillStyle = backdrop.background;
        ctx.fill();
      }
    } else if (backdrop.src) {
      if (typeof ctx.clip === "function") {
        ctx.clip();
      }
      const img = imageCache.get(backdrop.src);
      if (img) {
        drawFittedImage(
          ctx,
          img,
          backdrop.renderedX,
          backdrop.renderedY,
          backdrop.renderedWidth,
          backdrop.renderedHeight,
          backdrop.objectFit ?? "cover",
        );
      }
    }
    ctx.restore();
  }
}

function drawPlannedImageItem(
  ctx: CanvasRenderingContext2D,
  item: PlannedImageItem,
  scale: number,
  imageCache: PrintedImageCache,
): void {
  const { renderedX: x, renderedY: y, renderedWidth: w, renderedHeight: h } = item;
  if (w <= 0 || h <= 0) return;

  ctx.save();
  ctx.globalAlpha = item.opacity;

  const hasTransform =
    (item.rotation !== 0 || item.flipX) &&
    typeof ctx.translate === "function" &&
    typeof ctx.rotate === "function" &&
    typeof ctx.scale === "function";

  let localX = x;
  let localY = y;
  if (hasTransform) {
    ctx.translate(x + w / 2, y + h / 2);
    if (item.rotation !== 0) {
      ctx.rotate((item.rotation * Math.PI) / 180);
    }
    if (item.flipX) {
      ctx.scale(-1, 1);
    }
    localX = -w / 2;
    localY = -h / 2;
  }

  if (item.imageShape === "arch") {
    drawArchPath(ctx, localX, localY, w, h);
  } else if (item.imageShape === "oval") {
    drawOvalPath(ctx, localX, localY, w, h);
  } else if (item.imageShape === "scallop") {
    drawScallopPath(ctx, localX, localY, w, h);
  } else {
    drawRoundedRectPath(ctx, localX, localY, w, h, Math.round(item.borderRadius * scale));
  }

  if (typeof ctx.clip === "function") {
    ctx.clip();
  }

  const cached = imageCache.get(item.src);
  if (cached) {
    drawFittedImage(ctx, cached, localX, localY, w, h, item.objectFit);
  } else {
    drawSoftPlaceholderFrame(
      ctx,
      localX,
      localY,
      w,
      h,
      Math.max(6, Math.round(item.borderRadius * scale)),
    );
  }

  ctx.restore();
}

function resolveDefaultWordingFallback(card: PrintedCardGuestMeta, language: "vi" | "en"): string {
  const label =
    card.recipientLabel?.trim() ||
    formatGuestDisplayName(card.honorific, card.recipientName, language);
  return language === "vi"
    ? `Trân trọng mời ${label} đến chung vui trong ngày cưới.`
    : `Cordially inviting ${label} to celebrate our wedding.`;
}

function drawPlannedTextItem(
  ctx: CanvasRenderingContext2D,
  item: PlannedTextItem,
  scale: number,
  card: PrintedCardGuestMeta,
  language: "vi" | "en",
): void {
  const { renderedX: x, renderedY: y, renderedWidth: w, renderedHeight: h } = item;
  if (w <= 0 || h <= 0) return;

  ctx.save();
  ctx.globalAlpha = item.opacity;

  const hasRotation =
    item.rotation !== 0 && typeof ctx.translate === "function" && typeof ctx.rotate === "function";

  let localX = x;
  let localY = y;
  if (hasRotation) {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((item.rotation * Math.PI) / 180);
    localX = -w / 2;
    localY = -h / 2;
  }

  if (item.background && item.background !== "transparent") {
    drawRoundedRectPath(ctx, localX, localY, w, h, Math.round(item.borderRadius * scale));
    ctx.fillStyle = item.background;
    ctx.fill();
  }

  const rawResolved =
    item.textBinding === "invitationWording"
      ? card.wordingContent?.trim() || resolveDefaultWordingFallback(card, language)
      : item.textBinding === "guest.honorific"
        ? (card.honorific?.trim() ?? "")
        : item.textBinding === "guest.recipientName"
          ? card.recipientName.trim()
          : item.textBinding === "guest.recipientLabel"
            ? card.recipientLabel?.trim() || card.recipientName.trim()
            : item.textBinding === "guest.rsvpUrl"
              ? (card.invitationUrl?.trim() ?? "")
              : item.text;
  const transformedText = item.uppercase ? rawResolved.toUpperCase() : rawResolved;

  if (transformedText.trim().length > 0) {
    const fontStyle = item.italic ? "italic " : "";
    const fontWeight = item.bold ? "700" : "400";
    const fontStack = resolveCanvasFontStack(item.fontFamily);
    ctx.font = `${fontStyle}${fontWeight} ${item.renderedFontSize}px ${fontStack}`;
    ctx.fillStyle = item.color;
    ctx.textBaseline = "top";

    const align =
      item.textAlign === "center" ? "center" : item.textAlign === "right" ? "right" : "left";
    ctx.textAlign = align;

    const lineStep = Math.max(
      item.renderedFontSize + 2,
      Math.round(item.renderedFontSize * item.lineHeight),
    );
    const maxLines = Math.max(
      2,
      Math.min(16, Math.ceil((h + lineStep * 0.75) / Math.max(1, lineStep)) + 2),
    );
    const lines = wrapCanvasText(ctx, transformedText, w, maxLines);

    const anchorX = align === "center" ? localX + w / 2 : align === "right" ? localX + w : localX;

    let cursorY = localY;
    for (const line of lines) {
      if (line.length > 0) {
        ctx.fillText(line, anchorX, cursorY);

        if (item.underline || item.strike) {
          const measuredWidth = ctx.measureText(line).width;
          const lineStartX =
            align === "center"
              ? anchorX - measuredWidth / 2
              : align === "right"
                ? anchorX - measuredWidth
                : anchorX;

          ctx.save();
          ctx.strokeStyle = item.color;
          ctx.lineWidth = Math.max(1, Math.round(item.renderedFontSize / 16));
          if (item.underline) {
            const underlineY = cursorY + item.renderedFontSize * 1.05;
            ctx.beginPath();
            ctx.moveTo(lineStartX, underlineY);
            ctx.lineTo(lineStartX + measuredWidth, underlineY);
            ctx.stroke();
          }
          if (item.strike) {
            const strikeY = cursorY + item.renderedFontSize * 0.55;
            ctx.beginPath();
            ctx.moveTo(lineStartX, strikeY);
            ctx.lineTo(lineStartX + measuredWidth, strikeY);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      cursorY += lineStep;
    }
  }

  ctx.restore();
}

function drawPlannedStaticScheduleBlock(
  ctx: CanvasRenderingContext2D,
  item: PlannedStaticScheduleItem,
  scale: number,
): void {
  const { renderedX: x, renderedY: y, renderedWidth: w, renderedHeight: h } = item;
  ctx.save();

  drawRoundedRectPath(ctx, x, y, w, h, Math.max(12, Math.round(12 * scale)));
  ctx.fillStyle = item.background;
  ctx.fill();
  ctx.strokeStyle = item.accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const fontStack = resolveCanvasFontStack(item.fontFamily);
  const centerX = x + w / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  const titleFs = Math.max(22, Math.round(16 * scale));
  const dateFs = Math.max(26, Math.round(21 * scale));
  const totalBlockH = item.dateText ? titleFs + 10 + dateFs : titleFs;
  let cursorY = y + Math.max(10, Math.round((h - totalBlockH) / 2));

  ctx.font = `700 ${titleFs}px ${fontStack}`;
  ctx.fillStyle = item.accent;
  const titleLine = wrapCanvasText(ctx, item.title, w - 32, 1)[0] ?? item.title;
  ctx.fillText(titleLine, centerX, cursorY);

  if (item.dateText) {
    cursorY += titleFs + 10;
    ctx.font = `700 ${dateFs}px ${fontStack}`;
    ctx.fillStyle = item.color;
    const dateLine = wrapCanvasText(ctx, item.dateText, w - 32, 1)[0] ?? item.dateText;
    ctx.fillText(dateLine, centerX, cursorY);
  }

  ctx.restore();
}

function drawPlannedStaticVenueBlock(
  ctx: CanvasRenderingContext2D,
  item: PlannedStaticVenueItem,
  scale: number,
): void {
  const { renderedX: x, renderedY: y, renderedWidth: w, renderedHeight: h } = item;
  ctx.save();

  drawRoundedRectPath(ctx, x, y, w, h, Math.max(12, Math.round(12 * scale)));
  ctx.fillStyle = item.background;
  ctx.fill();
  ctx.strokeStyle = item.accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const fontStack = resolveCanvasFontStack(item.fontFamily);
  const centerX = x + w / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  const titleFs = Math.max(22, Math.round(16 * scale));
  const addrFs = Math.max(21, Math.round(15 * scale));
  const addrStep = Math.round(addrFs * 1.28);

  ctx.font = `400 ${addrFs}px ${fontStack}`;
  const addressLines = item.address ? wrapCanvasText(ctx, item.address, w - 40, 3) : [];
  const contentHeight =
    titleFs + (addressLines.length > 0 ? 10 + addressLines.length * addrStep : 0);
  let cursorY = y + Math.max(12, Math.round((h - contentHeight) / 2));

  ctx.font = `700 ${titleFs}px ${fontStack}`;
  ctx.fillStyle = item.accent;
  const titleLine = wrapCanvasText(ctx, item.title, w - 36, 1)[0] ?? item.title;
  ctx.fillText(titleLine, centerX, cursorY);
  cursorY += titleFs + 10;

  if (addressLines.length > 0) {
    ctx.font = `400 ${addrFs}px ${fontStack}`;
    ctx.fillStyle = item.color;
    for (const line of addressLines) {
      ctx.fillText(line, centerX, cursorY);
      cursorY += addrStep;
    }
  }

  ctx.restore();
}

function drawForegroundItems(
  ctx: CanvasRenderingContext2D,
  items: ReadonlyArray<PlannedForegroundItem>,
  scale: number,
  card: PrintedCardGuestMeta,
  language: "vi" | "en",
  imageCache: PrintedImageCache,
): void {
  for (const item of items) {
    if (item.kind === "StudioImage") {
      drawPlannedImageItem(ctx, item, scale, imageCache);
    } else if (item.kind === "StudioText") {
      drawPlannedTextItem(ctx, item, scale, card, language);
    } else if (item.kind === "StaticScheduleBlock") {
      drawPlannedStaticScheduleBlock(ctx, item, scale);
    } else if (item.kind === "StaticVenueBlock") {
      drawPlannedStaticVenueBlock(ctx, item, scale);
    }
  }
}

function drawInvitationCoverSide1(
  ctx: CanvasRenderingContext2D,
  cover: PrintedStudioCover,
  card: PrintedCardGuestMeta,
  language: "vi" | "en",
  imageCache: PrintedImageCache,
): void {
  const width = DESIGNED_PRINTED_CARD_WIDTH;
  const height = DESIGNED_PRINTED_CARD_HEIGHT;
  const variant = cover.style ?? "floral";
  const deeperBg = darkenHex(cover.background, 0.38);

  ctx.save();
  ctx.fillStyle = cover.background;
  ctx.fillRect(0, 0, width, height);

  if (typeof ctx.createRadialGradient === "function") {
    const radial = ctx.createRadialGradient(240, 240, 80, 600, 900, 1250);
    radial.addColorStop(0, cover.background);
    radial.addColorStop(1, deeperBg);
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);
  }

  const cardX = 120;
  const cardY = 220;
  const cardW = 960;
  const cardH = 1360;
  const cardSurface = variant === "traditional" ? cover.background : "#FAF3E8";
  const cardText = variant === "traditional" ? "#F5DFB1" : cover.background;

  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fillStyle = cardSurface;
  ctx.fill();
  ctx.strokeStyle = "#C6AA78";
  ctx.lineWidth = 2;
  ctx.stroke();

  if (typeof ctx.clip === "function") {
    ctx.save();
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.clip();

    if (variant === "traditional") {
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.font = `700 220px ${GARAMOND_FONT}`;
      ctx.fillStyle = "#F5DFB1";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("囍", cardX + 24, cardY + 36);
      ctx.textAlign = "right";
      ctx.fillText("囍", cardX + cardW - 24, cardY + cardH - 260);
      ctx.restore();
    } else {
      const decorUrl = cover.decoration ?? DEFAULT_COVER_DECORATION_URL;
      const decorImg = imageCache.get(decorUrl);
      if (decorImg) {
        ctx.save();
        ctx.globalAlpha = 0.65;
        drawFittedImage(ctx, decorImg, cardX - 50, cardY + 30, 250, 560, "contain");
        if (typeof ctx.translate === "function" && typeof ctx.scale === "function") {
          ctx.translate(cardX + cardW + 50, cardY + 30);
          ctx.scale(-1, 1);
          drawFittedImage(ctx, decorImg, 0, 0, 250, 560, "contain");
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // Seal badge (囍 or ♡) — intentionally omitting web-only "Mở thiệp" button
  const centerX = width / 2;
  const sealCenterY = cardY + 185;
  ctx.beginPath();
  ctx.arc(centerX, sealCenterY, 64, 0, Math.PI * 2);
  ctx.strokeStyle = "#C6AA78";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = `400 58px ${GARAMOND_FONT}`;
  ctx.fillStyle = "#B38B4C";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(variant === "traditional" ? "囍" : "♡", centerX, sealCenterY - 32);

  // Couple names
  ctx.font = `400 84px ${GARAMOND_FONT}`;
  ctx.fillStyle = cardText;
  const nameLines = wrapCanvasText(ctx, cover.names, cardW - 140, 4);
  let cursorY = sealCenterY + 120;
  for (const line of nameLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += 102;
  }

  // Date
  if (cover.date.trim().length > 0) {
    cursorY += 28;
    ctx.font = `600 34px ${GARAMOND_FONT}`;
    ctx.fillStyle = variant === "traditional" ? "#E8CFA0" : "#8C6D46";
    const dateLine = wrapCanvasText(ctx, cover.date, cardW - 160, 1)[0] ?? cover.date;
    ctx.fillText(dateLine, centerX, cursorY);
    cursorY += 68;
  }

  // Subtle ornamental divider
  ctx.strokeStyle = "#C6AA78";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(centerX - 100, cursorY);
  ctx.lineTo(centerX + 100, cursorY);
  ctx.stroke();
  cursorY += 44;

  // Generic / Shared Cover Greeting (never embeds an individual guest's name on the shared front cover)
  const defaultRecipient = language === "en" ? "Dear Guest" : "Quý khách";
  const fallbackLabel =
    card.recipientLabel?.trim() ||
    (card.recipientName.trim()
      ? `${card.honorific?.trim() ? `${card.honorific.trim().toLowerCase()} ` : ""}${card.recipientName.trim()}`
      : defaultRecipient);
  const defaultGreeting =
    language === "en"
      ? `Cordially inviting ${fallbackLabel}`
      : `Trân trọng kính mời ${fallbackLabel}`;
  const greetingText =
    cover.greetingBinding === "invitationWording" && card.wordingContent?.trim()
      ? card.wordingContent.trim()
      : cover.greeting?.trim() || defaultGreeting;

  ctx.font = `400 38px ${GARAMOND_FONT}`;
  ctx.fillStyle = cardText;
  const greetingLines = wrapCanvasText(ctx, greetingText, cardW - 160, 4);
  for (const line of greetingLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += 50;
  }

  ctx.restore();
}

async function drawTemplateGuestQrFooter(
  ctx: CanvasRenderingContext2D,
  footer: PrintedQrFooterSpec,
  batch: PrintedCardBatchMeta,
  card: PrintedCardGuestMeta,
  qrSvg: string,
  language: "vi" | "en",
): Promise<void> {
  const { x, y, width, height, palette } = footer;

  ctx.save();

  // Outer theme-matched ivory/cream card surface
  drawRoundedRectPath(ctx, x, y, width, height, 22);
  ctx.fillStyle = palette.surfaceColor;
  ctx.fill();
  ctx.strokeStyle = palette.accentColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subtle inner frame
  drawRoundedRectPath(ctx, x + 10, y + 10, width - 20, height - 20, 16);
  ctx.strokeStyle = "rgba(180, 150, 115, 0.42)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Vertical divider between left guest column and right QR column
  const dividerX = x + 710;
  ctx.strokeStyle = "rgba(180, 150, 115, 0.48)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(dividerX, y + 34);
  ctx.lineTo(dividerX, y + height - 34);
  ctx.stroke();

  // Left guest details column (no duplicate/conflicting startsAt or venueName!)
  const leftX = x + 36;
  const leftMaxW = 646;
  let cursorY = y + 30;

  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  const receptionLabel = resolvePrintedReceptionLabel(batch.receptionType, language);
  ctx.font = `600 16px ${SANS_FONT}`;
  const pillText = wrapCanvasText(ctx, receptionLabel, 260, 1)[0] ?? receptionLabel;
  const pillW = Math.min(280, ctx.measureText(pillText).width + 32);
  const pillH = 34;

  drawRoundedRectPath(ctx, leftX, cursorY, pillW, pillH, 17);
  ctx.fillStyle = palette.pillBackground;
  ctx.fill();
  ctx.strokeStyle = palette.accentColor;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = palette.inkColor;
  ctx.fillText(pillText, leftX + 16, cursorY + 8);

  const headingText = language === "vi" ? "TRÂN TRỌNG KÍNH MỜI" : "CORDIALLY INVITED";
  ctx.font = `600 16px ${SANS_FONT}`;
  ctx.fillStyle = palette.accentColor;
  ctx.fillText(headingText, leftX + pillW + 18, cursorY + 8);
  cursorY += pillH + 18;

  // Large bold Guest Honorific + Full Name (40px, auto-sizing to 34px if 2 lines)
  const guestDisplayName = formatGuestDisplayName(card.honorific, card.recipientName, language);
  const displayFont = resolveCanvasFontStack(palette.fontFamily);
  ctx.font = `700 40px ${displayFont}`;
  let nameLines = wrapCanvasText(ctx, guestDisplayName, leftMaxW, 3);
  let nameStep = 48;
  if (nameLines.length > 1) {
    ctx.font = `700 34px ${displayFont}`;
    nameLines = wrapCanvasText(ctx, guestDisplayName, leftMaxW, 2);
    nameStep = 42;
  }
  ctx.fillStyle = palette.inkColor;
  for (const line of nameLines) {
    ctx.fillText(line, leftX, cursorY);
    cursorY += nameStep;
  }
  cursorY += 10;

  // Accent short rule
  ctx.strokeStyle = palette.accentColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftX, cursorY);
  ctx.lineTo(leftX + 76, cursorY);
  ctx.stroke();
  cursorY += 14;

  // Personalized wordingContent when no body StudioText bound invitationWording
  const wordingText = footer.includeWordingContent
    ? card.wordingContent?.trim() || resolveDefaultWordingFallback(card, language)
    : "";
  if (wordingText.length > 0) {
    ctx.font = `400 21px ${displayFont}`;
    ctx.fillStyle = palette.mutedInkColor;
    const maxWordingLines = nameLines.length > 1 ? 2 : 3;
    const wordingLines = wrapCanvasText(ctx, wordingText, leftMaxW, maxWordingLines);
    for (const line of wordingLines) {
      ctx.fillText(line, leftX, cursorY);
      cursorY += 28;
    }
  }

  // Reserved guest count anchored cleanly near bottom-left
  const expectedLabel = formatExpectedPeopleLabel(card.expectedPeople, language);
  const seatsY = Math.max(cursorY + 6, y + height - 56);
  ctx.font = `600 20px ${SANS_FONT}`;
  ctx.fillStyle = palette.accentColor;
  const seatsLine = wrapCanvasText(ctx, expectedLabel, leftMaxW, 1)[0] ?? expectedLabel;
  ctx.fillText(seatsLine, leftX, Math.min(seatsY, y + height - 48));

  // Right QR column: pure #FFFFFF rounded pad + crisp 260x260 QR + short scan caption
  const qrBoxSize = 286;
  const qrBoxX = x + 738;
  const qrBoxY = y + 22;
  const qrInset = Math.round((qrBoxSize - TEMPLATE_FOOTER_QR_SIZE) / 2);

  drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 16);
  ctx.fillStyle = palette.qrPadColor;
  ctx.fill();
  ctx.strokeStyle = palette.accentColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  await drawRasterizedQrSvg(
    ctx,
    qrSvg,
    qrBoxX + qrInset,
    qrBoxY + qrInset,
    TEMPLATE_FOOTER_QR_SIZE,
  );

  const qrCaption =
    language === "vi" ? "Quét mã QR xác nhận & check-in" : "Scan QR to RSVP & check in";
  ctx.font = `600 15px ${SANS_FONT}`;
  ctx.fillStyle = palette.mutedInkColor;
  ctx.textAlign = "center";
  const captionLine = wrapCanvasText(ctx, qrCaption, qrBoxSize + 20, 1)[0] ?? qrCaption;
  ctx.fillText(captionLine, qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 12);

  ctx.restore();
}

function drawImportedFrontArtworkCard(
  ctx: CanvasRenderingContext2D,
  imageUrl: string | undefined,
  imageCache: PrintedImageCache,
): void {
  const width = DESIGNED_PRINTED_CARD_WIDTH;
  const height = DESIGNED_PRINTED_CARD_HEIGHT;

  ctx.save();
  ctx.fillStyle = "#FCF9F4";
  ctx.fillRect(0, 0, width, height);

  const cached = imageUrl ? imageCache.get(imageUrl) : null;
  if (cached) {
    drawFittedImage(ctx, cached, 0, 0, width, height, "contain");
  } else {
    drawSoftPlaceholderFrame(ctx, 48, 48, width - 96, height - 96, 20);
  }
  ctx.restore();
}

async function drawImportedFormalQrBackCard(
  ctx: CanvasRenderingContext2D,
  batch: PrintedCardBatchMeta,
  card: PrintedCardGuestMeta,
  qrSvg: string,
  language: "vi" | "en",
): Promise<void> {
  const width = DESIGNED_PRINTED_CARD_WIDTH;
  const height = DESIGNED_PRINTED_CARD_HEIGHT;
  const model = formatPrintedCardModel(
    {
      weddingId: "",
      weddingTitle: batch.weddingTitle,
      receptionId: "",
      receptionType: batch.receptionType,
      startsAt: batch.startsAt,
      endsAt: batch.endsAt ?? null,
      timezone: batch.timezone,
      venueName: batch.venueName,
      venueAddress: batch.venueAddress,
    },
    {
      honorific: card.honorific,
      recipientName: card.recipientName,
      expectedPeople: card.expectedPeople,
    },
    language,
  );

  ctx.save();

  // Warm ivory card stock + dual frames + corner ornaments
  ctx.fillStyle = "#FCF9F4";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#C8B28E";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(32, 32, width - 64, height - 64);

  ctx.strokeStyle = "#E5D9C5";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  drawCornerAccents(ctx, width, height, "#C8B28E");

  const centerX = width / 2;
  const maxContentW = 920;
  let cursorY = 128;

  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  // Wedding title
  ctx.font = `600 40px ${GARAMOND_FONT}`;
  ctx.fillStyle = "#5C3D2E";
  const titleLines = wrapCanvasText(ctx, model.weddingTitle, maxContentW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += 52;
  }
  cursorY += 20;

  // Reception pill badge
  ctx.font = `600 20px ${SANS_FONT}`;
  const pillLabel = wrapCanvasText(ctx, model.receptionLabel, 480, 1)[0] ?? model.receptionLabel;
  const pillW = Math.min(520, ctx.measureText(pillLabel).width + 48);
  const pillH = 44;
  drawRoundedRectPath(ctx, centerX - pillW / 2, cursorY, pillW, pillH, 22);
  ctx.fillStyle = "#F3ECE0";
  ctx.fill();
  ctx.strokeStyle = "#C8B28E";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = "#6B4F35";
  ctx.fillText(pillLabel, centerX, cursorY + 11);
  cursorY += pillH + 46;

  // Formal invitation heading
  ctx.font = `600 21px ${SANS_FONT}`;
  ctx.fillStyle = "#8C6D46";
  ctx.fillText(model.invitationHeading, centerX, cursorY);
  cursorY += 44;

  // Large bold Guest Honorific + Full Name
  ctx.font = `700 54px ${GARAMOND_FONT}`;
  let guestLines = wrapCanvasText(ctx, model.guestDisplayName, maxContentW, 3);
  let guestStep = 66;
  if (guestLines.length > 1) {
    ctx.font = `700 44px ${GARAMOND_FONT}`;
    guestLines = wrapCanvasText(ctx, model.guestDisplayName, maxContentW, 2);
    guestStep = 54;
  }
  ctx.fillStyle = "#2F1E18";
  for (const line of guestLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += guestStep;
  }
  cursorY += 18;

  // Personalized wording content
  const wordingText = card.wordingContent?.trim() || resolveDefaultWordingFallback(card, language);
  ctx.font = `400 27px ${GARAMOND_FONT}`;
  ctx.fillStyle = "#4E3A2F";
  const wordingLines = wrapCanvasText(ctx, wordingText, 860, 4);
  for (const line of wordingLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += 37;
  }
  cursorY += 28;

  // Ornamental gold rule
  ctx.strokeStyle = "#C8B28E";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(centerX - 90, cursorY);
  ctx.lineTo(centerX + 90, cursorY);
  ctx.stroke();
  cursorY += 32;

  // Reception schedule & venue block
  ctx.font = `600 24px ${SANS_FONT}`;
  ctx.fillStyle = "#3B2820";
  const timeLines = wrapCanvasText(ctx, model.timeLabel, maxContentW, 2);
  for (const line of timeLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += 34;
  }
  cursorY += 14;

  ctx.font = `600 25px ${SANS_FONT}`;
  ctx.fillStyle = "#2F1E18";
  const venueLines = wrapCanvasText(ctx, model.venueNameLabel, maxContentW, 2);
  for (const line of venueLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += 35;
  }

  if (model.venueAddressLabel.length > 0) {
    cursorY += 6;
    ctx.font = `400 21px ${SANS_FONT}`;
    ctx.fillStyle = "#634F43";
    const addressLines = wrapCanvasText(ctx, model.venueAddressLabel, 860, 3);
    for (const line of addressLines) {
      ctx.fillText(line, centerX, cursorY);
      cursorY += 30;
    }
  }

  cursorY += 18;
  ctx.font = `600 22px ${SANS_FONT}`;
  ctx.fillStyle = "#7A5F42";
  ctx.fillText(model.expectedPeopleLabel, centerX, cursorY);
  cursorY += 42;

  // Pure #FFFFFF QR check-in frame (280x280 QR)
  const qrFrameSize = 332;
  const qrFrameX = Math.round(centerX - qrFrameSize / 2);
  const qrFrameY = Math.max(cursorY + 12, height - 472);
  const qrInset = Math.round((qrFrameSize - IMPORTED_BACK_QR_SIZE) / 2);

  drawRoundedRectPath(ctx, qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 22);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.strokeStyle = "#C8B28E";
  ctx.lineWidth = 2;
  ctx.stroke();

  await drawRasterizedQrSvg(
    ctx,
    qrSvg,
    qrFrameX + qrInset,
    qrFrameY + qrInset,
    IMPORTED_BACK_QR_SIZE,
  );

  ctx.font = `600 19px ${SANS_FONT}`;
  ctx.fillStyle = "#5C4738";
  const captionLines = wrapCanvasText(ctx, model.qrCaption, 620, 2);
  let captionY = qrFrameY + qrFrameSize + 20;
  for (const line of captionLines) {
    ctx.fillText(line, centerX, captionY);
    captionY += 27;
  }

  ctx.restore();
}

async function ensurePrintedFontsLoaded(sampleText: string): Promise<void> {
  if (typeof document === "undefined") return;
  if (typeof document.fonts?.load === "function") {
    await Promise.allSettled([
      document.fonts.load('400 32px "EB Garamond"', sampleText),
      document.fonts.load('700 40px "EB Garamond"', sampleText),
      document.fonts.load('700 42px "Noto Serif"', sampleText),
      document.fonts.load('600 20px "Be Vietnam Pro"', sampleText),
    ]);
  }
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }
}

function createCanvas2D(
  width: number,
  height: number,
): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  if (typeof document === "undefined") {
    throw new Error("Printed card canvas rendering requires a browser DOM environment.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D canvas context for printed invitation card.");
  }
  return { canvas, ctx };
}

export type RenderedSharedPrintedPage = {
  fileName: string;
  width: number;
  height: number;
  data: Uint8Array;
};

function createSharedFrontNeutralGuestMeta(language: "vi" | "en"): PrintedCardGuestMeta {
  return {
    honorific: null,
    recipientName: "",
    expectedPeople: 1,
    wordingContent: "",
    recipientLabel: language === "en" ? "Dear Guest" : "Quý khách",
  };
}

export async function renderSharedImportedArtworkPages(
  plan: PlannedPrintedInvitation,
  imageCache: PrintedImageCache,
): Promise<RenderedSharedPrintedPage[]> {
  if (plan.kind !== "IMPORTED" || !plan.sharedArtworkMode) {
    return [];
  }

  const results: RenderedSharedPrintedPage[] = [];
  for (let idx = 0; idx < plan.pages.length; idx++) {
    const page = plan.pages[idx];
    if (!page) continue;

    const width = DESIGNED_PRINTED_CARD_WIDTH;
    const aspect = page.width > 0 ? page.height / page.width : 1.5;
    const height = Math.max(800, Math.min(3600, Math.round(width * aspect)));

    const { canvas, ctx } = createCanvas2D(width, height);
    ctx.fillStyle = "#FCF9F4";
    ctx.fillRect(0, 0, width, height);

    const cached = imageCache.get(page.imageUrl);
    if (cached) {
      drawFittedImage(ctx, cached, 0, 0, width, height, "contain");
    } else {
      drawSoftPlaceholderFrame(ctx, 36, 36, width - 72, height - 72, 18);
    }

    const data = await canvasToPngBytes(canvas);
    results.push({
      fileName: formatSharedArtworkFileName(idx + 1, plan.pages.length),
      width,
      height,
      data,
    });
  }

  return results;
}

async function renderTemplateSharedSide1Bytes(
  plan: PlannedTemplateInvitation,
  language: "vi" | "en",
  imageCache: PrintedImageCache,
): Promise<Uint8Array> {
  const width = DESIGNED_PRINTED_CARD_WIDTH;
  const height = DESIGNED_PRINTED_CARD_HEIGHT;
  const neutralCard = createSharedFrontNeutralGuestMeta(language);
  const side1Canvas = createCanvas2D(width, height);

  if (plan.side1.mode === "COVER") {
    drawInvitationCoverSide1(side1Canvas.ctx, plan.side1.cover, neutralCard, language, imageCache);
  } else {
    drawTemplateBleedBackground(side1Canvas.ctx, plan, imageCache);
    drawBackdropItems(side1Canvas.ctx, plan.side1.backdrops, imageCache);

    if (plan.side1.clipTopY !== null && typeof side1Canvas.ctx.clip === "function") {
      side1Canvas.ctx.save();
      side1Canvas.ctx.beginPath();
      if (typeof side1Canvas.ctx.rect === "function") {
        side1Canvas.ctx.rect(0, plan.side1.clipTopY, width, height - plan.side1.clipTopY);
      } else {
        drawRoundedRectPath(
          side1Canvas.ctx,
          0,
          plan.side1.clipTopY,
          width,
          height - plan.side1.clipTopY,
          0,
        );
      }
      side1Canvas.ctx.clip();
      drawForegroundItems(
        side1Canvas.ctx,
        plan.side1.items,
        plan.side1.scale,
        neutralCard,
        language,
        imageCache,
      );
      side1Canvas.ctx.restore();
    } else {
      drawForegroundItems(
        side1Canvas.ctx,
        plan.side1.items,
        plan.side1.scale,
        neutralCard,
        language,
        imageCache,
      );
    }
  }

  return canvasToPngBytes(side1Canvas.canvas);
}

export async function renderSharedPrintedFrontPages(options: {
  plan: PlannedPrintedInvitation;
  language?: "vi" | "en";
  imageCache: PrintedImageCache;
}): Promise<RenderedSharedPrintedPage[]> {
  const { plan, language = "vi", imageCache } = options;
  await ensurePrintedFontsLoaded(
    language === "en" ? "Dear Guest" : "Trân trọng kính mời Quý khách",
  );

  if (plan.kind === "IMPORTED") {
    if (plan.sharedArtworkMode) {
      return renderSharedImportedArtworkPages(plan, imageCache);
    }
    const width = DESIGNED_PRINTED_CARD_WIDTH;
    const height = DESIGNED_PRINTED_CARD_HEIGHT;
    const frontCanvas = createCanvas2D(width, height);
    drawImportedFrontArtworkCard(frontCanvas.ctx, plan.pages[0]?.imageUrl, imageCache);
    return [
      {
        fileName: formatSharedFrontCardFileName(),
        width,
        height,
        data: await canvasToPngBytes(frontCanvas.canvas),
      },
    ];
  }

  const width = DESIGNED_PRINTED_CARD_WIDTH;
  const height = DESIGNED_PRINTED_CARD_HEIGHT;
  const side1Data = await renderTemplateSharedSide1Bytes(plan, language, imageCache);
  return [
    {
      fileName: formatSharedFrontCardFileName(),
      width,
      height,
      data: side1Data,
    },
  ];
}

export async function renderGuestPrintedBackCardPage(options: {
  plan: PlannedPrintedInvitation;
  batch: PrintedCardBatchMeta;
  card: PrintedCardGuestMeta;
  qrSvg: string;
  language: "vi" | "en";
  imageCache: PrintedImageCache;
}): Promise<RenderedPrintedCardPage> {
  const { plan, batch, card, qrSvg, language, imageCache } = options;
  const guestSample = formatGuestDisplayName(card.honorific, card.recipientName, language);
  await ensurePrintedFontsLoaded(guestSample);

  const width = DESIGNED_PRINTED_CARD_WIDTH;
  const height = DESIGNED_PRINTED_CARD_HEIGHT;

  if (plan.kind === "IMPORTED") {
    const { canvas, ctx } = createCanvas2D(width, height);
    await drawImportedFormalQrBackCard(ctx, batch, card, qrSvg, language);
    return {
      suffix: plan.sharedArtworkMode ? "mat-qr" : "mat-sau-qr",
      label: plan.sharedArtworkMode
        ? language === "vi"
          ? "Mặt QR khách mời"
          : "Guest QR Card"
        : language === "vi"
          ? "Mặt sau kèm QR"
          : "Personalized Back & QR",
      width,
      height,
      data: await canvasToPngBytes(canvas),
    };
  }

  const side2Canvas = createCanvas2D(width, height);
  drawTemplateBleedBackground(side2Canvas.ctx, plan, imageCache);
  drawBackdropItems(side2Canvas.ctx, plan.side2.backdrops, imageCache);
  drawForegroundItems(
    side2Canvas.ctx,
    plan.side2.items,
    plan.side2.scale,
    card,
    language,
    imageCache,
  );
  await drawTemplateGuestQrFooter(
    side2Canvas.ctx,
    plan.side2.qrFooter,
    batch,
    card,
    qrSvg,
    language,
  );
  const side2Data = await canvasToPngBytes(side2Canvas.canvas);

  return {
    suffix: "mat-sau-qr",
    label: language === "vi" ? "Mặt sau kèm QR" : "Personalized Back & QR",
    width,
    height,
    data: side2Data,
  };
}

export async function renderDesignedPrintedCardPages(options: {
  plan: PlannedPrintedInvitation;
  batch: PrintedCardBatchMeta;
  card: PrintedCardGuestMeta;
  qrSvg: string;
  language: "vi" | "en";
  imageCache: PrintedImageCache;
}): Promise<RenderedPrintedCardPage[]> {
  const { plan, batch, card, qrSvg, language, imageCache } = options;
  const width = DESIGNED_PRINTED_CARD_WIDTH;
  const height = DESIGNED_PRINTED_CARD_HEIGHT;

  if (plan.kind === "IMPORTED") {
    if (plan.sharedArtworkMode) {
      const qrPage = await renderGuestPrintedBackCardPage({
        plan,
        batch,
        card,
        qrSvg,
        language,
        imageCache,
      });
      return [qrPage];
    }

    const [sharedFront, backPage] = await Promise.all([
      renderSharedPrintedFrontPages({ plan, language, imageCache }),
      renderGuestPrintedBackCardPage({ plan, batch, card, qrSvg, language, imageCache }),
    ]);

    return [
      {
        suffix: "mat-1",
        label: language === "vi" ? "Mặt 1" : "Front",
        width,
        height,
        data: sharedFront[0]?.data ?? new Uint8Array(0),
      },
      {
        suffix: "mat-2",
        label: language === "vi" ? "Mặt 2" : "Back",
        width,
        height,
        data: backPage.data,
      },
    ];
  }

  const [sharedFront, side2Page] = await Promise.all([
    renderSharedPrintedFrontPages({ plan, language, imageCache }),
    renderGuestPrintedBackCardPage({ plan, batch, card, qrSvg, language, imageCache }),
  ]);

  return [
    {
      suffix: "mat-1",
      label: language === "vi" ? "Mặt 1" : "Front",
      width,
      height,
      data: sharedFront[0]?.data ?? new Uint8Array(0),
    },
    {
      suffix: "mat-2",
      label: language === "vi" ? "Mặt 2" : "Back",
      width,
      height,
      data: side2Page.data,
    },
  ];
}

export async function renderPrintedCardPng(
  model: PrintedCardDisplayModel,
  qrSvg: string,
): Promise<Uint8Array> {
  if (typeof document === "undefined") {
    throw new Error("renderPrintedCardPng requires a browser DOM environment.");
  }

  if (typeof document.fonts?.load === "function") {
    await Promise.allSettled([
      document.fonts.load('700 42px "Noto Serif"', model.guestDisplayName),
      document.fonts.load('600 26px "Noto Serif"', model.weddingTitle),
      document.fonts.load('600 20px "Be Vietnam Pro"', model.timeLabel),
      document.fonts.load('400 18px "Be Vietnam Pro"', model.venueAddressLabel),
    ]);
  }
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvas = document.createElement("canvas");
  canvas.width = PRINTED_CARD_WIDTH;
  canvas.height = PRINTED_CARD_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D canvas context for printed invitation card.");
  }

  // Warm ivory card stock background + dual gold/stone frames
  ctx.fillStyle = "#FCF9F4";
  ctx.fillRect(0, 0, PRINTED_CARD_WIDTH, PRINTED_CARD_HEIGHT);

  ctx.strokeStyle = "#C8B28E";
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, PRINTED_CARD_WIDTH - 48, PRINTED_CARD_HEIGHT - 48);

  ctx.strokeStyle = "#E5D9C5";
  ctx.lineWidth = 1;
  ctx.strokeRect(36, 36, PRINTED_CARD_WIDTH - 72, PRINTED_CARD_HEIGHT - 72);

  drawCornerAccents(ctx, PRINTED_CARD_WIDTH, PRINTED_CARD_HEIGHT);

  // Vertical divider between left details column (x: 72..770) and right QR column (x: 810..1128)
  const dividerX = 790;
  ctx.strokeStyle = "#E5D9C5";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(dividerX, 84);
  ctx.lineTo(dividerX, 404);
  ctx.moveTo(dividerX, 436);
  ctx.lineTo(dividerX, PRINTED_CARD_HEIGHT - 84);
  ctx.stroke();

  ctx.fillStyle = "#C8B28E";
  ctx.beginPath();
  ctx.moveTo(dividerX, 412);
  ctx.lineTo(dividerX + 6, 420);
  ctx.lineTo(dividerX, 428);
  ctx.lineTo(dividerX - 6, 420);
  ctx.closePath();
  ctx.fill();

  // Left invitation details column (x: 72..770)
  const leftX = 76;
  const leftMaxWidth = 690;
  let cursorY = 82;

  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  // Wedding title
  ctx.font = `600 26px ${SERIF_FONT}`;
  ctx.fillStyle = "#5C3D2E";
  const titleLines = wrapCanvasText(ctx, model.weddingTitle, leftMaxWidth, 2);
  for (const line of titleLines) {
    ctx.fillText(line, leftX, cursorY);
    cursorY += 34;
  }
  cursorY += 14;

  // Reception pill badge
  ctx.font = `600 16px ${SANS_FONT}`;
  const pillLabel = wrapCanvasText(ctx, model.receptionLabel, leftMaxWidth - 36, 1)[0] ?? "";
  const pillWidth = Math.min(leftMaxWidth, ctx.measureText(pillLabel).width + 36);
  const pillHeight = 36;
  drawRoundedRectPath(ctx, leftX, cursorY, pillWidth, pillHeight, 18);
  ctx.fillStyle = "#F3ECE0";
  ctx.fill();
  ctx.strokeStyle = "#C8B28E";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#6B4F35";
  ctx.fillText(pillLabel, leftX + 18, cursorY + 9);
  cursorY += pillHeight + 32;

  // Formal invitation heading
  ctx.font = `600 17px ${SANS_FONT}`;
  ctx.fillStyle = "#8C6D46";
  ctx.fillText(model.invitationHeading, leftX, cursorY);
  cursorY += 36;

  // Wrapped guest full name (bold Noto Serif, auto-sizing 42px / 34px up to 2 lines)
  ctx.font = `700 42px ${SERIF_FONT}`;
  let guestLines = wrapCanvasText(ctx, model.guestDisplayName, leftMaxWidth, 3);
  let guestLineHeight = 52;
  if (guestLines.length > 1) {
    ctx.font = `700 34px ${SERIF_FONT}`;
    guestLines = wrapCanvasText(ctx, model.guestDisplayName, leftMaxWidth, 2);
    guestLineHeight = 44;
  }
  ctx.fillStyle = "#2F1E18";
  for (const line of guestLines) {
    ctx.fillText(line, leftX, cursorY);
    cursorY += guestLineHeight;
  }
  cursorY += 18;

  // Subtle gold divider rule
  ctx.strokeStyle = "#C8B28E";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftX, cursorY);
  ctx.lineTo(leftX + 84, cursorY);
  ctx.stroke();
  cursorY += 22;

  // Time block
  ctx.font = `600 20px ${SANS_FONT}`;
  ctx.fillStyle = "#3B2820";
  const timeLines = wrapCanvasText(ctx, model.timeLabel, leftMaxWidth, 2);
  for (const line of timeLines) {
    ctx.fillText(line, leftX, cursorY);
    cursorY += 28;
  }
  cursorY += 18;

  // Venue name + wrapped 2-3 line venue address
  ctx.font = `600 21px ${SANS_FONT}`;
  ctx.fillStyle = "#2F1E18";
  const venueNameLines = wrapCanvasText(ctx, model.venueNameLabel, leftMaxWidth, 2);
  for (const line of venueNameLines) {
    ctx.fillText(line, leftX, cursorY);
    cursorY += 29;
  }

  if (model.venueAddressLabel.trim().length > 0) {
    cursorY += 6;
    ctx.font = `400 18px ${SANS_FONT}`;
    ctx.fillStyle = "#634F43";
    const addressLines = wrapCanvasText(ctx, model.venueAddressLabel, leftMaxWidth, 3);
    for (const line of addressLines) {
      ctx.fillText(line, leftX, cursorY);
      cursorY += 26;
    }
  }

  // Allocated places note
  const placesY = Math.max(cursorY + 18, 720);
  ctx.font = `600 17px ${SANS_FONT}`;
  ctx.fillStyle = "#7A5F42";
  const placesLines = wrapCanvasText(ctx, model.expectedPeopleLabel, leftMaxWidth, 1);
  for (const line of placesLines) {
    ctx.fillText(line, leftX, placesY);
  }

  // Right QR check-in column (x: 810..1128)
  const rightColX = 810;
  const rightColWidth = 318;
  const rightCenterX = rightColX + rightColWidth / 2;
  const qrFrameY = 204;
  const qrFrameSize = rightColWidth;
  const qrInset = (qrFrameSize - QR_IMAGE_SIZE) / 2;

  drawRoundedRectPath(ctx, rightColX, qrFrameY, qrFrameSize, qrFrameSize, 18);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.strokeStyle = "#E5D9C5";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  await drawRasterizedQrSvg(ctx, qrSvg, rightColX + qrInset, qrFrameY + qrInset, QR_IMAGE_SIZE);

  // QR caption underneath frame
  ctx.font = `600 16px ${SANS_FONT}`;
  ctx.fillStyle = "#5C4738";
  ctx.textAlign = "center";
  const captionLines = wrapCanvasText(ctx, model.qrCaption, rightColWidth - 12, 3);
  let captionY = qrFrameY + qrFrameSize + 24;
  for (const line of captionLines) {
    ctx.fillText(line, rightCenterX, captionY);
    captionY += 24;
  }

  return canvasToPngBytes(canvas);
}
