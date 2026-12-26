import { parseQrSvg } from "@/shared/print-card/qr";
import type {
  AnnouncementContent,
  AnnouncementFontPreset,
  AnnouncementPhotoFrame,
  PublicAnnouncementTemplateDto,
} from "../api/announcement.api";

export interface AnnouncementTemplateStyle {
  key: string;
  name: string;
  tagline: string;
  badge: string;
  defaultFontPreset: Exclude<AnnouncementFontPreset, "default">;
  defaultPhotoFrame: Exclude<AnnouncementPhotoFrame, "default">;
  isDark: boolean;
  ornamentStyle: "palace" | "botanical" | "editorial" | "cinematic" | "sage" | "starlight";
  particleColor: string;
  bgCanvas: string;
  bgCanvasEnd: string;
  surfaceCanvas: string;
  borderCanvas: string;
  accentCanvas: string;
  inkCanvas: string;
  mutedInkCanvas: string;
  envelopeBodyBg: string;
  envelopeFlapBg: string;
  /** Tailwind classes for interactive web preview & public page */
  pageBgClass: string;
  cardBgClass: string;
  accentTextClass: string;
  headingTextClass: string;
  bodyTextClass: string;
  pillClass: string;
  borderClass: string;
  sealBgClass: string;
  sealTextClass: string;
}

export const DEFAULT_ANNOUNCEMENT_TEMPLATE: AnnouncementTemplateStyle = {
  key: "classic-red",
  name: "Truyền thống Son Vàng",
  tagline: "Đỏ son cung đình, ép kim Song Hỷ & vòm ảnh cưới",
  badge: "Phổ biến",
  defaultFontPreset: "classic",
  defaultPhotoFrame: "arch",
  isDark: false,
  ornamentStyle: "palace",
  particleColor: "#EBC882",
  bgCanvas: "#6A111D",
  bgCanvasEnd: "#420912",
  surfaceCanvas: "#FFF9F0",
  borderCanvas: "#D4A359",
  accentCanvas: "#A91D29",
  inkCanvas: "#3A191D",
  mutedInkCanvas: "#7E595C",
  envelopeBodyBg: "#7D1623",
  envelopeFlapBg: "#62101B",
  pageBgClass:
    "bg-[radial-gradient(circle_at_top,_#8B1D2C_0%,_#66111D_48%,_#400911_100%)]",
  cardBgClass: "bg-[#FFF9F0] text-[#3A191D]",
  accentTextClass: "text-[#A91D29]",
  headingTextClass: "text-[#7A1622]",
  bodyTextClass: "text-[#4D2D31]",
  pillClass: "bg-[#A91D29]/8 text-[#921924] border-[#D4A359]/55",
  borderClass: "border-[#D4A359]/65",
  sealBgClass: "bg-gradient-to-br from-[#E6BE73] via-[#C99646] to-[#986926] border-[#F8E2B0]",
  sealTextClass: "text-[#4C0D16]",
};

