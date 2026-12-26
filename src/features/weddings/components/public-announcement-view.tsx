"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Loader2,
  MailOpen,
  MessageSquareHeart,
  Send,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { mediaUrl } from "../api/website.api";
import {
  addPublicAnnouncementWish,
  getPublicAnnouncement,
  listPublicAnnouncementTemplates,
  listPublicAnnouncementWishes,
  type PublicAnnouncementDto,
} from "../api/announcement.api";
import {
  ANNOUNCEMENT_TEMPLATES,
  extractCoupleMonogram,
  resolveAnnouncementTemplate,
  resolveEffectiveFontPreset,
  styleFromTemplateDto,
} from "../lib/announcement-templates";
import { AnnouncementCardPreview } from "./announcement-card-preview";

interface PublicAnnouncementViewProps {
  slug: string;
  initial?: PublicAnnouncementDto;
}

const QUICK_WISH_CHIPS = [
  "Chúc hai bạn trăm năm hạnh phúc, luôn yêu thương và đồng hành cùng nhau!",
  "Chúc mừng hạnh phúc gia đình nhỏ, mong mọi điều tốt đẹp nhất sẽ đến với hai bạn!",
  "Dù ở xa nhưng vẫn gửi ngàn lời chúc phúc ngọt ngào nhất đến cô dâu chú rể!",
] as const;

const AMBIENT_SPECKS = [
  { left: "8%", top: "12%", size: 7, delay: "0s", duration: "7s" },
  { left: "22%", top: "28%", size: 5, delay: "1.2s", duration: "8.5s" },
  { left: "38%", top: "8%", size: 6, delay: "0.6s", duration: "9s" },
  { left: "64%", top: "18%", size: 8, delay: "2s", duration: "7.8s" },
  { left: "78%", top: "9%", size: 5, delay: "1.5s", duration: "8.2s" },
  { left: "90%", top: "30%", size: 7, delay: "0.4s", duration: "9.4s" },
  { left: "14%", top: "68%", size: 6, delay: "1.8s", duration: "8s" },
  { left: "84%", top: "74%", size: 6, delay: "0.9s", duration: "7.5s" },
] as const;

function wishInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  const last = words[words.length - 1];
  if (!first) return "❤";
  if (words.length === 1) return first.charAt(0).toUpperCase();
  return `${first.charAt(0)}${last?.charAt(0) ?? ""}`.toUpperCase();
}

