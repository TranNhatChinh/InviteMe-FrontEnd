"use client";

import Link from "next/link";
import { CalendarHeart, ExternalLink, Heart } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/shared/lib/utils";
import { mediaUrl } from "../api/website.api";
import type { AnnouncementContent } from "../api/announcement.api";
import {
  extractCoupleMonogram,
  getAnnouncementTypography,
  resolveAnnouncementTemplate,
  resolveEffectiveFontPreset,
  resolveEffectivePhotoFrame,
  type AnnouncementTemplateStyle,
} from "../lib/announcement-templates";

export interface AnnouncementCardPreviewProps {
  templateKey: string;
  templateStyle?: AnnouncementTemplateStyle;
  content: AnnouncementContent;
  slug?: string;
  websitePublished?: boolean;
  brandingBadge?: boolean;
  compact?: boolean;
  onSelectPhoto?: (index: number) => void;
}

const PAPER_GRAIN_SVG =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.06'/%3E%3C/svg%3E\")";

function CornerFiligree({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      fill="none"
      className={cn("pointer-events-none size-8 sm:size-11 opacity-75", className)}
    >
      <path d="M2 38V6C2 3.8 3.8 2 6 2H38" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 28V11C9 9.9 9.9 9 11 9H28" stroke="currentColor" strokeWidth="1" opacity="0.6" />
      <circle cx="9" cy="9" r="2.2" fill="currentColor" />
      <path d="M16 2C16 6 12 10 8 10" stroke="currentColor" strokeWidth="0.9" opacity="0.55" />
    </svg>
  );
}

function BotanicalSprig({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 28"
      fill="none"
      className={cn("mx-auto h-6 w-44 opacity-80", className)}
    >
      <path d="M10 14H82" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.65" />
      <path d="M138 14H210" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.65" />
      <path
        d="M84 14C92 6 102 6 110 14C118 6 128 6 136 14C128 22 118 22 110 14C102 22 92 22 84 14Z"
        stroke="currentColor"
        strokeWidth="1.15"
      />
      <path d="M58 14C62 8 69 7 74 11" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      <path d="M162 14C158 8 151 7 146 11" stroke="currentColor" strokeWidth="1" opacity="0.7" />
      <circle cx="110" cy="14" r="2.5" fill="currentColor" />
    </svg>
  );
}

function StarlightDivider({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 200 24"
      fill="none"
      className={cn("mx-auto h-5 w-40 opacity-85", className)}
    >
      <path d="M8 12H78" stroke="currentColor" strokeWidth="0.9" opacity="0.6" />
      <path d="M122 12H192" stroke="currentColor" strokeWidth="0.9" opacity="0.6" />
      <path
        d="M100 2L102.5 9.5L110 12L102.5 14.5L100 22L97.5 14.5L90 12L97.5 9.5L100 2Z"
        fill="currentColor"
      />
      <circle cx="84" cy="12" r="1.5" fill="currentColor" opacity="0.7" />
      <circle cx="116" cy="12" r="1.5" fill="currentColor" opacity="0.7" />
    </svg>
  );
}