export const ANNOUNCEMENT_TEMPLATES: readonly AnnouncementTemplateStyle[] = [
  DEFAULT_ANNOUNCEMENT_TEMPLATE,
  {
    key: "elegant-ivory",
    name: "Thanh lịch Kem Ngà",
    tagline: "Thư pháp lãng mạn, hoa lá nét mảnh & sắc hồng phấn",
    badge: "Tinh tế",
    defaultFontPreset: "script",
    defaultPhotoFrame: "rounded",
    isDark: false,
    ornamentStyle: "botanical",
    particleColor: "#E8A5B4",
    bgCanvas: "#FBF3F0",
    bgCanvasEnd: "#EEDCD5",
    surfaceCanvas: "#FFFFFF",
    borderCanvas: "#DFC0B6",
    accentCanvas: "#A65363",
    inkCanvas: "#3A2329",
    mutedInkCanvas: "#7E6068",
    envelopeBodyBg: "#F4E3DC",
    envelopeFlapBg: "#E9CFC6",
    pageBgClass:
      "bg-[radial-gradient(circle_at_top,_#FFF9F7_0%,_#F7EAE6_55%,_#ECD9D2_100%)]",
    cardBgClass: "bg-white/95 text-[#3A2329]",
    accentTextClass: "text-[#A65363]",
    headingTextClass: "text-[#5E2E39]",
    bodyTextClass: "text-[#553D43]",
    pillClass: "bg-[#A65363]/8 text-[#8C4150] border-[#DFC0B6]",
    borderClass: "border-[#E4C8BF]",
    sealBgClass: "bg-gradient-to-br from-[#C47786] to-[#984A5A] border-[#F4DBD2]",
    sealTextClass: "text-[#FFF9F7]",
  },
  {
    key: "botanical-sage",
    name: "Xanh Lá Xô Thơm",
    tagline: "Xanh sage & kem ấm áp, thanh lịch kiểu vườn châu Âu",
    badge: "Mới",
    defaultFontPreset: "script",
    defaultPhotoFrame: "polaroid",
    isDark: false,
    ornamentStyle: "sage",
    particleColor: "#9AB39D",
    bgCanvas: "#E8EFE8",
    bgCanvasEnd: "#D6E2D7",
    surfaceCanvas: "#FCFDFB",
    borderCanvas: "#B7C9B8",
    accentCanvas: "#43614B",
    inkCanvas: "#243428",
    mutedInkCanvas: "#5E7263",
    envelopeBodyBg: "#DCE6DC",
    envelopeFlapBg: "#C9D7C9",
    pageBgClass:
      "bg-[radial-gradient(circle_at_top,_#F2F6F1_0%,_#E3ECE3_55%,_#D2DFD3_100%)]",
    cardBgClass: "bg-[#FCFDFB] text-[#243428]",
    accentTextClass: "text-[#43614B]",
    headingTextClass: "text-[#2E4836]",
    bodyTextClass: "text-[#3B4F40]",
    pillClass: "bg-[#43614B]/8 text-[#35503C] border-[#B7C9B8]",
    borderClass: "border-[#B7C9B8]",
    sealBgClass: "bg-gradient-to-br from-[#5B7D63] to-[#3B5742] border-[#D8E5D8]",
    sealTextClass: "text-[#F8FBF8]",
  },
  {
    key: "midnight-gold",
    name: "Nhung Đêm Ánh Kim",
    tagline: "Xanh navy đêm sâu điểm chỉ vàng champagne sang trọng",
    badge: "Mới",
    defaultFontPreset: "classic",
    defaultPhotoFrame: "arch",
    isDark: true,
    ornamentStyle: "starlight",
    particleColor: "#EBD09B",
    bgCanvas: "#111B2E",
    bgCanvasEnd: "#0A101D",
    surfaceCanvas: "#162238",
    borderCanvas: "#D8B97E",
    accentCanvas: "#E9CB8E",
    inkCanvas: "#F8F3E8",
    mutedInkCanvas: "#C7CEDB",
    envelopeBodyBg: "#18253E",
    envelopeFlapBg: "#101A2D",
    pageBgClass:
      "bg-[radial-gradient(circle_at_top,_#1F3152_0%,_#111B2E_52%,_#090F1B_100%)]",
    cardBgClass: "bg-[#152137]/95 text-[#F8F3E8]",
    accentTextClass: "text-[#E9CB8E]",
    headingTextClass: "text-[#FFF6E3]",
    bodyTextClass: "text-[#DDE2EC]",
    pillClass: "bg-[#E9CB8E]/12 text-[#F3DBAA] border-[#D8B97E]/40",
    borderClass: "border-[#D8B97E]/40",
    sealBgClass: "bg-gradient-to-br from-[#E9CB8E] via-[#C9A45D] to-[#98763A] border-[#FAF0D7]",
    sealTextClass: "text-[#111B2E]",
  },
  {
    key: "minimal-editorial",
    name: "Tối giản Tạp chí",
    tagline: "Bố cục tạp chí cưới có Drop Cap, tinh gọn & hiện đại",
    badge: "Editorial",
    defaultFontPreset: "modern",
    defaultPhotoFrame: "rounded",
    isDark: false,
    ornamentStyle: "editorial",
    particleColor: "#C8C3BA",
    bgCanvas: "#F4F2EE",
    bgCanvasEnd: "#E8E4DC",
    surfaceCanvas: "#FFFFFF",
    borderCanvas: "#D4CFC7",
    accentCanvas: "#1F242B",
    inkCanvas: "#18181B",
    mutedInkCanvas: "#66645F",
    envelopeBodyBg: "#EAE6DF",
    envelopeFlapBg: "#DDD7CE",
    pageBgClass: "bg-gradient-to-b from-[#F6F4F0] via-[#EFECE6] to-[#E6E1D9]",
    cardBgClass: "bg-white text-[#18181B]",
    accentTextClass: "text-[#18181B]",
    headingTextClass: "text-[#111827]",
    bodyTextClass: "text-[#3F3F46]",
    pillClass: "bg-stone-100 text-stone-800 border-stone-300",
    borderClass: "border-stone-200",
    sealBgClass: "bg-stone-900 border-stone-400",
    sealTextClass: "text-stone-50",
  },
  {
    key: "photo-story",
    name: "Ảnh cưới Điện ảnh",
    tagline: "Ảnh cưới tràn khung kèm thẻ kính mờ, hợp đăng Story",
    badge: "Story",
    defaultFontPreset: "script",
    defaultPhotoFrame: "cinematic",
    isDark: true,
    ornamentStyle: "cinematic",
    particleColor: "#F2C7B3",
    bgCanvas: "#21191D",
    bgCanvasEnd: "#120D0F",
    surfaceCanvas: "#261D21",
    borderCanvas: "#E5C2B2",
    accentCanvas: "#F0C5B0",
    inkCanvas: "#FFF8F5",
    mutedInkCanvas: "#DECBC3",
    envelopeBodyBg: "#2E2328",
    envelopeFlapBg: "#22191D",
    pageBgClass:
      "bg-[radial-gradient(circle_at_top,_#34262C_0%,_#20181C_52%,_#120D0F_100%)]",
    cardBgClass: "bg-[#241B1F]/95 text-[#FFF8F5]",
    accentTextClass: "text-[#F2C7B3]",
    headingTextClass: "text-[#FFF8F5]",
    bodyTextClass: "text-[#EFE1DA]",
    pillClass: "bg-white/10 text-[#F5D6C7] border-white/20",
    borderClass: "border-[#E5C2B2]/25",
    sealBgClass: "bg-gradient-to-br from-[#D4A38D] to-[#9E6E5A] border-[#F6DED2]",
    sealTextClass: "text-[#1F1518]",
  },
] as const;

export const FONT_PRESET_OPTIONS: ReadonlyArray<{
  key: AnnouncementFontPreset;
  label: string;
  sample: string;
}> = [
  { key: "default", label: "Theo mẫu", sample: "Tự động" },
  { key: "script", label: "Thư pháp", sample: "Great Vibes" },
  { key: "classic", label: "Cổ điển", sample: "Noto Serif" },
  { key: "modern", label: "Hiện đại", sample: "Thanh thoát" },
];

export const PHOTO_FRAME_OPTIONS: ReadonlyArray<{
  key: AnnouncementPhotoFrame;
  label: string;
}> = [
  { key: "default", label: "Theo mẫu" },
  { key: "arch", label: "Vòm cưới" },
  { key: "rounded", label: "Bo góc" },
  { key: "polaroid", label: "Polaroid" },
  { key: "cinematic", label: "Tràn viền" },
];

export function styleFromTemplateDto(
  dto: PublicAnnouncementTemplateDto,
): AnnouncementTemplateStyle {
  const existing = ANNOUNCEMENT_TEMPLATES.find((item) => item.key === dto.key);
  const c = dto.config;
  return {
    key: dto.key,
    name: dto.name,
    tagline: dto.tagline,
    badge: dto.badge,
    defaultFontPreset: c.defaultFontPreset,
    defaultPhotoFrame: c.defaultPhotoFrame,
    isDark: c.isDark,
    ornamentStyle: c.ornamentStyle,
    particleColor: c.particleColor,
    bgCanvas: c.bgCanvas,
    bgCanvasEnd: c.bgCanvasEnd,
    surfaceCanvas: c.surfaceCanvas,
    borderCanvas: c.borderCanvas,
    accentCanvas: c.accentCanvas,
    inkCanvas: c.inkCanvas,
    mutedInkCanvas: c.mutedInkCanvas,
    envelopeBodyBg: c.envelopeBodyBg,
    envelopeFlapBg: c.envelopeFlapBg,
    pageBgClass: existing?.pageBgClass ?? "",
    cardBgClass: existing?.cardBgClass ?? "",
    accentTextClass: existing?.accentTextClass ?? "",
    headingTextClass: existing?.headingTextClass ?? "",
    bodyTextClass: existing?.bodyTextClass ?? "",
    pillClass: existing?.pillClass ?? "",
    borderClass: existing?.borderClass ?? "",
    sealBgClass:
      existing?.sealBgClass ??
      (c.isDark
        ? "bg-gradient-to-br from-[#E9CB8E] to-[#98763A] border-[#FAF0D7]"
        : "bg-gradient-to-br from-[#B5232F] to-[#7D131D] border-[#F4DBD2]"),
    sealTextClass: existing?.sealTextClass ?? (c.isDark ? "text-[#18151B]" : "text-[#FFF9F2]"),
  };
}

