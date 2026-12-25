import {
  PDFDocument,
  fill,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  setFillingColor,
} from "pdf-lib";
import type { PDFImage, PDFPage } from "pdf-lib";
import { BLEED_MM, type CardFormat, type CardSideName } from "./geometry";
import type { QrRuns } from "./qr";
import type { GuestLayer } from "./render";

const PT = 72 / 25.4;

export type PdfQr = { x: number; y: number; size: number; qr: QrRuns };
export type PdfGuest = { layers: GuestLayer[]; codes: PdfQr[] };
export type PdfArt = { shared: Uint8Array; personal: Uint8Array };
/** One printed face; without a guest it is the artwork alone. */
export type PdfPagePlan = { side: CardSideName; guest: number | null };
export type PackageMode = "COMBINED" | "PER_GUEST" | "SPLIT";

/** Which pages go into which file. The guest index is the only link between a page and its data. */
export function planFiles(
  mode: PackageMode,
  guestFileNames: string[],
  outsidePersonal: boolean,
): { name: string; pages: PdfPagePlan[] }[] {
  const outside = (index: number): PdfPagePlan => ({
    side: "shared",
    guest: outsidePersonal ? index : null,
  });
  const inside = (index: number): PdfPagePlan => ({ side: "personal", guest: index });
  if (mode === "PER_GUEST")
    return guestFileNames.map((name, index) => ({ name, pages: [outside(index), inside(index)] }));
  if (mode === "SPLIT")
    return [
      {
        name: "mat-ngoai.pdf",
        pages: outsidePersonal
          ? guestFileNames.map((_, index) => outside(index))
          : [{ side: "shared", guest: null }],
      },
      { name: "mat-trong.pdf", pages: guestFileNames.map((_, index) => inside(index)) },
    ];
  return [
    {
      name: "thiep-in.pdf",
      pages: guestFileNames.flatMap((_, index) => [outside(index), inside(index)]),
    },
  ];
}

function addSheet(pdf: PDFDocument, format: CardFormat, art: PDFImage): PDFPage {
  const [width, height] = [(format.width + 2 * BLEED_MM) * PT, (format.height + 2 * BLEED_MM) * PT];
  const page = pdf.addPage([width, height]);
  page.setBleedBox(0, 0, width, height);
  page.setTrimBox(BLEED_MM * PT, BLEED_MM * PT, format.width * PT, format.height * PT);
  page.drawImage(art, { x: 0, y: 0, width, height });
  return page;
}

export async function buildCardPdf(
  format: CardFormat,
  art: PdfArt,
  pages: PdfPagePlan[],
  guestAt: (index: number, side: CardSideName) => PdfGuest | Promise<PdfGuest>,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setProducer("InviteMe");
  // Embedded once and reused by every page, so 500 cards do not repeat the photo 500 times.
  const faces: Partial<Record<CardSideName, PDFImage>> = {};
  for (const side of ["shared", "personal"] as const)
    if (pages.some((page) => page.side === side)) faces[side] = await pdf.embedJpg(art[side]);
  const sheetHeight = format.height + 2 * BLEED_MM;
  for (const plan of pages) {
    const face = faces[plan.side];
    if (!face) continue;
    const page = addSheet(pdf, format, face);
    if (plan.guest === null) continue;
    const guest = await guestAt(plan.guest, plan.side);
    for (const { png, bounds } of guest.layers) {
      const image = await pdf.embedPng(png);
      page.drawImage(image, {
        x: (bounds.left + BLEED_MM) * PT,
        y: (sheetHeight - bounds.bottom - BLEED_MM) * PT,
        width: (bounds.right - bounds.left) * PT,
        height: (bounds.bottom - bounds.top) * PT,
      });
    }
    for (const { x, y, size, qr } of guest.codes) {
      const cell = (size / qr.size) * PT;
      const left = (x + BLEED_MM) * PT;
      const top = (sheetHeight - y - BLEED_MM) * PT;
      // Squares overlap by a hair, otherwise some viewers show white lines between them.
      const hair = cell * 0.03;
      page.pushOperators(
        pushGraphicsState(),
        setFillingColor(rgb(0, 0, 0)),
        ...qr.runs.map((run) =>
          rectangle(
            left + run.x * cell,
            top - (run.y + 1) * cell - hair,
            run.width * cell + hair,
            cell + hair,
          ),
        ),
        fill(),
        popGraphicsState(),
      );
    }
  }
  return pdf.save();
}

export async function buildImagePdf(jpeg: Uint8Array, widthMm: number, heightMm: number) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([widthMm * PT, heightMm * PT]);
  const image = await pdf.embedJpg(jpeg);
  page.drawImage(image, { x: 0, y: 0, width: widthMm * PT, height: heightMm * PT });
  return pdf.save();
}
