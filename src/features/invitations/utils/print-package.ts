import type { PrintedInvitationCard, PrintedInvitationCardBatch } from "../api/printed-cards.api";
import {
  cardImages,
  guestLabel,
  isQr,
  outsideIsPersonal,
  type PrintCard,
  type PrintFacts,
  type PrintGift,
} from "@/shared/print-card/document";
import {
  BLEED_MM,
  findFormat,
  type CardFormat,
  type CardSideName,
} from "@/shared/print-card/geometry";
import { buildCardPdf, buildImagePdf, planFiles, type PackageMode } from "@/shared/print-card/pdf";
import { parseQrSvg } from "@/shared/print-card/qr";
import {
  loadPrintFonts,
  loadPrintImages,
  renderGuestLayers,
  renderSharedLayer,
} from "@/shared/print-card/render";
import {
  buildFolderZip,
  buildPrintedCardsCsvManifest,
  formatCardFileName,
} from "./printed-card-zip";

/** One file per guest repeats the artwork, so large lists are split to keep the browser responsive. */
export const PER_GUEST_ZIP_SIZE = 50;

export class PrintPackageError extends Error {
  constructor(
    readonly reason: "IMAGES" | "TEXT_OVERFLOW" | "NO_DESIGN" | "MISSING_QR",
    readonly names: string[] = [],
  ) {
    super(reason);
  }
}

const giftsOf = (card: PrintedInvitationCard): PrintGift[] => card.giftQrs ?? [];

/** Finds the vector codes of one guest. A missing code stops the export instead of printing a blank square. */
export function guestCodes(design: PrintCard, card: PrintedInvitationCard) {
  return design.sides.personal.items.filter(isQr).flatMap((item) => {
    const gift = item.type === "giftQr" ? giftsOf(card).find((g) => g.role === item.role) : null;
    // An uploaded picture is part of the shared artwork.
    if (gift?.imageUrl) return [];
    const svg = item.type === "checkInQr" ? card.qrSvg : gift?.qrSvg;
    if (!svg) throw new PrintPackageError("MISSING_QR", [card.recipientName]);
    return [{ x: item.x, y: item.y, size: item.width, qr: parseQrSvg(svg) }];
  });
}