export function resolveAnnouncementTemplate(
  key: string,
  catalog?: readonly AnnouncementTemplateStyle[],
): AnnouncementTemplateStyle {
  if (catalog && catalog.length > 0) {
    const dynamic = catalog.find((item) => item.key === key);
    if (dynamic) return dynamic;
  }
  return ANNOUNCEMENT_TEMPLATES.find((item) => item.key === key) ?? DEFAULT_ANNOUNCEMENT_TEMPLATE;
}

export function resolveEffectiveFontPreset(
  templateKey: string,
  fontPreset: string | undefined,
  templateStyle?: AnnouncementTemplateStyle,
): Exclude<AnnouncementFontPreset, "default"> {
  if (fontPreset === "script" || fontPreset === "classic" || fontPreset === "modern") {
    return fontPreset;
  }
  return (templateStyle ?? resolveAnnouncementTemplate(templateKey)).defaultFontPreset;
}

export function resolveEffectivePhotoFrame(
  templateKey: string,
  photoFrame: string | undefined,
  templateStyle?: AnnouncementTemplateStyle,
): Exclude<AnnouncementPhotoFrame, "default"> {
  if (
    photoFrame === "arch" ||
    photoFrame === "rounded" ||
    photoFrame === "polaroid" ||
    photoFrame === "cinematic"
  ) {
    return photoFrame;
  }
  return (templateStyle ?? resolveAnnouncementTemplate(templateKey)).defaultPhotoFrame;
}

/** Extracts an elegant two-letter couple monogram such as "A & B" from couple names. */
export function extractCoupleMonogram(coupleNames: string): string {
  const parts = coupleNames
    .split(/\s*(?:&|và|\+|♥|❤|-)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const firstWords = parts[0]?.split(/\s+/).filter(Boolean) ?? [];
    const secondWords = parts[1]?.split(/\s+/).filter(Boolean) ?? [];
    const a = firstWords[firstWords.length - 1]?.[0]?.toUpperCase() ?? "H";
    const b = secondWords[secondWords.length - 1]?.[0]?.toUpperCase() ?? "Y";
    return `${a} & ${b}`;
  }
  const single = coupleNames.trim();
  return single ? single.charAt(0).toUpperCase() : "囍";
}

export function buildAnnouncementShareText(content: AnnouncementContent, publicUrl: string): string {
  const lines = [
    `${content.headline.trim()} — ${content.coupleNames.trim()}`,
    content.showCeremonyDate && content.ceremonyDateText?.trim()
      ? `Ngày vui: ${content.ceremonyDateText.trim()}`
      : null,
    "",
    content.message.trim(),
    "",
    `Xem thiệp báo hỷ & gửi lời chúc tại: ${publicUrl}`,
  ].filter((line): line is string => line !== null);
  return lines.join("\n");
}

export type AnnouncementExportFormat = "post-4-5" | "story-9-16";

function wrapCanvasTextAll(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  return wrapCanvasTextAll(ctx, text, maxWidth).slice(0, maxLines);
}

/**
 * Fits text inside maxWidth × maxLines by smoothly stepping down fontSize until all words fit.
 * Only appends a clean ellipsis if even minSize exceeds maxLines, guaranteeing no mid-word cutoff
 * and no overflow beyond the allotted vertical budget.
 */
function fitCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  buildFont: (size: number) => string,
  maxSize: number,
  minSize: number,
  step = 2,
): { fontSize: number; lines: string[]; truncated: boolean } {
  const clean = text.trim();
  if (!clean || maxLines <= 0) return { fontSize: maxSize, lines: [], truncated: false };

  for (let size = maxSize; size >= minSize; size -= step) {
    ctx.font = buildFont(size);
    const lines = wrapCanvasTextAll(ctx, clean, maxWidth);
    if (lines.length <= maxLines && lines.every((line) => ctx.measureText(line).width <= maxWidth)) {
      return { fontSize: size, lines, truncated: false };
    }
  }

  ctx.font = buildFont(minSize);
  const all = wrapCanvasTextAll(ctx, clean, maxWidth);
  if (all.length <= maxLines) {
    return { fontSize: minSize, lines: all, truncated: false };
  }
  const clipped = all.slice(0, maxLines);
  let last = clipped[clipped.length - 1] ?? "";
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
    const spaceIdx = last.lastIndexOf(" ");
    last = spaceIdx > 0 ? last.slice(0, spaceIdx) : last.slice(0, -1);
  }
  clipped[clipped.length - 1] = `${last.replace(/[.,;:!?—-]+$/, "").trim()}…`;
  return { fontSize: minSize, lines: clipped, truncated: true };
}

/**
 * Dynamically budgets remaining vertical room between headerBottomY and footerTopY
 * so cover photo, message text, and optional gallery strip NEVER collide with the QR footer.
 */
