import {
  isGuestText,
  isQr,
  isText,
  itemText,
  type PrintCard,
  type PrintFacts,
  type PrintGift,
  type PrintGuest,
  type PrintItem,
} from "./document";
import {
  BLEED_MM,
  MM_PER_PT,
  PRINT_DPI,
  boundsOf,
  findFormat,
  type Bounds,
  type CardFormat,
  type CardSideName,
} from "./geometry";
import { parseQrSvg, type QrRuns } from "./qr";
import { fitText } from "./text-fit";

export type PrintImages = ReadonlyMap<string, HTMLImageElement>;
export const PRINT_PX_PER_MM = PRINT_DPI / 25.4;
const INK = "#111111";

/**
 * A photo already shown in a plain img tag is cached without its CORS header, and the browser then
 * refuses that copy for canvas. A separate address keeps the two copies apart.
 */
function corsSource(src: string) {
  const url = new URL(src, window.location.href);
  if (!url.protocol.startsWith("http") || url.origin === window.location.origin) return src;
  url.searchParams.set("canvas", "1");
  return url.href;
}

export async function loadPrintImages(sources: Iterable<string>) {
  const images = new Map<string, HTMLImageElement>();
  const failed: string[] = [];
  await Promise.all(
    [...new Set(sources)].map(async (src) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.src = corsSource(src);
      try {
        await image.decode();
        images.set(src, image);
      } catch {
        failed.push(src);
      }
    }),
  );
  return { images, failed };
}

const fontOf = (item: Pick<PrintItem, "font" | "bold" | "italic">, px: number) =>
  // The script face has one style; a slanted or thickened copy of it would look broken.
  item.font === "Great Vibes"
    ? `400 ${px}px "Great Vibes", "EB Garamond", serif`
    : `${item.italic ? "italic " : ""}${item.bold ? (item.font === "Be Vietnam Pro" ? 600 : 700) : 400} ${px}px "${item.font ?? "EB Garamond"}", "Noto Serif", serif`;

/** Canvas falls back silently when a font is not ready, so every used face is loaded first. */
export async function loadPrintFonts(card: PrintCard) {
  const sample = "Trân trọng kính mời ĐƯỜNG ễ ợ ữ 0123456789";
  const items = [...card.sides.shared.items, ...card.sides.personal.items].filter(isText);
  const faces = new Set([
    ...items.map((item) => fontOf(item, 32)),
    fontOf({ font: "Be Vietnam Pro" }, 32),
    fontOf({ font: "Be Vietnam Pro", bold: true }, 32),
  ]);
  await Promise.all([...faces].map((face) => document.fonts.load(face, sample)));
}

const REFERENCE_PX = 100;
let measuring: CanvasRenderingContext2D | null = null;
function measureFor(item: Pick<PrintItem, "font" | "bold" | "italic">) {
  // Always measured at the same size, so lines break identically on screen and in the print file.
  measuring ??= document.createElement("canvas").getContext("2d");
  const context = measuring;
  if (!context) throw new Error("Canvas is unavailable.");
  const font = fontOf(item, REFERENCE_PX);
  return (text: string) => {
    context.font = font;
    return context.measureText(text).width / REFERENCE_PX;
  };
}

export const layoutText = (item: PrintItem, text: string) =>
  fitText(
    text,
    item,
    { sizePt: item.fontSize ?? 12, lineHeight: item.lineHeight ?? 1.3, shrink: isGuestText(item) },
    measureFor(item),
  );

/** Ids of text blocks that do not fit for at least one of the given guests. */
export function overflowingItems(card: PrintCard, facts: PrintFacts, guests: PrintGuest[]) {
  const result = new Set<string>();
  for (const side of ["shared", "personal"] as const)
    for (const item of card.sides[side].items) {
      if (!isText(item)) continue;
      const texts = isGuestText(item)
        ? new Set(guests.map((guest) => itemText(item, facts, guest)))
        : [itemText(item, facts, { name: "", wording: "" })];
      for (const text of texts)
        if (layoutText(item, text).overflow) {
          result.add(item.id);
          break;
        }
    }
  return result;
}

type Scene = {
  facts: PrintFacts;
  guest: PrintGuest;
  gifts: PrintGift[];
  images: PrintImages;
  checkInSvg?: string | undefined;
};

/** The context is already moved so that (0,0) is the top left of the trimmed sheet, in pixels. */
function withItem(
  ctx: CanvasRenderingContext2D,
  item: PrintItem,
  px: number,
  draw: (width: number, height: number) => void,
) {
  ctx.save();
  ctx.translate((item.x + item.width / 2) * px, (item.y + item.height / 2) * px);
  if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
  ctx.translate((-item.width / 2) * px, (-item.height / 2) * px);
  ctx.globalAlpha = item.opacity ?? 1;
  draw(item.width * px, item.height * px);
  ctx.restore();
}

