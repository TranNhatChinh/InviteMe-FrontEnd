import type {
  PrintedImportedPage,
  PrintedStudioCover,
  PrintedStudioDocument,
  PrintedStudioNode,
} from "./printed-studio-document";

export const LAYOUT_CANVAS_WIDTH = 1200;
export const LAYOUT_CANVAS_HEIGHT = 1800;
export const DEFAULT_COVER_DECORATION_URL =
  "/images/template-studio/minimalism-burgundy/botanical.svg";

const SIDE1_MARGIN_X = 48;
const SIDE1_MARGIN_Y = 60;
const SIDE1_MAX_WIDTH = LAYOUT_CANVAS_WIDTH - SIDE1_MARGIN_X * 2; // 1104
const SIDE1_MAX_HEIGHT = LAYOUT_CANVAS_HEIGHT - SIDE1_MARGIN_Y * 2; // 1680

const SIDE2_MARGIN_X = 48;
const SIDE2_TOP_Y = 44;
const SIDE2_MAX_WIDTH = LAYOUT_CANVAS_WIDTH - SIDE2_MARGIN_X * 2; // 1104
const SIDE2_UPPER_MAX_HEIGHT = 1320; // y: 44..1364

const QR_FOOTER_X = 72;
const QR_FOOTER_Y = 1392;
const QR_FOOTER_WIDTH = 1056;
const QR_FOOTER_HEIGHT = 360;

const SPANNING_BACKDROP_MIN_HEIGHT = 1200;
const COMPACT_EMPTY_GAP_THRESHOLD = 36;
const COMPACT_EMPTY_GAP_TARGET = 22;

export type StudioFontFamily = "Arial" | "Georgia" | "EB Garamond";

export type PrintedFallbackVenue = {
  venueName?: string | null;
  venueAddress?: string | null;
};

export type PrintedQrFooterPalette = {
  isDarkBackground: boolean;
  surfaceColor: string;
  pillBackground: string;
  inkColor: string;
  mutedInkColor: string;
  accentColor: string;
  qrPadColor: "#FFFFFF";
  fontFamily: StudioFontFamily | "Be Vietnam Pro";
};

export type PrintedQrFooterSpec = {
  x: number;
  y: number;
  width: number;
  height: number;
  includeWordingContent: boolean;
  includeScheduleSummary: false;
  palette: PrintedQrFooterPalette;
};

export type PlannedBackdropItem = {
  id: string;
  kind: "panel" | "image";
  x: number;
  y: number;
  width: number;
  height: number;
  renderedX: number;
  renderedY: number;
  renderedWidth: number;
  renderedHeight: number;
  background?: string;
  borderRadius: number;
  renderedBorderRadius: number;
  opacity: number;
  src?: string;
  objectFit?: "cover" | "contain";
};

export type PlannedTextItem = {
  kind: "StudioText";
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  renderedX: number;
  renderedY: number;
  renderedWidth: number;
  renderedHeight: number;
  rotation: number;
  text: string;
  textBinding?: "invitationWording";
  logicalFontSize: number;
  renderedFontSize: number;
  fontFamily: StudioFontFamily;
  color: string;
  background?: string;
  borderRadius: number;
  opacity: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  uppercase: boolean;
  textAlign: "left" | "center" | "right" | "justify";
  lineHeight: number;
};

export type PlannedImageItem = {
  kind: "StudioImage";
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  renderedX: number;
  renderedY: number;
  renderedWidth: number;
  renderedHeight: number;
  rotation: number;
  src: string;
  objectFit: "cover" | "contain";
  borderRadius: number;
  imageShape: "rectangle" | "arch" | "oval" | "scallop";
  flipX: boolean;
  opacity: number;
};

export type PlannedStaticScheduleItem = {
  kind: "StaticScheduleBlock";
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  renderedX: number;
  renderedY: number;
  renderedWidth: number;
  renderedHeight: number;
  title: string;
  dateText: string;
  color: string;
  accent: string;
  background: string;
  fontFamily: StudioFontFamily;
};

export type PlannedStaticVenueItem = {
  kind: "StaticVenueBlock";
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  renderedX: number;
  renderedY: number;
  renderedWidth: number;
  renderedHeight: number;
  title: string;
  address: string;
  color: string;
  accent: string;
  background: string;
  fontFamily: StudioFontFamily;
};

export type PlannedForegroundItem =
  PlannedTextItem | PlannedImageItem | PlannedStaticScheduleItem | PlannedStaticVenueItem;

export type PlannedTemplateSide1 =
  | {
      mode: "ITEMS";
      scale: number;
      offsetX: number;
      offsetY: number;
      clipTopY: number | null;
      backdrops: PlannedBackdropItem[];
      items: PlannedForegroundItem[];
    }
  | {
      mode: "COVER";
      cover: PrintedStudioCover;
    };

export type PlannedTemplateSide2 = {
  scale: number;
  offsetX: number;
  offsetY: number;
  upperContentBottomY: number;
  backdrops: PlannedBackdropItem[];
  items: PlannedForegroundItem[];
  qrFooter: PrintedQrFooterSpec;
};

export type PlannedTemplateInvitation = {
  kind: "TEMPLATE";
  frameWidth: number;
  background: string;
  backgroundGradient?: string;
  backgroundSrc?: string;
  isDarkBackground: boolean;
  hasBoundWordingInBody: boolean;
  side1: PlannedTemplateSide1;
  side2: PlannedTemplateSide2;
};

export type PlannedImportedInvitation = {
  kind: "IMPORTED";
  pages: PrintedImportedPage[];
  sharedArtworkMode: boolean;
};

export type PlannedPrintedInvitation = PlannedTemplateInvitation | PlannedImportedInvitation;

type LogicalBackdrop = Omit<
  PlannedBackdropItem,
  "renderedX" | "renderedY" | "renderedWidth" | "renderedHeight" | "renderedBorderRadius"
>;

type LogicalTextItem = Omit<
  PlannedTextItem,
  "renderedX" | "renderedY" | "renderedWidth" | "renderedHeight" | "renderedFontSize"
>;

type LogicalImageItem = Omit<
  PlannedImageItem,
  "renderedX" | "renderedY" | "renderedWidth" | "renderedHeight"
>;

type LogicalStaticScheduleItem = Omit<
  PlannedStaticScheduleItem,
  "renderedX" | "renderedY" | "renderedWidth" | "renderedHeight"
