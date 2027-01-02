"use client";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { invitationWorkspaceBase } from "@/shared/lib/invitation-scope";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import {
  ChevronRight,
  EyeOff,
  ImageIcon,
  Layers,
  LayoutTemplate,
  MailOpen,
  Pencil,
  RotateCcw,
  Upload,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { LoadingState } from "@/shared/feedback/loading-state";
import { ErrorState } from "@/shared/feedback/error-state";
import {
  getInvitationDesign,
  getInvitationDesignOverview,
  publishInvitationDesign,
  setReceptionDesignMode,
  unpublishInvitationDesign,
} from "../api/design.api";
import { InvitationBindingReactContext } from "./invitation-binding-context";
import { TemplateThumbnail } from "./template-thumbnail";
import { InvitationCover } from "./invitation-cover";
import { findTemplate } from "../templates/catalog";

export function SavedInvitation({
  weddingId,
  plain = false,
}: {
  weddingId: string;
  plain?: boolean;
}) {
  const scope = useReceptionScope();
  const base = invitationWorkspaceBase(weddingId, scope);
  const { t } = useTranslation("invitations");
  const { api } = useRuntime();
  const { can, isOwner } = usePermission();
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [startOpen, setStartOpen] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [selectivePublishOpen, setSelectivePublishOpen] = useState(false);
  const [selectedReceptionIds, setSelectedReceptionIds] = useState<string[]>([]);
  const [switchSharedOpen, setSwitchSharedOpen] = useState(false);

  const design = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  const overview = useQuery({
    queryKey: ["invitation-design-overview", weddingId],
    queryFn: ({ signal }) => getInvitationDesignOverview(api, weddingId, signal),
    enabled: !scope && isOwner,
  });

  if (design.isPending) return <LoadingState label={t("saved.loading")} />;
  if (design.isError)
    return <ErrorState error={design.error} retry={() => void design.refetch()} />;

  const sharedReceptions = (overview.data?.receptions ?? []).filter(
    (r) => r.designMode === "SHARED",
  );
  const customReceptions = (overview.data?.receptions ?? []).filter(
    (r) => r.designMode === "CUSTOM",
  );

  async function executePublish(targetReceptionIds?: string[] | null) {
    if (!design.data) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await publishInvitationDesign(
        api,
        weddingId,
        design.data.version,
        design.data.wordingVersion,
        targetReceptionIds,
      );
      cache.setQueryData(["invitation-design", weddingId], result);
      void cache.invalidateQueries({ queryKey: ["invitation-design-overview", weddingId] });
      void cache.invalidateQueries({ queryKey: ["printed-card-reception-design", weddingId] });
      void cache.invalidateQueries({ queryKey: ["print-design", weddingId] });
      setSelectivePublishOpen(false);
      setMessage(t("saved.publishSuccess"));
    } catch {
      setMessage(t("saved.publishFailed"));
      void design.refetch();
    } finally {
      setBusy(false);
    }
  }

  function handlePublishClick() {
    if (!scope && sharedReceptions.length > 0) {
      setSelectedReceptionIds(sharedReceptions.map((r) => r.receptionId));
      setSelectivePublishOpen(true);
      return;
    }
    void executePublish();
  }

  async function unpublish() {
    if (!design.data || !design.data.effectivePublished) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await unpublishInvitationDesign(api, weddingId, design.data.version);
      cache.setQueryData(["invitation-design", weddingId], result);
      void cache.invalidateQueries({ queryKey: ["invitation-design-overview", weddingId] });
      void cache.invalidateQueries({ queryKey: ["printed-card-reception-design", weddingId] });
      void cache.invalidateQueries({ queryKey: ["print-design", weddingId] });
      setUnpublishOpen(false);
      setMessage(t("saved.unpublishSuccess"));
    } catch {
      setMessage(t("saved.unpublishFailed"));
      void design.refetch();
    } finally {
      setBusy(false);
    }
  }

  async function changeMode(mode: "SHARED" | "CUSTOM", confirmSwitch = false) {
    if (!design.data) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await setReceptionDesignMode(api, weddingId, {
        mode,
        expectedVersion: design.data.version,
        confirmSwitch,
      });
      cache.setQueryData(["invitation-design", weddingId], result);
      void cache.invalidateQueries({ queryKey: ["invitation-design-overview", weddingId] });
      void cache.invalidateQueries({ queryKey: ["printed-card-reception-design", weddingId] });
      void cache.invalidateQueries({ queryKey: ["print-design", weddingId] });
      setSwitchSharedOpen(false);
      setMessage(
        mode === "SHARED" ? t("saved.switchedToSharedMessage") : t("saved.switchedToCustomMessage"),
      );
    } catch {
      setMessage(t("saved.switchModeFailed"));
      void design.refetch();
    } finally {
      setBusy(false);
    }
  }

  const doc = design.data.document ?? design.data.sharedDocument ?? null;
  const cover = doc?.nodes.ROOT?.props.cover;
  const template = findTemplate(doc?.templateId);
  const canEditDesign = can("WEDDING_EDIT");
  const designMode = scope ? (design.data.designMode ?? "SHARED") : "SHARED";
  const isCustomMode = Boolean(scope && designMode === "CUSTOM");
  const isEffectivelyPublished = Boolean(
    design.data.effectivePublished ?? design.data.status === "PUBLISHED",
  );
  const canUpgradePinnedShared =
    Boolean(scope) &&
    designMode === "SHARED" &&
    (design.data.latestSharedVersion ?? 0) > (design.data.pinnedSharedVersion ?? 0);
  const showPublishPrimary =
    isOwner &&
    (!scope || isCustomMode || canUpgradePinnedShared) &&
    (design.data.hasUnpublishedChanges ||
      design.data.status !== "PUBLISHED" ||
      canUpgradePinnedShared);

  return (
    <InvitationBindingReactContext value={design.data.bindingContext ?? null}>
      <section
        className={
          plain ? "overflow-hidden" : "overflow-hidden rounded-2xl border border-border/80 bg-card"
        }
        aria-label={t("saved.designAlt")}
      >
        {doc ? (
          <div className="grid xl:grid-cols-[19rem_minmax(0,1fr)]">
            <div className="flex justify-center border-b border-border/70 bg-muted/25 p-5 sm:p-7 xl:border-b-0 xl:border-r">
              <div
                className="w-60 shrink-0 self-start overflow-hidden rounded-xl border border-border/80 bg-background shadow-2xs"
                aria-hidden="true"
              >
                {cover?.enabled ? (
                  <div className="relative h-[300px] w-60 overflow-hidden">
                    <div
                      style={{
                        position: "relative",
                        width: 480,
                        height: 600,
                        transform: "scale(0.5)",
                        transformOrigin: "top left",
                        pointerEvents: "none",
                      }}
                    >
                      <InvitationCover config={cover} editing onOpen={() => {}} />
                    </div>
                  </div>
                ) : (
                  <TemplateThumbnail document={doc} scale={0.5} height={300} />
                )}
              </div>
            </div>
            <div className="flex min-w-0 flex-col justify-between gap-5 p-5 sm:p-7 lg:p-8">
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                      {scope
                        ? t("saved.effectiveDesignLabel", {
                            name: scope.name ?? t("saved.receptionFallback"),
                          })
                        : t("saved.sharedDesignLabel")}
                    </p>
                    <h2 className="mt-1 font-display text-2xl font-semibold text-foreground">
                      {template?.name ?? t("saved.customDesign")}
                    </h2>
                  </div>
                  {scope && (
                    <span
                      data-testid="reception-design-mode-badge"
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                        isCustomMode
                          ? "border-primary/30 bg-primary/10 text-primary"
                          : "border-border bg-muted/50 text-foreground"
                      }`}
                    >
                      <Layers className="size-3.5" aria-hidden="true" />
                      {isCustomMode ? t("saved.customModeBadge") : t("saved.sharedModeBadge")}
                      {!isCustomMode && design.data.pinnedSharedVersion
                        ? ` · v${design.data.pinnedSharedVersion}`
                        : ""}
                    </span>
                  )}
                </div>

                {design.data.bindingContext?.isIllustrativeSample && (
                  <p
                    data-testid="saved-illustrative-notice"
                    className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900"
                  >
                    {design.data.bindingContext.sampleNotice ?? t("saved.illustrativeNotice")}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 font-medium ${
                      isEffectivelyPublished
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {isEffectivelyPublished && (
                      <span className="relative flex size-2" aria-hidden="true">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                        <span className="relative inline-flex size-2 rounded-full bg-emerald-600" />
                      </span>
                    )}
                    {isEffectivelyPublished ? t("saved.published") : t("saved.unpublished")}
                  </span>
                  {design.data.hasUnpublishedChanges && (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800">
                      {t("saved.unpublishedChanges")}
                    </span>
                  )}
                </div>

                <p className="text-sm text-muted-foreground">
                  {design.data.hasUnpublishedChanges
                    ? t("saved.pendingChangesHelp")
                    : isEffectivelyPublished
                      ? t("saved.publishedHelp")
                      : t("saved.draftHelp")}
                </p>

                {design.data.warnings.map((warning) => (
                  <p role="alert" className="text-sm text-amber-800" key={warning}>
                    {warning}
                  </p>
                ))}
                {message && (
                  <p role="status" className="text-sm font-medium text-foreground">
                    {message}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 border-t border-border/70 pt-4">
                {showPublishPrimary && (
                  <Button
                    disabled={busy}
                    className="rounded-xl"
                    onClick={() => handlePublishClick()}
                    data-testid="publish-invitation-btn"
                  >
                    {busy
                      ? t("saved.publishing")
                      : canUpgradePinnedShared
                        ? t("saved.upgradeSharedVersion", {
                            version: design.data.latestSharedVersion,
                          })
                        : design.data.hasUnpublishedChanges
                          ? t("saved.publishChanges")
                          : t("saved.publish")}
                  </Button>
                )}

                {scope && !isCustomMode && canEditDesign && can("INVITATION_SEND") && (
                  <Button
                    variant={showPublishPrimary ? "outline" : "default"}
                    disabled={busy}
                    data-testid="switch-to-custom-design"
                    className="rounded-xl"
                    onClick={() => void changeMode("CUSTOM")}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                    {design.data.hasSavedCustomDraft
                      ? t("saved.resumeCustomDraft")
                      : t("saved.customizeForReception")}
                  </Button>
                )}

                {(!scope || isCustomMode) && canEditDesign && (
                  <Button
                    asChild
                    variant={showPublishPrimary ? "outline" : "default"}
                    className="rounded-xl"
                  >
                    <Link href={`${base}/studio`}>
                      <Pencil className="size-4" aria-hidden="true" />
                      {t("saved.edit")}
                    </Link>
                  </Button>
                )}

                {(!scope || isCustomMode) && canEditDesign && (
                  <Button
                    variant="outline"
                    className="rounded-xl"
                    onClick={() => setStartOpen(true)}
                  >
                    <ImageIcon className="size-4" aria-hidden="true" />
                    {t("picker.changeTemplate")}
                  </Button>
                )}

                {scope && isCustomMode && canEditDesign && can("INVITATION_SEND") && (
                  <Button
                    variant="outline"
                    className="rounded-xl"
                    disabled={busy}
                    data-testid="switch-to-shared-design"
                    onClick={() => setSwitchSharedOpen(true)}
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    {t("saved.switchToShared")}
                  </Button>
                )}

                {isOwner && (!scope || isCustomMode) && isEffectivelyPublished && (
                  <Button
                    variant="ghost"
                    className="rounded-xl text-rose-700 hover:bg-rose-50 hover:text-rose-800 sm:ml-auto"
                    disabled={busy}
                    onClick={() => setUnpublishOpen(true)}
                  >
                    <EyeOff className="size-4" aria-hidden="true" />
                    {t("saved.unpublish")}
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center px-5 py-10 text-center sm:px-8 sm:py-12">
            <div
              className="mb-4 flex size-14 items-center justify-center rounded-full border border-border/80 bg-muted/30 text-primary"
              aria-hidden="true"
            >
              <MailOpen className="size-6 stroke-[1.6]" />
            </div>
            <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
              {scope ? t("saved.emptyScopeHint") : t("saved.emptyWeddingHint")}
            </p>
            {canEditDesign && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <Button
                  size="sm"
                  className="h-9 rounded-xl px-4 text-xs font-medium"
                  onClick={() => setStartOpen(true)}
                >
                  {t("saved.startDesign")}
                </Button>
              </div>
            )}
          </div>
        )}

        {canEditDesign && (
          <Modal
            open={startOpen}
            onClose={() => setStartOpen(false)}
            title={t(doc ? "picker.changeTemplate" : "saved.startDesign")}
            size="small"
          >
            <div className="grid gap-3">
              {[
                {
                  title: "saved.fromTemplate",
                  description: "saved.fromTemplateDescription",
                  href: `${base}/invitation-templates`,
                  Icon: LayoutTemplate,
                },
                {
                  title: "saved.haveDesign",
                  description: "saved.haveDesignDescription",
                  href: `${base}/studio?import=1`,
                  Icon: Upload,
                },
              ].map(({ title, description, href, Icon }) => (
                <Link
                  key={title}
                  href={href}
                  onClick={() => setStartOpen(false)}
                  className="flex items-center gap-4 rounded-xl border p-4 transition-colors hover:border-primary hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{t(title)}</span>
                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                      {t(description)}
                    </span>
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </Modal>
        )}

        {isOwner && (
          <Modal
            open={selectivePublishOpen}
            onClose={() => {
              if (!busy) setSelectivePublishOpen(false);
            }}
            title={t("saved.selectivePublishTitle")}
          >
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">{t("saved.selectivePublishDesc")}</p>

              <div className="space-y-2 rounded-xl border bg-muted/25 p-3">
                {sharedReceptions.map((rec) => {
                  const checked = selectedReceptionIds.includes(rec.receptionId);
                  return (
                    <label
                      key={rec.receptionId}
                      data-selective-reception={rec.receptionId}
                      className="flex cursor-pointer items-start gap-3 rounded-lg border bg-background p-3"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedReceptionIds((prev) =>
                            e.target.checked
                              ? [...prev, rec.receptionId]
                              : prev.filter((id) => id !== rec.receptionId),
                          );
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-foreground">{rec.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {rec.pinnedSharedVersion
                            ? t("saved.selectivePinnedVersion", {
                                version: rec.pinnedSharedVersion,
                              })
                            : t("saved.selectiveUnpublished")}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              {customReceptions.length > 0 && (
                <div className="rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
                  <strong>{t("saved.selectiveUnaffectedLabel")}</strong>{" "}
                  {customReceptions.map((r) => r.name).join(", ")}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setSelectivePublishOpen(false)}
                >
                  {t("saved.selectiveCancel")}
                </Button>
                <Button
                  disabled={busy}
                  data-testid="confirm-selective-publish"
                  onClick={() => void executePublish(selectedReceptionIds)}
                >
                  {busy
                    ? t("saved.publishing")
                    : t("saved.selectiveConfirm", {
                        selected: selectedReceptionIds.length,
                        total: sharedReceptions.length,
                      })}
                </Button>
              </div>
            </div>
          </Modal>
        )}

        {scope && isCustomMode && (
          <Modal
            open={switchSharedOpen}
            onClose={() => {
              if (!busy) setSwitchSharedOpen(false);
            }}
            title={t("saved.switchSharedTitle")}
            size="small"
          >
            <div className="space-y-4 text-sm">
              <p className="leading-6 text-muted-foreground">
                {t("saved.switchSharedDesc", {
                  name: scope.name ?? t("saved.receptionFallback"),
                })}
              </p>
              <div className="flex justify-end gap-2.5">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setSwitchSharedOpen(false)}
                >
                  {t("saved.selectiveCancel")}
                </Button>
                <Button
                  disabled={busy}
                  data-testid="confirm-switch-to-shared"
                  onClick={() => void changeMode("SHARED", true)}
                >
                  {busy ? t("saved.switching") : t("saved.confirmSwitchShared")}
                </Button>
              </div>
            </div>
          </Modal>
        )}

        {isOwner && (
          <Modal
            open={unpublishOpen}
            onClose={() => {
              if (!busy) setUnpublishOpen(false);
            }}
            title={t("saved.unpublishConfirmTitle")}
            size="small"
          >
            <div className="grid gap-5">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-rose-100 text-rose-700">
                  <EyeOff className="size-5" aria-hidden="true" />
                </span>
                <p className="text-sm leading-6 text-muted-foreground">
                  {t("saved.unpublishConfirmDescription")}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Button variant="outline" disabled={busy} onClick={() => setUnpublishOpen(false)}>
                  {t("saved.unpublishCancel")}
                </Button>
                <Button disabled={busy} onClick={() => void unpublish()}>
                  {busy ? t("saved.unpublishing") : t("saved.unpublish")}
                </Button>
              </div>
            </div>
          </Modal>
        )}
      </section>
    </InvitationBindingReactContext>
  );
}
