"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Copy,
  Globe,
  Loader2,
  Monitor,
  Plus,
  RotateCcw,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { ApiError } from "@/core/api/api-error";
import { PageHeader } from "@/shared/components/page-header";
import { ConfirmDialog } from "@/shared/feedback/confirm-dialog";
import { ErrorState } from "@/shared/feedback/error-state";
import { LoadingState } from "@/shared/feedback/loading-state";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/lib/utils";
// eslint-disable-next-line architecture/boundaries -- Admin preview deliberately uses the public announcement renderer so admin and couple previews stay identical.
import {
  AnnouncementCardPreview,
  styleFromTemplateDto,
  type AnnouncementContent,
} from "@/features/weddings";
import {
  adminApi,
  announcementTemplateAdminApi,
  type AdminAnnouncementTemplate,
  type AdminAnnouncementTemplateConfig,
} from "../api/admin.api";

type StatusFilter = "ALL" | "PUBLISHED" | "DRAFT" | "ARCHIVED";

type EditorDraft = {
  id: string | null;
  key: string;
  name: string;
  tagline: string;
  badge: string;
  sortOrder: number;
  config: AdminAnnouncementTemplateConfig;
  version: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  usageCount: number;
};

const SAMPLE_PREVIEW_CONTENT: AnnouncementContent = {
  headline: "Trân trọng báo tin vui",
  coupleNames: "Minh Anh & Quốc Bảo",
  message:
    "Trong niềm hạnh phúc trọn vẹn khi chính thức nên duyên vợ chồng, chúng mình xin gửi lời báo hỷ chân thành đến những người thân thương. Tuy chưa có dịp mời chung vui trực tiếp, những lời chúc phúc ấm áp từ bạn sẽ luôn là kỷ niệm đẹp nhất.",
  ceremonyDateText: "Chủ Nhật, 20 tháng 12 năm 2026",
  coverImageUrl: null,
  galleryImageUrls: [],
  showCeremonyDate: true,
  allowWishes: true,
  showWebsiteLink: false,
  fontPreset: "default",
  photoFrame: "default",
  photoCaption: "Forever starts today",
  showFamilyInfo: true,
  groomFamilyLabel: "Ông Nguyễn Văn A & Bà Trần Thị B",
  brideFamilyLabel: "Ông Lê Văn C & Bà Phạm Thị D",
  ambientEffect: true,
};

const STARTER_CONFIG: AdminAnnouncementTemplateConfig = {
  bgCanvas: "#F8EFEA",
  bgCanvasEnd: "#EAD7CF",
  surfaceCanvas: "#FFFFFF",
  borderCanvas: "#DFC0B6",
  accentCanvas: "#A65363",
  inkCanvas: "#3A2329",
  mutedInkCanvas: "#7E6068",
  envelopeBodyBg: "#F3E1DA",
  envelopeFlapBg: "#E6C9BF",
  particleColor: "#E8A5B4",
  ornamentStyle: "botanical",
  defaultFontPreset: "script",
  defaultPhotoFrame: "rounded",
  isDark: false,
};

const COLOR_FIELDS: Array<{ key: keyof AdminAnnouncementTemplateConfig; label: string }> = [
  { key: "bgCanvas", label: "Nền trên" },
  { key: "bgCanvasEnd", label: "Nền dưới" },
  { key: "surfaceCanvas", label: "Mặt thiệp" },
  { key: "borderCanvas", label: "Đường viền" },
  { key: "accentCanvas", label: "Màu nhấn / Tên" },
  { key: "inkCanvas", label: "Chữ chính" },
  { key: "mutedInkCanvas", label: "Chữ phụ" },
  { key: "envelopeBodyBg", label: "Thân phong bì" },
  { key: "envelopeFlapBg", label: "Nắp phong bì" },
  { key: "particleColor", label: "Hạt lấp lánh" },
];