export function allocateMiddleExportSpace(options: {
  headerBottomY: number;
  footerTopY: number;
  hasCover: boolean;
  effectiveFrame: Exclude<AnnouncementPhotoFrame, "default">;
  preferredCoverHeight: number;
  hasGallery: boolean;
  preferredGalleryHeight: number;
  isStory: boolean;
}) {
  const available = Math.max(120, options.footerTopY - options.headerBottomY);
  const polaroidExtra =
    options.hasCover && options.effectiveFrame === "polaroid"
      ? (options.isStory ? 60 : 44) + 18
      : 0;
  const coverGap = options.hasCover ? (options.isStory ? 30 : 20) : 24;
  const galleryGap = options.hasGallery ? (options.isStory ? 22 : 16) : 0;

  // Always reserve room for a full readable message block first so default copy never cuts mid-sentence.
  const minMessageHeight = options.isStory ? 190 : 148;
  const maxMediaBudget = Math.max(0, available - minMessageHeight);

  let galleryHeight = 0;
  if (options.hasGallery) {
    const preferred = options.preferredGalleryHeight;
    if (options.hasCover) {
      const cap = Math.max(76, Math.floor(maxMediaBudget * 0.32));
      galleryHeight = Math.min(preferred, cap);
    } else {
      galleryHeight = Math.min(preferred, Math.max(88, maxMediaBudget - galleryGap));
    }
    if (galleryHeight + galleryGap > maxMediaBudget) {
      galleryHeight = Math.max(0, maxMediaBudget - galleryGap);
    }
  }

  let coverHeight = 0;
  if (options.hasCover) {
    const remainingForCover = maxMediaBudget - (galleryHeight > 0 ? galleryHeight + galleryGap : 0) - coverGap - polaroidExtra;
    if (remainingForCover >= 110) {
      coverHeight = Math.min(options.preferredCoverHeight, Math.floor(remainingForCover));
    } else {
      coverHeight = Math.max(0, Math.floor(remainingForCover));
    }
  }

  const usedMedia =
    (coverHeight > 0 ? coverHeight + polaroidExtra + coverGap : coverGap) +
    (galleryHeight > 0 ? galleryHeight + galleryGap : 0);
  const messageHeight = Math.max(72, available - usedMedia);

  return {
    coverHeight,
    galleryHeight,
    messageHeight,
    coverGap,
    galleryGap,
  };
}

/**
 * Appends a cache-separation query param for cross-origin media URLs so Canvas does not reuse
 * a browser-cached response loaded by a plain <img> tag without CORS headers.
 */
export function toCanvasCorsUrl(src: string, baseHref?: string): string {
  try {
    const base = baseHref ?? (typeof window !== "undefined" ? window.location.href : "http://localhost");
    const url = new URL(src, base);
    if (!url.protocol.startsWith("http")) return src;
    if (url.origin === new URL(base).origin) return src;
    url.searchParams.set("canvas", "1");
    return url.href;
  } catch {
    return src;
  }
}

export function computeCoverFrameBox(options: {
  imgWidth: number;
  imgHeight: number;
  maxWidth: number;
  maxHeight: number;
  effectiveFrame: Exclude<AnnouncementPhotoFrame, "default">;
}): { width: number; height: number } {
  const safeW = Math.max(1, options.imgWidth);
  const safeH = Math.max(1, options.imgHeight);
  const naturalRatio = safeW / safeH;

  const [minRatio, maxRatio] =
    options.effectiveFrame === "arch"
      ? [0.74, 1.08]
      : options.effectiveFrame === "cinematic"
        ? [1.15, 1.65]
        : [0.78, 1.55];

  const targetRatio = Math.min(maxRatio, Math.max(minRatio, naturalRatio));
  let width = Math.round(options.maxHeight * targetRatio);
  let height = options.maxHeight;
  if (width > options.maxWidth) {
    width = options.maxWidth;
    height = Math.round(width / targetRatio);
  }
  return { width: Math.max(160, width), height: Math.max(160, height) };
}

export function computeAnnouncementExportLayout(options: {
  format: AnnouncementExportFormat;
  includeQr: boolean;
  hasCover: boolean;
  galleryCount: number;
  effectiveFrame: Exclude<AnnouncementPhotoFrame, "default">;
}) {
  const isStory = options.format === "story-9-16";
  const clampedGallery = Math.min(3, Math.max(0, options.galleryCount));
  const showGalleryStrip = clampedGallery > 0;

  let coverHeight = 0;
  if (options.hasCover) {
    if (isStory) {
      coverHeight =
        options.effectiveFrame === "polaroid"
          ? 470
          : options.effectiveFrame === "arch"
            ? 510
            : 480;
    } else if (showGalleryStrip) {
      coverHeight =
        options.effectiveFrame === "polaroid"
          ? options.includeQr
            ? 270
            : 320
          : options.includeQr
            ? 295
            : 345;
    } else {
      coverHeight =
        options.effectiveFrame === "polaroid"
          ? options.includeQr
            ? 340
            : 400
          : options.includeQr
            ? 380
            : 440;
    }
  }

  let galleryTileHeight = 0;
  let galleryTileWidth = 0;
  if (showGalleryStrip) {
    if (isStory) {
      galleryTileHeight = options.hasCover ? 162 : 220;
      galleryTileWidth = clampedGallery === 1 ? 230 : clampedGallery === 2 ? 190 : 162;
    } else if (options.hasCover) {
      galleryTileHeight = options.includeQr ? 122 : 146;
      galleryTileWidth =
        clampedGallery === 1 ? 176 : clampedGallery === 2 ? 142 : 126;
    } else {
      galleryTileHeight = options.includeQr ? 210 : 250;
      galleryTileWidth = clampedGallery === 1 ? 260 : clampedGallery === 2 ? 210 : 182;
    }
  }

  const galleryReserve = showGalleryStrip ? galleryTileHeight + 34 : 0;
  const qrBoxSize = options.includeQr
    ? isStory
      ? 144
      : showGalleryStrip && options.hasCover
        ? 116
        : 132
    : 0;
  const footerReserve = (options.includeQr ? qrBoxSize + 84 : 88) + galleryReserve;

  return {
    coverHeight,
    showGalleryStrip,
    galleryTileWidth,
    galleryTileHeight,
    galleryReserve,
    qrBoxSize,
    footerReserve,
  };
}

export interface AnnouncementTypography {
  headlineStyle: { fontFamily: string };
  headlineItalic: boolean;
  coupleStyle: { fontFamily: string };
  bodyStyle: { fontFamily: string } | undefined;
  envelopeCoupleClass: string;
}

export function getAnnouncementTypography(
  effectiveFont: "classic" | "script" | "modern",
): AnnouncementTypography {
  if (effectiveFont === "script") {
    return {
      headlineStyle: { fontFamily: '"Noto Serif", Georgia, serif' },
      headlineItalic: true,
      coupleStyle: { fontFamily: '"Great Vibes", "Noto Serif", Georgia, serif' },
      bodyStyle: undefined,
      envelopeCoupleClass: "text-4xl font-normal",
    };
  }
  if (effectiveFont === "modern") {
    return {
      headlineStyle: { fontFamily: '"Be Vietnam Pro", system-ui, sans-serif' },
      headlineItalic: false,
      coupleStyle: { fontFamily: '"Be Vietnam Pro", system-ui, sans-serif' },
      bodyStyle: { fontFamily: '"Be Vietnam Pro", system-ui, sans-serif' },
      envelopeCoupleClass: "text-2xl font-semibold tracking-tight",
    };
  }
  return {
    headlineStyle: { fontFamily: '"Noto Serif", Georgia, serif' },
    headlineItalic: true,
    coupleStyle: { fontFamily: '"Noto Serif", Georgia, serif' },
    bodyStyle: undefined,
    envelopeCoupleClass: "text-2xl font-semibold",
  };
}

