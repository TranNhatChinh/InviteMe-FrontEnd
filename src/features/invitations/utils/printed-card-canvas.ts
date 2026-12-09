import type { PrintedInvitationCard, PrintedInvitationCardBatch } from "../api/printed-cards.api";

export const PRINTED_CARD_WIDTH = 1200;
export const PRINTED_CARD_HEIGHT = 840;

const QR_IMAGE_SIZE = 300;
const SERIF_FONT = '"Noto Serif", Georgia, serif';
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

export const RECEPTION_TYPE_LABELS: Record<PrintedCardReceptionType, { vi: string; en: string }> = {
  GROOM: { vi: "Tiệc nhà trai", en: "Groom's reception" },
  BRIDE: { vi: "Tiệc nhà gái", en: "Bride's reception" },
  JOINT: { vi: "Tiệc chung", en: "Wedding reception" },
  UNCLASSIFIED: { vi: "Tiệc cưới", en: "Wedding reception" },
};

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

export function formatPrintedCardModel(
  batch: Omit<PrintedInvitationCardBatch, "cards">,
  card: Pick<PrintedInvitationCard, "honorific" | "recipientName" | "expectedPeople">,
  language: "vi" | "en",
): PrintedCardDisplayModel {
  const weddingTitle =
    batch.weddingTitle.trim() || (language === "vi" ? "Lễ cưới" : "Wedding Celebration");
  const receptionLabel = RECEPTION_TYPE_LABELS[batch.receptionType][language];
  const invitationHeading = language === "vi" ? "TRÂN TRỌNG KÍNH MỜI" : "CORDIALLY INVITED";

  const cleanHonorific = card.honorific?.trim() ?? "";
  const cleanRecipient = card.recipientName.trim();
  const combinedGuestName =
    cleanHonorific && cleanRecipient
      ? `${cleanHonorific} ${cleanRecipient}`
      : cleanHonorific || cleanRecipient;
  const guestDisplayName = combinedGuestName || (language === "vi" ? "Quý khách" : "Honored Guest");

  const expectedCount = Math.max(0, Math.trunc(card.expectedPeople));
  const expectedPeopleLabel =
    language === "vi"
      ? `Dành cho ${expectedCount} khách`
      : expectedCount === 1
        ? "Reserved for 1 guest"
        : `Reserved for ${expectedCount} guests`;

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

  const rawLines: string[] = [];
  for (const paragraph of normalized.split(/\r?\n/)) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    let currentLine = "";

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        rawLines.push(currentLine);
        currentLine = "";
      }

      if (ctx.measureText(word).width <= maxWidth) {
        currentLine = word;
      } else {
        const broken = splitLongToken(ctx, word, maxWidth);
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

  if (rawLines.length <= maxLines) {
    return rawLines;
  }

  const visible = rawLines.slice(0, maxLines);
  const overflowStart = visible[maxLines - 1] ?? "";
  let truncated = overflowStart;
  while (truncated.length > 0 && ctx.measureText(`${truncated}…`).width > maxWidth) {
    truncated = truncated.slice(0, -1).trimEnd();
  }
  visible[maxLines - 1] = truncated ? `${truncated}…` : "…";
  return visible;
}

function drawCornerAccents(ctx: CanvasRenderingContext2D): void {
  const arm = 24;
  const corners: ReadonlyArray<{ x: number; y: number; dx: number; dy: number }> = [
    { x: 46, y: 46, dx: 1, dy: 1 },
    { x: PRINTED_CARD_WIDTH - 46, y: 46, dx: -1, dy: 1 },
    { x: 46, y: PRINTED_CARD_HEIGHT - 46, dx: 1, dy: -1 },
    { x: PRINTED_CARD_WIDTH - 46, y: PRINTED_CARD_HEIGHT - 46, dx: -1, dy: -1 },
  ];

  ctx.save();
  ctx.strokeStyle = "#C8B28E";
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

  drawCornerAccents(ctx);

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

  const normalizedSvg = ensureSvgDimensions(qrSvg, QR_IMAGE_SIZE);
  const svgBlob = new Blob([normalizedSvg], { type: "image/svg+xml;charset=utf-8" });
  const objectUrl = URL.createObjectURL(svgBlob);
  try {
    const qrImage = await loadSvgObjectUrl(objectUrl, QR_IMAGE_SIZE);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrImage, rightColX + qrInset, qrFrameY + qrInset, QR_IMAGE_SIZE, QR_IMAGE_SIZE);
    ctx.restore();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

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

  const pngBlob = await encodeCanvasPng(canvas);
  return new Uint8Array(await pngBlob.arrayBuffer());
}
