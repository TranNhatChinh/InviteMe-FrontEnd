"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  Globe,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Monitor,
  Palette,
  QrCode,
  Save,
  Share2,
  Smartphone,
  Sparkles,
  Upload,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { listWeddingMedia, mediaUrl, uploadWeddingMedia } from "../api/website.api";
import {
  generateAnnouncementCopy,
  getAnnouncement,
  listPublicAnnouncementTemplates,
  publishAnnouncement,
  saveAnnouncement,
  unpublishAnnouncement,
  type AnnouncementContent,
  type AnnouncementDto,
  type AnnouncementTone,
} from "../api/announcement.api";
import {
  ANNOUNCEMENT_TEMPLATES,
  FONT_PRESET_OPTIONS,
  PHOTO_FRAME_OPTIONS,
  buildAnnouncementShareText,
  renderAnnouncementCardPng,
  resolveAnnouncementTemplate,
  resolveEffectivePhotoFrame,
  styleFromTemplateDto,
  type AnnouncementExportFormat,
} from "../lib/announcement-templates";
import { AnnouncementCardPreview } from "./announcement-card-preview";

interface AnnouncementStudioProps {
  weddingId: string;
}

type StudioTab = "design" | "media" | "share";

const TONE_OPTIONS: { value: AnnouncementTone; label: string; hint: string }[] = [
  { value: "WARM", label: "Ấm áp", hint: "Chân thành, gần gũi với bạn bè & người thân" },
  { value: "FORMAL", label: "Trang trọng", hint: "Lễ phép, phù hợp họ hàng xa & đối tác" },
  { value: "MODERN", label: "Hiện đại", hint: "Trẻ trung, tự nhiên, hợp đồng nghiệp & bạn thân" },
];

const AI_QUICK_HINTS = [
  "Gửi đồng nghiệp công ty, ngắn gọn chân thành",
  "Gửi bạn bè ở xa không thể về dự tiệc",
  "Gửi họ hàng hai bên trang trọng, ấm cúng",
] as const;

type DraftState = {
  templateKey: string;
  content: AnnouncementContent;
};

function friendlyAnnouncementError(error: unknown): string {
  if (!(error instanceof ApiError)) return "Không thể thực hiện thao tác lúc này. Vui lòng thử lại.";
  if (error.status === 429)
    return "Bạn tạo nội dung AI quá nhanh. Vui lòng đợi khoảng 1 phút rồi thử lại.";
  if (error.status === 409 || error.backendCode === "CONCURRENCY_CONFLICT")
    return "Thông báo hỷ vừa thay đổi ở nơi khác. Hãy tải lại trang trước khi lưu.";
  if (error.backendCode === "ANNOUNCEMENT_ADMIN_LOCKED")
    return error.message || "Trang thông báo hỷ đang bị quản trị viên tạm khóa kiểm duyệt.";
  if (error.status === 403)
    return "Chỉ chủ tiệc mới có quyền chỉnh sửa hoặc xuất bản thông báo hỷ.";
  return error.message || "Không thể thực hiện thao tác lúc này. Vui lòng thử lại.";
}

function ToggleSwitch({
  checked,
  disabled,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "flex w-full items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-colors",
        checked ? "border-primary/40 bg-primary/[0.04]" : "border-border bg-background/60",
        disabled ? "cursor-default opacity-65" : "hover:border-primary/50",
      )}
    >
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
      </div>
      <span
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
          checked ? "bg-primary-hover" : "bg-border",
        )}
      >
        <span
          className={cn(
            "inline-block size-4.5 rounded-full bg-white shadow-xs transition-transform",
            checked ? "translate-x-5.5" : "translate-x-1",
          )}
        />
      </span>
    </button>
  );
}