export interface AnnouncementHeaderStackMetrics {
  headlineLineH: number;
  headlineBottomY: number;
  coupleFirstBaselineY: number;
  coupleTopY: number;
  coupleLineH: number;
  coupleBottomY: number;
  dateBaselineY: number;
  afterCoupleNoDateY: number;
}

/**
 * Computes baseline and ink-box positions for the headline -> couple names -> ceremony date stack
 * on a 2D canvas with `textBaseline = "alphabetic"`. Explicitly accounts for tall script ascenders
 * (e.g. Great Vibes + Vietnamese diacritics) and descenders so couple names never collide with the
 * headline above or the ceremony date pill below.
 */
export function computeAnnouncementHeaderStack(options: {
  startY: number;
  headlineFontSize: number;
  headlineLines: number;
  coupleFontSize: number;
  coupleLines: number;
  effectiveFont: "classic" | "script" | "modern";
  compactPost: boolean;
  measuredHeadlineDescent?: number;
  measuredCoupleAscent?: number;
  measuredCoupleDescent?: number;
}): AnnouncementHeaderStackMetrics {
  const headlineLineH = Math.round(options.headlineFontSize * 1.28);
  const headlineLineCount = Math.max(1, options.headlineLines);
  const headlineDescent = Math.max(
    options.measuredHeadlineDescent ?? 0,
    Math.round(options.headlineFontSize * 0.28),
  );
  const lastHeadlineBaselineY = options.startY + (headlineLineCount - 1) * headlineLineH;
  const headlineBottomY = lastHeadlineBaselineY + headlineDescent;

  const coupleAscent = Math.max(
    options.measuredCoupleAscent ?? 0,
    Math.round(options.coupleFontSize * (options.effectiveFont === "script" ? 0.94 : 0.8)),
  );
  const coupleDescent = Math.max(
    options.measuredCoupleDescent ?? 0,
    Math.round(options.coupleFontSize * (options.effectiveFont === "script" ? 0.34 : 0.24)),
  );

  const gapHeadlineToCouple = options.compactPost ? 14 : 18;
  const coupleTopY = headlineBottomY + gapHeadlineToCouple;
  const coupleFirstBaselineY = coupleTopY + coupleAscent;

  const coupleLineH = Math.round(
    options.coupleFontSize * (options.effectiveFont === "script" ? 1.18 : 1.16),
  );
  const coupleLineCount = Math.max(1, options.coupleLines);
  const coupleLastBaselineY = coupleFirstBaselineY + (coupleLineCount - 1) * coupleLineH;
  const coupleBottomY = coupleLastBaselineY + coupleDescent;

  // Date pill top is drawn at `dateBaselineY - 22`; add explicit clearance below couple descenders.
  const dateBaselineY = coupleBottomY + 22 + (options.compactPost ? 10 : 14);
  const afterCoupleNoDateY = coupleBottomY + (options.compactPost ? 14 : 18);

  return {
    headlineLineH,
    headlineBottomY,
    coupleFirstBaselineY,
    coupleTopY,
    coupleLineH,
    coupleBottomY,
    dateBaselineY,
    afterCoupleNoDateY,
  };
}

