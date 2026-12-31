"use client";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { invitationWorkspaceBase, invitationStorageScope } from "@/shared/lib/invitation-scope";
import { ApiError } from "@/core/api/api-error";
import { GiftSettingsPanel, GiftPreviewPanel } from "@/features/gifts";
import { AuthGuard, useCurrentUser } from "@/features/auth";
import { WeddingAccessProvider } from "@/features/weddings";
import { InvitationWording } from "@/features/guests";
import { listPublicTemplates } from "@/features/public";
import {
  TemplateStudio,
  ImportedStudio,
  getInvitationDesign,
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
import { StudioModeTabs } from "./studio-mode-tabs";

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
            modeTabs={<StudioModeTabs weddingId={weddingId} mode="online" />}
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
  const [initial, setInitial] = useState(
    props.initialDocument ??
      (!props.initialTemplate &&
      snapshot.document &&
      (!props.importMode || snapshot.document.kind === "IMPORTED")
        ? JSON.stringify(snapshot.document)
        : undefined),
  );
  const [generation, setGeneration] = useState(0);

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
    void cache.invalidateQueries({ queryKey: ["print-design", weddingId] });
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
    void cache.invalidateQueries({ queryKey: ["print-design", weddingId] });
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
    void cache.invalidateQueries({ queryKey: ["print-design", weddingId] });
  }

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
        bindingContext={snapshot.bindingContext}
        giftPreview={(settings) => <GiftPreviewPanel settings={settings} weddingId={weddingId} />}
        giftPanel={({ value, onChange }) => (
          <GiftSettingsPanel value={value} onChange={onChange} weddingId={weddingId} />
        )}
        key={generation}
        {...props}
        resolvedMusic={props.initialTemplate ? props.resolvedMusic : snapshot.music}
        onUploadImage={async (file) => {
          const media = await uploadWeddingMedia(api, weddingId, file);
          void cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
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
