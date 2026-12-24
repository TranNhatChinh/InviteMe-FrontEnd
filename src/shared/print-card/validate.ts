import { isQr, isText, type PrintCard, type PrintItem } from "./document";
import {
  BLEED_MM,
  MIN_QR_MM,
  SAFE_MM,
  boundsOf,
  findFormat,
  foldLines,
  type CardSideName,
} from "./geometry";
import { hasPlaceholder } from "./family";
import { MIN_TEXT_PT } from "./text-fit";

/** The first group has the same codes as PrintCardDocument.BlockingIssues in the backend. */
export type PrintIssueCode =
  | "MISSING_CHECKIN_QR"
  | "MISSING_GUEST_NAME"
  | "GUEST_BLOCK_ON_SHARED_SIDE"
  | "DUPLICATE_QR"
  | "QR_TOO_SMALL"
  | "QR_ROTATED"
  | "QR_OUTSIDE_SAFE_AREA"
  | "QR_OVERLAPPED"
  | "TEXT_CROSSES_FOLD"
  | "TEXT_OVERFLOW"
  | "PLACEHOLDER_TEXT"
  | "SMALL_TEXT"
  | "LOW_RESOLUTION"
  | "TEXT_OUTSIDE_SAFE_AREA"
  | "IMAGE_NOT_IN_BLEED";
export type PrintIssue = {
  code: PrintIssueCode;
  blocking: boolean;
  side?: CardSideName;
  itemId?: string;
};

const tolerance = 0.05;
export const MIN_IMAGE_DPI = 200;

export function validateCard(
  card: PrintCard,
  options: {
    imageSizes?: ReadonlyMap<string, { width: number; height: number }>;
    overflowing?: ReadonlySet<string>;
  } = {},
): PrintIssue[] {
  const format = findFormat(card.cardType, card.size);
  if (!format) return [];
  const issues: PrintIssue[] = [];
  const add = (code: PrintIssueCode, blocking: boolean, side?: CardSideName, item?: PrintItem) =>
    issues.push({
      code,
      blocking,
      ...(side ? { side } : {}),
      ...(item ? { itemId: item.id } : {}),
    });

  const personal = card.sides.personal.items;
  if (!personal.some((item) => item.type === "checkInQr")) add("MISSING_CHECKIN_QR", true);
  if (![...personal, ...card.sides.shared.items].some((item) => item.type === "guestName"))
    add("MISSING_GUEST_NAME", true);
  for (const item of card.sides.shared.items)
    // Codes stay inside: on the outside anybody could scan them.
    if (isQr(item)) add("GUEST_BLOCK_ON_SHARED_SIDE", true, "shared", item);

  const seen = new Set<string>();
  for (const qr of personal.filter(isQr)) {
    const key = `${qr.type}:${qr.role ?? ""}`;
    if (seen.has(key)) add("DUPLICATE_QR", true, "personal", qr);
    seen.add(key);
    if (qr.width < MIN_QR_MM - tolerance) add("QR_TOO_SMALL", true, "personal", qr);
    if (Math.abs(qr.rotation) > 0.01) add("QR_ROTATED", true, "personal", qr);
    const box = boundsOf(qr);
    const safe = SAFE_MM - tolerance;
    const inside =
      box.top >= safe &&
      box.bottom <= format.height - safe &&
      format.panels.personal.some(
        (panel) => box.left >= panel.x + safe && box.right <= panel.x + panel.width - safe,
      );
    if (!inside) add("QR_OUTSIDE_SAFE_AREA", true, "personal", qr);
    const covered = personal.some((other) => {
      if (other.id === qr.id || !(isQr(other) || isText(other))) return false;
      const b = boundsOf(other);
      return (
        box.left < b.right - tolerance &&
        b.left < box.right - tolerance &&
        box.top < b.bottom - tolerance &&
        b.top < box.bottom - tolerance
      );
    });
    if (covered) add("QR_OVERLAPPED", true, "personal", qr);
  }

  for (const side of ["shared", "personal"] as const) {
    const folds = foldLines(format, side);
    for (const item of card.sides[side].items) {
      const box = boundsOf(item);
      if (isText(item)) {
        if (folds.some((x) => box.left < x - tolerance && box.right > x + tolerance))
          add("TEXT_CROSSES_FOLD", true, side, item);
        if (item.type === "text" && hasPlaceholder(item.text))
          add("PLACEHOLDER_TEXT", true, side, item);
        if (options.overflowing?.has(item.id)) add("TEXT_OVERFLOW", true, side, item);
        if ((item.fontSize ?? 12) < MIN_TEXT_PT) add("SMALL_TEXT", false, side, item);
        if (
          box.left < SAFE_MM - tolerance ||
          box.top < SAFE_MM - tolerance ||
          box.right > format.width - SAFE_MM + tolerance ||
          box.bottom > format.height - SAFE_MM + tolerance
        )
          add("TEXT_OUTSIDE_SAFE_AREA", false, side, item);
      }
      if (item.type === "image" && item.src) {
        const size = options.imageSizes?.get(item.src);
        if (size && !item.src.split("?")[0]?.endsWith(".svg")) {
          const scale =
            item.fit === "contain"
              ? Math.max(size.width / item.width, size.height / item.height)
              : Math.min(size.width / item.width, size.height / item.height);
          if (scale * 25.4 < MIN_IMAGE_DPI) add("LOW_RESOLUTION", false, side, item);
        }
        // A picture that stops exactly at the cut line leaves a white sliver when the knife is slightly off.
        const nearly = (edge: number, bleed: number) => Math.abs(edge) < 1 && bleed > tolerance;
        if (
          !item.rotation &&
          item.fit !== "contain" &&
          (nearly(box.left, box.left + BLEED_MM) ||
            nearly(box.top, box.top + BLEED_MM) ||
            nearly(box.right - format.width, format.width + BLEED_MM - box.right) ||
            nearly(box.bottom - format.height, format.height + BLEED_MM - box.bottom))
        )
          add("IMAGE_NOT_IN_BLEED", false, side, item);
      }
    }
  }
  return issues;
}