const ORNAMENT_OPTIONS: Array<{
  value: AdminAnnouncementTemplateConfig["ornamentStyle"];
  label: string;
}> = [
  { value: "palace", label: "Cung đình (Song Hỷ)" },
  { value: "botanical", label: "Hoa lá nét mảnh" },
  { value: "sage", label: "Vườn Xô Thơm" },
  { value: "starlight", label: "Sao ánh kim" },
  { value: "editorial", label: "Tạp chí (Drop Cap)" },
  { value: "cinematic", label: "Điện ảnh tràn khung" },
];

function toDraft(tpl: AdminAnnouncementTemplate): EditorDraft {
  return {
    id: tpl.id,
    key: tpl.key,
    name: tpl.name,
    tagline: tpl.tagline,
    badge: tpl.badge,
    sortOrder: tpl.sortOrder,
    config: { ...tpl.config },
    version: tpl.version,
    status: tpl.status,
    usageCount: tpl.usageCount,
  };
}

function statusPill(status: AdminAnnouncementTemplate["status"]) {
  if (status === "PUBLISHED") {
    return { label: "Đang xuất bản", className: "bg-emerald-500/15 text-emerald-800" };
  }
  if (status === "ARCHIVED") {
    return { label: "Đã lưu trữ", className: "bg-amber-500/15 text-amber-800" };
  }
  return { label: "Bản nháp", className: "bg-muted text-muted-foreground" };
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message || "Không thể hoàn tất thao tác.";
  return "Không thể hoàn tất thao tác. Vui lòng thử lại.";
}