>;

type LogicalStaticVenueItem = Omit<
  PlannedStaticVenueItem,
  "renderedX" | "renderedY" | "renderedWidth" | "renderedHeight"
>;

type LogicalForegroundItem =
  LogicalTextItem | LogicalImageItem | LogicalStaticScheduleItem | LogicalStaticVenueItem;

type OrderedEntry = {
  id: string;
  node: PrintedStudioNode;
  x: number;
  y: number;
  width: number;
  height: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeMatchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("Đ", "D")
    .replaceAll("đ", "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function parseHexColor(hex: string | undefined): [number, number, number] | null {
  if (!hex) return null;
  const trimmed = hex.trim();
  const match6 = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(trimmed);
  if (match6) {
    const r = Number.parseInt(match6[1] ?? "0", 16);
    const g = Number.parseInt(match6[2] ?? "0", 16);
    const b = Number.parseInt(match6[3] ?? "0", 16);
    return [r, g, b];
  }
  const match3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(trimmed);
  if (match3) {
    const r = Number.parseInt(`${match3[1]}${match3[1]}`, 16);
    const g = Number.parseInt(`${match3[2]}${match3[2]}`, 16);
    const b = Number.parseInt(`${match3[3]}${match3[3]}`, 16);
    return [r, g, b];
  }
  return null;
}

export function computeRelativeLuminance(hex: string | undefined, fallback = 0.9): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return fallback;
  const linearize = (channel: number): number => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = rgb;
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function formatIsoDateDdMmYyyy(eventDate: string | undefined): string {
  const trimmed = eventDate?.trim() ?? "";
  if (!trimmed) return "";
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[3]} / ${isoMatch[2]} / ${isoMatch[1]}`;
  }
  return trimmed;
}

function verticalOverlap(aTop: number, aBottom: number, bTop: number, bBottom: number): number {
  return Math.max(0, Math.min(aBottom, bBottom) - Math.max(aTop, bTop));
}

function isEmptyTextPanel(node: PrintedStudioNode): boolean {
  return (
    node.type.resolvedName === "StudioText" &&
    !node.props.textBinding &&
    !(node.props.text ?? "").trim()
  );
}

function isCeremonyOrInfoText(normalizedText: string): boolean {
  const anchors = [
    "thong tin le cuoi",
    "thong tin tiec cuoi",
    "tran trong bao tin",
    "nha trai",
    "nha gai",
    "le thanh hon",
    "le vu quy",
    "le tan hon",
  ];
  return anchors.some((anchor) => normalizedText.includes(anchor));
}

const GIFT_HEADING_KEYWORDS = [
  "hop qua mung",
  "qua mung",
  "mung cuoi",
  "gui qua mung",
  "gift box",
  "wedding gift",
];

function matchesGiftHeading(normalizedText: string): boolean {
  if (!normalizedText) return false;
  return GIFT_HEADING_KEYWORDS.some((kw) => normalizedText.includes(kw));
}

function pickMostFrequent<T extends string>(values: ReadonlyArray<T>, fallback: T): T {
  if (values.length === 0) return fallback;
  const counts = new Map<T, number>();
  let best = values[0] ?? fallback;
  let bestCount = 0;
  for (const value of values) {
    const next = (counts.get(value) ?? 0) + 1;
    counts.set(value, next);
    if (next > bestCount) {
      best = value;
      bestCount = next;
    }
  }
  return best;
}

function defaultNodeDimensions(node: PrintedStudioNode): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const resolved = node.type.resolvedName;
  const defaultWidth =
    resolved === "StudioImage"
      ? 370
      : resolved === "StudioCalendar"
        ? 370
        : resolved === "StudioMap"
          ? 390
          : resolved === "StudioWishes"
            ? 370
            : 220;
  const defaultHeight =
    resolved === "StudioImage"
      ? 420
      : resolved === "StudioCalendar"
        ? 310
        : resolved === "StudioMap"
          ? 285
          : resolved === "StudioWishes"
            ? 420
            : 70;
  return {
    x: node.props.x ?? 40,
    y: node.props.y ?? 40,
    width: node.props.width ?? defaultWidth,
    height: node.props.height ?? defaultHeight,
  };
}

function isLogicalBackingItem(item: LogicalForegroundItem): boolean {
  if (item.kind === "StudioText") {
    return (
      !item.textBinding &&
      !item.text.trim() &&
      Boolean(item.background && item.background !== "transparent") &&
      item.height >= 120
    );
  }
  if (item.kind === "StudioImage") {
    return item.height >= 180 && item.width >= 220;
  }
  return false;
}

function scaleLogicalItem(
  item: LogicalForegroundItem,
  scale: number,
  offsetX: number,
  offsetY: number,
  minY: number,
  applySide2FontFloor: boolean,
): PlannedForegroundItem {
  const renderedX = Math.round(offsetX + item.x * scale);
  const renderedY = Math.round(offsetY + (item.y - minY) * scale);
  const renderedWidth = Math.max(1, Math.round(item.width * scale));
  const renderedHeight = Math.max(1, Math.round(item.height * scale));

  if (item.kind === "StudioText") {
    const floorPx = applySide2FontFloor
      ? item.logicalFontSize <= 9
        ? 20
        : 23
      : item.text.trim() || item.textBinding
        ? 18
        : 12;
    const renderedFontSize = Math.max(floorPx, Math.round(item.logicalFontSize * scale));
    return {
      ...item,
      renderedX,
      renderedY,
      renderedWidth,
      renderedHeight,
      renderedFontSize,
    };
  }

  return {
    ...item,
    renderedX,
    renderedY,
    renderedWidth,
    renderedHeight,
  };
}

function compactSide2VerticalGaps(
  items: ReadonlyArray<LogicalForegroundItem>,
): LogicalForegroundItem[] {
  if (items.length === 0) return [];

  const intervals = items
    .map((item) => ({ start: item.y, end: item.y + item.height }))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const bands: Array<{ start: number; end: number }> = [];
  for (const interval of intervals) {
    const current = bands[bands.length - 1];
    if (!current || interval.start > current.end) {
      bands.push({ start: interval.start, end: interval.end });
    } else {
      current.end = Math.max(current.end, interval.end);
    }
  }

  const firstBandStart = bands[0]?.start ?? 0;
  const bandShifts: Array<{ bandStart: number; shift: number }> = [];
  let cumulativeReduction = 0;

  for (let i = 0; i < bands.length; i++) {
    const band = bands[i];
    if (!band) continue;
    if (i > 0) {
      const prev = bands[i - 1];
      if (prev) {
        const gap = band.start - prev.end;
        if (gap > COMPACT_EMPTY_GAP_THRESHOLD) {
          cumulativeReduction += gap - COMPACT_EMPTY_GAP_TARGET;
        }
      }
    }
    bandShifts.push({
      bandStart: band.start,
      shift: firstBandStart + cumulativeReduction,
    });
  }

  return items.map((item) => {
    let shift = firstBandStart;
    for (const candidate of bandShifts) {
      if (item.y >= candidate.bandStart - 1e-6) {
        shift = candidate.shift;
      } else {
        break;
      }
    }
    return {
      ...item,
      y: item.y - shift,
    };
  });
}

function estimateTextLineCount(
  text: string,
  logicalWidth: number,
  effectiveLogicalFontSize: number,
  uppercase: boolean,
): number {
  const trimmed = text.trim();
  if (!trimmed) return 1;
  const glyphWidth = effectiveLogicalFontSize * (uppercase ? 0.52 : 0.43);
  const spaceWidth = effectiveLogicalFontSize * 0.22;
  const safeWidth = Math.max(24, logicalWidth);
  let totalLines = 0;
  for (const rawParagraph of trimmed.split(/\r?\n/)) {
    const cleanLine = rawParagraph.trim();
    if (!cleanLine) {
      totalLines += 1;
      continue;
    }
    let spaceCount = 0;
    for (const ch of cleanLine) {
      if (ch === " " || ch === "\t") spaceCount += 1;
    }
    const nonSpaceCount = cleanLine.length - spaceCount;
    const estimatedWidth = nonSpaceCount * glyphWidth + spaceCount * spaceWidth;
    totalLines += Math.max(1, Math.ceil(estimatedWidth / safeWidth));
  }
  return Math.max(1, totalLines);
}

function applySide2FontBoostExpansionAndBreathingRoom(
  inputItems: ReadonlyArray<LogicalForegroundItem>,
  frameWidth: number,
): LogicalForegroundItem[] {
  if (inputItems.length === 0) return [];

  const items: LogicalForegroundItem[] = inputItems.map((item) => ({ ...item }));
  const initialHeight = Math.max(1, ...items.map((item) => item.y + item.height));
  const approxScale = Math.min(
    SIDE2_MAX_WIDTH / frameWidth,
    SIDE2_UPPER_MAX_HEIGHT / initialHeight,
    2.2,
  );

  // 1. Expand centered narrow StudioText boxes horizontally within non-overlapping peer/card bounds
  const nonEmptyTexts = items.filter(
    (item): item is LogicalTextItem =>
      item.kind === "StudioText" && Boolean(item.text.trim() || item.textBinding),
  );
  const backingCards = items.filter((item) => isLogicalBackingItem(item));

  for (const textItem of nonEmptyTexts) {
    const floorPx = textItem.logicalFontSize <= 9 ? 20 : 23;
    const rawRenderedFs = textItem.logicalFontSize * approxScale;
    if (textItem.textAlign !== "center" || floorPx <= rawRenderedFs + 0.5) {
      continue;
    }

    const boostRatio = floorPx / Math.max(1, rawRenderedFs);
    const desiredLogicalWidth = Math.min(
      frameWidth - 16,
      Math.round(textItem.width * Math.min(boostRatio, 1.85)),
    );
    if (desiredLogicalWidth <= textItem.width) {
      continue;
    }

    let minAllowedX = 8;
    let maxAllowedRight = frameWidth - 8;

    for (const card of backingCards) {
      const insideCardX =
        card.x <= textItem.x + 6 && card.x + card.width >= textItem.x + textItem.width - 6;
      const insideCardY =
        card.y <= textItem.y + 4 && card.y + card.height >= textItem.y + textItem.height - 4;
      if (insideCardX && insideCardY) {
        minAllowedX = Math.max(minAllowedX, card.x + 6);
        maxAllowedRight = Math.min(maxAllowedRight, card.x + card.width - 6);
      }
    }

    const itemCenter = textItem.x + textItem.width / 2;
    for (const peer of nonEmptyTexts) {
      if (peer.id === textItem.id) continue;
      const vOverlap = verticalOverlap(
        textItem.y,
        textItem.y + textItem.height,
        peer.y,
        peer.y + peer.height,
      );
      if (vOverlap <= 4) continue;
      const peerCenter = peer.x + peer.width / 2;
      if (peerCenter > itemCenter) {
        const boundary = Math.floor((textItem.x + textItem.width + peer.x) / 2) - 3;
        maxAllowedRight = Math.min(maxAllowedRight, boundary);
      } else if (peerCenter < itemCenter) {
        const boundary = Math.ceil((peer.x + peer.width + textItem.x) / 2) + 3;
        minAllowedX = Math.max(minAllowedX, boundary);
      }
    }

    const maxHalfWidth = Math.max(
      textItem.width / 2,
      Math.min(itemCenter - minAllowedX, maxAllowedRight - itemCenter),
    );
    const expandedWidth = Math.max(
      textItem.width,
      Math.min(desiredLogicalWidth, Math.round(maxHalfWidth * 2)),
    );
    textItem.width = expandedWidth;
    textItem.x = Math.round(itemCenter - expandedWidth / 2);
  }

  // 2. Ensure vertical breathing room when boosted 20px/23px text lines need slightly taller rows
  const sortedTexts = [...nonEmptyTexts].sort((a, b) => a.y - b.y);
  for (const textItem of sortedTexts) {
    const floorPx = textItem.logicalFontSize <= 9 ? 20 : 23;
    const effectiveLogicalFs = floorPx / Math.max(0.5, approxScale);
    if (effectiveLogicalFs <= textItem.logicalFontSize + 0.5) {
      continue;
    }

    const sampleText = textItem.textBinding
      ? "Trân trọng kính mời Quý khách đến chung vui cùng gia đình chúng tôi."
      : textItem.text;
    const lineCount = estimateTextLineCount(
      sampleText,
      textItem.width,
      effectiveLogicalFs,
      textItem.uppercase,
    );
    const requiredHeight = Math.ceil(
      lineCount * effectiveLogicalFs * Math.min(textItem.lineHeight, 1.24),
    );
    if (requiredHeight <= textItem.height) {
      continue;
    }

    // Find the closest foreground non-backing item below that overlaps horizontally
    let nearestBelowY: number | null = null;
    for (const candidate of items) {
      if (candidate.id === textItem.id || isLogicalBackingItem(candidate)) continue;
      if (candidate.y <= textItem.y + 2) continue;
      const hOverlap = verticalOverlap(
        textItem.x,
        textItem.x + textItem.width,
        candidate.x,
        candidate.x + candidate.width,
      );
      if (hOverlap <= 8) continue;
      if (nearestBelowY === null || candidate.y < nearestBelowY) {
        nearestBelowY = candidate.y;
      }
    }

    const oldHeight = textItem.height;
    textItem.height = requiredHeight;

    if (nearestBelowY !== null) {
      const availableGap = nearestBelowY - textItem.y;
      if (requiredHeight + 3 > availableGap) {
        const pushDelta = Math.min(48, requiredHeight + 3 - availableGap);
        for (const other of items) {
          if (other.id === textItem.id) continue;
          if (isLogicalBackingItem(other)) {
            if (other.y <= textItem.y + 4 && other.y + other.height >= textItem.y + oldHeight - 4) {
              other.height += pushDelta;
            } else if (other.y >= nearestBelowY) {
              other.y += pushDelta;
            }
          } else if (other.y >= nearestBelowY) {
            other.y += pushDelta;
          }
        }
      }
    }
  }

  return items;
}

function splitClustersByVerticalGap(
  items: ReadonlyArray<LogicalForegroundItem>,
  minGap: number,
): LogicalForegroundItem[][] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => a.y - b.y);
  const clusters: LogicalForegroundItem[][] = [];
  let currentCluster: LogicalForegroundItem[] = [];
  let currentMaxBottom = -Infinity;

  for (const item of sorted) {
    if (currentCluster.length === 0) {
      currentCluster.push(item);
      currentMaxBottom = item.y + item.height;
      continue;
    }
    if (item.y - currentMaxBottom > minGap) {
      clusters.push(currentCluster);
      currentCluster = [item];
      currentMaxBottom = item.y + item.height;
    } else {
      currentCluster.push(item);
      currentMaxBottom = Math.max(currentMaxBottom, item.y + item.height);
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }
  return clusters;
}

export function planPrintedStudioLayout(
  rawDoc: PrintedStudioDocument,
  fallbackVenue?: PrintedFallbackVenue,
): PlannedPrintedInvitation {
  if (rawDoc.kind === "IMPORTED") {
    const sortedPages = [...(rawDoc.pages ?? [])].sort(
      (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    );
    return {
      kind: "IMPORTED",
      pages: sortedPages,
      sharedArtworkMode: sortedPages.length >= 2,
    };
  }

  const root = rawDoc.nodes.ROOT;
  const frameWidth = Math.max(200, root?.props.width ?? 480);
  const background =
    root?.props.background && root.props.background !== "transparent"
      ? root.props.background
      : "#faf4ec";
  const backgroundGradient = root?.props.backgroundGradient;
  const backgroundSrc = root?.props.src;
  const isDarkBackground = computeRelativeLuminance(background, 0.9) < 0.35;

  const orderedIds =
    root?.nodes && root.nodes.length > 0
      ? root.nodes
      : Object.keys(rawDoc.nodes).filter((id) => id !== "ROOT");

  const entries: OrderedEntry[] = [];
  for (const id of orderedIds) {
    if (id === "ROOT") continue;
    const node = rawDoc.nodes[id];
    if (!node || node.hidden || node.type.resolvedName === "StudioFrame") continue;
    const dims = defaultNodeDimensions(node);
    entries.push({ id, node, ...dims });
  }

  const wishesEntries = entries.filter((e) => e.node.type.resolvedName === "StudioWishes");
  const giftActionEntries = entries.filter(
    (e) =>
      e.node.type.resolvedName === "StudioAction" && (e.node.props.action ?? "rsvp") === "gift",
  );
  const albumEntries = entries.filter((e) => e.node.type.resolvedName === "StudioAlbum");

  const prelimCeremonyYs = entries
    .filter(
      (e) =>
        e.node.type.resolvedName === "StudioText" &&
        isCeremonyOrInfoText(normalizeMatchText(e.node.props.text ?? "")),
    )
    .map((e) => e.y);
  const prelimCeremonyY = prelimCeremonyYs.length > 0 ? Math.min(...prelimCeremonyYs) : null;

  const dressCodeHeadings = entries.filter((e) => {
    if (e.node.type.resolvedName !== "StudioText" || e.node.props.textBinding) return false;
    const norm = normalizeMatchText(e.node.props.text ?? "");
    return norm === "dress code" || norm.startsWith("dress code ") || norm === "trang phuc du tiec";
  });

  const timelineHeadings = entries.filter((e) => {
    if (e.node.type.resolvedName !== "StudioText" || e.node.props.textBinding) return false;
    const norm = normalizeMatchText(e.node.props.text ?? "");
    return norm.includes("lich trinh ngay cuoi") || norm.includes("wedding timeline");
  });

  const excludedIds = new Set<string>();

  // Direct web-only widgets
  for (const entry of entries) {
    const typeName = entry.node.type.resolvedName;
    if (
      typeName === "StudioWishes" ||
      typeName === "StudioAction" ||
      typeName === "StudioCountdown" ||
      typeName === "StudioAlbum" ||
      typeName === "StudioInterview" ||
      typeName === "StudioTimeline"
    ) {
      excludedIds.add(entry.id);
    }
  }

  // Wishes companion backdrop (e.g. brown-070 paper-note)
  for (const wish of wishesEntries) {
    for (const candidate of entries) {
      if (excludedIds.has(candidate.id)) continue;
      const isCandidateBackdrop =
        candidate.node.type.resolvedName === "StudioImage" || isEmptyTextPanel(candidate.node);
      if (!isCandidateBackdrop) continue;
      if (candidate.height >= SPANNING_BACKDROP_MIN_HEIGHT || candidate.height > wish.height + 80) {
        continue;
      }
      const overlap = verticalOverlap(
        candidate.y,
        candidate.y + candidate.height,
        wish.y - 20,
        wish.y + wish.height + 20,
      );
      if (overlap >= 0.75 * candidate.height) {
        excludedIds.add(candidate.id);
      }
    }
  }

  // Pre-Album isolated gallery portrait placed below Ceremony right above StudioAlbum
  for (const album of albumEntries) {
    for (const candidate of entries) {
      if (excludedIds.has(candidate.id)) continue;
      if (candidate.node.type.resolvedName !== "StudioImage") continue;
      if ((candidate.node.props.objectFit ?? "cover") !== "cover") continue;
      if (candidate.width > 320) continue;
      if (prelimCeremonyY === null || candidate.y < prelimCeremonyY + 500) continue;
      const gapToAlbum = album.y - (candidate.y + candidate.height);
      if (gapToAlbum >= -20 && gapToAlbum <= 90) {
        excludedIds.add(candidate.id);
      }
    }
  }

  // Gift companion heading directly above StudioAction[gift]
  for (const gift of giftActionEntries) {
    for (const candidate of entries) {
      if (excludedIds.has(candidate.id)) continue;
      if (candidate.node.type.resolvedName !== "StudioText" || candidate.node.props.textBinding) {
        continue;
      }
      const bottom = candidate.y + candidate.height;
      if (bottom >= gift.y - 85 && bottom <= gift.y + 15 && candidate.height <= 60) {
        const norm = normalizeMatchText(candidate.node.props.text ?? "");
        if (matchesGiftHeading(norm)) {
          excludedIds.add(candidate.id);
        }
      }
    }
  }

  // Dress code cluster
  for (const heading of dressCodeHeadings) {
    excludedIds.add(heading.id);
    for (const candidate of entries) {
      if (excludedIds.has(candidate.id)) continue;
      if (candidate.node.type.resolvedName !== "StudioText" || candidate.node.props.textBinding) {
        continue;
      }
      if (candidate.y >= heading.y - 10 && candidate.y <= heading.y + 115) {
        const norm = normalizeMatchText(candidate.node.props.text ?? "");
        if (!isCeremonyOrInfoText(norm)) {
          excludedIds.add(candidate.id);
        }
      }
    }
  }

  // Timeline cluster (heading, backing card, decorative flower, HH:mm rows, bullets, 20x20 icons)
  for (const heading of timelineHeadings) {
    excludedIds.add(heading.id);
    let clusterTop = heading.y - 20;
    let clusterBottom = heading.y + 270;

    for (const candidate of entries) {
      if (excludedIds.has(candidate.id)) continue;
      const isBackingOrSprig =
        candidate.node.type.resolvedName === "StudioImage" || isEmptyTextPanel(candidate.node);
      if (!isBackingOrSprig || candidate.height >= 600) continue;
      if (
        candidate.y >= heading.y - 70 &&
        candidate.y <= heading.y + 40 &&
        verticalOverlap(
          candidate.y,
          candidate.y + candidate.height,
          heading.y - 60,
          heading.y + 280,
        ) > 0
      ) {
        excludedIds.add(candidate.id);
        clusterTop = Math.min(clusterTop, candidate.y);
        clusterBottom = Math.max(clusterBottom, candidate.y + candidate.height);
      }
    }

    for (const candidate of entries) {
      if (excludedIds.has(candidate.id)) continue;
      if (candidate.node.props.textBinding) continue;
      if (candidate.node.type.resolvedName === "StudioText") {
        if (candidate.y >= heading.y - 10 && candidate.y <= clusterBottom) {
          const norm = normalizeMatchText(candidate.node.props.text ?? "");
          if (!isCeremonyOrInfoText(norm)) {
            excludedIds.add(candidate.id);
          }
        }
      } else if (candidate.node.type.resolvedName === "StudioImage") {
        if (
          candidate.width <= 48 &&
          candidate.height <= 48 &&
          candidate.y >= clusterTop &&
          candidate.y <= clusterBottom
        ) {
          excludedIds.add(candidate.id);
        }
      }
    }
  }

  // Platform watermark & closing tail below Wishes / Gift
  const tailCutCandidates = [
    ...wishesEntries.map((w) => w.y),
    ...giftActionEntries.map((g) => g.y),
  ];
  const firstWishesOrGiftY = tailCutCandidates.length > 0 ? Math.min(...tailCutCandidates) : null;

  let lastEssentialBottom = 0;
  for (const entry of entries) {
    if (excludedIds.has(entry.id)) continue;
    const typeName = entry.node.type.resolvedName;
    if (
      typeName === "StudioCalendar" ||
      typeName === "StudioMap" ||
      entry.node.props.textBinding === "invitationWording" ||
      (typeName === "StudioText" &&
        isCeremonyOrInfoText(normalizeMatchText(entry.node.props.text ?? "")))
    ) {
      lastEssentialBottom = Math.max(lastEssentialBottom, entry.y + entry.height);
    }
  }

  for (const entry of entries) {
    if (excludedIds.has(entry.id)) continue;
    if (entry.node.props.textBinding === "invitationWording") continue;

    if (entry.node.type.resolvedName === "StudioText") {
      const norm = normalizeMatchText(entry.node.props.text ?? "");
      if (norm.includes("inviteme")) {
        excludedIds.add(entry.id);
        continue;
      }
    }

    if (
      firstWishesOrGiftY !== null &&
      entry.y >= firstWishesOrGiftY &&
      entry.y >= lastEssentialBottom &&
      (entry.node.type.resolvedName === "StudioText" ||
        entry.node.type.resolvedName === "StudioImage")
    ) {
      excludedIds.add(entry.id);
    }
  }

  // Collect palette signals before converting Calendar/Map
  const darkTextColors: string[] = [];
  const accentCandidates: string[] = [];
  const fontCandidates: StudioFontFamily[] = [];

  for (const entry of entries) {
    const { props } = entry.node;
    if (props.accent && computeRelativeLuminance(props.accent, 0.5) < 0.7) {
      accentCandidates.push(props.accent);
    }
    if (excludedIds.has(entry.id)) continue;
    if (props.fontFamily) {
      fontCandidates.push(props.fontFamily);
    }
    if (
      props.color &&
      entry.node.type.resolvedName === "StudioText" &&
      (props.text ?? "").trim().length > 0 &&
      computeRelativeLuminance(props.color, 0.5) < 0.45
    ) {
      darkTextColors.push(props.color);
    }
  }

  if (
    root?.props.cover?.background &&
    computeRelativeLuminance(root.props.cover.background, 0.5) < 0.7
  ) {
    accentCandidates.push(root.props.cover.background);
  }

  const dominantFont = pickMostFrequent<StudioFontFamily>(fontCandidates, "EB Garamond");
  const dominantDarkInk = pickMostFrequent(
    darkTextColors,
    isDarkBackground ? "#82343A" : "#3B2820",
  );
  const dominantAccent = pickMostFrequent(
    accentCandidates,
    isDarkBackground ? "#A93B41" : dominantDarkInk || "#C8B28E",
  );

  // Convert surviving entries to logical backdrops and foreground items (handling Calendar/Map + container trimming)
  const survivingEntries = entries.filter((entry) => !excludedIds.has(entry.id));
  const mutableHeights = new Map<string, number>();
  const droppedAfterTrim = new Set<string>();

  const keptTextEntries = survivingEntries.filter(
    (entry) =>
      entry.node.type.resolvedName === "StudioText" &&
      Boolean((entry.node.props.text ?? "").trim() || entry.node.props.textBinding),
  );

  // Pre-inspect StudioCalendar & StudioMap for container trimming
  const omittedCalendarIds = new Set<string>();
  for (const entry of survivingEntries) {
    if (entry.node.type.resolvedName === "StudioCalendar") {
      const cy = entry.y;
      const ch = entry.height;
      const hasExplicitTimeOrYearAbove = keptTextEntries.some((textEntry) => {
        if (textEntry.y < cy - 320 || textEntry.y > cy) return false;
        const content = textEntry.node.props.text ?? "";
        return /\b([01]?\d|2[0-3]):[0-5]\d\b/.test(content) || /\b20\d{2}\b/.test(content);
      });

      if (hasExplicitTimeOrYearAbove) {
        omittedCalendarIds.add(entry.id);

        // Trim any non-spanning reception backing card enclosing this omitted StudioCalendar
        for (const card of survivingEntries) {
          if (card.id === entry.id || card.height >= SPANNING_BACKDROP_MIN_HEIGHT) continue;
          const isCard =
            (card.node.type.resolvedName === "StudioImage" && card.width >= 220) ||
            (isEmptyTextPanel(card.node) &&
              Boolean(card.node.props.background && card.node.props.background !== "transparent"));
          if (!isCard) continue;
          if (card.y <= cy && card.y + card.height >= cy + ch * 0.4) {
            const insideTexts = keptTextEntries.filter((t) => t.y >= card.y && t.y < cy);
            if (insideTexts.length > 0) {
              const maxTextBottom = Math.max(...insideTexts.map((t) => t.y + t.height));
              const trimmedHeight = Math.max(80, maxTextBottom - card.y + 28);
              if (trimmedHeight < card.height) {
                mutableHeights.set(card.id, trimmedHeight);
                const trimmedBottom = card.y + trimmedHeight;

                for (const decor of survivingEntries) {
                  if (
                    decor.id === card.id ||
                    decor.node.type.resolvedName !== "StudioImage" ||
                    decor.height >= 600
                  ) {
                    continue;
                  }
                  if (decor.y >= card.y - 20 && decor.y < card.y + card.height) {
                    if (decor.y >= maxTextBottom - 30) {
                      droppedAfterTrim.add(decor.id);
                    } else if (decor.y + decor.height > trimmedBottom + 10) {
                      mutableHeights.set(decor.id, Math.max(40, trimmedBottom + 10 - decor.y));
                    }
                  }
                }
              }
            }
          }
        }
      }
    } else if (entry.node.type.resolvedName === "StudioMap") {
      const my = entry.y;
      const mh = entry.height;
      for (const decor of survivingEntries) {
        if (
          decor.id === entry.id ||
          decor.node.type.resolvedName !== "StudioImage" ||
          decor.height < 260 ||
          decor.height >= SPANNING_BACKDROP_MIN_HEIGHT
        ) {
          continue;
        }
        if (decor.y >= my - 40 && decor.y <= my + mh * 0.5) {
          mutableHeights.set(decor.id, Math.min(decor.height, 140));
        }
      }
    }
  }

  const logicalBackdrops: LogicalBackdrop[] = [];
  const foregroundItems: LogicalForegroundItem[] = [];

  for (const entry of survivingEntries) {
    if (droppedAfterTrim.has(entry.id) || omittedCalendarIds.has(entry.id)) continue;

    const effectiveHeight = mutableHeights.get(entry.id) ?? entry.height;
    const { props } = entry.node;
    const typeName = entry.node.type.resolvedName;

    // Spanning backdrops (height >= 1200 with no text)
    if (
      effectiveHeight >= SPANNING_BACKDROP_MIN_HEIGHT &&
      (typeName === "StudioImage" || isEmptyTextPanel(entry.node))
    ) {
      if (typeName === "StudioImage") {
        logicalBackdrops.push({
          id: entry.id,
          kind: "image",
          x: entry.x,
          y: entry.y,
          width: entry.width,
          height: effectiveHeight,
          borderRadius: props.borderRadius ?? 0,
          opacity: props.opacity ?? 1,
          src: props.src ?? "/images/templates/invite-portrait.png",
          objectFit: props.objectFit ?? "cover",
        });
      } else {
        logicalBackdrops.push({
          id: entry.id,
          kind: "panel",
          x: entry.x,
          y: entry.y,
          width: entry.width,
          height: effectiveHeight,
          ...(props.background !== undefined ? { background: props.background } : {}),
          borderRadius: props.borderRadius ?? 0,
          opacity: props.opacity ?? 1,
        });
      }
      continue;
    }

    if (typeName === "StudioText") {
      foregroundItems.push({
        kind: "StudioText",
        id: entry.id,
        x: entry.x,
        y: entry.y,
        width: entry.width,
        height: effectiveHeight,
        rotation: props.rotation ?? 0,
        text: props.text ?? "",
        ...(props.textBinding ? { textBinding: props.textBinding } : {}),
        logicalFontSize: props.fontSize ?? 24,
        fontFamily: props.fontFamily ?? "EB Garamond",
        color: props.color ?? dominantDarkInk,
        ...(props.background !== undefined ? { background: props.background } : {}),
        borderRadius: props.borderRadius ?? 0,
        opacity: props.opacity ?? 1,
        bold: props.bold ?? false,
        italic: props.italic ?? false,
        underline: props.underline ?? false,
        strike: props.strike ?? false,
        uppercase: props.uppercase ?? false,
        textAlign: props.textAlign ?? "left",
        lineHeight: props.lineHeight ?? 1.25,
      });
    } else if (typeName === "StudioImage") {
      foregroundItems.push({
        kind: "StudioImage",
        id: entry.id,
        x: entry.x,
        y: entry.y,
        width: entry.width,
        height: effectiveHeight,
        rotation: props.rotation ?? 0,
        src: props.src ?? "/images/templates/invite-portrait.png",
        objectFit: props.objectFit ?? "cover",
        borderRadius: props.borderRadius ?? 0,
        imageShape: props.imageShape ?? "rectangle",
        flipX: props.flipX ?? false,
        opacity: props.opacity ?? 1,
      });
    } else if (typeName === "StudioCalendar") {
      const rawTitle = props.title?.trim() ?? "";
      const eventTime = props.eventTime?.trim() ?? "";
      const title =
        rawTitle && eventTime && !rawTitle.includes(eventTime)
          ? `${rawTitle} · ${eventTime}`
          : rawTitle || (eventTime ? `KHAI TIỆC · ${eventTime}` : "KHAI TIỆC");
      const dateText = formatIsoDateDdMmYyyy(props.eventDate);
      foregroundItems.push({
        kind: "StaticScheduleBlock",
        id: entry.id,
        x: entry.x,
        y: entry.y,
        width: entry.width,
        height: 84,
        title,
        dateText,
        color: props.color ?? dominantDarkInk,
        accent: props.accent ?? dominantAccent,
        background:
          props.background && props.background !== "transparent"
            ? props.background
            : isDarkBackground
              ? "#FFF4E3"
              : "#FFFDF9",
        fontFamily: props.fontFamily ?? dominantFont,
      });
    } else if (typeName === "StudioMap") {
      const fallbackAddress = [
        fallbackVenue?.venueName?.trim(),
        fallbackVenue?.venueAddress?.trim(),
      ]
        .filter((part): part is string => Boolean(part && part.length > 0))
        .join(" · ");
      const address = props.address?.trim() || fallbackAddress;
      foregroundItems.push({
        kind: "StaticVenueBlock",
        id: entry.id,
        x: entry.x,
        y: entry.y,
        width: entry.width,
        height: 118,
        title: props.title?.trim() || "ĐỊA ĐIỂM TIỆC CƯỚI",
        address,
        color: props.color ?? dominantDarkInk,
        accent: props.accent ?? dominantAccent,
        background:
          props.background && props.background !== "transparent"
            ? props.background
            : isDarkBackground
              ? "#FFF4E3"
              : "#FFFDF9",
        fontFamily: props.fontFamily ?? dominantFont,
      });
    }
  }

  // Split Side 1 (Hero) vs Side 2 (Ceremony + Reception + Venue + QR Footer)
  const infoAnchors = foregroundItems.filter((item) => {
    if (item.kind === "StaticScheduleBlock" || item.kind === "StaticVenueBlock") return true;
    if (item.kind === "StudioText") {
      if (item.textBinding === "invitationWording") return true;
      return isCeremonyOrInfoText(normalizeMatchText(item.text));
    }
    return false;
  });

  let splitY: number | null = null;
  if (infoAnchors.length > 0) {
    let firstAnchor = infoAnchors[0];
    for (const candidate of infoAnchors) {
      if (!firstAnchor || candidate.y < firstAnchor.y) {
        firstAnchor = candidate;
      }
    }
    if (firstAnchor) {
      const anchorTop = firstAnchor.y;
      const anchorBottom = firstAnchor.y + firstAnchor.height;
      const enclosingBackings = foregroundItems.filter(
        (item) =>
          item.id !== firstAnchor.id &&
          isLogicalBackingItem(item) &&
          item.y >= anchorTop - 80 &&
          item.y <= anchorTop &&
          item.y + item.height >= anchorBottom,
      );
      splitY =
        enclosingBackings.length > 0
          ? Math.min(anchorTop, ...enclosingBackings.map((b) => b.y))
          : anchorTop;
    }
  }

  let side1Logical: LogicalForegroundItem[] = [];
  let side2Logical: LogicalForegroundItem[] = [];
  let useCoverForSide1 = false;

  if (splitY !== null) {
    const threshold = splitY;
    side1Logical = foregroundItems.filter(
      (item) => item.y < threshold && item.y + item.height / 2 < threshold,
    );
    side2Logical = foregroundItems.filter(
      (item) => !(item.y < threshold && item.y + item.height / 2 < threshold),
    );
  }

  if (side1Logical.length === 0) {
    if (root?.props.cover?.enabled && root.props.cover) {
      useCoverForSide1 = true;
      side2Logical = [...foregroundItems];
    } else {
      const clusters = splitClustersByVerticalGap(foregroundItems, 40);
      if (clusters.length >= 2) {
        const firstCluster = clusters[0] ?? [];
        const firstClusterIds = new Set(firstCluster.map((item) => item.id));
        side1Logical = foregroundItems.filter((item) => firstClusterIds.has(item.id));
        side2Logical = foregroundItems.filter((item) => !firstClusterIds.has(item.id));
      } else {
        side1Logical = [...foregroundItems];
        side2Logical = [];
      }
    }
  }

  const hasBoundWordingInBody = [...side1Logical, ...side2Logical].some(
    (item) => item.kind === "StudioText" && item.textBinding === "invitationWording",
  );

  // Plan Side 1
  let plannedSide1: PlannedTemplateSide1;
  if (useCoverForSide1 && root?.props.cover) {
    plannedSide1 = {
      mode: "COVER",
      cover: root.props.cover,
    };
  } else {
    const rawMinY = side1Logical.length > 0 ? Math.min(...side1Logical.map((item) => item.y)) : 0;
    const minY = Math.max(0, rawMinY);
    const maxBottom =
      side1Logical.length > 0
        ? Math.max(minY + 120, ...side1Logical.map((item) => item.y + item.height))
        : 720;
    const logicalHeight = Math.max(1, maxBottom - minY);
    const s1 = clamp(
      Math.min(SIDE1_MAX_WIDTH / frameWidth, SIDE1_MAX_HEIGHT / logicalHeight),
      1.0,
      2.5,
    );
    const offsetX = Math.round((LAYOUT_CANVAS_WIDTH - frameWidth * s1) / 2);
    const offsetY = Math.round((LAYOUT_CANVAS_HEIGHT - logicalHeight * s1) / 2);
    const clipTopY = rawMinY < 0 ? offsetY : null;

    const side1Backdrops: PlannedBackdropItem[] = logicalBackdrops
      .filter((backdrop) => backdrop.y < (splitY ?? maxBottom) - 40)
      .map((backdrop) => ({
        ...backdrop,
        renderedX: Math.round(offsetX + backdrop.x * s1),
        renderedY: Math.max(SIDE1_MARGIN_Y - 12, offsetY - 12),
        renderedWidth: Math.round(backdrop.width * s1),
        renderedHeight: Math.round(logicalHeight * s1) + 24,
        renderedBorderRadius: Math.round(backdrop.borderRadius * s1),
      }));

    const side1Items = side1Logical.map((item) =>
      scaleLogicalItem(item, s1, offsetX, offsetY, minY, false),
    );

    plannedSide1 = {
      mode: "ITEMS",
      scale: s1,
      offsetX,
      offsetY,
      clipTopY,
      backdrops: side1Backdrops,
      items: side1Items,
    };
  }

  // Plan Side 2
  const compactedSide2 = compactSide2VerticalGaps(side2Logical);
  const adjustedSide2 = applySide2FontBoostExpansionAndBreathingRoom(compactedSide2, frameWidth);
  const side2LogicalHeight =
    adjustedSide2.length > 0 ? Math.max(1, ...adjustedSide2.map((i) => i.y + i.height)) : 1;

  const s2 =
    adjustedSide2.length > 0
      ? Math.min(SIDE2_MAX_WIDTH / frameWidth, SIDE2_UPPER_MAX_HEIGHT / side2LogicalHeight, 2.2)
      : 1.5;

  const side2OffsetX = Math.round((LAYOUT_CANVAS_WIDTH - frameWidth * s2) / 2);
  const side2RenderedHeight = adjustedSide2.length > 0 ? Math.round(side2LogicalHeight * s2) : 0;
  const side2OffsetY =
    adjustedSide2.length > 0
      ? SIDE2_TOP_Y + Math.max(0, Math.round((SIDE2_UPPER_MAX_HEIGHT - side2RenderedHeight) / 2))
      : SIDE2_TOP_Y;

  const side2Items = adjustedSide2.map((item) =>
    scaleLogicalItem(item, s2, side2OffsetX, side2OffsetY, 0, true),
  );

  const upperContentBottomY =
    side2Items.length > 0
      ? Math.max(...side2Items.map((item) => item.renderedY + item.renderedHeight))
      : SIDE2_TOP_Y;

  const side2Backdrops: PlannedBackdropItem[] =
    side2Items.length > 0
      ? logicalBackdrops
          .filter((backdrop) => backdrop.y >= (splitY ?? 0) - 40 || backdrop.y < 100)
          .map((backdrop) => {
            const topY = Math.max(28, side2OffsetY - 16);
            const bottomY = Math.min(QR_FOOTER_Y - 16, upperContentBottomY + 16);
            return {
              ...backdrop,
              renderedX: Math.round(side2OffsetX + backdrop.x * s2),
              renderedY: topY,
              renderedWidth: Math.round(backdrop.width * s2),
              renderedHeight: Math.max(80, bottomY - topY),
              renderedBorderRadius: Math.round(backdrop.borderRadius * s2),
            };
          })
      : [];

  const qrFooterPalette: PrintedQrFooterPalette = {
    isDarkBackground,
    surfaceColor: isDarkBackground ? "#FFF4E3" : "#FFFDF9",
    pillBackground: isDarkBackground ? "#F5E5CC" : "#F3ECE0",
    inkColor: dominantDarkInk,
    mutedInkColor: isDarkBackground ? "#6E3A3D" : "#634F43",
    accentColor: dominantAccent,
    qrPadColor: "#FFFFFF",
    fontFamily: dominantFont,
  };

  return {
    kind: "TEMPLATE",
    frameWidth,
    background,
    ...(backgroundGradient !== undefined ? { backgroundGradient } : {}),
    ...(backgroundSrc !== undefined ? { backgroundSrc } : {}),
    isDarkBackground,
    hasBoundWordingInBody,
    side1: plannedSide1,
    side2: {
      scale: s2,
      offsetX: side2OffsetX,
      offsetY: side2OffsetY,
      upperContentBottomY,
      backdrops: side2Backdrops,
      items: side2Items,
      qrFooter: {
        x: QR_FOOTER_X,
        y: QR_FOOTER_Y,
        width: QR_FOOTER_WIDTH,
        height: QR_FOOTER_HEIGHT,
        includeWordingContent: !hasBoundWordingInBody,
        includeScheduleSummary: false,
        palette: qrFooterPalette,
      },
    },
  };
}

export function collectPrintedLayoutImageUrls(plan: PlannedPrintedInvitation): string[] {
  const seen = new Set<string>();
  const pushUrl = (value: string | undefined) => {
    const trimmed = value?.trim() ?? "";
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
    }
  };

  if (plan.kind === "IMPORTED") {
    for (const page of plan.pages) {
      pushUrl(page.imageUrl);
    }
    return [...seen];
  }

  pushUrl(plan.backgroundSrc);

  if (plan.side1.mode === "COVER") {
    const variant = plan.side1.cover.style ?? "floral";
    if (variant !== "traditional") {
      pushUrl(plan.side1.cover.decoration ?? DEFAULT_COVER_DECORATION_URL);
    }
  } else {
    for (const backdrop of plan.side1.backdrops) {
      pushUrl(backdrop.src);
    }
    for (const item of plan.side1.items) {
      if (item.kind === "StudioImage") {
        pushUrl(item.src);
      }
    }
  }

  for (const backdrop of plan.side2.backdrops) {
    pushUrl(backdrop.src);
  }
  for (const item of plan.side2.items) {
    if (item.kind === "StudioImage") {
      pushUrl(item.src);
    }
  }

  return [...seen];
}