export function AnnouncementStudio({ weddingId }: AnnouncementStudioProps) {
  const { api } = useRuntime();
  const queryClient = useQueryClient();
  const { isOwner } = usePermission();

  const [activeTab, setActiveTab] = useState<StudioTab>("design");
  const [edits, setEdits] = useState<DraftState | null>(null);
  const [previewDevice, setPreviewDevice] = useState<"mobile" | "desktop">("mobile");
  const [aiTone, setAiTone] = useState<AnnouncementTone>("WARM");
  const [aiHint, setAiHint] = useState("");
  const [aiNotice, setAiNotice] = useState("");
  const [statusBanner, setStatusBanner] = useState("");
  const [errorBanner, setErrorBanner] = useState("");
  const [includeQrInPng, setIncludeQrInPng] = useState(true);
  const [includeGalleryInPng, setIncludeGalleryInPng] = useState(true);
  const [exportingFormat, setExportingFormat] = useState<AnnouncementExportFormat | null>(null);
  const [copiedKey, setCopiedKey] = useState<"link" | "share" | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const announcementKey = useMemo(() => ["wedding-announcement", weddingId] as const, [weddingId]);
  const mediaKey = useMemo(() => ["wedding-media", weddingId] as const, [weddingId]);

  const announcementQuery = useQuery({
    queryKey: announcementKey,
    queryFn: ({ signal }) => getAnnouncement(api, weddingId, signal),
  });

  const mediaQuery = useQuery({
    queryKey: mediaKey,
    queryFn: () => listWeddingMedia(api, weddingId),
    enabled: isOwner,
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

  const server = announcementQuery.data;
  const activeDraft: DraftState | null = server
    ? (edits ?? {
        templateKey: server.templateKey || "classic-red",
        content: server.content,
      })
    : null;

  const studioTemplateLookup = useMemo(() => {
    if (!server?.template) return templateCatalog;
    if (templateCatalog.some((t) => t.key === server.template!.key)) return templateCatalog;
    return [styleFromTemplateDto(server.template), ...templateCatalog];
  }, [server?.template, templateCatalog]);

  const activeTemplateStyle = activeDraft
    ? resolveAnnouncementTemplate(activeDraft.templateKey, studioTemplateLookup)
    : undefined;

  const isDirty = Boolean(edits);

  const updateDraft = (updater: (current: DraftState) => DraftState) => {
    if (!activeDraft) return;
    setErrorBanner("");
    setStatusBanner("");
    setEdits(updater(activeDraft));
  };

  const syncServer = (next: AnnouncementDto, message: string) => {
    queryClient.setQueryData(announcementKey, next);
    setEdits(null);
    setErrorBanner("");
    setStatusBanner(message);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!server || !activeDraft) throw new Error("Missing announcement state");
      return saveAnnouncement(api, weddingId, {
        templateKey: activeDraft.templateKey,
        content: activeDraft.content,
        expectedVersion: server.version,
      });
    },
    onSuccess: (next) => syncServer(next, "Đã lưu bản nháp thông báo hỷ."),
    onError: (err) => setErrorBanner(friendlyAnnouncementError(err)),
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      if (!server || !activeDraft) throw new Error("Missing announcement state");
      let version = server.version;
      if (edits) {
        const saved = await saveAnnouncement(api, weddingId, {
          templateKey: activeDraft.templateKey,
          content: activeDraft.content,
          expectedVersion: version,
        });
        queryClient.setQueryData(announcementKey, saved);
        version = saved.version;
      }
      return publishAnnouncement(api, weddingId, version);
    },
    onSuccess: (next) => {
      syncServer(next, "Đã xuất bản thông báo hỷ! Bạn có thể sao chép link hoặc tải ảnh để gửi ngay.");
      setActiveTab("share");
    },
    onError: (err) => setErrorBanner(friendlyAnnouncementError(err)),
  });

  const unpublishMutation = useMutation({
    mutationFn: async () => {
      if (!server) throw new Error("Missing announcement state");
      return unpublishAnnouncement(api, weddingId, server.version);
    },
    onSuccess: (next) =>
      syncServer(next, "Đã tạm ẩn trang thông báo hỷ công khai. Bạn có thể xuất bản lại bất cứ lúc nào."),
    onError: (err) => setErrorBanner(friendlyAnnouncementError(err)),
  });

  const aiMutation = useMutation({
    mutationFn: () =>
      generateAnnouncementCopy(api, weddingId, {
        tone: aiTone,
        ...(aiHint.trim() ? { additionalInstructions: aiHint.trim() } : {}),
      }),
    onSuccess: (result) => {
      updateDraft((curr) => ({
        ...curr,
        content: { ...curr.content, message: result.message },
      }));
      setAiNotice(
        result.usedFallback
          ? "Đã điền mẫu lời báo hỷ chuẩn theo giọng điệu bạn chọn."
          : "AI đã tạo lời báo hỷ mới — bạn có thể chỉnh lại cho đúng ý trước khi lưu.",
      );
    },
    onError: (err) => {
      setAiNotice("");
      setErrorBanner(friendlyAnnouncementError(err));
    },
  });

  const uploadMediaMutation = useMutation({
    mutationFn: (file: File) => uploadWeddingMedia(api, weddingId, file),
    onSuccess: (uploaded) => {
      void queryClient.invalidateQueries({ queryKey: mediaKey });
      updateDraft((curr) => ({
        ...curr,
        content: {
          ...curr.content,
          coverImageUrl: curr.content.coverImageUrl || uploaded.url,
        },
      }));
      setStatusBanner("Đã tải ảnh lên thư viện đám cưới.");
    },
    onError: (err) => setErrorBanner(friendlyAnnouncementError(err)),
  });

  const handleCopy = async (text: string, key: "link" | "share") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2200);
    } catch {
      setErrorBanner("Trình duyệt không cho phép sao chép tự động. Hãy bôi đen và copy thủ công.");
    }
  };

  const handleDownloadQrSvg = () => {
    if (!server) return;
    const blob = new Blob([server.qrSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `qr-bao-hy-${server.slug}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPng = async (format: AnnouncementExportFormat) => {
    if (!server || !activeDraft) return;
    setExportingFormat(format);
    setErrorBanner("");
    try {
      const coverSrc = activeDraft.content.coverImageUrl
        ? (mediaUrl(activeDraft.content.coverImageUrl) ?? null)
        : null;
      const gallerySrcs = includeGalleryInPng
        ? (activeDraft.content.galleryImageUrls ?? [])
            .map((item) => mediaUrl(item))
            .filter((src): src is string => Boolean(src))
        : [];
      const blob = await renderAnnouncementCardPng({
        templateKey: activeDraft.templateKey,
        templateStyle: activeTemplateStyle,
        content: activeDraft.content,
        coverSrc,
        gallerySrcs,
        qrSvg: server.qrSvg,
        includeQr: includeQrInPng,
        format,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `thong-bao-hy-${server.slug}-${format === "story-9-16" ? "story" : "post"}.png`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorBanner("Không thể xuất ảnh PNG lúc này. Hãy thử lại sau vài giây.");
    } finally {
      setExportingFormat(null);
    }
  };

  if (announcementQuery.isLoading) {
    return (
      <div className="flex min-h-[340px] items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          <span>Đang mở studio Thông báo hỷ...</span>
        </div>
      </div>
    );
  }

  if (announcementQuery.isError || !server || !activeDraft) {
    return (
      <div className="rounded-3xl border border-rose-200 bg-rose-50/70 p-6 text-sm text-rose-700">
        Không thể tải dữ liệu Thông báo hỷ. Vui lòng tải lại trang.
      </div>
    );
  }

  const isPublished = server.status === "PUBLISHED";
  const publicUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/wedding/${encodeURIComponent(server.slug)}/announcement`
      : server.publicUrl;
  const shareText = buildAnnouncementShareText(activeDraft.content, publicUrl);
  const mediaItems = mediaQuery.data ?? [];
  const busy = saveMutation.isPending || publishMutation.isPending || unpublishMutation.isPending;
  const galleryCount = (activeDraft.content.galleryImageUrls ?? []).length;

  const toggleGalleryImage = (url: string) => {
    updateDraft((curr) => {
      const existing = curr.content.galleryImageUrls ?? [];
      if (existing.includes(url)) {
        return {
          ...curr,
          content: { ...curr.content, galleryImageUrls: existing.filter((item) => item !== url) },
        };
      }
      if (existing.length >= 6) return curr;
      return {
        ...curr,
        content: { ...curr.content, galleryImageUrls: [...existing, url] },
      };
    });
  };

  const tabs: Array<{ id: StudioTab; label: string; icon: typeof Palette; badge?: string }> = [
    { id: "design", label: "Thiết kế & Lời báo hỷ", icon: Palette },
    {
      id: "media",
      label: "Ảnh & Hiển thị",
      icon: ImageIcon,
      badge: galleryCount > 0 ? `${galleryCount}/6` : undefined,
    },
    { id: "share", label: "Chia sẻ & Xuất ảnh", icon: Share2 },
  ];

  return (
    <div className="space-y-6 pb-14">
      {/* Luxury Editorial Header */}
      <section className="relative overflow-hidden rounded-[28px] border border-border bg-gradient-to-br from-[#FFF4F6] via-white to-[#FFF9F2] p-5 sm:p-7 shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-primary/15 blur-3xl"
        />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-white/80 px-3 py-1 text-xs font-semibold text-primary-hover shadow-2xs">
                <Sparkles className="size-3.5" />
                Thiệp báo hỷ điện tử
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
                  isPublished
                    ? "bg-emerald-500/15 text-emerald-800"
                    : server.status === "UNPUBLISHED"
                      ? "bg-amber-500/15 text-amber-800"
                      : "bg-muted text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    isPublished
                      ? "bg-emerald-600"
                      : server.status === "UNPUBLISHED"
                        ? "bg-amber-600"
                        : "bg-muted-foreground",
                  )}
                />
                {isPublished
                  ? "Đang công khai"
                  : server.adminLocked
                    ? "Bị quản trị viên tạm khóa"
                    : server.status === "UNPUBLISHED"
                      ? "Đang tạm ẩn"
                      : "Bản nháp"}
              </span>
              {(isDirty || server.hasUnpublishedChanges) && isPublished && (
                <span className="rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                  Có chỉnh sửa chưa cập nhật
                </span>
              )}
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-normal tracking-tight text-foreground">
              Thông báo hỷ
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground leading-relaxed">
              Chia sẻ tin vui trang trọng tới bạn bè ở xa, đồng nghiệp và họ hàng không dự tiệc —
              thuần túy gửi lời chúc phúc, không RSVP, không tiền mừng, không trừ suất khách.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isPublished && (
              <Button variant="outline" size="sm" asChild className="gap-1.5 rounded-full bg-white">
                <a href={publicUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-4" />
                  Mở trang công khai
                </a>
              </Button>
            )}
            {isOwner && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || !isDirty}
                  onClick={() => saveMutation.mutate()}
                  className="gap-1.5 rounded-full bg-white"
                >
                  {saveMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  Lưu nháp
                </Button>
                {isPublished && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => unpublishMutation.mutate()}
                    className="gap-1.5 rounded-full text-muted-foreground"
                  >
                    {unpublishMutation.isPending ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <EyeOff className="size-4" />
                    )}
                    Tạm ẩn
                  </Button>
                )}
                <Button
                  size="sm"
                  disabled={busy || Boolean(server.adminLocked)}
                  onClick={() => publishMutation.mutate()}
                  className="gap-1.5 rounded-full px-5 shadow-xs"
                >
                  {publishMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Globe className="size-4" />
                  )}
                  {isPublished ? "Cập nhật công khai" : "Xuất bản ngay"}
                </Button>
              </>
            )}
          </div>
        </div>

        {server.adminLocked && (
          <div className="relative mt-4 rounded-2xl border border-rose-300 bg-rose-50/95 px-4 py-3 text-xs text-rose-800 space-y-1">
            <p className="font-semibold">
              Trang thông báo hỷ đang bị quản trị viên tạm khóa kiểm duyệt
            </p>
            <p className="leading-relaxed">
              {server.adminLockReason
                ? `Lý do: ${server.adminLockReason}. `
                : ""}
              Bạn vẫn có thể chỉnh sửa và lưu nháp nội dung để khắc phục, sau đó liên hệ bộ phận hỗ
              trợ để được mở khóa xuất bản lại.
            </p>
          </div>
        )}

        {statusBanner && (
          <div className="relative mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs font-medium text-emerald-800">
            {statusBanner}
          </div>
        )}
        {errorBanner && (
          <div className="relative mt-4 rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-2.5 text-xs font-medium text-rose-700">
            {errorBanner}
          </div>
        )}
      </section>

      {/* Main 2-column Studio */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.08fr)_minmax(390px,0.92fr)]">
        {/* Left Column: Clean Tabbed Editor */}
        <div className="space-y-5">
          {/* Segmented Tab Bar */}
          <div
            role="tablist"
            aria-label="Các bước biên soạn thông báo hỷ"
            className="grid grid-cols-3 gap-1.5 rounded-2xl border border-border bg-card p-1.5 shadow-2xs"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-medium transition-all",
                    active
                      ? "bg-primary/20 text-foreground shadow-2xs ring-1 ring-primary/35"
                      : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {tab.badge && (
                    <span className="hidden sm:inline-flex rounded-full bg-white px-1.5 py-0.5 text-[10px] font-semibold text-primary-hover border border-primary/25">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: DESIGN & COPY */}
          {activeTab === "design" && (
            <div className="space-y-5 animate-in fade-in duration-200">
              {/* Visual Template Cards */}
              <section className="rounded-[24px] border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-base text-foreground">Phong cách thiệp</h2>
                    <p className="text-xs text-muted-foreground">
                      Áp dụng đồng bộ cho trang công khai và ảnh PNG xuất ra.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {templateCatalog.map((tpl) => {
                    const selected = activeDraft.templateKey === tpl.key;
                    return (
                      <button
                        key={tpl.key}
                        type="button"
                        disabled={!isOwner}
                        onClick={() => updateDraft((curr) => ({ ...curr, templateKey: tpl.key }))}
                        className={cn(
                          "group relative flex items-center gap-3.5 rounded-2xl border p-3 text-left transition-all",
                          selected
                            ? "border-primary-hover bg-primary/8 ring-2 ring-primary/25 shadow-xs"
                            : "border-border bg-background/50 hover:border-primary/50 hover:bg-card",
                          !isOwner && "cursor-default opacity-80",
                        )}
                      >
                        {/* Mini Card Thumbnail */}
                        <div
                          className="relative flex h-16 w-12 shrink-0 flex-col items-center justify-between overflow-hidden rounded-xl border p-1.5 shadow-2xs"
                          style={{
                            background: `linear-gradient(160deg, ${tpl.bgCanvas}, ${tpl.bgCanvasEnd})`,
                            borderColor: tpl.borderCanvas,
                          }}
                        >
                          <div
                            className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-md border px-1"
                            style={{
                              backgroundColor: tpl.surfaceCanvas,
                              borderColor: tpl.borderCanvas,
                            }}
                          >
                            <span
                              className="size-3 rounded-full"
                              style={{ backgroundColor: tpl.accentCanvas }}
                            />
                            <span
                              className="h-1 w-6 rounded-full opacity-70"
                              style={{ backgroundColor: tpl.accentCanvas }}
                            />
                            <span
                              className="h-0.5 w-5 rounded-full opacity-40"
                              style={{ backgroundColor: tpl.inkCanvas }}
                            />
                          </div>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {tpl.name}
                            </span>
                            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                              {tpl.badge}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground leading-snug">{tpl.tagline}</p>
                        </div>

                        {selected && (
                          <span className="absolute right-2.5 top-2.5 flex size-5 items-center justify-center rounded-full bg-primary-hover text-white">
                            <Check className="size-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Font Preset & Photo Frame Quick Pickers */}
                <div className="grid grid-cols-1 gap-4 border-t border-border/70 pt-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-foreground">Bộ font chữ</label>
                    <div className="flex flex-wrap gap-1.5">
                      {FONT_PRESET_OPTIONS.map((font) => {
                        const active = (activeDraft.content.fontPreset || "default") === font.key;
                        return (
                          <button
                            key={font.key}
                            type="button"
                            disabled={!isOwner}
                            onClick={() =>
                              updateDraft((curr) => ({
                                ...curr,
                                content: { ...curr.content, fontPreset: font.key },
                              }))
                            }
                            className={cn(
                              "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                              active
                                ? "border-primary-hover bg-primary-hover text-white"
                                : "border-border bg-background text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {font.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-medium text-foreground">Dáng khung ảnh bìa</label>
                    <div className="flex flex-wrap gap-1.5">
                      {PHOTO_FRAME_OPTIONS.map((frame) => {
                        const active = (activeDraft.content.photoFrame || "default") === frame.key;
                        return (
                          <button
                            key={frame.key}
                            type="button"
                            disabled={!isOwner}
                            onClick={() =>
                              updateDraft((curr) => ({
                                ...curr,
                                content: { ...curr.content, photoFrame: frame.key },
                              }))
                            }
                            className={cn(
                              "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                              active
                                ? "border-primary-hover bg-primary-hover text-white"
                                : "border-border bg-background text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {frame.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {resolveEffectivePhotoFrame(
                  activeDraft.templateKey,
                  activeDraft.content.photoFrame,
                  activeTemplateStyle,
                ) === "polaroid" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      Chú thích viết tay trên khung Polaroid (tùy chọn)
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      disabled={!isOwner}
                      value={activeDraft.content.photoCaption ?? ""}
                      onChange={(e) =>
                        updateDraft((curr) => ({
                          ...curr,
                          content: { ...curr.content, photoCaption: e.target.value },
                        }))
                      }
                      placeholder="Ví dụ: Forever starts today · 20.12.2026"
                      className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/35 disabled:opacity-65"
                    />
                  </div>
                )}
              </section>

              {/* Announcement Copy & AI Helper */}
              <section className="rounded-[24px] border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4">
                <div>
                  <h2 className="font-semibold text-base text-foreground">Nội dung lời báo hỷ</h2>
                  <p className="text-xs text-muted-foreground">
                    Kế thừa sẵn từ thông tin đám cưới; bạn có thể tùy biến riêng cho trang báo hỷ.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Tiêu đề báo hỷ</label>
                    <input
                      type="text"
                      maxLength={120}
                      disabled={!isOwner}
                      value={activeDraft.content.headline}
                      onChange={(e) =>
                        updateDraft((curr) => ({
                          ...curr,
                          content: { ...curr.content, headline: e.target.value },
                        }))
                      }
                      placeholder="Trân trọng báo tin vui"
                      className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/35 disabled:opacity-65"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      Tên cô dâu & chú rể
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      disabled={!isOwner}
                      value={activeDraft.content.coupleNames}
                      onChange={(e) =>
                        updateDraft((curr) => ({
                          ...curr,
                          content: { ...curr.content, coupleNames: e.target.value },
                        }))
                      }
                      placeholder="Minh Anh & Quốc Bảo"
                      className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/35 disabled:opacity-65"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-foreground">
                      Ngày vui hiển thị (tùy chọn)
                    </label>
                    <button
                      type="button"
                      disabled={!isOwner}
                      onClick={() =>
                        updateDraft((curr) => ({
                          ...curr,
                          content: {
                            ...curr.content,
                            showCeremonyDate: !curr.content.showCeremonyDate,
                          },
                        }))
                      }
                      className="text-xs font-medium text-primary-hover hover:underline disabled:opacity-50"
                    >
                      {activeDraft.content.showCeremonyDate ? "Đang hiện" : "Đang ẩn"}
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    disabled={!isOwner || !activeDraft.content.showCeremonyDate}
                    value={activeDraft.content.ceremonyDateText ?? ""}
                    onChange={(e) =>
                      updateDraft((curr) => ({
                        ...curr,
                        content: { ...curr.content, ceremonyDateText: e.target.value },
                      }))
                    }
                    placeholder="Ví dụ: Chủ Nhật, 20 tháng 12 năm 2026"
                    className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/35 disabled:opacity-50"
                  />
                </div>

                {/* Optional Two-Families Info Block (Nhà trai / Nhà gái) */}
                <div className="space-y-3 rounded-2xl border border-border/80 bg-muted/20 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-foreground">
                        Hiển thị thông tin Hai bên gia đình (tùy chọn)
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Phù hợp khi gửi báo hỷ tới họ hàng lớn tuổi, đối tác hoặc cấp trên.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!isOwner}
                      onClick={() =>
                        updateDraft((curr) => ({
                          ...curr,
                          content: {
                            ...curr.content,
                            showFamilyInfo: !curr.content.showFamilyInfo,
                          },
                        }))
                      }
                      className="shrink-0 rounded-full border border-border bg-white px-3 py-1 text-xs font-medium text-primary-hover hover:border-primary/50 disabled:opacity-50"
                    >
                      {activeDraft.content.showFamilyInfo ? "Đang bật" : "+ Thêm gia đình"}
                    </button>
                  </div>

                  {activeDraft.content.showFamilyInfo && (
                    <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-muted-foreground">
                          Nhà trai
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          disabled={!isOwner}
                          value={activeDraft.content.groomFamilyLabel ?? ""}
                          onChange={(e) =>
                            updateDraft((curr) => ({
                              ...curr,
                              content: { ...curr.content, groomFamilyLabel: e.target.value },
                            }))
                          }
                          placeholder="Ông Nguyễn Văn A & Bà Trần Thị B"
                          className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/35 disabled:opacity-65"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-muted-foreground">
                          Nhà gái
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          disabled={!isOwner}
                          value={activeDraft.content.brideFamilyLabel ?? ""}
                          onChange={(e) =>
                            updateDraft((curr) => ({
                              ...curr,
                              content: { ...curr.content, brideFamilyLabel: e.target.value },
                            }))
                          }
                          placeholder="Ông Lê Văn C & Bà Phạm Thị D"
                          className="w-full rounded-xl border border-border bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/35 disabled:opacity-65"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Compact AI Writer Card */}
                {isOwner && (
                  <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-[#FFF5F7] to-[#FFFBF8] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex size-7 items-center justify-center rounded-full bg-primary/20 text-primary-hover">
                          <Sparkles className="size-3.5" />
                        </span>
                        <span className="text-xs font-semibold text-foreground">
                          Trợ lý AI gợi ý lời báo hỷ
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {TONE_OPTIONS.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => setAiTone(option.value)}
                            title={option.hint}
                            className={cn(
                              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                              aiTone === option.value
                                ? "border-primary-hover bg-primary-hover text-white"
                                : "border-border bg-white text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {AI_QUICK_HINTS.map((hint) => (
                        <button
                          key={hint}
                          type="button"
                          onClick={() => setAiHint(hint)}
                          className="rounded-full border border-border/80 bg-white/90 px-2.5 py-1 text-[11px] text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors"
                        >
                          + {hint}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        maxLength={300}
                        value={aiHint}
                        onChange={(e) => setAiHint(e.target.value)}
                        placeholder="Ghi chú thêm cho AI (tùy chọn)..."
                        className="flex-1 rounded-xl border border-border bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/35"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={aiMutation.isPending}
                        onClick={() => aiMutation.mutate()}
                        className="gap-1.5 shrink-0 rounded-xl bg-white"
                      >
                        {aiMutation.isPending ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="size-3.5 text-primary-hover" />
                        )}
                        Viết bằng AI
                      </Button>
                    </div>
                    {aiNotice && (
                      <p className="text-xs font-medium text-primary-hover">{aiNotice}</p>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-medium text-foreground">Lời báo hỷ chính</label>
                    <span className="text-muted-foreground">
                      {activeDraft.content.message.length}/1200
                    </span>
                  </div>
                  <textarea
                    rows={5}
                    maxLength={1200}
                    disabled={!isOwner}
                    value={activeDraft.content.message}
                    onChange={(e) =>
                      updateDraft((curr) => ({
                        ...curr,
                        content: { ...curr.content, message: e.target.value },
                      }))
                    }
                    placeholder="Chia sẻ lời báo tin vui chân thành tới bạn bè và người thân..."
                    className="w-full rounded-xl border border-border bg-background px-3.5 py-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/35 disabled:opacity-65"
                  />
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: MEDIA & VISIBILITY */}
          {activeTab === "media" && (
            <div className="space-y-5 animate-in fade-in duration-200">
              {isOwner && (
                <section className="rounded-[24px] border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-base text-foreground">
                        Ảnh bìa & album kỷ niệm ({galleryCount}/6)
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Chọn 1 ảnh bìa nổi bật và tối đa 6 ảnh đẹp để đính kèm trên thiệp báo hỷ.
                      </p>
                    </div>
                    <div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) uploadMediaMutation.mutate(file);
                          e.target.value = "";
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={uploadMediaMutation.isPending}
                        onClick={() => fileInputRef.current?.click()}
                        className="gap-1.5 rounded-full"
                      >
                        {uploadMediaMutation.isPending ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Upload className="size-3.5" />
                        )}
                        Tải ảnh lên
                      </Button>
                    </div>
                  </div>

                  {mediaItems.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-8 text-center text-xs text-muted-foreground space-y-2.5">
                      <ImagePlus className="mx-auto size-7 text-primary-hover/70" />
                      <p className="max-w-xs mx-auto leading-relaxed">
                        Thư viện ảnh đang trống. Bấm <strong>Tải ảnh lên</strong> để thêm ảnh cưới
                        hiển thị trên thiệp báo hỷ và ảnh PNG.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                      {mediaItems.slice(0, 16).map((item) => {
                        const src = mediaUrl(item.url);
                        const isCover = activeDraft.content.coverImageUrl === item.url;
                        const inGallery = (activeDraft.content.galleryImageUrls ?? []).includes(
                          item.url,
                        );
                        return (
                          <div
                            key={item.id}
                            className={cn(
                              "group relative overflow-hidden rounded-2xl border bg-muted/30 transition-all",
                              isCover
                                ? "border-primary-hover ring-2 ring-primary/35 shadow-xs"
                                : inGallery
                                  ? "border-emerald-500 ring-1 ring-emerald-500/30"
                                  : "border-border",
                            )}
                          >
                            <div className="aspect-square">
                              {src && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={src}
                                  alt="Ảnh cưới"
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                            <div className="flex items-center gap-1 bg-card/95 p-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft((curr) => ({
                                    ...curr,
                                    content: {
                                      ...curr.content,
                                      coverImageUrl: isCover ? null : item.url,
                                    },
                                  }))
                                }
                                className={cn(
                                  "flex-1 rounded-lg px-1.5 py-1 text-[10px] font-medium transition-colors",
                                  isCover
                                    ? "bg-primary-hover text-white"
                                    : "bg-muted text-muted-foreground hover:text-foreground",
                                )}
                              >
                                {isCover ? "Bìa ✓" : "Đặt bìa"}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleGalleryImage(item.url)}
                                className={cn(
                                  "flex-1 rounded-lg px-1.5 py-1 text-[10px] font-medium transition-colors",
                                  inGallery
                                    ? "bg-emerald-600 text-white"
                                    : "bg-muted text-muted-foreground hover:text-foreground",
                                )}
                              >
                                {inGallery ? "Album ✓" : "+ Album"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              <section className="rounded-[24px] border border-border bg-card p-5 sm:p-6 shadow-xs space-y-3">
                <h2 className="font-semibold text-base text-foreground">Tùy chọn hiển thị</h2>

                <ToggleSwitch
                  checked={activeDraft.content.showCeremonyDate}
                  disabled={!isOwner}
                  onChange={(next) =>
                    updateDraft((curr) => ({
                      ...curr,
                      content: { ...curr.content, showCeremonyDate: next },
                    }))
                  }
                  label="Hiển thị ngày vui"
                  description="Hiện ngày hỷ mang tính chia sẻ tin vui (không hiển thị giờ đón khách hay sơ đồ bàn)."
                />

                <ToggleSwitch
                  checked={activeDraft.content.allowWishes}
                  disabled={!isOwner}
                  onChange={(next) =>
                    updateDraft((curr) => ({
                      ...curr,
                      content: { ...curr.content, allowWishes: next },
                    }))
                  }
                  label="Mở sổ lời chúc phúc"
                  description="Người nhận có thể gửi lời chúc ngay trên trang Báo hỷ và đồng bộ về sổ lời chúc của đám cưới."
                />

                <ToggleSwitch
                  checked={activeDraft.content.ambientEffect}
                  disabled={!isOwner}
                  onChange={(next) =>
                    updateDraft((curr) => ({
                      ...curr,
                      content: { ...curr.content, ambientEffect: next },
                    }))
                  }
                  label="Hiệu ứng lấp lánh nhẹ trên trang công khai"
                  description="Tạo điểm nhấn tinh tế cho màn mở phong bì và nền thiệp (tự tắt nếu thiết bị giảm chuyển động)."
                />

                <ToggleSwitch
                  checked={activeDraft.content.showWebsiteLink}
                  disabled={!isOwner}
                  onChange={(next) =>
                    updateDraft((curr) => ({
                      ...curr,
                      content: { ...curr.content, showWebsiteLink: next },
                    }))
                  }
                  label="Hiện nút mở Website cưới"
                  description={
                    server.websitePublished
                      ? "Đính kèm nút nhỏ ở cuối thiệp để người nhận xem thêm câu chuyện cưới."
                      : "Website cưới hiện chưa xuất bản — nút sẽ tự hiện sau khi bạn xuất bản Website."
                  }
                />
              </section>
            </div>
          )}

          {/* TAB 3: SHARE & EXPORT */}
          {activeTab === "share" && (
            <div className="space-y-5 animate-in fade-in duration-200">
              {!isPublished && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-800 leading-relaxed">
                  Thông báo hỷ hiện chưa xuất bản công khai. Hãy bấm{" "}
                  <strong>Xuất bản ngay</strong> ở góc trên để bạn bè mở được đường dẫn và quét mã
                  QR.
                </div>
              )}

              {/* Link + QR Card */}
              <section className="rounded-[24px] border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4">
                <h2 className="font-semibold text-base text-foreground">
                  Đường dẫn & Mã QR công khai
                </h2>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div
                    aria-label="Mã QR trang thông báo hỷ"
                    className="size-24 shrink-0 overflow-hidden rounded-2xl border border-border bg-white p-2 shadow-2xs [&>svg]:h-full [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: server.qrSvg }}
                  />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={publicUrl}
                        className="min-w-0 flex-1 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleCopy(publicUrl, "link")}
                        className="gap-1.5 shrink-0 rounded-xl"
                      >
                        {copiedKey === "link" ? (
                          <Check className="size-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                        {copiedKey === "link" ? "Đã chép" : "Chép link"}
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={handleDownloadQrSvg}
                        className="gap-1.5 text-xs"
                      >
                        <QrCode className="size-3.5" />
                        Tải mã QR (SVG)
                      </Button>
                      {isPublished && (
                        <Button size="sm" variant="ghost" asChild className="gap-1.5 text-xs">
                          <a href={publicUrl} target="_blank" rel="noreferrer">
                            <ExternalLink className="size-3.5" />
                            Mở trang công khai
                          </a>
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* High-res PNG Export Studio */}
              <section className="rounded-[24px] border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-base text-foreground">
                      Tải ảnh thiệp Báo hỷ (PNG sắc nét)
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Dùng để đăng Facebook, Zalo, Story hoặc gửi trực tiếp trong nhóm chat.
                    </p>
                  </div>
                </div>

                <ToggleSwitch
                  checked={includeQrInPng}
                  onChange={setIncludeQrInPng}
                  label="Gắn mã QR vào cuối ảnh"
                  description="Người xem ảnh có thể quét mã QR để mở trang báo hỷ và gửi lời chúc."
                />

                {(activeDraft.content.galleryImageUrls?.length ?? 0) > 0 && (
                  <ToggleSwitch
                    checked={includeGalleryInPng}
                    onChange={setIncludeGalleryInPng}
                    label="Gắn dải ảnh album kỷ niệm"
                    description="Tắt đi nếu bạn muốn phóng to tối đa ảnh bìa chính trên ảnh bài đăng 4:5."
                  />
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleExportPng("post-4-5")}
                    className="flex items-center gap-3.5 rounded-2xl border border-border bg-background/70 p-4 text-left transition-all hover:border-primary-hover hover:bg-primary/[0.04] disabled:opacity-60"
                  >
                    <div className="flex h-12 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-primary/50 bg-primary/10 text-[10px] font-bold text-primary-hover">
                      4:5
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">Ảnh bài đăng</p>
                      <p className="text-xs text-muted-foreground">1080×1350 · Facebook / Zalo</p>
                    </div>
                    {exportingFormat === "post-4-5" ? (
                      <Loader2 className="size-4 animate-spin text-primary-hover" />
                    ) : (
                      <Download className="size-4 text-muted-foreground" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleExportPng("story-9-16")}
                    className="flex items-center gap-3.5 rounded-2xl border border-border bg-background/70 p-4 text-left transition-all hover:border-primary-hover hover:bg-primary/[0.04] disabled:opacity-60"
                  >
                    <div className="flex h-12 w-7 shrink-0 items-center justify-center rounded-lg border-2 border-primary/50 bg-primary/10 text-[10px] font-bold text-primary-hover">
                      9:16
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">Ảnh Story dọc</p>
                      <p className="text-xs text-muted-foreground">1080×1920 · Story / Reel</p>
                    </div>
                    {exportingFormat === "story-9-16" ? (
                      <Loader2 className="size-4 animate-spin text-primary-hover" />
                    ) : (
                      <Download className="size-4 text-muted-foreground" />
                    )}
                  </button>
                </div>
              </section>

              {/* Zalo / Messenger Template Copy */}
              <section className="rounded-[24px] border border-border bg-card p-5 sm:p-6 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-base text-foreground">
                      Tin nhắn mẫu gửi Zalo / Messenger
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Sao chép nhanh 1 chạm để gửi vào nhóm đồng nghiệp hoặc bạn bè.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopy(shareText, "share")}
                    className="gap-1.5 rounded-full"
                  >
                    {copiedKey === "share" ? (
                      <Check className="size-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                    {copiedKey === "share" ? "Đã sao chép" : "Chép tin nhắn"}
                  </Button>
                </div>
                <pre className="whitespace-pre-wrap rounded-2xl border border-border bg-muted/30 p-4 font-sans text-xs leading-relaxed text-foreground/85">
                  {shareText}
                </pre>
              </section>
            </div>
          )}
        </div>

        {/* Right Column: Sticky Framed Live Preview */}
        <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <section className="rounded-[28px] border border-border bg-card p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-emerald-500" />
                <h2 className="font-semibold text-sm text-foreground">Xem trước trực tiếp</h2>
              </div>
              <div className="inline-flex rounded-full border border-border bg-muted/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewDevice("mobile")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                    previewDevice === "mobile"
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Smartphone className="size-3.5" />
                  Điện thoại
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice("desktop")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                    previewDevice === "desktop"
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Monitor className="size-3.5" />
                  Máy tính
                </button>
              </div>
            </div>

            {/* Phone Bezel vs Browser Window Chrome */}
            {previewDevice === "mobile" ? (
              <div className="mx-auto max-w-[392px] rounded-[42px] border-[8px] border-[#262024] bg-[#262024] p-1.5 shadow-xl">
                <div className="mx-auto mb-2 mt-1 h-1.5 w-20 rounded-full bg-white/20" />
                <div className="max-h-[640px] overflow-y-auto rounded-[32px]">
                  <AnnouncementCardPreview
                    templateKey={activeDraft.templateKey}
                    templateStyle={activeTemplateStyle}
                    content={activeDraft.content}
                    slug={server.slug}
                    websitePublished={server.websitePublished}
                    compact
                  />
                </div>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-border bg-muted/20 shadow-sm">
                <div className="flex items-center gap-2 border-b border-border bg-muted/50 px-3.5 py-2">
                  <span className="size-2.5 rounded-full bg-rose-300" />
                  <span className="size-2.5 rounded-full bg-amber-300" />
                  <span className="size-2.5 rounded-full bg-emerald-300" />
                  <span className="ml-2 truncate rounded-md bg-white/80 px-2.5 py-0.5 text-[11px] text-muted-foreground">
                    /wedding/{server.slug}/announcement
                  </span>
                </div>
                <div className="max-h-[640px] overflow-y-auto p-2">
                  <AnnouncementCardPreview
                    templateKey={activeDraft.templateKey}
                    templateStyle={activeTemplateStyle}
                    content={activeDraft.content}
                    slug={server.slug}
                    websitePublished={server.websitePublished}
                  />
                </div>
              </div>
            )}

            {/* Instant Share Shortcut Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void handleCopy(publicUrl, "link")}
                className="gap-1.5 text-xs"
              >
                {copiedKey === "link" ? (
                  <Check className="size-3.5 text-emerald-600" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copiedKey === "link" ? "Đã chép link" : "Chép link"}
              </Button>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={exportingFormat !== null}
                  onClick={() => void handleExportPng("post-4-5")}
                  className="gap-1.5 rounded-full text-xs"
                >
                  {exportingFormat === "post-4-5" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Download className="size-3.5" />
                  )}
                  PNG 4:5
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={exportingFormat !== null}
                  onClick={() => void handleExportPng("story-9-16")}
                  className="gap-1.5 rounded-full text-xs"
                >
                  {exportingFormat === "story-9-16" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Download className="size-3.5" />
                  )}
                  Story 9:16
                </Button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
