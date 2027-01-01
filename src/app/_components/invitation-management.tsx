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
  parseTemplateChannelFilter,
  PrintedQrCardsPanel,
  type PrintedCardDeliveryFilter,
  type PrintedQrCardsWorkflowStep,
  type TemplateChannelFilter,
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
  const [channelFilter, setChannelFilter] = useState<TemplateChannelFilter>(() =>
    parseTemplateChannelFilter(requestedChannel),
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
      setChannelFilter(parseTemplateChannelFilter(params.get("channel")));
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

  function selectChannelFilter(next: TemplateChannelFilter) {
    setChannelFilter(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "all") {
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

  // Wedding-level "Mẫu thiệp" hub: clearly separates 01 · Online Invitations and 02 · Printed Paper Cards
  if (!scope) {
    const activeReceptions = (receptions.data ?? []).filter((r) => r.status === "ACTIVE");
    const statusRows = overview.data?.receptions ?? [];
    const weddingBase = `/weddings/${encodeURIComponent(weddingId)}`;
    const showOnline = channelFilter === "all" || channelFilter === "online";
    const showPrint = channelFilter === "all" || channelFilter === "print";

    return (
      <div className="space-y-6 pb-8">
        {/* Unified Channel Switcher Header */}
        <header
          data-testid="wedding-template-channel-header"
          className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6"
        >
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {t("templateHub.title")}
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground">{t("templateHub.subtitle")}</p>
          </div>

          <div
            role="tablist"
            aria-label={t("templateHub.filterAria")}
            className="inline-flex shrink-0 flex-wrap gap-1 rounded-2xl bg-muted/70 p-1"
          >
            {(
              [
                { id: "all", label: t("templateHub.filters.all"), icon: LayoutGrid },
                { id: "online", label: t("templateHub.filters.online"), icon: Smartphone },
                { id: "print", label: t("templateHub.filters.print"), icon: Printer },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = channelFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`template-channel-filter-${id}`}
                  onClick={() => selectChannelFilter(id)}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                    active
                      ? id === "online"
                        ? "bg-card text-sky-700 shadow-xs ring-1 ring-sky-200 dark:text-sky-300"
                        : id === "print"
                          ? "bg-card text-amber-800 shadow-xs ring-1 ring-amber-200 dark:text-amber-300"
                          : "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </header>

        {/* SECTION 01: ONLINE INVITATION (SHARED + PER-RECEPTION STATUS) */}
        {showOnline && (
          <section
            data-testid="wedding-online-cards-section"
            aria-labelledby="template-hub-online-heading"
            className="space-y-5 rounded-3xl border border-sky-200/80 bg-gradient-to-b from-sky-50/40 via-card to-card p-5 shadow-2xs sm:p-6 dark:border-sky-900/50 dark:from-sky-950/15"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-sky-200/60 pb-5 dark:border-sky-900/40">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-100/80 px-2.5 py-0.5 text-xs font-semibold text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                  <Smartphone className="size-3.5" aria-hidden="true" />
                  <span>{t("templateHub.online.badge")}</span>
                </div>
                <h2
                  id="template-hub-online-heading"
                  className="font-display text-xl font-semibold text-foreground sm:text-2xl"
                >
                  {t("templateHub.online.title")}
                </h2>
                <p className="max-w-2xl text-sm text-muted-foreground">
                  {t("templateHub.online.description")}
                </p>
              </div>

              <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 rounded-full">
                <Link href={buildTemplatePickerHref(weddingBase, "online")}>
                  <LayoutGrid className="size-3.5 text-sky-600" aria-hidden="true" />
                  <span>{t("templateHub.online.browseCatalog")}</span>
                </Link>
              </Button>
            </div>

            <SavedInvitation weddingId={weddingId} />

            {/* Per-Reception Online Application Status */}
            <div
              data-testid="wedding-template-receptions-overview"
              className="rounded-2xl border border-border bg-card p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-foreground">
                    {t("templateHub.online.receptionsTitle")}
                  </h3>
                  <p className="max-w-2xl text-xs text-muted-foreground">
                    {t("templateHub.online.receptionsDescription")}
                  </p>
                </div>
                {activeReceptions.length === 0 && (
                  <Button asChild size="sm" className="h-9 gap-1.5 rounded-full">
                    <Link href={`${receptionPath(weddingId)}?create=1`}>
                      <Plus className="size-4" aria-hidden="true" />
                      <span>{t("templateHub.createFirstReception")}</span>
                    </Link>
                  </Button>
                )}
              </div>

              {statusRows.length > 0 ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {statusRows.map((row) => (
                    <div
                      key={row.receptionId}
                      data-overview-reception={row.receptionId}
                      className="flex flex-col justify-between gap-3 rounded-xl border bg-muted/20 p-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground">{row.name}</span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              row.designMode === "CUSTOM"
                                ? "bg-indigo-100 text-indigo-900"
                                : "bg-sky-100 text-sky-900"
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
                        <p className="text-xs text-muted-foreground">
                          {t("templateHub.online.statusLabel")}{" "}
                          <span className="font-medium text-foreground">
                            {row.effectivePublished ? t("saved.published") : t("saved.unpublished")}
                          </span>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5 rounded-full text-xs"
                        >
                          <Link
                            href={`${receptionPath(weddingId, row.receptionId)}/invitations?tab=online`}
                          >
                            <Send className="size-3.5 text-sky-600" aria-hidden="true" />
                            <span>{t("templateHub.online.openSendOnline")}</span>
                          </Link>
                        </Button>
                        <Button
                          asChild
                          variant="ghost"
                          size="sm"
                          className="h-8 gap-1 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
                        >
                          <Link href={`${receptionPath(weddingId, row.receptionId)}/invitations`}>
                            <span>{t("templateHub.online.openReceptionHub")}</span>
                            <ArrowRight className="size-3" aria-hidden="true" />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                activeReceptions.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {activeReceptions.map((rec) => (
                      <Button
                        key={rec.id}
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-9 gap-2 rounded-full text-xs"
                      >
                        <Link href={`${receptionPath(weddingId, rec.id)}/invitations?tab=online`}>
                          <CalendarHeart className="size-3.5 text-sky-600" aria-hidden="true" />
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

        {/* SECTION 02: PRINTED PAPER CARDS (PER-RECEPTION STATUS + PAPER TEMPLATES) */}
        {showPrint && (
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