export function PublicAnnouncementView({ slug, initial }: PublicAnnouncementViewProps) {
  const { api } = useRuntime();
  const queryClient = useQueryClient();
  const [envelopePhase, setEnvelopePhase] = useState<"closed" | "opening" | "opened">("closed");
  const [guestName, setGuestName] = useState("");
  const [wishMessage, setWishMessage] = useState("");
  const [wishError, setWishError] = useState("");
  const [latestWishId, setLatestWishId] = useState<string | null>(null);
  const [sharedCopied, setSharedCopied] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const announcementQuery = useQuery({
    queryKey: ["public-announcement", slug],
    queryFn: ({ signal }) => getPublicAnnouncement(api, slug, signal),
    initialData: initial,
    retry: false,
  });

  const templatesQuery = useQuery({
    queryKey: ["public-announcement-templates"],
    queryFn: ({ signal }) => listPublicAnnouncementTemplates(api, signal),
    staleTime: 60_000,
    retry: false,
  });

  const templateCatalog = useMemo(() => {
    const remote = templatesQuery.data;
    if (remote && remote.length > 0) return remote.map(styleFromTemplateDto);
    return ANNOUNCEMENT_TEMPLATES;
  }, [templatesQuery.data]);

  const announcement = announcementQuery.data;
  const allowWishes = Boolean(announcement?.content.allowWishes);

  const gallerySources = useMemo(
    () =>
      (announcement?.content.galleryImageUrls ?? [])
        .map((url) => mediaUrl(url))
        .filter((src): src is string => Boolean(src)),
    [announcement?.content.galleryImageUrls],
  );

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightboxIndex(null);
      if (event.key === "ArrowLeft" && gallerySources.length > 1) {
        setLightboxIndex((curr) =>
          curr === null ? null : (curr - 1 + gallerySources.length) % gallerySources.length,
        );
      }
      if (event.key === "ArrowRight" && gallerySources.length > 1) {
        setLightboxIndex((curr) => (curr === null ? null : (curr + 1) % gallerySources.length));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxIndex, gallerySources.length]);

  const wishesQuery = useQuery({
    queryKey: ["public-announcement-wishes", slug],
    queryFn: ({ signal }) => listPublicAnnouncementWishes(api, slug, signal),
    enabled: Boolean(announcement && allowWishes),
    retry: false,
  });

  const submitWishMutation = useMutation({
    mutationFn: () =>
      addPublicAnnouncementWish(api, slug, {
        name: guestName.trim(),
        message: wishMessage.trim(),
      }),
    onSuccess: (created) => {
      queryClient.setQueryData(
        ["public-announcement-wishes", slug],
        (current: typeof wishesQuery.data) => [created, ...(current ?? [])],
      );
      setGuestName("");
      setWishMessage("");
      setWishError("");
      setLatestWishId(created.id);
    },
    onError: (error) => {
      setLatestWishId(null);
      if (error instanceof ApiError) {
        setWishError(error.message || "Không thể gửi lời chúc lúc này. Vui lòng thử lại.");
      } else {
        setWishError("Không thể gửi lời chúc lúc này. Vui lòng thử lại.");
      }
    },
  });

  if (announcementQuery.isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FFF9FA] px-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          <span>Đang mở thông báo hỷ...</span>
        </div>
      </main>
    );
  }

  if (announcementQuery.isError || !announcement) {
    const expired =
      announcementQuery.error instanceof ApiError &&
      (announcementQuery.error.status === 410 ||
        announcementQuery.error.backendCode === "PUBLIC_LINK_EXPIRED");
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FFF9FA] px-4 py-12">
        <div className="max-w-md rounded-3xl border border-border bg-white p-8 text-center shadow-sm space-y-3">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <Heart className="size-6" />
          </div>
          <h1 className="font-serif text-2xl text-foreground">
            {expired ? "Thông báo hỷ đã hết thời hạn hiển thị" : "Thông báo hỷ chưa sẵn sàng"}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {expired
              ? "Đường dẫn thông báo hỷ này đã hết hạn lưu trữ theo gói dịch vụ của cặp đôi."
              : "Đường dẫn có thể đã bị ẩn hoặc chưa được cặp đôi xuất bản công khai."}
          </p>
        </div>
      </main>
    );
  }

  const theme = announcement.template
    ? styleFromTemplateDto(announcement.template)
    : resolveAnnouncementTemplate(announcement.templateKey, templateCatalog);
  const dynamicPageBg = `radial-gradient(circle at top, ${theme.bgCanvas} 0%, ${theme.bgCanvasEnd} 100%)`;
  const effectiveFont = resolveEffectiveFontPreset(theme.key, announcement.content.fontPreset, theme);
  const wishes = wishesQuery.data ?? [];
  const monogram =
    theme.key === "classic-red" ? "囍" : extractCoupleMonogram(announcement.content.coupleNames);

  const handleOpenEnvelope = () => {
    if (envelopePhase !== "closed") return;
    setEnvelopePhase("opening");
    window.setTimeout(() => setEnvelopePhase("opened"), 520);
  };

  const handleSubmitWish = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!guestName.trim() || !wishMessage.trim()) {
      setWishError("Vui lòng nhập tên và lời chúc của bạn.");
      return;
    }
    setWishError("");
    submitWishMutation.mutate();
  };

  const handleSharePage = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (!url) return;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${announcement.content.headline} — ${announcement.content.coupleNames}`,
          text: announcement.content.message.slice(0, 140),
          url,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setSharedCopied(true);
      window.setTimeout(() => setSharedCopied(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const ambientOverlay = announcement.content.ambientEffect ? (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden motion-reduce:hidden"
    >
      {AMBIENT_SPECKS.map((speck, idx) => (
        <span
          key={idx}
          style={{
            left: speck.left,
            top: speck.top,
            width: `${speck.size}px`,
            height: `${speck.size}px`,
            backgroundColor: theme.particleColor,
            animationDelay: speck.delay,
            animationDuration: speck.duration,
          }}
          className="absolute rounded-full opacity-45 blur-[0.5px] animate-pulse"
        />
      ))}
    </div>
  ) : null;

  // 3D V-Flap Wax-Seal Envelope Reveal
  if (envelopePhase !== "opened") {
    const isOpening = envelopePhase === "opening";
    return (
      <main
        style={{ background: dynamicPageBg }}
        className={cn(
          "relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-10",
          theme.pageBgClass,
        )}
      >
        {ambientOverlay}

        <div className="relative w-full max-w-md space-y-6 text-center">
          <p
            className={cn(
              "text-[11px] font-semibold uppercase tracking-[0.34em]",
              theme.isDark || theme.key === "classic-red" ? "text-white/75" : "text-foreground/65",
            )}
          >
            Bạn nhận được một thiệp báo hỷ
          </p>

          {/* Interactive V-Flap Envelope */}
          <div
            role="button"
            tabIndex={0}
            onClick={handleOpenEnvelope}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") handleOpenEnvelope();
            }}
            aria-label="Mở phong bì thông báo hỷ"
            className={cn(
              "group relative mx-auto cursor-pointer select-none overflow-hidden rounded-[26px] border shadow-2xl transition-all duration-500",
              theme.borderClass,
              isOpening ? "scale-105 opacity-0 -translate-y-4" : "hover:-translate-y-1",
            )}
            style={{ backgroundColor: theme.envelopeBodyBg }}
          >
            {/* Inner rising card peek */}
            <div
              className={cn(
                "mx-6 mt-5 rounded-t-2xl border px-5 pb-16 pt-6 transition-transform duration-500",
                theme.cardBgClass,
                theme.borderClass,
                isOpening ? "-translate-y-8" : "translate-y-2 group-hover:-translate-y-1",
              )}
            >
              <p className={cn("text-xs italic opacity-75", theme.headingTextClass)}>
                {announcement.content.headline}
              </p>
              <h1
                style={
                  effectiveFont === "script"
                    ? { fontFamily: '"Great Vibes", "Noto Serif", Georgia, serif' }
                    : undefined
                }
                className={cn(
                  "mt-1 leading-tight",
                  effectiveFont === "script" ? "text-4xl font-normal" : "text-2xl font-semibold",
                  theme.accentTextClass,
                )}
              >
                {announcement.content.coupleNames}
              </h1>
              {announcement.content.showCeremonyDate &&
                announcement.content.ceremonyDateText?.trim() && (
                  <p className="mt-1.5 text-[11px] opacity-65">
                    {announcement.content.ceremonyDateText.trim()}
                  </p>
                )}
            </div>

            {/* Envelope Lower Pocket & V-Flap */}
            <div className="relative -mt-12 h-40 w-full">
              {/* Top V-flap shadow triangle */}
              <div
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 top-0 h-24 origin-top transition-transform duration-500",
                  isOpening ? "-scale-y-75 opacity-60" : "",
                )}
                style={{
                  backgroundColor: theme.envelopeFlapBg,
                  clipPath: "polygon(0 0, 50% 100%, 100% 0)",
                }}
              />

              {/* Subtle satin ribbon horizontal line */}
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-[46%] h-px opacity-45"
                style={{ backgroundColor: theme.borderCanvas }}
              />

              {/* Embossed 3D Wax Seal */}
              <div className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2">
                <span
                  className={cn(
                    "flex size-20 items-center justify-center rounded-full border-4 shadow-[0_10px_28px_rgba(0,0,0,0.35)] transition-transform duration-300 group-hover:scale-110 group-active:scale-95",
                    theme.sealBgClass,
                    theme.sealTextClass,
                  )}
                >
                  <span
                    className={cn(
                      "leading-none",
                      theme.key === "classic-red"
                        ? "text-3xl font-bold"
                        : "text-lg font-semibold tracking-wider",
                    )}
                  >
                    {monogram}
                  </span>
                </span>
              </div>

              <p
                className={cn(
                  "absolute inset-x-0 bottom-4 text-xs font-medium tracking-wide",
                  theme.isDark || theme.key === "classic-red"
                    ? "text-white/80"
                    : "text-foreground/75",
                )}
              >
                Chạm con dấu để mở thiệp
              </p>
            </div>
          </div>

          <div className="flex justify-center">
            <Button
              type="button"
              onClick={handleOpenEnvelope}
              className="h-11 gap-2 rounded-full px-7 shadow-md"
            >
              <MailOpen className="size-4" />
              Mở thông báo hỷ
            </Button>
          </div>
        </div>
      </main>
    );
  }

  const currentLightboxSrc =
    lightboxIndex !== null ? (gallerySources[lightboxIndex] ?? null) : null;

  return (
    <main
      style={{ background: dynamicPageBg }}
      className={cn("relative min-h-screen px-3 py-6 sm:px-6 sm:py-12", theme.pageBgClass)}
    >
      {ambientOverlay}

      <div className="relative mx-auto max-w-3xl space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        {/* Top subtle action bar */}
        <div className="mx-auto flex max-w-2xl items-center justify-between px-1">
          <span
            className={cn(
              "text-xs font-medium",
              theme.isDark || theme.key === "classic-red" ? "text-white/80" : "text-foreground/75",
            )}
          >
            {announcement.content.coupleNames}
          </span>
          <button
            type="button"
            onClick={() => void handleSharePage()}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium shadow-xs backdrop-blur-md transition-opacity hover:opacity-85",
              theme.cardBgClass,
              theme.borderClass,
            )}
          >
            {sharedCopied ? (
              <Check className="size-3.5 text-emerald-600" />
            ) : (
              <Share2 className="size-3.5" />
            )}
            {sharedCopied ? "Đã chép link" : "Chia sẻ"}
          </button>
        </div>

        <AnnouncementCardPreview
          templateKey={announcement.templateKey}
          templateStyle={theme}
          content={announcement.content}
          slug={announcement.slug}
          websitePublished={announcement.websitePublished}
          brandingBadge={announcement.brandingBadge}
          onSelectPhoto={(index) => setLightboxIndex(index)}
        />

        {/* Public Wishes Section */}
        {allowWishes && (
          <section
            className={cn(
              "mx-auto max-w-2xl rounded-[26px] border p-6 sm:p-9 shadow-md space-y-6",
              theme.cardBgClass,
              theme.borderClass,
            )}
          >
            <div className="space-y-1.5 text-center">
              <div className="inline-flex items-center justify-center gap-2">
                <MessageSquareHeart className={cn("size-5", theme.accentTextClass)} />
                <h2 className={cn("font-serif text-2xl", theme.headingTextClass)}>
                  Gửi lời chúc phúc
                </h2>
              </div>
              <p className={cn("text-sm opacity-75", theme.bodyTextClass)}>
                Dành tặng {announcement.content.coupleNames} những lời chúc ngọt ngào nhất cho
                chặng đường mới.
              </p>
            </div>

            {/* Quick-pick 1-tap wish suggestions */}
            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wider opacity-60">
                Chọn nhanh câu chúc
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_WISH_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      setWishMessage(chip);
                      setLatestWishId(null);
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-left text-xs transition-opacity hover:opacity-80",
                      theme.pillClass,
                    )}
                  >
                    {chip.length > 52 ? `${chip.slice(0, 52)}…` : chip}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSubmitWish} className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-medium opacity-80">Tên của bạn</label>
                <input
                  type="text"
                  maxLength={100}
                  value={guestName}
                  onChange={(e) => {
                    setGuestName(e.target.value);
                    setLatestWishId(null);
                  }}
                  placeholder="Ví dụ: Anh Tuấn - Đồng nghiệp cũ"
                  className="w-full rounded-xl border border-border bg-white/95 px-3.5 py-2.5 text-sm text-[#3b202b] placeholder:text-[#8c6b75] focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium opacity-80">
                  Lời chúc gửi cặp đôi
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={wishMessage}
                  onChange={(e) => {
                    setWishMessage(e.target.value);
                    setLatestWishId(null);
                  }}
                  placeholder="Chúc hai bạn trăm năm hạnh phúc..."
                  className="w-full resize-none rounded-xl border border-border bg-white/95 px-3.5 py-2.5 text-sm text-[#3b202b] placeholder:text-[#8c6b75] focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              {wishError && <p className="text-xs font-medium text-rose-600">{wishError}</p>}
              {latestWishId && (
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <Sparkles className="size-3.5" />
                  Cảm ơn bạn đã gửi lời chúc phúc!
                </p>
              )}

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={submitWishMutation.isPending}
                  className="gap-2 rounded-full px-6"
                >
                  {submitWishMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  Gửi lời chúc
                </Button>
              </div>
            </form>

            {/* Handwritten Note-Card Wish Wall */}
            {wishes.length > 0 && (
              <div className="space-y-3 border-t border-current/10 pt-5">
                <p className="text-xs font-semibold uppercase tracking-wider opacity-65">
                  Bức tường lời chúc ({wishes.length})
                </p>
                <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                  {wishes.map((wish) => {
                    const isNew = wish.id === latestWishId;
                    return (
                      <article
                        key={wish.id}
                        className={cn(
                          "relative flex items-start gap-3 rounded-2xl border p-4 text-left transition-all",
                          isNew
                            ? "border-emerald-400/70 bg-emerald-500/[0.06] ring-1 ring-emerald-400/30"
                            : "border-current/10 bg-black/[0.025]",
                        )}
                      >
                        <div
                          className={cn(
                            "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                            theme.pillClass,
                          )}
                        >
                          {wishInitials(wish.name)}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold">{wish.name}</span>
                            <span className="shrink-0 text-[11px] opacity-55">
                              {new Date(wish.createdAt).toLocaleDateString("vi-VN")}
                            </span>
                          </div>
                          <p className="text-sm italic leading-relaxed opacity-85 whitespace-pre-line">
                            “{wish.message}”
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      {/* Interactive Lightbox with Prev / Next Navigation */}
      {currentLightboxSrc && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxIndex(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-xs"
        >
          <div className="absolute left-4 top-4 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white">
            {lightboxIndex + 1} / {gallerySources.length}
          </div>
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            aria-label="Đóng ảnh"
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="size-5" />
          </button>

          {gallerySources.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Ảnh trước"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex(
                    (lightboxIndex - 1 + gallerySources.length) % gallerySources.length,
                  );
                }}
                className="absolute left-3 sm:left-6 rounded-full bg-white/15 p-2.5 text-white hover:bg-white/25"
              >
                <ChevronLeft className="size-6" />
              </button>
              <button
                type="button"
                aria-label="Ảnh tiếp theo"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((lightboxIndex + 1) % gallerySources.length);
                }}
                className="absolute right-3 sm:right-6 rounded-full bg-white/15 p-2.5 text-white hover:bg-white/25"
              >
                <ChevronRight className="size-6" />
              </button>
            </>
          )}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={currentLightboxSrc}
            alt={`Ảnh kỷ niệm ${lightboxIndex + 1}`}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[86vh] max-w-[88vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </main>
  );
}
