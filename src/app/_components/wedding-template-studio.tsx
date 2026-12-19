"use client";
import Link from "next/link";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { invitationWorkspaceBase, invitationStorageScope } from "@/shared/lib/invitation-scope";
import { ApiError } from "@/core/api/api-error";
import { GiftSettingsPanel, GiftPreviewPanel } from "@/features/gifts";
import { AuthGuard, useCurrentUser } from "@/features/auth";
import { WeddingAccessProvider, receptionPath } from "@/features/weddings";
import { InvitationWording, listPlanningGuests } from "@/features/guests";
import { listPublicTemplates } from "@/features/public";
import { listReceptions, receptionDisplayName, receptionKeys } from "@/shared/api/receptions";
import {
  TemplateStudio,
  ImportedStudio,
  getInvitationDesign,
  getResolvedInvitationPreview,
  saveInvitationDesign,
  publishInvitationDesign,
  unpublishInvitationDesign,
  parseStudioDocument,
  resolveInvitationDocument,
} from "@/features/template-studio";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { SessionLoading } from "@/shared/feedback/session-loading";
import { ErrorState } from "@/shared/feedback/error-state";
import { usePermission } from "@/shared/components/permission-guard";
import { PermissionGuard } from "@/shared/components/permission-guard";
import { EmptyState } from "@/shared/feedback/empty-state";
import { listWeddingMedia, mediaUrl, uploadWeddingMedia } from "@/features/weddings";
import { useTranslation } from "react-i18next";

// Compose the guest management panel and design editor here to preserve feature boundaries.
export function WeddingTemplateStudio({
  weddingId,
  template,
  preview = false,
  wording = false,
  imported = false,
}: {
  weddingId: string;
  template?: string;
  preview?: boolean;
  wording?: boolean;
  imported?: boolean;
}) {
  const scope = useReceptionScope();
  const { t } = useTranslation("screens");
  return (
    <AuthGuard>
      <WeddingAccessProvider weddingId={weddingId}>
        <PermissionGuard
          permission="WEDDING_EDIT"
          fallback={
            <EmptyState
              title={t("studioAccessDenied")}
              description={t("studioAccessDescription")}
            />
          }
        >
          <ConnectedStudio
            weddingId={weddingId}
            importMode={imported}
            initialTemplate={template ?? false}
            initialPreview={preview}
            initialWording={wording}
            backHref={
              scope
                ? `${invitationWorkspaceBase(weddingId, scope)}/invitations`
                : `/weddings/${encodeURIComponent(weddingId)}/invitations`
            }
            wordingPanel={({ onPreview }) => (
              <PermissionGuard
                permission="INVITATION_SEND"
                fallback={<p>{t("invitationPermissionRequired")}</p>}
              >
                <InvitationWording weddingId={weddingId} compact onPreview={onPreview} />
              </PermissionGuard>
            )}
          />
        </PermissionGuard>
      </WeddingAccessProvider>
    </AuthGuard>
  );
}

function ConnectedStudio({
  weddingId,
  ...props
}: { weddingId: string } & React.ComponentProps<typeof TemplateStudio>) {
  const { api } = useRuntime();
  const key = ["invitation-design", weddingId];
  const design = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  const templateRequested = typeof props.initialTemplate === "string";
  const templates = useQuery({
    queryKey: ["public-templates"],
    queryFn: ({ signal }) => listPublicTemplates(api, signal),
    enabled: templateRequested,
  });
  if (design.isPending) return <SessionLoading />;
  if (design.isError)
    return <ErrorState error={design.error} retry={() => void design.refetch()} />;
  if (templateRequested && templates.isPending) return <SessionLoading />;
  if (templateRequested && templates.isError)
    return <ErrorState error={templates.error} retry={() => void templates.refetch()} />;
  const selected = templates.data?.find((template) => template.slug === props.initialTemplate);
  if (templateRequested && !selected)
    return (
      <ErrorState
        error={new Error("Template is unavailable.")}
        retry={() => void templates.refetch()}
      />
    );
  let templateDocument: string | undefined;
  try {
    if (selected)
      templateDocument = JSON.stringify({
        ...resolveInvitationDocument(parseStudioDocument(selected.configurationJson)),
        templateId: selected.slug,
      });
  } catch (error) {
    return <ErrorState error={error} retry={() => void templates.refetch()} />;
  }
  return (
    <StudioSession
      key={`${weddingId}:${selected?.id ?? "saved"}`}
      weddingId={weddingId}
      snapshot={design.data}
      {...props}
      initialDocument={templateDocument}
      resolvedMusic={selected?.music}
    />
  );
}

