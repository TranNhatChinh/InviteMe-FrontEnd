"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarHeart,
  Eye,
  Layers,
  LayoutGrid,
  Mail,
  Palette,
  Plus,
  Printer,
  Send,
  Smartphone,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { useCurrentUser } from "@/features/auth";
import { listWeddingGuests } from "@/features/guests";
import {
  buildTemplatePickerHref,
  getInvitationDeliverySummary,
  InvitationMessaging,
  parseWeddingTemplateTab,
  PrintedQrCardsPanel,
  type PrintedCardDeliveryFilter,
  type PrintedQrCardsWorkflowStep,
  type WeddingTemplateTab,
} from "@/features/invitations";
import {
  InvitationBindingReactContext,
  SavedInvitation,
  TemplateThumbnail,
  getInvitationDesign,
  getInvitationDesignOverview,
  getResolvedInvitationPreview,
} from "@/features/template-studio";
import { receptionPath } from "@/features/weddings";
import { listReceptions, receptionKeys } from "@/shared/api/receptions";
import { usePermission } from "@/shared/components/permission-guard";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { PrintCardSummary } from "./print-card-summary";
import { ReceptionDesignCopy } from "./reception-design-copy";
import { WeddingPrintCardsSection } from "./wedding-print-cards-section";

type InvitationHubTab = "design" | "online" | "print";

function parseInvitationHubTab(raw: string | null): InvitationHubTab {
  if (raw === "online" || raw === "print" || raw === "design") return raw;
  return "design";
}