export async function buildPrintPackage({
  batch,
  mode,
  groupLabel,
  instructions,
  onProgress,
  onZip,
  isCancelled,
}: {
  batch: PrintedInvitationCardBatch;
  mode: PackageMode;
  groupLabel: (card: PrintedInvitationCard) => string;
  instructions: string[];
  onProgress: (done: number, total: number) => void;
  onZip: (folder: string, bytes: Uint8Array) => void;
  isCancelled: () => boolean;
}): Promise<boolean> {
  const design = batch.printDesign?.document;
  const format = design && findFormat(design.cardType, design.size);
  if (!design || !format) throw new PrintPackageError("NO_DESIGN");
  const facts: PrintFacts = {
    coupleNames: batch.printDesign?.coupleNames,
    invitationTitle: batch.invitationTitle,
    startsAt: batch.startsAt,
    timezone: batch.timezone,
    venueName: batch.venueName,
    venueAddress: batch.venueAddress,
  };
  const { cards } = batch;
  const gifts = cards[0] ? giftsOf(cards[0]) : [];
  const [{ images, failed }] = await Promise.all([
    loadPrintImages([
      ...cardImages(design),
      ...gifts.map((gift) => gift.imageUrl).filter((src): src is string => Boolean(src)),
    ]),
    loadPrintFonts(design),
  ]);
  if (failed.length) throw new PrintPackageError("IMAGES");
  const art = {
    shared: await renderSharedLayer(design, "shared", { facts, gifts, images }),
    personal: await renderSharedLayer(design, "personal", { facts, gifts, images }),
  };

  const names = cards.map((card, index) =>
    formatCardFileName(index, cards.length, card.honorific, card.recipientName).replace(
      /\.png$/,
      ".pdf",
    ),
  );
  const manifest = buildPrintedCardsCsvManifest(
    cards.map((card, index) => ({
      index: index + 1,
      honorific: card.honorific,
      recipientName: card.recipientName,
      groupLabel: groupLabel(card),
      expectedPeople: card.expectedPeople,
      onlineSent: card.onlineSent,
      handDelivered: Boolean(card.handDeliveredAt),
      fileName:
        mode === "PER_GUEST"
          ? (names[index] ?? "")
          : `${mode === "SPLIT" ? "mat-trong" : "thiep-in"}.pdf#${mode === "SPLIT" ? index + 1 : index * 2 + 2}`,
      invitationUrl: card.invitationUrl,
    })),
  );
  const extras = [
    { name: "danh-sach-khach.csv", data: manifest },
    { name: "huong-dan-in.pdf", data: await instructionSheet(instructions, format) },
  ];

  let done = 0;
  const tooLong = new Set<string>();
  const guestAt = async (index: number, side: CardSideName) => {
    const card = cards[index];
    if (!card) throw new Error("Unknown guest page.");
    const codes = side === "personal" ? guestCodes(design, card) : [];
    const { layers, overflow } = await renderGuestLayers(design, side, facts, {
      name: guestLabel(card.honorific, card.recipientName),
      wording: card.wordingContent,
    });
    if (overflow) tooLong.add(card.recipientName);
    // The inside always has the guest, so it is the page that counts.
    if (side === "personal") done += 1;
    onProgress(done, cards.length);
    if (done % 4 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    return { layers, codes };
  };

  const files = planFiles(mode, names, outsideIsPersonal(design));
  const parts = mode === "PER_GUEST" ? Math.ceil(files.length / PER_GUEST_ZIP_SIZE) : 1;
  for (let part = 0; part < parts; part++) {
    const output: { name: string; data: Uint8Array }[] = [];
    const slice =
      mode === "PER_GUEST"
        ? files.slice(part * PER_GUEST_ZIP_SIZE, (part + 1) * PER_GUEST_ZIP_SIZE)
        : files;
    for (const file of slice) {
      if (isCancelled()) return false;
      output.push({ name: file.name, data: await buildCardPdf(format, art, file.pages, guestAt) });
      if (tooLong.size) throw new PrintPackageError("TEXT_OVERFLOW", [...tooLong]);
    }
    if (isCancelled()) return false;
    const folder = `Thiep-giay${parts > 1 ? `-phan-${part + 1}-tren-${parts}` : ""}`;
    // Hand over each part at once so finished parts do not pile up in memory.
    onZip(folder, buildFolderZip(folder, [...extras, ...output]));
  }
  return true;
}

async function instructionSheet(lines: string[], format: CardFormat): Promise<Uint8Array> {
  const px = 200 / 25.4;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(210 * px);
  canvas.height = Math.round(297 * px);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111111";
  let y = 24;
  lines.forEach((text, index) => {
    const size = index === 0 ? 7 : 4.4;
    ctx.font = `${index === 0 ? 600 : 400} ${size * px}px "Be Vietnam Pro", sans-serif`;
    let line = "";
    const flush = () => {
      ctx.fillText(line, 18 * px, y * px);
      y += size * 1.5;
    };
    for (const word of text.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > 174 * px) {
        flush();
        line = word;
      } else line = next;
    }
    flush();
    y += index === 0 ? 5 : 2;
  });

  // Both faces as the printer sees them, with cut, bleed and fold lines.
  const scale = Math.min(
    0.5,
    174 / (format.width + 2 * BLEED_MM),
    // Two drawings, each with a 4 mm gap above, must end before the page margin.
    ((297 - 12 - y) / 2 - 4) / (format.height + 2 * BLEED_MM),
  );
  for (const side of ["shared", "personal"] as const) {
    const [left, top] = [18 + BLEED_MM * scale, y + 4 + BLEED_MM * scale];
    ctx.lineWidth = 0.3 * px;
    ctx.setLineDash([]);
    ctx.strokeStyle = "#999999";
    ctx.strokeRect(
      (left - BLEED_MM * scale) * px,
      (top - BLEED_MM * scale) * px,
      (format.width + 2 * BLEED_MM) * scale * px,
      (format.height + 2 * BLEED_MM) * scale * px,
    );
    ctx.strokeStyle = "#cc0000";
    ctx.strokeRect(left * px, top * px, format.width * scale * px, format.height * scale * px);
    ctx.font = `400 ${3.6 * px}px "Be Vietnam Pro", sans-serif`;
    ctx.fillText(
      side === "shared" ? "Mặt 1 (mặt ngoài)" : "Mặt 2 (mặt trong)",
      (left + 3) * px,
      (top + 7) * px,
    );
    ctx.strokeStyle = "#0369a1";
    ctx.setLineDash([2 * px, 1.5 * px]);
    for (const panel of format.panels[side].slice(1)) {
      ctx.beginPath();
      ctx.moveTo((left + panel.x * scale) * px, top * px);
      ctx.lineTo((left + panel.x * scale) * px, (top + format.height * scale) * px);
      ctx.stroke();
    }
    y = top + (format.height + BLEED_MM) * scale;
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) throw new Error("Could not encode the instruction sheet.");
  return buildImagePdf(new Uint8Array(await blob.arrayBuffer()), 210, 297);
}