function StudioSession({
  weddingId,
  snapshot,
  ...props
}: {
  weddingId: string;
  snapshot: Awaited<ReturnType<typeof getInvitationDesign>>;
} & React.ComponentProps<typeof TemplateStudio>) {
  const scope = useReceptionScope();
  const { t } = useTranslation("screens");
  const { api } = useRuntime();
  const { can, isOwner } = usePermission();
  const { user } = useCurrentUser();
  const cache = useQueryClient();
  const [version, setVersion] = useState(snapshot.version);
  const [isPublished, setIsPublished] = useState(snapshot.status === "PUBLISHED");
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState(
    snapshot.hasUnpublishedChanges,
  );
  const [previewReceptionId, setPreviewReceptionId] = useState<string>(scope?.receptionId ?? "");
  const [previewGuestId, setPreviewGuestId] = useState<string>("");
  const [initial, setInitial] = useState(
    props.initialDocument ??
      (!props.initialTemplate &&
      snapshot.document &&
      (!props.importMode || snapshot.document.kind === "IMPORTED")
        ? JSON.stringify(snapshot.document)
        : undefined),
  );
  const [generation, setGeneration] = useState(0);

  const receptionsQuery = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: !scope,
  });
  const activeReceptions = (receptionsQuery.data ?? []).filter((r) => r.status === "ACTIVE");
  const effectivePreviewReceptionId =
    scope?.receptionId ??
    (previewReceptionId && activeReceptions.some((r) => r.id === previewReceptionId)
      ? previewReceptionId
      : (activeReceptions[0]?.id ?? ""));

  const canViewGuests = can("GUEST_VIEW");
  const guestsQuery = useQuery({
    queryKey: ["studio-preview-guests", weddingId, effectivePreviewReceptionId],
    queryFn: ({ signal }) =>
      listPlanningGuests(api, weddingId, 1, "", signal, false, {
        receptionId: scope ? undefined : effectivePreviewReceptionId,
      }),
    enabled: Boolean(effectivePreviewReceptionId) && canViewGuests,
  });

  const resolvedPreviewQuery = useQuery({
    queryKey: [
      "studio-resolved-preview",
      weddingId,
      effectivePreviewReceptionId || "sample",
      previewGuestId || "default",
    ],
    queryFn: ({ signal }) =>
      getResolvedInvitationPreview(
        api,
        weddingId,
        {
          receptionId: scope ? undefined : effectivePreviewReceptionId || null,
          guestId: previewGuestId || null,
        },
        signal,
      ),
  });

  const liveBindingContext =
    resolvedPreviewQuery.data?.bindingContext ?? snapshot.bindingContext ?? null;
  const missingSetupFields = liveBindingContext?.missingSetupFields ?? [];

  const remoteChanged = version !== snapshot.version;
  const designKey = ["invitation-design", weddingId];
  function acceptDesign(design: typeof snapshot) {
    setVersion(design.version);
    setIsPublished(design.status === "PUBLISHED");
    setHasUnpublishedChanges(design.hasUnpublishedChanges);
    cache.setQueryData(designKey, design);
  }

  async function saveDraft(serialized: string) {
    let saved;
    try {
      saved = await saveInvitationDesign(api, weddingId, version, serialized);
    } catch (error) {
      if (error instanceof ApiError && error.backendCode === "INVITATION_GIFT_ACCOUNT_NOT_LINKED")
        throw new Error(
          "Hộp quà mừng: tài khoản đã chọn chưa liên kết hoặc không còn khả dụng. Liên kết ngân hàng hoặc chọn QR có sẵn rồi thử lại.",
        );
      if (
        error instanceof ApiError &&
        error.backendCode === "INVITATION_GIFT_CONFIGURATION_REQUIRED"
      )
        throw new Error(
          "Hộp quà mừng chưa được cấu hình. Thêm ít nhất một mã QR hoặc ẩn widget trước khi lưu hoặc xuất bản.",
        );
      if (error instanceof ApiError && error.backendCode === "INVITATION_GIFT_BANK_INVALID")
        throw new Error(
          "Ngân hàng đã chọn không có trong danh sách VietQR hiện tại. Vui lòng chọn lại ngân hàng trong cấu hình hộp quà.",
        );
      if (error instanceof ApiError && error.backendCode === "BANK_DIRECTORY_UNAVAILABLE")
        throw new Error("Chưa tải được danh sách ngân hàng. Vui lòng thử lại sau.");
      throw error;
    }
    acceptDesign(saved);
    void cache.invalidateQueries({ queryKey: ["invitation-design-overview", weddingId] });
    void cache.invalidateQueries({ queryKey: ["printed-card-reception-design", weddingId] });
    return saved;
  }

  async function publishDesign(serialized: string) {
    const saved = await saveDraft(serialized);
    let published;
    try {
      published = await publishInvitationDesign(
        api,
        weddingId,
        saved.version,
        saved.wordingVersion,
      );
    } catch {
      throw new Error(t("studioDraftSavedPublishFailed"));
    }
    acceptDesign(published);
    void cache.invalidateQueries({ queryKey: ["invitation-design-overview", weddingId] });
    void cache.invalidateQueries({ queryKey: ["printed-card-reception-design", weddingId] });
    void cache.invalidateQueries({ queryKey: ["printed-card-design-preview", weddingId] });
  }

  async function publishSavedDesign() {
    let published;
    try {
      published = await publishInvitationDesign(api, weddingId, version, snapshot.wordingVersion);
    } catch {
      throw new Error(t("studioDraftSavedPublishFailed"));
    }
    acceptDesign(published);
    void cache.invalidateQueries({ queryKey: ["invitation-design-overview", weddingId] });
    void cache.invalidateQueries({ queryKey: ["printed-card-reception-design", weddingId] });
    void cache.invalidateQueries({ queryKey: ["printed-card-design-preview", weddingId] });
  }

  async function unpublishDesign() {
    let unpublished;
    try {
      unpublished = await unpublishInvitationDesign(api, weddingId, version);
    } catch (error) {
      if (error instanceof ApiError)
        throw new Error(error.message || t("studioDraftSavedPublishFailed"));
      throw new Error(t("studioDraftSavedPublishFailed"));
    }
    acceptDesign(unpublished);
    void cache.invalidateQueries({ queryKey: ["invitation-design-overview", weddingId] });
    void cache.invalidateQueries({ queryKey: ["printed-card-reception-design", weddingId] });
    void cache.invalidateQueries({ queryKey: ["printed-card-design-preview", weddingId] });
  }

  const previewToolbar = (
    <div
      data-testid="studio-binding-bar"
      className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-50/60 px-4 py-2 text-xs text-foreground"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">
          {scope ? `Thiết kế riêng · ${scope.name ?? "Buổi tiệc"}` : "Mẫu thiệp chung"}
        </span>
        {liveBindingContext?.isIllustrativeSample && (
          <span
            data-testid="studio-illustrative-badge"
            className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 font-medium text-amber-900"
          >
            {liveBindingContext.sampleNotice ?? "Dữ liệu minh họa mẫu (chưa có buổi tiệc thật)"}
          </span>
        )}
        {!liveBindingContext?.isIllustrativeSample && missingSetupFields.length > 0 && (
          <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-amber-900">
            Buổi tiệc thiếu thông tin hiển thị (
            {missingSetupFields
              .map((f) =>
                f === "startsAt"
                  ? "ngày giờ"
                  : f === "venueName"
                    ? "địa điểm"
                    : f === "venueAddress"
                      ? "địa chỉ"
                      : f,
              )
              .join(", ")}
            ) ·{" "}
            <Link
              href={receptionPath(weddingId, effectivePreviewReceptionId || undefined)}
              className="font-semibold underline"
            >
              Bổ sung tại Thông tin tiệc
            </Link>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!scope && activeReceptions.length > 0 && (
          <label className="flex items-center gap-1.5">
            <span className="text-muted-foreground">Xem thử tiệc:</span>
            <select
              aria-label="Xem thử buổi tiệc"
              className="rounded border bg-background px-2 py-1 text-xs"
              value={effectivePreviewReceptionId}
              onChange={(e) => {
                setPreviewReceptionId(e.target.value);
                setPreviewGuestId("");
              }}
            >
              {activeReceptions.map((rec) => (
                <option key={rec.id} value={rec.id}>
                  {receptionDisplayName(rec)}
                </option>
              ))}
            </select>
          </label>
        )}
        {effectivePreviewReceptionId && canViewGuests && (
          <label className="flex items-center gap-1.5">
            <span className="text-muted-foreground">Khách xem thử:</span>
            <select
              aria-label="Khách xem thử"
              className="rounded border bg-background px-2 py-1 text-xs"
              value={previewGuestId}
              onChange={(e) => setPreviewGuestId(e.target.value)}
            >
              <option value="">Mặc định (Quý khách)</option>
              {(guestsQuery.data?.items ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.honorific ? `${g.honorific} ` : ""}
                  {g.recipientName}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  );

  const Studio =
    props.importMode || (initial && JSON.parse(initial).kind === "IMPORTED")
      ? ImportedStudio
      : TemplateStudio;
  return (
    <>
      {remoteChanged && (
        <div
          role="alert"
          className="fixed left-1/2 top-20 z-[100] w-[min(90vw,650px)] -translate-x-1/2 rounded-xl border border-amber-500 bg-amber-50 p-4 text-sm text-amber-950 shadow-lg"
        >
          {t("studioConflict")}
          <button
            className="ml-2 underline"
            onClick={() => {
              setVersion(snapshot.version);
              setIsPublished(snapshot.status === "PUBLISHED");
              setHasUnpublishedChanges(snapshot.hasUnpublishedChanges);
              setInitial(snapshot.document ? JSON.stringify(snapshot.document) : undefined);
              setGeneration((value) => value + 1);
            }}
          >
            {t("studioReloadDiscard")}
          </button>
        </div>
      )}
      <Studio
        weddingId={weddingId}
        bindingContext={liveBindingContext}
        previewBanner={previewToolbar}
        giftPreview={(settings) => <GiftPreviewPanel settings={settings} weddingId={weddingId} />}
        giftPanel={({ value, onChange }) => (
          <GiftSettingsPanel value={value} onChange={onChange} weddingId={weddingId} />
        )}
        key={generation}
        {...props}
        resolvedMusic={props.initialTemplate ? props.resolvedMusic : snapshot.music}
        onUploadImage={async (file) => {
          const media = await uploadWeddingMedia(api, weddingId, file);
          return { src: mediaUrl(media.url) ?? media.url, name: file.name };
        }}
        loadImages={async () =>
          (await listWeddingMedia(api, weddingId)).map((media) => ({
            src: mediaUrl(media.url) ?? media.url,
            name: t("uploadedPhoto", { id: media.id.slice(0, 8) }),
          }))
        }
        initialDocument={initial}
        backup={user ? { scope: invitationStorageScope(user.id, weddingId, scope) } : undefined}
        onSave={
          can("INVITATION_SEND")
            ? async (serialized) => {
                await saveDraft(serialized);
              }
            : undefined
        }
        onPublish={isOwner ? publishDesign : undefined}
        onPublishSaved={isOwner ? publishSavedDesign : undefined}
        onUnpublish={isOwner ? unpublishDesign : undefined}
        isPublished={isPublished}
        hasUnpublishedChanges={hasUnpublishedChanges}
      />
    </>
  );
}