function drawImage(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  fit: "cover" | "contain",
  /** Which part survives a vertical crop: 0 keeps the top, 0.5 the middle. */
  focusY = 0.5,
) {
  const [iw, ih] = [image.naturalWidth || width, image.naturalHeight || height];
  const scale =
    fit === "cover" ? Math.max(width / iw, height / ih) : Math.min(width / iw, height / ih);
  const [w, h] = [iw * scale, ih * scale];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  ctx.drawImage(image, (width - w) / 2, (height - h) * focusY, w, h);
  ctx.restore();
}

function clipShape(ctx: CanvasRenderingContext2D, shape: PrintItem["shape"], w: number, h: number) {
  if (shape !== "arch" && shape !== "ellipse") return;
  ctx.beginPath();
  if (shape === "ellipse") ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else {
    const rise = Math.min(w / 2, h);
    ctx.moveTo(0, h);
    ctx.lineTo(0, rise);
    ctx.ellipse(w / 2, rise, w / 2, rise, 0, Math.PI, 0);
    ctx.lineTo(w, h);
    ctx.closePath();
  }
  ctx.clip();
}

function drawText(ctx: CanvasRenderingContext2D, item: PrintItem, text: string, px: number) {
  if (!text.trim()) return;
  const fitted = layoutText(item, text);
  const size = fitted.sizePt * MM_PER_PT * px;
  const lineHeight = size * (item.lineHeight ?? 1.3);
  withItem(ctx, item, px, (width, height) => {
    ctx.font = fontOf(item, size);
    ctx.fillStyle = item.color ?? INK;
    ctx.textBaseline = "middle";
    ctx.textAlign = item.align ?? "center";
    const x = ctx.textAlign === "left" ? 0 : ctx.textAlign === "right" ? width : width / 2;
    const top = (height - fitted.lines.length * lineHeight) / 2;
    fitted.lines.forEach((line, index) => ctx.fillText(line, x, top + (index + 0.5) * lineHeight));
  });
}

/** White plate and caption of a code. Identical for every guest, so it belongs to the shared layer. */
function drawQrPlate(ctx: CanvasRenderingContext2D, item: PrintItem, scene: Scene, px: number) {
  const gift = scene.gifts.find((value) => value.role === item.role);
  withItem(ctx, item, px, (width, height) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const line = (text: string, y: number, pt: number, bold = false) => {
      let size = pt * MM_PER_PT * px;
      ctx.font = fontOf({ font: "Be Vietnam Pro", bold }, size);
      const room = width - 1.5 * px;
      const actual = ctx.measureText(text).width;
      if (actual > room) {
        size *= room / actual;
        ctx.font = fontOf({ font: "Be Vietnam Pro", bold }, size);
      }
      ctx.fillText(text, width / 2, width + y * px);
    };
    if (item.type === "checkInQr") line("Xem thiệp & check-in", 2.4, 7.5, true);
    else {
      line("Mừng cưới", 2, 7.5, true);
      line([gift?.bankName, gift?.accountNumber].filter(Boolean).join(" · "), 6, 6.5);
      line(gift?.accountName ?? "", 9.8, 6.5);
    }
    if (item.type === "giftQr" && gift?.imageUrl) {
      const image = scene.images.get(gift.imageUrl);
      if (image) drawImage(ctx, image, width, width, "contain");
    }
  });
}

function drawQrRuns(ctx: CanvasRenderingContext2D, item: PrintItem, qr: QrRuns, px: number) {
  const cell = (item.width * px) / qr.size;
  ctx.fillStyle = "#000000";
  for (const run of qr.runs)
    ctx.fillRect(
      item.x * px + run.x * cell,
      item.y * px + run.y * cell,
      run.width * cell + 0.3,
      cell + 0.3,
    );
}