export function InvitationManagement({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("invitations");
  const { api } = useRuntime();
  const { user } = useCurrentUser();
  const { can } = usePermission();
  const scope = useReceptionScope();
  const searchParams = useSearchParams();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedGuestId, setSelectedGuestId] = useState("");
  // window.location still holds the previous page while a client-side navigation renders.
  const requestedTab = searchParams?.get("tab") ?? null;
  const requestedChannel = searchParams?.get("channel") ?? null;
  const [activeTab, setActiveTab] = useState<InvitationHubTab>(() =>
    parseInvitationHubTab(requestedTab),
  );
  const [channelTab, setChannelTab] = useState<WeddingTemplateTab>(() =>
    parseWeddingTemplateTab(requestedChannel),
  );
  const [printPanelTarget, setPrintPanelTarget] = useState<{
    key: number;
    step: PrintedQrCardsWorkflowStep;
    filter: PrintedCardDeliveryFilter;
  }>({ key: 0, step: "export", filter: "ALL" });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      setActiveTab(parseInvitationHubTab(params.get("tab")));
      setChannelTab(parseWeddingTemplateTab(params.get("channel")));
    };
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  function selectTab(next: InvitationHubTab) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "design") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", next);
      }
      window.history.replaceState(null, "", url.toString());
    }
  }

  function selectChannelTab(next: WeddingTemplateTab) {
    setChannelTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "online") {
        url.searchParams.delete("channel");
      } else {
        url.searchParams.set("channel", next);
      }
      window.history.replaceState(null, "", url.toString());
    }
  }

  function openPrintTab(step: PrintedQrCardsWorkflowStep, filter: PrintedCardDeliveryFilter) {
    setPrintPanelTarget((prev) => ({ key: prev.key + 1, step, filter }));
    selectTab("print");
  }

  const design = useQuery({
    queryKey: ["invitation-design", weddingId],
    queryFn: ({ signal }) => getInvitationDesign(api, weddingId, signal),
  });
  const overview = useQuery({
    queryKey: ["invitation-design-overview", weddingId],
    queryFn: ({ signal }) => getInvitationDesignOverview(api, weddingId, signal),
    enabled: !scope,
  });
  const receptions = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: !scope,
  });
  const canViewGuests = can("GUEST_VIEW");
  const canSendInvitations = can("INVITATION_SEND");
  const deliverySummary = useQuery({
    queryKey: ["invitation-delivery-summary", weddingId, scope?.receptionId ?? ""],
    queryFn: ({ signal }) =>
      getInvitationDeliverySummary(api, weddingId, scope?.receptionId ?? "", signal),
    enabled: Boolean(scope?.receptionId && (canViewGuests || canSendInvitations)),
  });
  const receptionGuests = useQuery({
    queryKey: ["reception-invitation-preview-guests", weddingId, scope?.receptionId],
    queryFn: ({ signal }) =>
      listWeddingGuests(api, weddingId, 1, "", signal, {
        scopedReceptionId: scope?.receptionId,
      }),
    enabled: Boolean(scope) && previewOpen && canViewGuests,
  });
  const resolvedPreview = useQuery({
    queryKey: ["reception-resolved-preview", weddingId, scope?.receptionId, selectedGuestId],
    queryFn: ({ signal }) =>
      getResolvedInvitationPreview(api, weddingId, { guestId: selectedGuestId || null }, signal),
    enabled: Boolean(scope) && previewOpen,
  });

  const isPublished = design.data?.status === "PUBLISHED";
  const effectivePublished = Boolean(
    design.data && (design.data.effectivePublished ?? isPublished),
  );
  const printedCardsDesignLoading = design.isPending;

  // Wedding-level "Mẫu thiệp" hub: clean Luxury White 2-tab workspace (Online | Paper)
  if (!scope) {
    const activeReceptions = (receptions.data ?? []).filter((r) => r.status === "ACTIVE");
    const statusRows = overview.data?.receptions ?? [];
    const weddingBase = `/weddings/${encodeURIComponent(weddingId)}`;
    const hasOnlineDoc = Boolean(design.data?.document ?? design.data?.sharedDocument);
    const onlineBadgeText = effectivePublished
      ? t("templateHub.onlineTabReady")
      : hasOnlineDoc
        ? t("templateHub.onlineTabDraft")
        : t("templateHub.onlineTabEmpty");
    const onlineBadgeTone = effectivePublished
      ? "bg-emerald-50 text-emerald-700"
      : hasOnlineDoc
        ? "bg-amber-50 text-amber-800"
        : "bg-muted text-muted-foreground";
    const printBadgeText =
      activeReceptions.length > 0
        ? t("templateHub.printTabReceptions", { count: activeReceptions.length })
        : t("templateHub.printTabZero");

    return (
      <div className="mx-auto max-w-6xl space-y-6 pb-10">
        {/* Single Clean Page Header */}
        <header
          data-testid="wedding-template-channel-header"
          className="flex flex-wrap items-end justify-between gap-4"
        >
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {t("templateHub.title")}
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground">{t("templateHub.subtitle")}</p>
          </div>

          {channelTab === "online" && (
            <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 rounded-xl">
              <Link href={buildTemplatePickerHref(weddingBase, "online")}>
                <LayoutGrid className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span>{t("templateHub.online.browseCatalog")}</span>
              </Link>
            </Button>
          )}
        </header>

        {/* Clean 2-Tab Underline Navigation */}
        <div className="border-b border-border/80">
          <div
            role="tablist"
            aria-label={t("templateHub.filterAria")}
            className="-mb-px flex flex-wrap gap-6"
          >
            {(
              [
                {
                  id: "online",
                  label: t("templateHub.filters.online"),
                  icon: Smartphone,
                  badge: onlineBadgeText,
                  badgeTone: onlineBadgeTone,
                },
                {
                  id: "print",
                  label: t("templateHub.filters.print"),
                  icon: Printer,
                  badge: printBadgeText,
                  badgeTone: "bg-muted text-muted-foreground",
                },
              ] as const
            ).map(({ id, label, icon: Icon, badge, badgeTone }) => {
              const active = channelTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`template-channel-filter-${id}`}
                  onClick={() => selectChannelTab(id)}
                  className={`inline-flex min-h-11 items-center gap-2 border-b-2 px-0.5 pb-2.5 text-sm transition ${
                    active
                      ? "border-primary font-semibold text-foreground"
                      : "border-transparent font-medium text-muted-foreground hover:border-border hover:text-foreground"
                  }`}
                >
                  <Icon className="size-4 shrink-0 opacity-80" aria-hidden="true" />
                  <span>{label}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeTone}`}>
                    {badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* TAB 1: ONLINE INVITATION (SHARED CARD + PER-RECEPTION STATUS) */}
        {channelTab === "online" && (
          <section
            data-testid="wedding-online-cards-section"
            aria-labelledby="template-hub-online-heading"
            className="space-y-8"
          >
            <h2 id="template-hub-online-heading" className="sr-only">
              {t("templateHub.online.title")}
            </h2>

            <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xs">
              <SavedInvitation weddingId={weddingId} plain />
            </div>

            {/* Per-Reception Online Application Status */}
            <div data-testid="wedding-template-receptions-overview" className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="font-display text-xl font-semibold text-foreground">
                    {t("templateHub.online.receptionsTitle")}
                  </h3>
                  <p className="max-w-2xl text-sm text-muted-foreground">
                    {t("templateHub.online.receptionsDescription")}
                  </p>
                </div>
                {activeReceptions.length === 0 && (
                  <Button asChild size="sm" className="h-9 gap-1.5 rounded-xl">
                    <Link href={`${receptionPath(weddingId)}?create=1`}>
                      <Plus className="size-4" aria-hidden="true" />
                      <span>{t("templateHub.createFirstReception")}</span>
                    </Link>
                  </Button>
                )}
              </div>

              {statusRows.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {statusRows.map((row) => (
                    <article
                      key={row.receptionId}
                      data-overview-reception={row.receptionId}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-2xs transition hover:border-primary/30"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-display text-lg font-semibold text-foreground">
                            {row.name}
                          </span>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                              row.designMode === "CUSTOM"
                                ? "bg-primary/10 text-primary"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            <Layers className="size-3" aria-hidden="true" />
                            {row.designMode === "CUSTOM"
                              ? t("templateHub.online.customMode")
                              : t("templateHub.online.sharedMode", {
                                  version: row.pinnedSharedVersion
                                    ? ` · v${row.pinnedSharedVersion}`
                                    : "",
                                })}
                          </span>
                        </div>
                        <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span
                            className={`size-2 rounded-full ${
                              row.effectivePublished ? "bg-emerald-500" : "bg-muted-foreground/40"
                            }`}
                            aria-hidden="true"
                          />
                          <span>
                            {row.effectivePublished
                              ? t("templateHub.online.statusLive")
                              : t("templateHub.online.statusDraft")}
                          </span>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5 rounded-xl text-xs"
                        >
                          <Link
                            href={`${receptionPath(weddingId, row.receptionId)}/invitations?tab=online`}
                          >
                            <Send className="size-3.5 text-primary" aria-hidden="true" />
                            <span>{t("templateHub.online.openSendOnline")}</span>
                          </Link>
                        </Button>
                        <Button
                          asChild
                          variant="ghost"
                          size="sm"
                          className="h-8 gap-1 rounded-xl px-2.5 text-xs text-muted-foreground hover:text-foreground"
                        >
                          <Link href={`${receptionPath(weddingId, row.receptionId)}/invitations`}>
                            <span>{t("templateHub.online.openReceptionHub")}</span>
                            <ArrowRight className="size-3" aria-hidden="true" />
                          </Link>
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                activeReceptions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {activeReceptions.map((rec) => (
                      <Button
                        key={rec.id}
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-9 gap-2 rounded-xl text-xs"
                      >
                        <Link href={`${receptionPath(weddingId, rec.id)}/invitations?tab=online`}>
                          <CalendarHeart className="size-3.5 text-primary" aria-hidden="true" />
                          <span>
                            {rec.name} · {t("templateHub.online.openSendOnline")}
                          </span>
                        </Link>
                      </Button>
                    ))}
                  </div>
                )
              )}
            </div>
          </section>
        )}

        {/* TAB 2: PRINTED PAPER CARDS */}
        {channelTab === "print" && (
          <WeddingPrintCardsSection weddingId={weddingId} receptions={activeReceptions} />
        )}
      </div>
    );
  }

  // Reception-level "Thiệp mời & Gửi thiệp"
  const summary = deliverySummary.data;

  return (
    <div className="space-y-4">
      {summary && (
        <section
          aria-label={t("hub.kpiTotal")}
          data-testid="invitation-delivery-kpi-bar"
          className="grid divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-card sm:grid-cols-2 sm:divide-y-0 sm:divide-x"
        >
          <button
            type="button"
            onClick={() => selectTab("online")}
            className={`px-4 py-3 text-left transition hover:bg-muted/30 ${
              activeTab === "online" ? "bg-muted/25" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>{t("hub.kpiOnline")}</span>
              <Send className="size-3.5 text-sky-700/80" aria-hidden="true" />
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <p className="font-display text-2xl leading-none font-medium text-sky-700 tabular-nums dark:text-sky-400">
                {summary.onlineTotalCount}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("hub.kpiOnlineSub", {
                  sent: summary.onlineSentCount,
                  link: summary.linkSharedCount,
                })}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              openPrintTab(
                summary.printedExportedCount > summary.handDeliveredCount ? "handover" : "export",
                summary.printedExportedCount > summary.handDeliveredCount
                  ? "EXPORTED_NOT_DELIVERED"
                  : "NOT_EXPORTED",
              )
            }
            className={`px-4 py-3 text-left transition hover:bg-muted/30 ${
              activeTab === "print" ? "bg-muted/25" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>{t("hub.kpiPrinted")}</span>
              <Printer className="size-3.5 text-emerald-700/80" aria-hidden="true" />
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <p className="font-display text-2xl leading-none font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                {summary.handDeliveredCount} / {summary.printedExportedCount}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("hub.kpiPrintedSub", {
                  delivered: summary.handDeliveredCount,
                  exported: summary.printedExportedCount,
                })}
              </p>
            </div>
          </button>
        </section>
      )}

      <div className="border-b border-border/80">
        <div role="tablist" aria-label={t("hub.tabsLabel")} className="-mb-px flex flex-wrap gap-6">
          {(
            [
              { id: "design", label: t("hub.tabDesign"), icon: Palette },
              { id: "online", label: t("hub.tabOnline"), icon: Mail },
              { id: "print", label: t("hub.tabPrint"), icon: Printer },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`invitation-hub-tab-${id}`}
                onClick={() => selectTab(id)}
                className={`inline-flex min-h-11 items-center gap-2 border-b-2 px-0.5 pb-2.5 text-sm transition ${
                  active
                    ? "border-primary font-semibold text-foreground"
                    : "border-transparent font-medium text-muted-foreground hover:border-border hover:text-foreground"
                }`}
              >
                <Icon className="size-4 shrink-0 opacity-80" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Reception Design Tab: Clean minimalist 01 · Online Card and 02 · Paper Card */}
      {activeTab === "design" && (
        <div className="space-y-5">
          <section
            data-testid="reception-online-card-section"
            aria-label={t("templateHub.online.badge")}
            className="overflow-hidden rounded-2xl border border-border/80 bg-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-5 py-3 sm:px-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/80 bg-rose-50/80 px-2.5 py-0.5 text-xs font-medium text-primary dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200">
                  <Smartphone className="size-3" aria-hidden="true" />
                  <span>{t("templateHub.online.badge")}</span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {t("templateHub.online.receptionChannelHint")}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(design.data?.document ?? design.data?.sharedDocument) && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 rounded-lg bg-background text-xs font-medium"
                    data-testid="open-guest-resolved-preview"
                    onClick={() => setPreviewOpen(true)}
                  >
                    <Eye className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>{t("templateHub.online.previewAsGuest")}</span>
                  </Button>
                )}
                <ReceptionDesignCopy weddingId={weddingId} />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 rounded-lg bg-background text-xs font-medium"
                  onClick={() => selectTab("online")}
                >
                  <Send className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>{t("templateHub.online.goToSend")}</span>
                </Button>
              </div>
            </div>

            <div>
              <SavedInvitation weddingId={weddingId} plain />
            </div>
          </section>

          <PrintCardSummary
            weddingId={weddingId}
            receptionId={scope.receptionId}
            onExport={() => openPrintTab("export", "ALL")}
          />
        </div>
      )}

      {activeTab === "online" && (
        <InvitationMessaging
          key={`${weddingId}:${scope.receptionId}:${user?.id ?? "session"}`}
          weddingId={weddingId}
          storageUserId={user?.id}
          isPublished={effectivePublished}
        />
      )}

      {activeTab === "print" && (
        <PrintedQrCardsPanel
          key={`${weddingId}:${scope.receptionId}:${printPanelTarget.key}`}
          weddingId={weddingId}
          isPublished={effectivePublished}
          isDesignLoading={printedCardsDesignLoading}
          checkReceptionDesign={undefined}
          initialStep={printPanelTarget.step}
          initialDeliveryFilter={printPanelTarget.filter}
          onGoToDesign={() => selectTab("design")}
        />
      )}

      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={t("templateHub.online.previewModalTitle", { name: scope.name ?? "" })}
      >
        <div className="space-y-4 text-sm">
          {canViewGuests && (
            <label className="block space-y-1">
              <span className="font-medium">{t("templateHub.online.previewGuestSelectLabel")}</span>
              <select
                aria-label={t("templateHub.online.previewGuestSelectAria")}
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={selectedGuestId}
                onChange={(e) => setSelectedGuestId(e.target.value)}
              >
                <option value="">{t("templateHub.online.previewDefaultGuest")}</option>
                {(receptionGuests.data?.items ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.honorific ? `${g.honorific} ` : ""}
                    {g.recipientName}
                  </option>
                ))}
              </select>
            </label>
          )}
          {resolvedPreview.isPending ? (
            <p role="status" className="text-muted-foreground">
              {t("templateHub.online.previewLoading")}
            </p>
          ) : resolvedPreview.data?.document ? (
            <div className="space-y-3">
              <div className="rounded-xl border bg-muted/30 p-3 text-xs">
                <div>
                  <strong>{t("templateHub.online.previewRecipient")}</strong>{" "}
                  {resolvedPreview.data.bindingContext.recipientLabel ||
                    t("templateHub.online.previewDefaultGuestShort")}
                </div>
                <div>
                  <strong>{t("templateHub.online.previewWording")}</strong>{" "}
                  {resolvedPreview.data.content}
                </div>
              </div>
              <div className="flex justify-center rounded-xl border bg-muted/40 p-4">
                <InvitationBindingReactContext value={resolvedPreview.data.bindingContext}>
                  <div className="w-60 overflow-hidden rounded-lg border bg-background">
                    <TemplateThumbnail
                      document={resolvedPreview.data.document}
                      scale={0.5}
                      height={360}
                    />
                  </div>
                </InvitationBindingReactContext>
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground">{t("templateHub.online.previewEmpty")}</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