function loadImageElement(src: string, crossOrigin: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  const corsUrl = toCanvasCorsUrl(src);
  const direct = await loadImageElement(corsUrl, true);
  if (direct) return direct;

  // Fallback: fetch with CORS & no-store into an object URL to bypass any non-CORS image cache entry.
  if (typeof fetch !== "function" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return null;
  }
  try {
    const response = await fetch(corsUrl, { mode: "cors", cache: "no-store" });
    if (!response.ok) return null;
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      return await loadImageElement(objectUrl, false);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number | [number, number, number, number],
  focusY = 0.18,
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();

  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let drawW = w;
  let drawH = h;
  let offsetX = x;
  let offsetY = y;
  if (imgRatio > boxRatio) {
    drawW = h * imgRatio;
    offsetX = x - (drawW - w) / 2;
  } else {
    drawH = w / imgRatio;
    // Upper portrait bias (default 0.18) preserves couple faces/heads instead of slicing them at 50%.
    offsetY = y - (drawH - h) * focusY;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

function drawPaperTexture(ctx: CanvasRenderingContext2D, width: number, height: number, dark: boolean) {
  ctx.save();
  ctx.fillStyle = dark ? "rgba(255,255,255,0.03)" : "rgba(60,40,35,0.025)";
  let seed = 42;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 900; i++) {
    const px = nextRand() * width;
    const py = nextRand() * height;
    const size = 1 + nextRand() * 1.6;
    ctx.fillRect(px, py, size, size);
  }
  ctx.restore();
}

function drawCornerOrnaments(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  const len = 42;
  const inset = 34;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.globalAlpha = 0.85;
  const corners: Array<[number, number, number, number]> = [
    [x + inset, y + inset, 1, 1],
    [x + w - inset, y + inset, -1, 1],
    [x + inset, y + h - inset, 1, -1],
    [x + w - inset, y + h - inset, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * len);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * len, cy);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + dx * 10, cy + dy * 10, 3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

export interface AnnouncementPngLabels {
  banner?: string;
  groomFamily?: string;
  brideFamily?: string;
  qrCaption?: string;
  footerCaption?: string;
}

export async function renderAnnouncementCardPng(options: {
  templateKey: string;
  templateStyle?: AnnouncementTemplateStyle;
  content: AnnouncementContent;
  coverSrc: string | null;
  gallerySrcs?: string[];
  qrSvg: string;
  includeQr: boolean;
  format: AnnouncementExportFormat;
  labels?: AnnouncementPngLabels;
}): Promise<Blob> {
  const style = options.templateStyle ?? resolveAnnouncementTemplate(options.templateKey);
  const effectiveFont = resolveEffectiveFontPreset(style.key, options.content.fontPreset, style);
  const effectiveFrame = resolveEffectivePhotoFrame(style.key, options.content.photoFrame, style);
  const width = 1080;
  const height = options.format === "story-9-16" ? 1920 : 1350;

  if (typeof document !== "undefined" && "fonts" in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  // Pre-load cover & up to 3 gallery photos concurrently so vertical spacing adapts accurately.
  const miniSources = (options.gallerySrcs ?? []).slice(0, 3);
  const [coverImg, rawGallery] = await Promise.all([
    options.coverSrc ? loadImage(options.coverSrc) : Promise.resolve(null),
    miniSources.length > 0
      ? Promise.all(miniSources.map((src) => loadImage(src)))
      : Promise.resolve([] as Array<HTMLImageElement | null>),
  ]);
  const loadedGallery = rawGallery.filter((img): img is HTMLImageElement => Boolean(img));
  const layout = computeAnnouncementExportLayout({
    format: options.format,
    includeQr: options.includeQr,
    hasCover: Boolean(coverImg),
    galleryCount: loadedGallery.length,
    effectiveFrame,
  });

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context is unavailable.");

  // Background gradient
  const bgGradient = ctx.createLinearGradient(0, 0, 0, height);
  bgGradient.addColorStop(0, style.bgCanvas);
  bgGradient.addColorStop(1, style.bgCanvasEnd);
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient glow
  const glow = ctx.createRadialGradient(width / 2, height * 0.14, 40, width / 2, height * 0.2, 680);
  glow.addColorStop(0, `${style.borderCanvas}2D`);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const pad = 54;
  const cardX = pad;
  const cardY = pad;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;

  // Inner card surface
  ctx.save();
  ctx.fillStyle = style.surfaceCanvas;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 36);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = style.borderCanvas;
  ctx.stroke();
  ctx.restore();

  // Paper texture grain inside card
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 36);
  ctx.clip();
  drawPaperTexture(ctx, width, height, style.isDark);
  ctx.restore();

  // Inner hairline frame & corner ornaments
  ctx.save();
  ctx.strokeStyle = style.borderCanvas;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cardX + 18, cardY + 18, cardW - 36, cardH - 36, 26);
  ctx.stroke();
  ctx.restore();

  if (style.ornamentStyle !== "editorial" && style.ornamentStyle !== "cinematic") {
    drawCornerOrnaments(ctx, cardX, cardY, cardW, cardH, style.borderCanvas);
  }

  const centerX = width / 2;
  const compactPost =
    options.format !== "story-9-16" && layout.showGalleryStrip && Boolean(coverImg);
  let cursorY = cardY + (options.format === "story-9-16" ? 92 : compactPost ? 56 : 70);

  // Emblem seal with subtle metallic gradient
  const sealR = compactPost ? 26 : 34;
  const emblem =
    style.key === "classic-red" ? "囍" : extractCoupleMonogram(options.content.coupleNames);
  ctx.save();
  const sealGrad = ctx.createLinearGradient(
    centerX - sealR,
    cursorY - sealR,
    centerX + sealR,
    cursorY + sealR,
  );
  if (style.key === "classic-red" || style.key === "midnight-gold") {
    sealGrad.addColorStop(0, "#F3D99B");
    sealGrad.addColorStop(0.5, "#D2A354");
    sealGrad.addColorStop(1, "#9D7129");
  } else {
    sealGrad.addColorStop(0, style.accentCanvas);
    sealGrad.addColorStop(1, style.accentCanvas);
  }
  ctx.beginPath();
  ctx.arc(centerX, cursorY, sealR, 0, Math.PI * 2);
  ctx.fillStyle = sealGrad;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = style.borderCanvas;
  ctx.stroke();
  ctx.fillStyle =
    style.key === "classic-red"
      ? "#4A0B14"
      : style.key === "midnight-gold" || style.key === "photo-story"
        ? "#18151B"
        : "#FFF9F2";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font =
    style.key === "classic-red"
      ? `700 ${compactPost ? 26 : 32}px "Noto Serif", Georgia, serif`
      : `600 ${compactPost ? 17 : 21}px "Noto Serif", Georgia, serif`;
  ctx.fillText(emblem, centerX, cursorY + 1);
  ctx.restore();
  cursorY += compactPost ? 48 : 60;

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = style.mutedInkCanvas;
  ctx.font = `600 ${compactPost ? 16 : 19}px "Be Vietnam Pro", system-ui, sans-serif`;
  ctx.fillText(options.labels?.banner ?? "T H Ô N G   B Á O   H Ỷ", centerX, cursorY);
  cursorY += compactPost ? 32 : 40;

  // Optional Family Info (Nhà trai / Nhà gái)
  const hasFamily =
    options.content.showFamilyInfo &&
    (options.content.groomFamilyLabel?.trim() || options.content.brideFamilyLabel?.trim());
  if (hasFamily) {
    const colW = (cardW - 160) / 2;
    const leftX = centerX - colW / 2 - 12;
    const rightX = centerX + colW / 2 + 12;
    ctx.font = '600 15px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillStyle = style.mutedInkCanvas;
    if (options.content.groomFamilyLabel?.trim()) {
      ctx.fillText(options.labels?.groomFamily ?? "NHÀ TRAI", leftX, cursorY);
      ctx.font = '500 19px "Noto Serif", Georgia, serif';
      ctx.fillStyle = style.inkCanvas;
      const gLines = wrapCanvasText(ctx, options.content.groomFamilyLabel.trim(), colW, 2);
      gLines.forEach((line, idx) => ctx.fillText(line, leftX, cursorY + 24 + idx * 22));
    }
    if (options.content.brideFamilyLabel?.trim()) {
      ctx.font = '600 15px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillStyle = style.mutedInkCanvas;
      ctx.fillText(options.labels?.brideFamily ?? "NHÀ GÁI", rightX, cursorY);
      ctx.font = '500 19px "Noto Serif", Georgia, serif';
      ctx.fillStyle = style.inkCanvas;
      const bLines = wrapCanvasText(ctx, options.content.brideFamilyLabel.trim(), colW, 2);
      bLines.forEach((line, idx) => ctx.fillText(line, rightX, cursorY + 24 + idx * 22));
    }
    cursorY += compactPost ? 60 : 70;
  }

  // Headline & Couple names (ink-box aware stack so tall Great Vibes ascenders never overlap headline)
  const headlineFont = (size: number) =>
    effectiveFont === "modern"
      ? `500 ${size}px "Be Vietnam Pro", system-ui, sans-serif`
      : `italic 400 ${size}px "Noto Serif", Georgia, serif`;
  const fittedHeadline = fitCanvasText(
    ctx,
    options.content.headline.trim(),
    cardW - 140,
    2,
    headlineFont,
    compactPost ? 26 : 32,
    18,
  );
  ctx.font = headlineFont(fittedHeadline.fontSize);
  const lastHeadlineLine = fittedHeadline.lines[fittedHeadline.lines.length - 1] ?? "";
  const headlineMetrics = ctx.measureText(lastHeadlineLine);

  const coupleFont = (size: number) =>
    effectiveFont === "script"
      ? `400 ${size}px "Great Vibes", "Noto Serif", Georgia, serif`
      : effectiveFont === "modern"
        ? `600 ${size}px "Be Vietnam Pro", system-ui, sans-serif`
        : `700 ${size}px "Noto Serif", Georgia, serif`;
  const fittedCouple = fitCanvasText(
    ctx,
    options.content.coupleNames.trim(),
    cardW - 110,
    2,
    coupleFont,
    effectiveFont === "script" ? (compactPost ? 64 : 74) : compactPost ? 44 : 52,
    effectiveFont === "script" ? 32 : 24,
  );
  ctx.font = coupleFont(fittedCouple.fontSize);
  const firstCoupleLine = fittedCouple.lines[0] ?? "";
  const lastCoupleLine = fittedCouple.lines[fittedCouple.lines.length - 1] ?? "";
  const firstCoupleMetrics = ctx.measureText(firstCoupleLine);
  const lastCoupleMetrics = ctx.measureText(lastCoupleLine);

  const headerStack = computeAnnouncementHeaderStack({
    startY: cursorY,
    headlineFontSize: fittedHeadline.fontSize,
    headlineLines: fittedHeadline.lines.length,
    coupleFontSize: fittedCouple.fontSize,
    coupleLines: fittedCouple.lines.length,
    effectiveFont,
    compactPost,
    measuredHeadlineDescent: headlineMetrics.actualBoundingBoxDescent,
    measuredCoupleAscent: firstCoupleMetrics.actualBoundingBoxAscent,
    measuredCoupleDescent: lastCoupleMetrics.actualBoundingBoxDescent,
  });

  ctx.fillStyle = style.inkCanvas;
  ctx.font = headlineFont(fittedHeadline.fontSize);
  fittedHeadline.lines.forEach((line, idx) => {
    ctx.fillText(line, centerX, cursorY + idx * headerStack.headlineLineH);
  });

  ctx.fillStyle = style.accentCanvas;
  ctx.font = coupleFont(fittedCouple.fontSize);
  fittedCouple.lines.forEach((line, idx) => {
    ctx.fillText(line, centerX, headerStack.coupleFirstBaselineY + idx * headerStack.coupleLineH);
  });

  // Optional ceremony date pill
  if (options.content.showCeremonyDate && options.content.ceremonyDateText?.trim()) {
    cursorY = headerStack.dateBaselineY;
    const dateLabel = options.content.ceremonyDateText.trim();
    const dateFont = (size: number) => `500 ${size}px "Be Vietnam Pro", system-ui, sans-serif`;
    const fittedDate = fitCanvasText(ctx, dateLabel, cardW - 200, 1, dateFont, compactPost ? 19 : 22, 14);
    ctx.font = dateFont(fittedDate.fontSize);
    const renderedDate = fittedDate.lines[0] ?? dateLabel;
    const textW = Math.min(cardW - 140, ctx.measureText(renderedDate).width + 44);
    ctx.save();
    ctx.strokeStyle = style.borderCanvas;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(centerX - textW / 2, cursorY - 22, textW, 34, 17);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = style.mutedInkCanvas;
    ctx.fillText(renderedDate, centerX, cursorY);
    cursorY += compactPost ? 24 : 32;
  } else {
    cursorY = headerStack.afterCoupleNoDateY;
  }

  // Hard footer ceiling: nothing drawn above may ever cross into QR / footer
  const isStory = options.format === "story-9-16";
  const qrBoxSize = layout.qrBoxSize;
  const qrY = cardY + cardH - qrBoxSize - 70;
  const footerTopY = options.includeQr && options.qrSvg ? qrY - 26 : cardY + cardH - 82;

  const middleBudget = allocateMiddleExportSpace({
    headerBottomY: cursorY,
    footerTopY,
    hasCover: Boolean(coverImg),
    effectiveFrame,
    preferredCoverHeight: layout.coverHeight,
    hasGallery: layout.showGalleryStrip && loadedGallery.length > 0,
    preferredGalleryHeight: layout.galleryTileHeight,
    isStory,
  });

  // Optional cover photo according to chosen PhotoFrame, adapting box ratio to the photo's natural aspect
  if (coverImg && middleBudget.coverHeight > 0) {
    if (effectiveFrame === "polaroid") {
      const polaroidPad = 16;
      const bottomStrip = isStory ? 56 : 42;
      const maxImgW = cardW - 220 - polaroidPad * 2;
      const box = computeCoverFrameBox({
        imgWidth: coverImg.naturalWidth || coverImg.width,
        imgHeight: coverImg.naturalHeight || coverImg.height,
        maxWidth: maxImgW,
        maxHeight: middleBudget.coverHeight,
        effectiveFrame,
      });
      const outerW = box.width + polaroidPad * 2;
      const outerH = box.height + polaroidPad + bottomStrip;
      const px = centerX - outerW / 2;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.16)";
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.roundRect(px, cursorY, outerW, outerH, 10);
      ctx.fill();
      ctx.restore();

      drawCoverImage(
        ctx,
        coverImg,
        px + polaroidPad,
        cursorY + polaroidPad,
        box.width,
        box.height,
        4,
        0.18,
      );
      ctx.fillStyle = "#5A464B";
      ctx.font = 'italic 400 20px "Noto Serif", Georgia, serif';
      const caption =
        options.content.photoCaption?.trim() || options.content.coupleNames.trim();
      const fittedCaption = fitCanvasText(
        ctx,
        caption,
        Math.max(120, outerW - 32),
        1,
        (s) => `italic 400 ${s}px "Noto Serif", Georgia, serif`,
        20,
        14,
      );
      ctx.font = `italic 400 ${fittedCaption.fontSize}px "Noto Serif", Georgia, serif`;
      ctx.fillText(fittedCaption.lines[0] ?? "", centerX, cursorY + outerH - 14);
      cursorY += outerH + middleBudget.coverGap;
    } else {
      const maxPhotoW =
        effectiveFrame === "arch"
          ? cardW - 240
          : effectiveFrame === "cinematic"
            ? cardW - 96
            : cardW - 140;
      const box = computeCoverFrameBox({
        imgWidth: coverImg.naturalWidth || coverImg.width,
        imgHeight: coverImg.naturalHeight || coverImg.height,
        maxWidth: maxPhotoW,
        maxHeight: middleBudget.coverHeight,
        effectiveFrame,
      });
      const photoRadius: number | [number, number, number, number] =
        effectiveFrame === "arch"
          ? [box.width / 2, box.width / 2, 22, 22]
          : effectiveFrame === "cinematic"
            ? 28
            : 20;

      drawCoverImage(
        ctx,
        coverImg,
        centerX - box.width / 2,
        cursorY,
        box.width,
        box.height,
        photoRadius,
        0.18,
      );
      ctx.save();
      ctx.strokeStyle = style.borderCanvas;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(centerX - box.width / 2, cursorY, box.width, box.height, photoRadius);
      ctx.stroke();
      ctx.restore();
      cursorY += box.height + middleBudget.coverGap;
    }
  } else {
    ctx.save();
    ctx.strokeStyle = style.borderCanvas;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(centerX - 110, cursorY);
    ctx.lineTo(centerX + 110, cursorY);
    ctx.stroke();
    ctx.restore();
    cursorY += 24;
  }

  // Reserve exact vertical band for gallery strip right above footerTopY
  const galleryStripH =
    layout.showGalleryStrip && loadedGallery.length > 0 ? middleBudget.galleryHeight : 0;
  const messageCeilingY =
    galleryStripH > 0 ? footerTopY - galleryStripH - middleBudget.galleryGap : footerTopY;
  const availableMsgHeight = Math.max(40, messageCeilingY - cursorY);

  // Announcement message: smoothly auto-fit font size so default messages show completely without cutting mid-sentence
  ctx.fillStyle = style.inkCanvas;
  const messageFont = (size: number) =>
    effectiveFont === "modern"
      ? `400 ${size}px "Be Vietnam Pro", system-ui, sans-serif`
      : `400 ${size}px "Noto Serif", Georgia, serif`;
  const msgMaxWidth = cardW - 144;
  const maxMsgSize = isStory ? 27 : 24;
  const minMsgSize = isStory ? 18 : 15;
  let chosenMsgSize = minMsgSize;
  let chosenMsgLines: string[] = [];
  let msgFitted = false;
  for (let size = maxMsgSize; size >= minMsgSize; size -= 1) {
    ctx.font = messageFont(size);
    const lineH = Math.round(size * 1.4);
    const maxLinesAtSize = Math.max(1, Math.floor(availableMsgHeight / lineH));
    const wrapped = wrapCanvasTextAll(ctx, options.content.message.trim(), msgMaxWidth);
    if (wrapped.length <= maxLinesAtSize) {
      chosenMsgSize = size;
      chosenMsgLines = wrapped;
      msgFitted = true;
      break;
    }
  }
  if (!msgFitted) {
    const lineH = Math.round(minMsgSize * 1.4);
    const maxLinesAtMin = Math.max(1, Math.floor(availableMsgHeight / lineH));
    const fallbackFit = fitCanvasText(
      ctx,
      options.content.message.trim(),
      msgMaxWidth,
      maxLinesAtMin,
      messageFont,
      minMsgSize,
      minMsgSize,
    );
    chosenMsgSize = fallbackFit.fontSize;
    chosenMsgLines = fallbackFit.lines;
  }

  const msgLineHeight = Math.round(chosenMsgSize * 1.4);
  ctx.font = messageFont(chosenMsgSize);
  // Vertically baseline-align message comfortably inside its band
  let msgY = cursorY + Math.round(chosenMsgSize * 0.9);
  for (const line of chosenMsgLines) {
    if (msgY > messageCeilingY) break;
    ctx.fillText(line, centerX, msgY);
    msgY += msgLineHeight;
  }
  cursorY = Math.min(msgY, messageCeilingY);

  // Render mini memory strip for BOTH post-4-5 and story-9-16 strictly above footerTopY
  if (galleryStripH > 0 && loadedGallery.length > 0) {
    const gap = 16;
    const scaleRatio =
      layout.galleryTileHeight > 0 ? galleryStripH / layout.galleryTileHeight : 1;
    const tileH = galleryStripH;
    const tileW = Math.max(88, Math.round(layout.galleryTileWidth * Math.min(1, scaleRatio)));
    const totalW = loadedGallery.length * tileW + (loadedGallery.length - 1) * gap;
    const startX = centerX - totalW / 2;
    const stripY = Math.max(
      cursorY + 10,
      Math.min(footerTopY - tileH, cursorY + Math.round((footerTopY - cursorY - tileH) / 2)),
    );
    if (stripY + tileH <= footerTopY + 2) {
      loadedGallery.forEach((img, idx) => {
        const tx = startX + idx * (tileW + gap);
        drawCoverImage(ctx, img, tx, stripY, tileW, tileH, 14, 0.14);
        ctx.save();
        ctx.strokeStyle = style.borderCanvas;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(tx, stripY, tileW, tileH, 14);
        ctx.stroke();
        ctx.restore();
      });
    }
  }

  // Optional QR footer
  if (options.includeQr && options.qrSvg) {
    try {
      const runs = parseQrSvg(options.qrSvg);
      const qrPad = 12;
      const qrX = centerX - qrBoxSize / 2;

      ctx.save();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.roundRect(qrX - qrPad, qrY - qrPad, qrBoxSize + qrPad * 2, qrBoxSize + qrPad * 2, 16);
      ctx.fill();
      ctx.strokeStyle = style.borderCanvas;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const scale = qrBoxSize / runs.size;
      ctx.fillStyle = "#18181B";
      for (const run of runs.runs) {
        ctx.fillRect(
          qrX + run.x * scale,
          qrY + run.y * scale,
          run.width * scale + 0.35,
          scale + 0.35,
        );
      }
      ctx.restore();

      ctx.fillStyle = style.mutedInkCanvas;
      ctx.font = '500 20px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(
        options.labels?.qrCaption ?? "Quét mã để mở thiệp báo hỷ & gửi lời chúc",
        centerX,
        cardY + cardH - 34,
      );
    } catch {
      // Ignore QR error
    }
  } else {
    ctx.fillStyle = style.mutedInkCanvas;
    ctx.font = 'italic 400 22px "Noto Serif", Georgia, serif';
    ctx.fillText(
      options.labels?.footerCaption ?? "Trân trọng chia sẻ niềm vui cùng gia đình & bạn bè",
      centerX,
      cardY + cardH - 42,
    );
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not export PNG."))),
      "image/png",
      1,
    );
  });
}