/** Everything that is the same on all cards of this side. */
function drawSharedLayer(
  ctx: CanvasRenderingContext2D,
  card: PrintCard,
  side: CardSideName,
  format: CardFormat,
  scene: Scene,
  px: number,
) {
  const { background, items } = card.sides[side];
  const [width, height] = [(format.width + 2 * BLEED_MM) * px, (format.height + 2 * BLEED_MM) * px];
  ctx.save();
  ctx.translate(-BLEED_MM * px, -BLEED_MM * px);
  ctx.fillStyle = background.color;
  ctx.fillRect(0, 0, width, height);
  const paper = background.src ? scene.images.get(background.src) : undefined;
  if (paper) {
    ctx.globalAlpha = background.opacity ?? 1;
    drawImage(ctx, paper, width, height, "cover");
  }
  ctx.restore();

  for (const item of items) {
    if (item.type === "image") {
      const image = item.src ? scene.images.get(item.src) : undefined;
      if (!image) continue;
      withItem(ctx, item, px, (w, h) => {
        clipShape(ctx, item.shape, w, h);
        if (item.flipX) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        // Faces sit near the top of portrait photos, so the crop comes off the bottom.
        drawImage(ctx, image, w, h, item.fit ?? "cover", item.fit === "contain" ? 0.5 : 0);
      });
    } else if (item.type === "shape") {
      withItem(ctx, item, px, (w, h) => {
        ctx.beginPath();
        if (item.shape === "line") {
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
        } else if (item.shape === "ellipse")
          ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        else if (item.radius) ctx.roundRect(0, 0, w, h, Math.min(item.radius * px, w / 2, h / 2));
        else ctx.rect(0, 0, w, h);
        if (item.shape !== "line" && item.fill && item.fill !== "transparent") {
          ctx.fillStyle = item.fill;
          ctx.fill();
        }
        const stroke = item.strokeWidth ?? (item.shape === "line" ? 0.3 : 0);
        if (stroke > 0) {
          ctx.strokeStyle = item.stroke ?? INK;
          ctx.lineWidth = stroke * px;
          ctx.stroke();
        }
      });
    } else if (isText(item) && !isGuestText(item))
      drawText(ctx, item, itemText(item, scene.facts, scene.guest), px);
  }
  // Plates go last: nothing may be printed over a code.
  for (const item of items.filter(isQr)) drawQrPlate(ctx, item, scene, px);
}

function contextOf(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable.");
  return ctx;
}

/** Draws one side exactly as it will be printed. Used by the editor. */
export function drawPreview(
  canvas: HTMLCanvasElement,
  card: PrintCard,
  side: CardSideName,
  scene: Scene,
  px: number,
) {
  const format = findFormat(card.cardType, card.size);
  if (!format) return;
  canvas.width = Math.round((format.width + 2 * BLEED_MM) * px);
  canvas.height = Math.round((format.height + 2 * BLEED_MM) * px);
  const ctx = contextOf(canvas);
  ctx.translate(BLEED_MM * px, BLEED_MM * px);
  drawSharedLayer(ctx, card, side, format, scene, px);
  for (const item of card.sides[side].items) {
    if (isGuestText(item)) drawText(ctx, item, itemText(item, scene.facts, scene.guest), px);
    const svg =
      item.type === "checkInQr"
        ? scene.checkInSvg
        : item.type === "giftQr"
          ? scene.gifts.find((gift) => gift.role === item.role)?.qrSvg
          : undefined;
    if (svg) drawQrRuns(ctx, item, parseQrSvg(svg), px);
  }
}

const toBytes = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Uint8Array>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? void blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject)
          : reject(new Error("Could not encode the print image.")),
      type,
      quality,
    ),
  );

export async function renderSharedLayer(
  card: PrintCard,
  side: CardSideName,
  scene: Omit<Scene, "guest">,
): Promise<Uint8Array> {
  const format = findFormat(card.cardType, card.size);
  if (!format) throw new Error("Unknown card format.");
  const px = PRINT_PX_PER_MM;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((format.width + 2 * BLEED_MM) * px);
  canvas.height = Math.round((format.height + 2 * BLEED_MM) * px);
  const ctx = contextOf(canvas);
  ctx.translate(BLEED_MM * px, BLEED_MM * px);
  drawSharedLayer(ctx, card, side, format, { ...scene, guest: { name: "", wording: "" } }, px);
  return toBytes(canvas, "image/jpeg", 0.95);
}

/** A transparent picture of one guest text block, with its place on the sheet in mm. */
export type GuestLayer = { png: Uint8Array; bounds: Bounds };

export async function renderGuestLayers(
  card: PrintCard,
  side: CardSideName,
  facts: PrintFacts,
  guest: PrintGuest,
): Promise<{ layers: GuestLayer[]; overflow: boolean }> {
  const px = PRINT_PX_PER_MM;
  const layers: GuestLayer[] = [];
  let overflow = false;
  for (const item of card.sides[side].items.filter(isGuestText)) {
    const text = itemText(item, facts, guest);
    if (!text.trim()) continue;
    overflow ||= layoutText(item, text).overflow;
    const box = boundsOf(item);
    // Italic letters and accents may reach slightly outside their box.
    const bounds = {
      left: box.left - 2,
      top: box.top - 2,
      right: box.right + 2,
      bottom: box.bottom + 2,
    };
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil((bounds.right - bounds.left) * px);
    canvas.height = Math.ceil((bounds.bottom - bounds.top) * px);
    const ctx = contextOf(canvas);
    ctx.translate(-bounds.left * px, -bounds.top * px);
    drawText(ctx, item, text, px);
    layers.push({
      png: await toBytes(canvas, "image/png"),
      bounds: {
        ...bounds,
        right: bounds.left + canvas.width / px,
        bottom: bounds.top + canvas.height / px,
      },
    });
  }
  return { layers, overflow };
}
