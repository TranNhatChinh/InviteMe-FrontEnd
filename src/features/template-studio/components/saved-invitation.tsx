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
  LayoutTemplate,
  Pencil,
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
  publishInvitationDesign,
  unpublishInvitationDesign,
} from "../api/design.api";
import { TemplateThumbnail } from "./template-thumbnail";
import { InvitationCover } from "./invitation-cover";
import { findTemplate } from "../templates/catalog";

export function SavedInvitation({ weddingId }: { weddingId: string }) {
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
  const design = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  if (design.isPending) return <LoadingState label={t("saved.loading")} />;
  if (design.isError)
    return <ErrorState error={design.error} retry={() => void design.refetch()} />;
  async function publish() {
    if (!design.data) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await publishInvitationDesign(
        api,
        weddingId,
        design.data.version,
        design.data.wordingVersion,
      );
      cache.setQueryData(["invitation-design", weddingId], result);
      void cache.invalidateQueries({ queryKey: ["printed-card-reception-design", weddingId] });
      void cache.invalidateQueries({ queryKey: ["printed-card-design-preview", weddingId] });
      setMessage(t("saved.publishSuccess"));
    } catch {
      setMessage(t("saved.publishFailed"));
      void design.refetch();
    } finally {
      setBusy(false);
    }
  }
  async function unpublish() {
    if (!design.data || design.data.status !== "PUBLISHED") return;
    setBusy(true);
    setMessage("");
    try {
      const result = await unpublishInvitationDesign(api, weddingId, design.data.version);
      cache.setQueryData(["invitation-design", weddingId], result);
      void cache.invalidateQueries({ queryKey: ["printed-card-reception-design", weddingId] });
      void cache.invalidateQueries({ queryKey: ["printed-card-design-preview", weddingId] });
      setUnpublishOpen(false);
      setMessage(t("saved.unpublishSuccess"));
    } catch {
      setMessage(t("saved.unpublishFailed"));
      void design.refetch();
    } finally {
      setBusy(false);
    }
  }
  const doc = design.data.document;
  const cover = doc?.nodes.ROOT?.props.cover;
  const template = findTemplate(doc?.templateId);
  return (
    <section
      className="overflow-hidden rounded-2xl border bg-card"
      aria-label={t("saved.designAlt")}
    >
      {doc ? (
        <div className="grid xl:grid-cols-[19rem_minmax(0,1fr)]">
          <div className="flex justify-center border-b bg-muted/40 p-5 sm:p-7 xl:border-b-0 xl:border-r">
            <div
              className="w-60 shrink-0 self-start overflow-hidden rounded-xl border bg-background"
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
                    <InvitationCover config={cover} editing onOpen={() => { }} />
                  </div>
                </div>
              ) : (
                <TemplateThumbnail document={doc} scale={0.5} height={300} />
              )}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-5 p-5 sm:p-7 lg:p-8">
            <div>
              <p className="text-sm text-muted-foreground">{t("saved.design")}</p>
              <h2 className="mt-1 font-display text-2xl">
                {template?.name ?? t("saved.customDesign")}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span
                className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 font-medium ${design.data.status === "PUBLISHED"
                    ? "bg-success/20 text-success-foreground"
                    : "bg-muted text-muted-foreground"
                  }`}
              >
                {design.data.status === "PUBLISHED" && (
                  <span className="relative flex size-2" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                    <span className="relative inline-flex size-2 rounded-full bg-emerald-600" />
                  </span>
                )}
                {design.data.status === "PUBLISHED" ? t("saved.published") : t("saved.unpublished")}
              </span>
              {design.data.status === "PUBLISHED" && design.data.hasUnpublishedChanges && (
                <span className="rounded-full bg-warning/30 px-2.5 py-1 text-warning-foreground">
                  {t("saved.unpublishedChanges")}
                </span>
              )}
            </div>

            {design.data.warnings.map((warning) => (
              <p role="alert" className="text-sm text-warning-foreground" key={warning}>
                {warning}
              </p>
            ))}
            {message && (
              <p role="status" className="text-sm">
                {message}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2.5 border-t pt-4">
              {isOwner &&
                (design.data.hasUnpublishedChanges || design.data.status !== "PUBLISHED") && (
                  <Button disabled={busy} onClick={() => void publish()}>
                    {busy ? t("saved.publishing") : t("saved.publish")}
                  </Button>
                )}
              {can("WEDDING_EDIT") && (
                <Button
                  asChild
                  variant="outline"
                  className="border-rose-200/80 bg-rose-50/80 text-foreground hover:bg-rose-100/80"
                >
                  <Link href={`${base}/studio`}>
                    <Pencil className="size-4" aria-hidden="true" />
                    {t("saved.edit")}
                  </Link>
                </Button>
              )}
              {can("WEDDING_EDIT") && (
                <Button variant="outline" onClick={() => setStartOpen(true)}>
                  <ImageIcon className="size-4" aria-hidden="true" />
                  {t("picker.changeTemplate")}
                </Button>
              )}
              {isOwner && (
                <Button
                  variant="outline"
                  className="border-rose-200/80 bg-rose-50/70 text-rose-800 hover:bg-rose-100 disabled:border-border disabled:bg-muted disabled:text-muted-foreground"
                  disabled={busy || design.data.status !== "PUBLISHED"}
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
        <div className="p-5 sm:p-7 lg:p-8">
          {can("WEDDING_EDIT") && (
            <Button onClick={() => setStartOpen(true)}>{t("saved.startDesign")}</Button>
          )}
        </div>
      )}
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
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </Modal>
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
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setUnpublishOpen(false)}
            >
              {t("saved.unpublishCancel")}
            </Button>
            <Button
              disabled={busy}
              onClick={() => void unpublish()}
            >
              {busy ? t("saved.unpublishing") : t("saved.unpublish")}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
