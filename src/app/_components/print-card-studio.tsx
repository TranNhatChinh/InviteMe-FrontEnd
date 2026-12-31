"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { AuthGuard } from "@/features/auth";
import { readFamily, sampleLines } from "@/shared/print-card/family";
import { listPublicTemplates } from "@/features/public";
import {
  PrintCardThumbnail,
  PrintStudio,
  getInvitationDesign,
  parseStudioDocument,
  resolveInvitationDocument,
  type PrintStudioGuest,
} from "@/features/template-studio";
import {
  WeddingAccessProvider,
  chosenTemplateStudio,
  listWeddingMedia,
  mediaUrl,
  receptionPath,
  uploadWeddingMedia,
  withChosenTemplate,
} from "@/features/weddings";
import {
  copyPrintDesign,
  finalizePrintDesign,
  getPrintWorkspace,
  printDesignKey,
  savePrintDesign,
  type PrintDesign,
  type PrintWorkspace,
} from "@/shared/api/print-design";
import {
  listPrintTemplates,
  printTemplatesKey,
  type PublicPrintTemplate,
} from "@/shared/api/print-templates";
import { listReceptions, receptionDisplayName, receptionKeys } from "@/shared/api/receptions";
import { PermissionGuard, usePermission } from "@/shared/components/permission-guard";
import { EmptyState } from "@/shared/feedback/empty-state";
import { ErrorState } from "@/shared/feedback/error-state";
import { SessionLoading } from "@/shared/feedback/session-loading";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import {
  createDefaultCard,
  themeFromOnline,
  type Arrangement,
} from "@/shared/print-card/default-layout";
import { guestLabel, type PrintCard, type PrintGift } from "@/shared/print-card/document";
import { defaultFormat, findFormat, type CardFormat } from "@/shared/print-card/geometry";
import { applyTemplate, familyFromCard } from "@/shared/print-card/template";
import { Button } from "@/shared/ui/button";
import { StudioModeTabs } from "./studio-mode-tabs";

type OnlineDocument = Awaited<ReturnType<typeof getInvitationDesign>>["document"];

export function PrintCardStudio({
  weddingId,
  paperTemplate,
}: {
  weddingId: string;
  /** Chosen in the public catalogue: a card that was never saved starts from it. */
  paperTemplate?: string | undefined;
}) {
  const { t } = useTranslation("screens");
  const scope = useReceptionScope();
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
          {scope?.weddingId === weddingId ? (
            <Workspace
              weddingId={weddingId}
              receptionId={scope.receptionId}
              receptionName={scope.name ?? ""}
              paperTemplate={paperTemplate}
            />
          ) : (
            <ReceptionPicker weddingId={weddingId} paperTemplate={paperTemplate} />
          )}
        </PermissionGuard>
      </WeddingAccessProvider>
    </AuthGuard>
  );
}