export function AnnouncementCardPreview({
  templateKey,
  templateStyle,
  content,
  slug,
  websitePublished = false,
  brandingBadge = false,
  compact = false,
  onSelectPhoto,
}: AnnouncementCardPreviewProps) {
  const { t } = useTranslation("weddings");
  const theme = templateStyle ?? resolveAnnouncementTemplate(templateKey);
  const effectiveFont = resolveEffectiveFontPreset(theme.key, content.fontPreset, theme);
  const effectiveFrame = resolveEffectivePhotoFrame(theme.key, content.photoFrame, theme);
  const dynamicBg = `radial-gradient(circle at top, ${theme.bgCanvas} 0%, ${theme.bgCanvasEnd} 100%)`;

  const coverSrc = content.coverImageUrl ? mediaUrl(content.coverImageUrl) : null;
  const gallery = (content.galleryImageUrls ?? [])
    .map((url) => ({ raw: url, src: mediaUrl(url) }))
    .filter((item): item is { raw: string; src: string } => Boolean(item.src));

  const paragraphs = content.message
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const coupleDisplay = content.coupleNames.trim() || t("announcement.preview.coupleFallback");
  const headlineDisplay = content.headline.trim() || t("announcement.preview.headlineFallback");
  const monogram = theme.key === "classic-red" ? "囍" : extractCoupleMonogram(coupleDisplay);
  const isEditorial = theme.key === "minimal-editorial";
  const isCinematicHero = Boolean(coverSrc && effectiveFrame === "cinematic");
  const usePolaroidGallery = theme.key === "elegant-ivory" || theme.key === "botanical-sage";
  const hasFamilyInfo =
    Boolean(content.showFamilyInfo) &&
    Boolean(content.groomFamilyLabel?.trim() || content.brideFamilyLabel?.trim());

  const typography = getAnnouncementTypography(effectiveFont);
  const coupleFontStyle = typography.coupleStyle;
  const bodyFontStyle = typography.bodyStyle;

  const coupleSizeClass =
    effectiveFont === "script"
      ? compact
        ? "text-4xl font-normal"
        : "text-5xl sm:text-6xl font-normal"
      : effectiveFont === "modern"
        ? compact
          ? "text-2xl font-semibold tracking-tight"
          : "text-3xl sm:text-4xl font-semibold tracking-tight"
        : compact
          ? "text-2xl sm:text-3xl font-semibold"
          : "text-3xl sm:text-5xl font-semibold";

  return (
    <div
      style={{ background: dynamicBg, borderColor: theme.borderCanvas }}
      className={cn(
        "relative overflow-hidden rounded-[28px] border shadow-xl transition-all duration-300",
        theme.pageBgClass,
        theme.borderClass,
        compact ? "p-3.5 sm:p-4" : "p-4 sm:p-10",
      )}
    >
      {/* Ambient soft top glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 left-1/2 h-56 w-80 -translate-x-1/2 rounded-full bg-white/10 blur-3xl"
      />

      <div
        style={{
          backgroundColor: theme.surfaceCanvas,
          color: theme.inkCanvas,
          borderColor: theme.borderCanvas,
        }}
        className={cn(
          "relative mx-auto overflow-hidden rounded-[24px] border shadow-md",
          theme.cardBgClass,
          theme.borderClass,
          compact ? "max-w-md" : "max-w-2xl",
          isCinematicHero ? "p-0" : compact ? "p-5 sm:p-6" : "p-7 sm:p-12",
        )}
      >
        {/* Fine Cotton / Silk Paper Texture Overlay */}
        <div
          aria-hidden="true"
          style={{ backgroundImage: PAPER_GRAIN_SVG }}
          className="pointer-events-none absolute inset-0 opacity-75 mix-blend-multiply"
        />

        {/* Corner Filigree for Palace, Botanical, Sage & Starlight themes */}
        {!isCinematicHero &&
          (theme.ornamentStyle === "palace" ||
            theme.ornamentStyle === "botanical" ||
            theme.ornamentStyle === "sage" ||
            theme.ornamentStyle === "starlight") && (
            <>
              <CornerFiligree className={cn("absolute left-3 top-3", theme.accentTextClass)} />
              <CornerFiligree
                className={cn("absolute right-3 top-3 rotate-90", theme.accentTextClass)}
              />
              <CornerFiligree
                className={cn("absolute bottom-3 left-3 -rotate-90", theme.accentTextClass)}
              />
              <CornerFiligree
                className={cn("absolute bottom-3 right-3 rotate-180", theme.accentTextClass)}
              />
            </>
          )}

        {/* Inner double hairline frame */}
        {!isCinematicHero && (
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-2.5 rounded-[18px] border opacity-40",
              theme.borderClass,
            )}
          />
        )}

        {/* CINEMATIC FULL-BLEED HERO LAYOUT */}
        {isCinematicHero && coverSrc ? (
          <div className="relative">
            <div className={cn("relative w-full overflow-hidden", compact ? "h-80" : "h-[460px]")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={coverSrc}
                alt={coupleDisplay}
                className="h-full w-full object-cover object-[50%_20%]"
              />
              <div
                className={cn(
                  "absolute inset-0 bg-gradient-to-t to-black/20",
                  theme.isDark
                    ? "from-[#16151C] via-[#16151C]/45"
                    : "from-[#2D1D22] via-[#2D1D22]/40",
                )}
              />

              <div className="absolute inset-x-0 top-5 flex justify-center">
                <span className="rounded-full border border-white/25 bg-black/30 px-4 py-1 text-[10px] font-semibold uppercase tracking-[0.28em] text-[#FCE6D8] backdrop-blur-md">
                  {t("announcement.title")}
                </span>
              </div>

              <div className="absolute inset-x-0 bottom-0 space-y-2 px-6 pb-6 text-center text-[#FFF8F5]">
                {hasFamilyInfo && (
                  <FamilyHeader
                    groom={content.groomFamilyLabel}
                    bride={content.brideFamilyLabel}
                    lightOnDark
                  />
                )}
                <p
                  style={typography.headlineStyle}
                  className={cn(
                    "text-xs sm:text-sm tracking-wide text-[#F6E1D5]/90",
                    typography.headlineItalic && "italic",
                  )}
                >
                  {headlineDisplay}
                </p>
                <h1
                  style={coupleFontStyle}
                  className={cn("leading-tight text-[#FFF8F5] drop-shadow-sm", coupleSizeClass)}
                >
                  {coupleDisplay}
                </h1>
                {content.showCeremonyDate && content.ceremonyDateText?.trim() && (
                  <div className="pt-1">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/12 px-3.5 py-1 text-xs font-medium text-[#FCE5D9] backdrop-blur-md">
                      <CalendarHeart className="size-3.5" />
                      {content.ceremonyDateText.trim()}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className={cn("relative space-y-5 text-center", compact ? "p-5" : "p-7 sm:p-10")}>
              <div
                className={cn(
                  "rounded-2xl border p-5 sm:p-6 backdrop-blur-md",
                  theme.isDark ? "border-white/15 bg-white/[0.04]" : theme.borderClass,
                )}
              >
                {theme.ornamentStyle === "starlight" ? (
                  <StarlightDivider className={cn("mb-4", theme.accentTextClass)} />
                ) : (
                  <BotanicalSprig className={cn("mb-4", theme.accentTextClass)} />
                )}
                <div
                  style={bodyFontStyle}
                  className={cn(
                    "mx-auto max-w-xl space-y-3 leading-relaxed",
                    compact ? "text-sm" : "text-sm sm:text-base",
                    theme.bodyTextClass,
                  )}
                >
                  {paragraphs.length > 0 ? (
                    paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)
                  ) : (
                    <p className="opacity-65">{t("announcement.preview.messagePlaceholder")}</p>
                  )}
                </div>
              </div>

              {gallery.length > 0 && (
                <GalleryGrid
                  gallery={gallery}
                  borderClass={theme.borderClass}
                  polaroidStyle={false}
                  onSelectPhoto={onSelectPhoto}
                />
              )}

              <CardFooter
                coupleDisplay={coupleDisplay}
                showWebsiteLink={content.showWebsiteLink}
                websitePublished={websitePublished}
                slug={slug}
                pillClass={theme.pillClass}
                brandingBadge={brandingBadge}
              />
            </div>
          </div>
        ) : (
          /* LUXURY STATIONERY & EDITORIAL LAYOUTS */
          <div className="relative space-y-5 text-center">
            {isEditorial ? (
              <div className="flex items-center justify-between border-b border-stone-200 pb-3 text-[10px] font-semibold uppercase tracking-[0.26em] text-stone-500">
                <span>{t("announcement.preview.editorialLeft")}</span>
                <span>{t("announcement.preview.editorialRight")}</span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2.5">
                <div
                  className={cn(
                    "flex size-13 items-center justify-center rounded-full border-2 shadow-md ring-4 ring-current/5",
                    theme.sealBgClass,
                    theme.sealTextClass,
                  )}
                >
                  <span
                    className={cn(
                      "leading-none",
                      theme.key === "classic-red"
                        ? "text-2xl font-bold"
                        : "text-xs font-semibold tracking-wider",
                    )}
                  >
                    {monogram}
                  </span>
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-[0.34em] opacity-65">
                  {t("announcement.title")}
                </span>
              </div>
            )}

            {/* Optional Two-Families Block (Nhà trai / Nhà gái) */}
            {hasFamilyInfo && (
              <FamilyHeader
                groom={content.groomFamilyLabel}
                bride={content.brideFamilyLabel}
                accentClass={theme.accentTextClass}
                borderClass={theme.borderClass}
              />
            )}

            {/* Headline & Couple Names */}
            <div className="space-y-2">
              <p
                style={bodyFontStyle}
                className={cn(
                  effectiveFont === "modern" ? "uppercase tracking-[0.18em] text-xs font-medium" : "italic tracking-wide",
                  effectiveFont !== "modern" && (compact ? "text-sm sm:text-base" : "text-base sm:text-lg"),
                  theme.headingTextClass,
                )}
              >
                {headlineDisplay}
              </p>
              <h1
                style={{ ...coupleFontStyle, color: theme.accentCanvas }}
                className={cn("leading-tight", coupleSizeClass, theme.accentTextClass)}
              >
                {coupleDisplay}
              </h1>
            </div>

            {/* Optional Ceremony Date */}
            {content.showCeremonyDate && content.ceremonyDateText?.trim() && (
              <div className="flex items-center justify-center">
                <div
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs sm:text-sm font-medium",
                    theme.pillClass,
                  )}
                >
                  <CalendarHeart className="size-3.5 shrink-0" />
                  <span>{content.ceremonyDateText.trim()}</span>
                </div>
              </div>
            )}

            {/* Cover Image styled by PhotoFrame */}
            {coverSrc && (
              <div className="pt-1">
                {effectiveFrame === "polaroid" ? (
                  <figure className="mx-auto max-w-[300px] -rotate-1 rounded-md border border-stone-200 bg-white p-3 pb-5 shadow-lg transition-transform duration-300 hover:rotate-0">
                    <div className="aspect-[4/4] overflow-hidden rounded-[3px] bg-stone-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={coverSrc}
                        alt={coupleDisplay}
                        className="h-full w-full object-cover object-[50%_20%]"
                      />
                    </div>
                    <figcaption
                      style={{ fontFamily: '"Great Vibes", "Noto Serif", Georgia, serif' }}
                      className="pt-3 text-center text-2xl text-[#5D4449]"
                    >
                      {content.photoCaption?.trim() || coupleDisplay}
                    </figcaption>
                  </figure>
                ) : (
                  <div
                    className={cn(
                      "mx-auto overflow-hidden border shadow-sm",
                      theme.borderClass,
                      effectiveFrame === "arch"
                        ? cn(
                            "rounded-t-[999px] rounded-b-2xl ring-4 ring-current/10",
                            compact ? "max-w-[250px] aspect-[4/5]" : "max-w-[330px] aspect-[4/5]",
                          )
                        : cn(
                            "rounded-2xl p-1.5 shadow-sm",
                            theme.isDark ? "bg-white/5" : "bg-white",
                            compact ? "aspect-[4/3]" : "aspect-[16/10]",
                          ),
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={coverSrc}
                      alt={coupleDisplay}
                      className={cn(
                        "h-full w-full object-cover object-[50%_20%] transition-transform duration-700 hover:scale-[1.03]",
                        effectiveFrame === "rounded" && "rounded-xl",
                      )}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Theme-specific Ornamental Divider */}
            <div className="py-1">
              {theme.ornamentStyle === "editorial" ? (
                <div className="mx-auto flex items-center justify-center gap-2 text-stone-400">
                  <span className="h-px w-12 bg-stone-300" />
                  <Heart className="size-3 fill-current" />
                  <span className="h-px w-12 bg-stone-300" />
                </div>
              ) : theme.ornamentStyle === "starlight" ? (
                <StarlightDivider className={theme.accentTextClass} />
              ) : (
                <BotanicalSprig className={theme.accentTextClass} />
              )}
            </div>

            {/* Announcement Message (Editorial Drop Cap on minimal-editorial) */}
            <div
              style={bodyFontStyle}
              className={cn(
                "mx-auto max-w-xl space-y-3 leading-relaxed",
                compact ? "text-sm" : "text-sm sm:text-base",
                isEditorial ? "text-left sm:text-center" : "text-center",
                theme.bodyTextClass,
              )}
            >
              {paragraphs.length > 0 ? (
                paragraphs.map((paragraph, index) => (
                  <p
                    key={index}
                    className={cn(
                      isEditorial &&
                        index === 0 &&
                        "first-letter:float-left first-letter:mr-2 first-letter:font-serif first-letter:text-4xl first-letter:font-semibold first-letter:leading-none first-letter:text-stone-900 sm:first-letter:float-none sm:first-letter:mr-0 sm:first-letter:text-2xl",
                    )}
                  >
                    {paragraph}
                  </p>
                ))
              ) : (
                <p className="opacity-65">Nhập lời báo hỷ của hai bạn tại khung biên soạn...</p>
              )}
            </div>

            {/* Optional Mini Gallery */}
            {gallery.length > 0 && (
              <GalleryGrid
                gallery={gallery}
                borderClass={theme.borderClass}
                polaroidStyle={usePolaroidGallery}
                onSelectPhoto={onSelectPhoto}
              />
            )}

            <CardFooter
              coupleDisplay={coupleDisplay}
              showWebsiteLink={content.showWebsiteLink}
              websitePublished={websitePublished}
              slug={slug}
              pillClass={theme.pillClass}
              brandingBadge={brandingBadge}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function FamilyHeader({
  groom,
  bride,
  accentClass,
  borderClass,
  lightOnDark = false,
}: {
  groom?: string | null;
  bride?: string | null;
  accentClass?: string;
  borderClass?: string;
  lightOnDark?: boolean;
}) {
  const { t } = useTranslation("weddings");
  const g = groom?.trim();
  const b = bride?.trim();
  if (!g && !b) return null;

  return (
    <div
      className={cn(
        "mx-auto grid max-w-lg gap-3 rounded-2xl border px-4 py-3 text-center text-xs",
        g && b ? "grid-cols-2" : "grid-cols-1",
        lightOnDark
          ? "border-white/20 bg-black/25 text-white/90 backdrop-blur-xs"
          : cn("bg-black/[0.015]", borderClass),
      )}
    >
      {g && (
        <div className="space-y-0.5">
          <p
            className={cn(
              "text-[10px] font-semibold uppercase tracking-[0.2em]",
              lightOnDark ? "text-[#F7D7C5]" : accentClass,
            )}
          >
            {t("announcement.design.groomFamily")}
          </p>
          <p className="font-medium leading-snug opacity-90">{g}</p>
        </div>
      )}
      {b && (
        <div className="space-y-0.5">
          <p
            className={cn(
              "text-[10px] font-semibold uppercase tracking-[0.2em]",
              lightOnDark ? "text-[#F7D7C5]" : accentClass,
            )}
          >
            {t("announcement.design.brideFamily")}
          </p>
          <p className="font-medium leading-snug opacity-90">{b}</p>
        </div>
      )}
    </div>
  );
}

function GalleryGrid({
  gallery,
  borderClass,
  polaroidStyle,
  onSelectPhoto,
}: {
  gallery: Array<{ raw: string; src: string }>;
  borderClass: string;
  polaroidStyle: boolean;
  onSelectPhoto?: (index: number) => void;
}) {
  const { t } = useTranslation("weddings");
  return (
    <div className="pt-3 space-y-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.28em] opacity-55">
        {t("announcement.preview.memoriesHeading")}
      </p>
      <div
        className={cn(
          "grid gap-3",
          gallery.length === 1
            ? "mx-auto max-w-md grid-cols-1"
            : gallery.length === 2
              ? "grid-cols-2"
              : "grid-cols-2 sm:grid-cols-3",
        )}
      >
        {gallery.map((photo, index) => (
          <button
            key={photo.raw}
            type="button"
            onClick={() => onSelectPhoto?.(index)}
            disabled={!onSelectPhoto}
            className={cn(
              "group relative overflow-hidden transition-all duration-300",
              polaroidStyle
                ? cn(
                    "rounded-md border border-stone-200 bg-white p-1.5 pb-4 shadow-sm hover:rotate-0 hover:shadow-md",
                    index % 2 === 0 ? "-rotate-1" : "rotate-1",
                  )
                : cn("rounded-xl border bg-black/5", borderClass),
              !polaroidStyle &&
                gallery.length === 3 &&
                index === 0
                ? "col-span-2 aspect-[16/9] sm:col-span-1 sm:aspect-square"
                : "aspect-square",
              onSelectPhoto ? "cursor-pointer" : "cursor-default",
            )}
          >
            <div className={cn("h-full w-full overflow-hidden", polaroidStyle && "rounded-[2px]")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.src}
                alt={t("announcement.preview.memoryAlt", { number: index + 1 })}
                className="h-full w-full object-cover object-[50%_20%] transition-transform duration-500 group-hover:scale-105"
              />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function CardFooter({
  coupleDisplay,
  showWebsiteLink,
  websitePublished,
  slug,
  pillClass,
  brandingBadge,
}: {
  coupleDisplay: string;
  showWebsiteLink: boolean;
  websitePublished: boolean;
  slug?: string;
  pillClass: string;
  brandingBadge: boolean;
}) {
  const { t } = useTranslation("weddings");
  return (
    <div className="space-y-2.5 pt-2">
      <p className="text-xs italic opacity-65">
        {t("announcement.preview.footerLine", { couple: coupleDisplay })}
      </p>
      {showWebsiteLink && websitePublished && slug && (
        <div>
          <Link
            href={`/wedding/${encodeURIComponent(slug)}`}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-opacity hover:opacity-85",
              pillClass,
            )}
          >
            <span>{t("announcement.preview.openWebsite")}</span>
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}
      {brandingBadge && (
        <p className="pt-1 text-[11px] opacity-55">
          {t("announcement.preview.brandingBadge")}
        </p>
      )}
    </div>
  );
}