export function AdminAnnouncementTemplates() {
  const { api } = useRuntime();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | "NEW" | null>(null);
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [previewDevice, setPreviewDevice] = useState<"mobile" | "desktop">("mobile");
  const [notice, setNotice] = useState("");
  const [errorBanner, setErrorBanner] = useState("");

  const permissionsQuery = useQuery({
    queryKey: ["admin-my-permissions"],
    queryFn: ({ signal }) => adminApi.myPermissions(api, signal),
    staleTime: 60_000,
  });
  const canManage = permissionsQuery.data?.includes("ADMIN_TEMPLATES_MANAGE") ?? false;

  const listQuery = useQuery({
    queryKey: ["admin-announcement-templates"],
    queryFn: ({ signal }) => announcementTemplateAdminApi.list(api, signal),
  });

  const templates = useMemo(() => listQuery.data ?? [], [listQuery.data]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((item) => {
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q) ||
        item.tagline.toLowerCase().includes(q)
      );
    });
  }, [templates, statusFilter, search]);

  const activeDraft: EditorDraft | null = useMemo(() => {
    if (draft) return draft;
    if (selectedId && selectedId !== "NEW") {
      const found = templates.find((item) => item.id === selectedId);
      if (found) return toDraft(found);
    }
    const first = templates[0];
    return first ? toDraft(first) : null;
  }, [draft, selectedId, templates]);

  const selectTemplate = (tpl: AdminAnnouncementTemplate) => {
    setSelectedId(tpl.id);
    setDraft(toDraft(tpl));
    setNotice("");
    setErrorBanner("");
  };

  const startCreate = (from?: EditorDraft) => {
    const nextOrder = templates.reduce((max, item) => Math.max(max, item.sortOrder), 0) + 1;
    setSelectedId("NEW");
    setDraft({
      id: null,
      key: from ? `${from.key}-copy` : "",
      name: from ? `${from.name} (Bản sao)` : "",
      tagline: from ? from.tagline : "Thiết kế báo hỷ tinh tế cho cặp đôi",
      badge: "Mới",
      sortOrder: nextOrder,
      config: from ? { ...from.config } : { ...STARTER_CONFIG },
      version: 1,
      status: "DRAFT",
      usageCount: 0,
    });
    setNotice("");
    setErrorBanner("");
  };

  const refreshAndSelect = async (saved: AdminAnnouncementTemplate, message: string) => {
    await queryClient.invalidateQueries({ queryKey: ["admin-announcement-templates"] });
    await queryClient.invalidateQueries({ queryKey: ["public-announcement-templates"] });
    setSelectedId(saved.id);
    setDraft(toDraft(saved));
    setErrorBanner("");
    setNotice(message);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!activeDraft) throw new Error("No active draft");
      if (activeDraft.id === null) {
        return announcementTemplateAdminApi.create(api, {
          key: activeDraft.key,
          name: activeDraft.name,
          tagline: activeDraft.tagline,
          badge: activeDraft.badge,
          sortOrder: activeDraft.sortOrder,
          config: activeDraft.config,
        });
      }
      return announcementTemplateAdminApi.update(api, activeDraft.id, {
        name: activeDraft.name,
        tagline: activeDraft.tagline,
        badge: activeDraft.badge,
        sortOrder: activeDraft.sortOrder,
        config: activeDraft.config,
        expectedVersion: activeDraft.version,
      });
    },
    onSuccess: (saved) =>
      void refreshAndSelect(
        saved,
        activeDraft?.id === null
          ? "Đã tạo mẫu Thông báo hỷ mới ở trạng thái Bản nháp."
          : "Đã lưu thay đổi mẫu Thông báo hỷ.",
      ),
    onError: (err) => setErrorBanner(errorText(err)),
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      if (!activeDraft || !activeDraft.id) throw new Error("Save template first");
      return announcementTemplateAdminApi.publish(api, activeDraft.id, activeDraft.version);
    },
    onSuccess: (saved) =>
      void refreshAndSelect(
        saved,
        "Đã xuất bản mẫu! Toàn bộ chủ tiệc có thể chọn và xuất PNG với mẫu này ngay bây giờ.",
      ),
    onError: (err) => setErrorBanner(errorText(err)),
  });

  const archiveMutation = useMutation({
    mutationFn: async (archive: boolean) => {
      if (!activeDraft || !activeDraft.id) throw new Error("Missing template");
      return archive
        ? announcementTemplateAdminApi.archive(api, activeDraft.id, activeDraft.version)
        : announcementTemplateAdminApi.unarchive(api, activeDraft.id, activeDraft.version);
    },
    onSuccess: (saved, archive) =>
      void refreshAndSelect(
        saved,
        archive
          ? "Đã lưu trữ mẫu (ẩn khỏi danh sách chọn mới, không ảnh hưởng đám cưới đang dùng)."
          : "Đã khôi phục mẫu về Bản nháp.",
      ),
    onError: (err) => setErrorBanner(errorText(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!activeDraft || !activeDraft.id) throw new Error("Missing template");
      await announcementTemplateAdminApi.remove(api, activeDraft.id, activeDraft.version);
    },
    onSuccess: async () => {
      setDraft(null);
      setSelectedId(null);
      setErrorBanner("");
      setNotice("Đã xóa mẫu Thông báo hỷ.");
      await queryClient.invalidateQueries({ queryKey: ["admin-announcement-templates"] });
      await queryClient.invalidateQueries({ queryKey: ["public-announcement-templates"] });
    },
    onError: (err) => {
      setErrorBanner(errorText(err));
    },
  });

  const previewStyle = useMemo(() => {
    if (!activeDraft) return undefined;
    return styleFromTemplateDto({
      key: activeDraft.key || "custom-preview",
      name: activeDraft.name || "Mẫu mới",
      tagline: activeDraft.tagline,
      badge: activeDraft.badge,
      sortOrder: activeDraft.sortOrder,
      config: activeDraft.config,
    });
  }, [activeDraft]);

  const busy =
    saveMutation.isPending ||
    publishMutation.isPending ||
    archiveMutation.isPending ||
    deleteMutation.isPending;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="Mẫu Thông báo hỷ"
          description="Quản lý thư viện màu sắc, họa tiết và bố cục cho trang Thông báo hỷ & ảnh PNG xuất ra."
        />
        {canManage && (
          <Button onClick={() => startCreate()} className="gap-1.5 rounded-full">
            <Plus className="size-4" />
            Tạo mẫu mới
          </Button>
        )}
      </div>

      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}
      {errorBanner && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {errorBanner}
        </div>
      )}

      {listQuery.isPending && <LoadingState label="Đang tải thư viện mẫu Thông báo hỷ..." />}
      {listQuery.isError && (
        <ErrorState error={listQuery.error} retry={() => void listQuery.refetch()} />
      )}

      {listQuery.data && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
          {/* Left Column: Template Catalog List */}
          <section className="space-y-4 rounded-3xl border border-border bg-card p-4 shadow-xs self-start">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo tên hoặc mã mẫu..."
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: "ALL", label: `Tất cả (${templates.length})` },
                  {
                    key: "PUBLISHED",
                    label: `Xuất bản (${templates.filter((t) => t.status === "PUBLISHED").length})`,
                  },
                  {
                    key: "DRAFT",
                    label: `Nháp (${templates.filter((t) => t.status === "DRAFT").length})`,
                  },
                  {
                    key: "ARCHIVED",
                    label: `Lưu trữ (${templates.filter((t) => t.status === "ARCHIVED").length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                    statusFilter === tab.key
                      ? "border-primary-hover bg-primary/15 text-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="max-h-[620px] space-y-2.5 overflow-y-auto pr-1">
              {filtered.map((tpl) => {
                const selected = activeDraft?.id === tpl.id;
                const pill = statusPill(tpl.status);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => selectTemplate(tpl)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-all",
                      selected
                        ? "border-primary-hover bg-primary/8 ring-2 ring-primary/20"
                        : "border-border bg-background/60 hover:border-primary/40",
                    )}
                  >
                    <div
                      className="flex h-14 w-10 shrink-0 items-center justify-center rounded-xl border p-1"
                      style={{
                        background: `linear-gradient(160deg, ${tpl.config.bgCanvas}, ${tpl.config.bgCanvasEnd})`,
                        borderColor: tpl.config.borderCanvas,
                      }}
                    >
                      <div
                        className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-md border"
                        style={{
                          backgroundColor: tpl.config.surfaceCanvas,
                          borderColor: tpl.config.borderCanvas,
                        }}
                      >
                        <span
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: tpl.config.accentCanvas }}
                        />
                        <span
                          className="h-0.5 w-4 rounded-full"
                          style={{ backgroundColor: tpl.config.inkCanvas }}
                        />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {tpl.name}
                        </span>
                        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium", pill.className)}>
                          {pill.label}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {tpl.key} · #{tpl.sortOrder} · {tpl.usageCount} đám cưới
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right Column: Editor + Live Preview */}
          {activeDraft && (
            <div className="grid grid-cols-1 gap-6 2xl:grid-cols-[minmax(0,1fr)_410px]">
              {/* Configuration Form */}
              <section className="space-y-5 rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-semibold text-lg text-foreground">
                        {activeDraft.id === null ? "Tạo mẫu mới" : activeDraft.name}
                      </h2>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-xs font-medium",
                          statusPill(activeDraft.status).className,
                        )}
                      >
                        {statusPill(activeDraft.status).label}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {activeDraft.id === null
                        ? "Nhập mã key và tinh chỉnh màu sắc trước khi lưu."
                        : `Phiên bản v${activeDraft.version} · ${activeDraft.usageCount} đám cưới đang dùng`}
                    </p>
                  </div>

                  {canManage && (
                    <div className="flex flex-wrap items-center gap-2">
                      {activeDraft.id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => startCreate(activeDraft)}
                          className="gap-1.5"
                        >
                          <Copy className="size-3.5" />
                          Nhân bản
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => saveMutation.mutate()}
                        className="gap-1.5"
                      >
                        {saveMutation.isPending ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Save className="size-3.5" />
                        )}
                        Lưu
                      </Button>
                      {activeDraft.id && activeDraft.status === "DRAFT" && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() => publishMutation.mutate()}
                          className="gap-1.5"
                        >
                          <Globe className="size-3.5" />
                          Xuất bản
                        </Button>
                      )}
                      {activeDraft.id && activeDraft.status !== "ARCHIVED" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => archiveMutation.mutate(true)}
                          className="gap-1.5"
                        >
                          <Archive className="size-3.5" />
                          Lưu trữ
                        </Button>
                      )}
                      {activeDraft.id && activeDraft.status === "ARCHIVED" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => archiveMutation.mutate(false)}
                          className="gap-1.5"
                        >
                          <RotateCcw className="size-3.5" />
                          Khôi phục
                        </Button>
                      )}
                      {activeDraft.id && (
                        <ConfirmDialog
                          title="Xóa mẫu Thông báo hỷ?"
                          description={`Mẫu "${activeDraft.name}" sẽ bị xóa vĩnh viễn khỏi thư viện Admin.`}
                          confirmLabel="Xóa mẫu"
                          cancelLabel="Hủy"
                          onConfirm={() => deleteMutation.mutate()}
                          trigger={
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={busy || activeDraft.usageCount > 0}
                              title={
                                activeDraft.usageCount > 0
                                  ? "Mẫu đang có đám cưới sử dụng, hãy lưu trữ thay vì xóa."
                                  : "Xóa vĩnh viễn mẫu này"
                              }
                              className="gap-1.5"
                            >
                              <Trash2 className="size-3.5" />
                              Xóa
                            </Button>
                          }
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* Metadata */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Mã mẫu (key)</label>
                    <Input
                      value={activeDraft.key}
                      disabled={!canManage || activeDraft.id !== null}
                      onChange={(e) => setDraft({ ...activeDraft, key: e.target.value })}
                      placeholder="vd: lavender-silk"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Tên hiển thị</label>
                    <Input
                      value={activeDraft.name}
                      disabled={!canManage}
                      onChange={(e) => setDraft({ ...activeDraft, name: e.target.value })}
                      placeholder="Lụa Tím Oải Hương"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs font-medium text-foreground">Mô tả ngắn</label>
                    <Input
                      value={activeDraft.tagline}
                      disabled={!canManage}
                      onChange={(e) => setDraft({ ...activeDraft, tagline: e.target.value })}
                      placeholder="Sắc tím dịu nhẹ, tinh tế và lãng mạn"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Nhãn (badge)</label>
                    <Input
                      value={activeDraft.badge}
                      disabled={!canManage}
                      onChange={(e) => setDraft({ ...activeDraft, badge: e.target.value })}
                      placeholder="Mới / Phổ biến / Editorial"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Thứ tự hiển thị</label>
                    <Input
                      type="number"
                      min={0}
                      max={9999}
                      disabled={!canManage}
                      value={activeDraft.sortOrder}
                      onChange={(e) =>
                        setDraft({
                          ...activeDraft,
                          sortOrder: Number.parseInt(e.target.value || "0", 10) || 0,
                        })
                      }
                    />
                  </div>
                </div>

                {/* Style & Defaults */}
                <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Bộ họa tiết</label>
                    <select
                      disabled={!canManage}
                      value={activeDraft.config.ornamentStyle}
                      onChange={(e) =>
                        setDraft({
                          ...activeDraft,
                          config: {
                            ...activeDraft.config,
                            ornamentStyle: e.target
                              .value as AdminAnnouncementTemplateConfig["ornamentStyle"],
                          },
                        })
                      }
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      {ORNAMENT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Font mặc định</label>
                    <select
                      disabled={!canManage}
                      value={activeDraft.config.defaultFontPreset}
                      onChange={(e) =>
                        setDraft({
                          ...activeDraft,
                          config: {
                            ...activeDraft.config,
                            defaultFontPreset: e.target
                              .value as AdminAnnouncementTemplateConfig["defaultFontPreset"],
                          },
                        })
                      }
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      <option value="script">Thư pháp (Great Vibes)</option>
                      <option value="classic">Cổ điển (Noto Serif)</option>
                      <option value="modern">Hiện đại (Be Vietnam Pro)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Khung ảnh mặc định</label>
                    <select
                      disabled={!canManage}
                      value={activeDraft.config.defaultPhotoFrame}
                      onChange={(e) =>
                        setDraft({
                          ...activeDraft,
                          config: {
                            ...activeDraft.config,
                            defaultPhotoFrame: e.target
                              .value as AdminAnnouncementTemplateConfig["defaultPhotoFrame"],
                          },
                        })
                      }
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      <option value="arch">Vòm cưới</option>
                      <option value="rounded">Bo góc</option>
                      <option value="polaroid">Polaroid</option>
                      <option value="cinematic">Tràn viền</option>
                    </select>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={activeDraft.config.isDark}
                    onChange={(e) =>
                      setDraft({
                        ...activeDraft,
                        config: { ...activeDraft.config, isDark: e.target.checked },
                      })
                    }
                    className="size-4 rounded border-border accent-primary"
                  />
                  Mẫu nền tối (Dark theme — tự chỉnh màu chữ sáng trên phong bì & thẻ kính mờ)
                </label>

                {/* Color Palette Pickers */}
                <div className="space-y-3 border-t border-border pt-4">
                  <div className="flex items-center gap-2">
                    <Sparkles className="size-4 text-primary-hover" />
                    <h3 className="text-sm font-semibold text-foreground">Bảng màu thiết kế</h3>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {COLOR_FIELDS.map(({ key, label }) => {
                      const val = String(activeDraft.config[key]);
                      return (
                        <div
                          key={key}
                          className="space-y-1 rounded-xl border border-border bg-background/60 p-2"
                        >
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {label}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              disabled={!canManage}
                              value={/^#[0-9A-Fa-f]{6}$/.test(val) ? val : "#FFFFFF"}
                              onChange={(e) =>
                                setDraft({
                                  ...activeDraft,
                                  config: {
                                    ...activeDraft.config,
                                    [key]: e.target.value.toUpperCase(),
                                  },
                                })
                              }
                              className="h-7 w-7 shrink-0 cursor-pointer rounded border border-border bg-transparent p-0"
                            />
                            <input
                              type="text"
                              disabled={!canManage}
                              maxLength={7}
                              value={val}
                              onChange={(e) =>
                                setDraft({
                                  ...activeDraft,
                                  config: {
                                    ...activeDraft.config,
                                    [key]: e.target.value.toUpperCase(),
                                  },
                                })
                              }
                              className="min-w-0 flex-1 rounded-md border border-border bg-card px-1.5 py-1 text-[11px] font-mono"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Live Preview */}
              <section className="space-y-3 rounded-3xl border border-border bg-card p-4 shadow-xs self-start xl:sticky xl:top-20">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground">Xem trước trực tiếp</h3>
                  <div className="inline-flex rounded-full border border-border bg-muted/40 p-0.5">
                    <button
                      type="button"
                      onClick={() => setPreviewDevice("mobile")}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium",
                        previewDevice === "mobile"
                          ? "bg-card text-foreground shadow-2xs"
                          : "text-muted-foreground",
                      )}
                    >
                      <Smartphone className="size-3.5" />
                      Mobile
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDevice("desktop")}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium",
                        previewDevice === "desktop"
                          ? "bg-card text-foreground shadow-2xs"
                          : "text-muted-foreground",
                      )}
                    >
                      <Monitor className="size-3.5" />
                      Web
                    </button>
                  </div>
                </div>
                <div className={cn("mx-auto", previewDevice === "mobile" ? "max-w-[360px]" : "w-full")}>
                  <AnnouncementCardPreview
                    templateKey={activeDraft.key || "classic-red"}
                    templateStyle={previewStyle}
                    content={SAMPLE_PREVIEW_CONTENT}
                    compact={previewDevice === "mobile"}
                  />
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