/** Time, venue and guests belong to a reception, so a paper card always belongs to one. */
function ReceptionPicker({
  weddingId,
  paperTemplate,
}: {
  weddingId: string;
  paperTemplate?: string | undefined;
}) {
  const { t } = useTranslation("printCard");
  const { api } = useRuntime();
  const { isOwner } = usePermission();
  const receptions = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
  });
  if (receptions.isPending) return <SessionLoading />;
  if (receptions.isError)
    return <ErrorState error={receptions.error} retry={() => void receptions.refetch()} />;
  const active = receptions.data.filter((reception) => reception.status === "ACTIVE");
  return (
    <main id="main-content" className="mx-auto max-w-xl space-y-5 p-6">
      <StudioModeTabs weddingId={weddingId} mode="print" />
      <h1 className="text-xl font-semibold">{t("picker.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("picker.description")}</p>
      {active.length === 0 && <p>{t("picker.empty")}</p>}
      {active.length === 0 && isOwner && (
        <Button asChild>
          <Link
            href={withChosenTemplate(`${receptionPath(weddingId)}?create=1`, { paperTemplate })}
          >
            {t("picker.create")}
          </Link>
        </Button>
      )}
      <ul className="space-y-2">
        {active.map((reception) => (
          <li key={reception.id}>
            <Link
              className="block rounded-xl border bg-card p-4 font-medium hover:border-primary"
              href={
                chosenTemplateStudio(receptionPath(weddingId, reception.id), { paperTemplate }) ??
                `${receptionPath(weddingId, reception.id)}/studio?mode=print`
              }
            >
              {receptionDisplayName(reception)}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

function Workspace(props: {
  weddingId: string;
  receptionId: string;
  receptionName: string;
  paperTemplate: string | undefined;
}) {
  const { weddingId, receptionId, paperTemplate } = props;
  const { api } = useRuntime();
  const workspace = useQuery({
    queryKey: printDesignKey(weddingId, receptionId),
    queryFn: ({ signal }) => getPrintWorkspace(api, weddingId, receptionId, signal),
  });
  const online = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  // Loaded first: it tells the invented names of a template from the couple's own words.
  const catalogue = useQuery({
    queryKey: ["public-templates"],
    queryFn: ({ signal }) => listPublicTemplates(api, signal),
  });
  const ready = useMemo<ReadyTemplate[]>(
    () =>
      (catalogue.data ?? []).flatMap((template) => {
        const document = readTemplate(template.configurationJson);
        return document ? [{ id: template.id, name: template.name, document }] : [];
      }),
    [catalogue.data],
  );
  const [choice, setChoice] = useState<{ format: CardFormat; revision: number } | null>(null);
  const latest = workspace.data?.designs[0];
  const format =
    choice?.format ?? (latest && findFormat(latest.cardType, latest.size)) ?? defaultFormat;
  const paper = useQuery({
    queryKey: printTemplatesKey(format),
    queryFn: ({ signal }) => listPrintTemplates(api, format, signal),
    enabled: workspace.isSuccess,
  });
  if (
    workspace.isPending ||
    online.isPending ||
    catalogue.isPending ||
    (paperTemplate && paper.isPending)
  )
    return <SessionLoading />;
  if (workspace.isError)
    return <ErrorState error={workspace.error} retry={() => void workspace.refetch()} />;
  if (online.isError)
    return <ErrorState error={online.error} retry={() => void online.refetch()} />;
  if (catalogue.isError)
    return <ErrorState error={catalogue.error} retry={() => void catalogue.refetch()} />;
  return (
    <Session
      key={`${format.cardType}:${format.size}:${choice?.revision ?? 0}`}
      {...props}
      format={format}
      workspace={workspace.data}
      ready={ready}
      paper={paper.data ?? noTemplates}
      sharedOnline={online.data.designMode === "SHARED"}
      online={online.data.document ?? online.data.sharedDocument ?? null}
      onFormat={(next) =>
        setChoice((current) => ({ format: next, revision: current?.revision ?? 0 }))
      }
      onReload={() => setChoice((current) => ({ format, revision: (current?.revision ?? 0) + 1 }))}
    />
  );
}

/** One unreadable template must not hide the others. */
function readTemplate(json: string) {
  try {
    return resolveInvitationDocument(parseStudioDocument(json));
  } catch {
    return null;
  }
}

/** Words and pictures of the online invitation that can be reused on paper. */
function onlineContent(online: OnlineDocument) {
  const texts = new Map<string, { text: string; color?: string | undefined }>();
  const images = new Set<string>();
  for (const node of Object.values(online?.nodes ?? {})) {
    if (node.hidden) continue;
    const text = node.props.text?.trim();
    // Placeholders such as {guest} are filled in by their own blocks on paper.
    if (node.type.resolvedName === "StudioText" && text && !/[{}[\]]/.test(text))
      texts.set(text, {
        text: text.slice(0, 2000),
        color: /^#[0-9a-f]{6}$/i.test(node.props.color ?? "") ? node.props.color : undefined,
      });
    for (const src of [node.props.src, ...(node.props.images ?? [])]) if (src) images.add(src);
  }
  for (const page of online?.pages ?? []) images.add(page.imageUrl);
  return { onlineTexts: [...texts.values()], onlineImages: [...images] };
}

const noTemplates: PublicPrintTemplate[] = [];
type ReadyTemplate = { id: string; name: string; document: NonNullable<OnlineDocument> };

function Session({
  weddingId,
  receptionId,
  receptionName,
  format,
  workspace,
  ready,
  paper,
  paperTemplate,
  online,
  sharedOnline,
  onFormat,
  onReload,
}: {
  weddingId: string;
  receptionId: string;
  receptionName: string;
  format: CardFormat;
  workspace: PrintWorkspace;
  ready: ReadyTemplate[];
  paper: PublicPrintTemplate[];
  paperTemplate: string | undefined;
  online: OnlineDocument;
  sharedOnline: boolean;
  onFormat: (format: CardFormat) => void;
  onReload: () => void;
}) {
  const { t } = useTranslation("printCard");
  const { api } = useRuntime();
  const cache = useQueryClient();
  const current = workspace.designs.find(
    (design) => design.cardType === format.cardType && design.size === format.size,
  );
  const gifts = useMemo<PrintGift[]>(
    () =>
      workspace.giftOptions
        .filter((option) => option.available)
        .map((option) => ({ ...option, qrSvg: option.sampleQrSvg })),
    [workspace.giftOptions],
  );
  const guests = useMemo<PrintStudioGuest[]>(
    () =>
      workspace.guests.map((guest) => ({
        id: guest.id,
        name: guestLabel(guest.honorific, guest.recipientName),
        wording: guest.wordingContent,
      })),
    [workspace.guests],
  );
  const facts = useMemo(
    () => ({
      coupleNames: workspace.coupleNames,
      invitationTitle: workspace.invitationTitle,
      startsAt: workspace.startsAt,
      timezone: workspace.timezone,
      venueName: workspace.venueName,
      venueAddress: workspace.venueAddress,
    }),
    [workspace],
  );
  const family = useMemo(
    () => readFamily(online?.nodes, sampleLines(ready.map((template) => template.document))),
    [online, ready],
  );
  // Kept from the moment the card was opened: if someone else saves meanwhile, our save is refused instead of overwriting.
  const [version, setVersion] = useState(current?.version ?? 0);
  const [initialCard] = useState<PrintCard>(() => {
    if (current) return current.document;
    const wanted = paper.find((template) => template.id === paperTemplate);
    return wanted
      ? applyTemplate(wanted.document, facts, gifts, family)
      : createDefaultCard(format, themeFromOnline(online), facts, gifts, family);
  });
  const receptions = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
  });

  const thumbnail = useCallback(
    (card: PrintCard, name: string) => (
      <div className="space-y-2">
        <PrintCardThumbnail card={card} facts={facts} gifts={gifts} label={name} />
        <PrintCardThumbnail
          card={card}
          facts={facts}
          gifts={gifts}
          label={t("paperTemplates.inside", { name })}
          show="inside"
        />
      </div>
    ),
    [facts, gifts, t],
  );
  const paperTemplates = useMemo(
    () =>
      paper.map(({ id, name, document }) => ({
        id,
        name,
        create: (_format: CardFormat, _arrangement: Arrangement, open: PrintCard) =>
          applyTemplate(document, facts, gifts, familyFromCard(open, family)),
        thumbnail: thumbnail(applyTemplate(document, facts, gifts, family), name),
      })),
    [facts, family, gifts, paper, thumbnail],
  );
  const onlineTemplate = useMemo(() => {
    if (!online) return undefined;
    const theme = themeFromOnline(online);
    return {
      id: "online",
      name: t("currentOnline"),
      create: (next: CardFormat, arrangement: Arrangement, open: PrintCard) =>
        createDefaultCard(next, theme, facts, gifts, familyFromCard(open, family), arrangement),
      thumbnail: thumbnail(
        createDefaultCard(format, theme, facts, gifts, family),
        t("currentOnline"),
      ),
    };
  }, [facts, family, format, gifts, online, t, thumbnail]);
  const { onlineTexts, onlineImages } = useMemo(() => onlineContent(online), [online]);

  function friendly(error: unknown): Error {
    const known = [
      "PRINT_DESIGN_CONFLICT",
      "INVITATION_NOT_PUBLISHED",
      "RECEPTION_DETAILS_REQUIRED",
      "PRINT_DESIGN_INVALID",
      "GIFT_QR_UNAVAILABLE",
      "INVITATION_MEDIA_NOT_OWNED",
      "PRINT_DESIGN_NOT_FOUND",
    ];
    const code = error instanceof ApiError ? error.backendCode : undefined;
    return new Error(t(code && known.includes(code) ? `errors.${code}` : "errors.generic"));
  }
  function accept(saved: PrintDesign) {
    setVersion(saved.version);
    cache.setQueryData<PrintWorkspace>(printDesignKey(weddingId, receptionId), (value) =>
      value
        ? {
            ...value,
            designs: [
              saved,
              ...value.designs
                .filter((design) => design.id !== saved.id)
                .map((design) => (saved.isActive ? { ...design, isActive: false } : design)),
            ],
          }
        : value,
    );
  }
  async function save(card: PrintCard) {
    try {
      const saved = await savePrintDesign(api, weddingId, receptionId, card, version);
      accept(saved);
      return saved;
    } catch (error) {
      throw friendly(error);
    }
  }

  const base = receptionPath(weddingId, receptionId);
  const notice = workspace.giftOptions.length
    ? workspace.giftOptions.find((option) => !option.available)?.unavailableReason
    : t("giftNotConfigured");
  return (
    <PrintStudio
      initialCard={initialCard}
      saved={Boolean(current)}
      startOnTemplates={Boolean(paperTemplate)}
      status={{
        finalized: Boolean(current?.isActive),
        outdated: Boolean(current?.isActive && current.outdated),
        unfinalized: Boolean(current?.hasUnfinalizedChanges),
      }}
      facts={facts}
      guests={guests}
      gifts={gifts}
      giftNotice={notice ?? undefined}
      checkInSvg={workspace.sampleQrSvg}
      onlinePublished={workspace.onlinePublished}
      title={receptionName}
      backHref={`${base}/invitations`}
      exportHref={`${base}/invitations?tab=print`}
      modeTabs={
        <StudioModeTabs
          weddingId={weddingId}
          mode="print"
          onlineHref={
            sharedOnline ? `/weddings/${encodeURIComponent(weddingId)}/studio` : undefined
          }
        />
      }
      onlineTexts={onlineTexts}
      onlineImages={onlineImages}
      paperTemplates={paperTemplates}
      onlineTemplate={onlineTemplate}
      family={family}
      copySources={(receptions.data ?? [])
        .filter((reception) => reception.id !== receptionId)
        .map((reception) => ({ id: reception.id, name: receptionDisplayName(reception) }))}
      onCopy={async (sourceReceptionId) => {
        try {
          accept(
            await copyPrintDesign(api, weddingId, receptionId, {
              sourceReceptionId,
              cardType: format.cardType,
              size: format.size,
              expectedVersion: version,
            }),
          );
          onReload();
        } catch (error) {
          throw friendly(error);
        }
      }}
      onFormat={(cardType, size) => {
        const next = findFormat(cardType, size);
        if (next) onFormat(next);
      }}
      onSave={async (card) => {
        await save(card);
      }}
      onFinalize={async (card) => {
        const saved = await save(card);
        try {
          accept(
            await finalizePrintDesign(api, weddingId, receptionId, {
              cardType: saved.cardType,
              size: saved.size,
              expectedVersion: saved.version,
            }),
          );
          void cache.invalidateQueries({ queryKey: printDesignKey(weddingId, receptionId) });
        } catch (error) {
          throw friendly(error);
        }
      }}
      onUploadImage={async (file) => {
        const media = await uploadWeddingMedia(api, weddingId, file);
        void cache.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
        return { src: mediaUrl(media.url) ?? media.url, name: file.name };
      }}
      loadImages={async () =>
        (await listWeddingMedia(api, weddingId)).map((media) => ({
          src: mediaUrl(media.url) ?? media.url,
          name: media.id,
        }))
      }
    />
  );
}
