"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PrintCardSummary } from "./print-card-summary";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarHeart,
  CheckCircle2,
  Eye,
  Layers,
  Mail,
  Palette,
  Plus,
  Printer,
  Send,
  Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { useCurrentUser } from "@/features/auth";
import { listPlanningGuests } from "@/features/guests";
import {
  getInvitationDeliverySummary,
  InvitationMessaging,
  PrintedQrCardsPanel,
  type PrintedCardDeliveryFilter,
  type PrintedQrCardsWorkflowStep,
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
import { ReceptionDesignCopy } from "./reception-design-copy";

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
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedGuestId, setSelectedGuestId] = useState("");
  // window.location still holds the previous page while a client-side navigation renders.
  const requestedTab = useSearchParams()?.get("tab") ?? null;
  const [activeTab, setActiveTab] = useState<InvitationHubTab>(() =>
    parseInvitationHubTab(requestedTab),
  );
  const [printPanelTarget, setPrintPanelTarget] = useState<{
    key: number;
    step: PrintedQrCardsWorkflowStep;
    filter: PrintedCardDeliveryFilter;
  }>({ key: 0, step: "export", filter: "ALL" });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncFromUrl = () => {
      setActiveTab(parseInvitationHubTab(new URLSearchParams(window.location.search).get("tab")));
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
    queryFn: ({ signal }) => listPlanningGuests(api, weddingId, 1, "", signal),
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

  if (!scope) {
    const activeReceptions = (receptions.data ?? []).filter((r) => r.status === "ACTIVE");
    const statusRows = overview.data?.receptions ?? [];
    return (
      <div className="space-y-6">
        <SavedInvitation weddingId={weddingId} />
        <section
          data-testid="wedding-template-receptions-overview"
          className="rounded-2xl border bg-card p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-xl font-semibold">
                Áp dụng mẫu thiệp chung &amp; các bản thiết kế theo buổi tiệc
              </h2>
              <p className="max-w-2xl text-sm text-muted-foreground">
                Mẫu thiệp chung ở trên là khung thiết kế mặc định cho các buổi tiệc trong không gian
                cưới. Bạn có thể dùng mẫu chung hoặc thiết kế riêng cho từng tiệc.
              </p>
            </div>
            {activeReceptions.length === 0 && (
              <Button asChild size="sm" className="rounded-xl gap-1.5">
                <Link href={`${receptionPath(weddingId)}?create=1`}>
                  <Plus className="size-4" aria-hidden="true" />
                  Tạo tiệc đầu tiên
                </Link>
              </Button>
            )}
          </div>

          {statusRows.length > 0 ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {statusRows.map((row) => (
                <div
                  key={row.receptionId}
                  data-overview-reception={row.receptionId}
                  className="flex flex-col justify-between gap-3 rounded-xl border bg-muted/20 p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{row.name}</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          row.designMode === "CUSTOM"
                            ? "bg-indigo-100 text-indigo-900"
                            : "bg-primary/10 text-primary"
                        }`}
                      >
                        <Layers className="size-3" aria-hidden="true" />
                        {row.designMode === "CUSTOM"
                          ? "Thiết kế riêng"
                          : `Mẫu chung${row.pinnedSharedVersion ? ` · v${row.pinnedSharedVersion}` : ""}`}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Trạng thái:{" "}
                      <span className="font-medium text-foreground">
                        {row.effectivePublished ? "Đang xuất bản" : "Chưa xuất bản"}
                      </span>
                    </p>
                  </div>
                  <div>
                    <Button asChild variant="outline" size="sm" className="rounded-xl gap-1.5">
                      <Link href={`${receptionPath(weddingId, row.receptionId)}/invitations`}>
                        <CalendarHeart className="size-4 text-primary" aria-hidden="true" />
                        Mở Thiệp mời &amp; Gửi thiệp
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
                    className="rounded-xl gap-2"
                  >
                    <Link href={`${receptionPath(weddingId, rec.id)}/invitations`}>
                      <CalendarHeart className="size-4 text-primary" aria-hidden="true" />
                      {rec.name} · Thiệp mời &amp; Gửi thiệp
                    </Link>
                  </Button>
                ))}
              </div>
            )
          )}
        </section>
      </div>
    );
  }

  const summary = deliverySummary.data;

  return (
    <div className="space-y-6">
      {summary && (
        <section
          aria-label={t("hub.kpiTotal")}
          data-testid="invitation-delivery-kpi-bar"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-2xl border bg-card p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>{t("hub.kpiTotal")}</span>
              <Users className="size-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
              {summary.totalInvitations}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("hub.prefBreakdown", {
                online: summary.preferOnlineCount,
                printed: summary.preferPrintedCount,
                both: summary.preferBothCount,
              })}
            </p>
          </div>

          <button
            type="button"
            onClick={() => selectTab("online")}
            className={`rounded-2xl border bg-card p-4 text-left shadow-xs transition hover:border-primary/40 hover:bg-muted/20 ${
              activeTab === "online" ? "ring-2 ring-primary/25" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>{t("hub.kpiOnline")}</span>
              <Send className="size-4 text-sky-600" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-sky-700">
              {summary.onlineTotalCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("hub.kpiOnlineSub", {
                sent: summary.onlineSentCount,
                link: summary.linkSharedCount,
              })}
            </p>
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
            className={`rounded-2xl border bg-card p-4 text-left shadow-xs transition hover:border-primary/40 hover:bg-muted/20 ${
              activeTab === "print" ? "ring-2 ring-primary/25" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>{t("hub.kpiPrinted")}</span>
              <Printer className="size-4 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-emerald-700">
              {summary.handDeliveredCount} / {summary.printedExportedCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("hub.kpiPrintedSub", {
                delivered: summary.handDeliveredCount,
                exported: summary.printedExportedCount,
              })}
            </p>
          </button>

          <button
            type="button"
            onClick={() => openPrintTab("export", "NOT_SENT_ANY")}
            className="rounded-2xl border bg-card p-4 text-left shadow-xs transition hover:border-amber-300 hover:bg-amber-50/40"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>{t("hub.kpiNotSent")}</span>
              <CheckCircle2 className="size-4 text-amber-600" aria-hidden="true" />
            </div>
            <p
              className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                summary.notSentAnyCount > 0 ? "text-amber-700" : "text-emerald-700"
              }`}
            >
              {summary.notSentAnyCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{t("hub.kpiNotSentSub")}</p>
          </button>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div
          role="tablist"
          aria-label={t("hub.tabsLabel")}
          className="inline-flex flex-wrap gap-1.5 rounded-xl bg-muted/60 p-1"
        >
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
                className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === "design" && (
          <div className="flex flex-wrap items-center gap-2">
            {(design.data?.document ?? design.data?.sharedDocument) && (
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl gap-1.5"
                data-testid="open-guest-resolved-preview"
                onClick={() => setPreviewOpen(true)}
              >
                <Eye className="size-4" aria-hidden="true" />
                Xem thử theo khách mời
              </Button>
            )}
            <ReceptionDesignCopy weddingId={weddingId} />
          </div>
        )}
      </div>

      {activeTab === "design" && (
        <>
          <SavedInvitation weddingId={weddingId} />
          <PrintCardSummary
            weddingId={weddingId}
            receptionId={scope.receptionId}
            onExport={() => openPrintTab("export", "ALL")}
          />
        </>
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
        title={`Xem thử thiệp · ${scope.name ?? "Buổi tiệc"}`}
      >
        <div className="space-y-4 text-sm">
          {canViewGuests && (
            <label className="block space-y-1">
              <span className="font-medium">Chọn khách mời để xem thử dữ liệu cá nhân:</span>
              <select
                aria-label="Chọn khách mời xem thử"
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                value={selectedGuestId}
                onChange={(e) => setSelectedGuestId(e.target.value)}
              >
                <option value="">Mặc định (Quý khách)</option>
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
              Đang dựng bản xem thử…
            </p>
          ) : resolvedPreview.data?.document ? (
            <div className="space-y-3">
              <div className="rounded-xl border bg-muted/30 p-3 text-xs">
                <div>
                  <strong>Người nhận:</strong>{" "}
                  {resolvedPreview.data.bindingContext.recipientLabel || "Quý khách"}
                </div>
                <div>
                  <strong>Lời mời:</strong> {resolvedPreview.data.content}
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
            <p className="text-muted-foreground">Chưa có thiết kế để xem thử.</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
