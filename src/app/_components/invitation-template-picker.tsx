"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Printer, Smartphone } from "lucide-react";
import { AuthGuard } from "@/features/auth";
import {
  buildPaperStudioHref,
  parseTemplatePickerMode,
  type TemplatePickerMode,
} from "@/features/invitations";
import { listPublicTemplates } from "@/features/public";
import {
  parseStudioDocument,
  resolveInvitationDocument,
  TemplateThumbnail,
  TemplateStudio,
} from "@/features/template-studio";
import { WeddingAccessProvider } from "@/features/weddings";
import { useRuntime } from "@/core/config/runtime";
import { PermissionGuard } from "@/shared/components/permission-guard";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { invitationWorkspaceBase } from "@/shared/lib/invitation-scope";
import { Button } from "@/shared/ui/button";
import { PaperTemplateGallery, usePaperTemplates } from "./paper-template-gallery";

export function InvitationTemplatePicker({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("invitations");
  const { api } = useRuntime();
  const router = useRouter();
  const searchParams = useSearchParams();
  const scope = useReceptionScope();
  const base = invitationWorkspaceBase(weddingId, scope);

  const [mode, setMode] = useState<TemplatePickerMode>(() =>
    parseTemplatePickerMode(searchParams?.get("mode")),
  );
  const [demo, setDemo] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");

  const templates = useQuery({
    queryKey: ["public-templates"],
    queryFn: ({ signal }) => listPublicTemplates(api, signal),
  });
  const paperTemplates = usePaperTemplates();

  const catalog = (templates.data ?? []).flatMap((item) => {
    try {
      return [
        {
          ...item,
          document: resolveInvitationDocument(parseStudioDocument(item.configurationJson)),
        },
      ];
    } catch {
      return [];
    }
  });
  const selected = catalog.find((item) => item.slug === demo);

  function selectMode(next: TemplatePickerMode) {
    setMode(next);
    setDemo(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "online") {
        url.searchParams.delete("mode");
      } else {
        url.searchParams.set("mode", "print");
      }
      window.history.replaceState(null, "", url.toString());
    }
  }

  return (
    <AuthGuard>
      <WeddingAccessProvider weddingId={weddingId}>
        <PermissionGuard permission="WEDDING_EDIT">
          {selected ? (
            <div>
              <header className="sticky top-0 z-[100] flex flex-wrap items-center justify-between gap-3 border-b bg-card p-4">
                <Button variant="outline" onClick={() => setDemo(null)}>
                  <ArrowLeft className="mr-2 size-4" aria-hidden="true" />
                  {t("picker.backToTemplates")}
                </Button>
                <p className="font-medium">{selected.name}</p>
                <Button asChild>
                  <Link href={`${base}/studio?template=${encodeURIComponent(selected.slug)}`}>
                    {t("picker.editApply")}
                  </Link>
                </Button>
              </header>
              <TemplateStudio
                key={selected.slug}
                initialTemplate={selected.slug}
                initialDocument={JSON.stringify(selected.document)}
                initialPreview
                resolvedMusic={selected.music ?? null}
                musicLibraryLookup={false}
              />
            </div>
          ) : (
            <main id="main-content" className="min-h-screen bg-background px-4 py-8 sm:px-8">
              <div className="mx-auto max-w-6xl space-y-6">
                <Link
                  href={`${base}/invitations`}
                  className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  {t("picker.back")}
                </Link>

                {/* Header + Clear 2-Channel Switcher */}
                <div className="flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h1 className="font-display text-3xl font-semibold text-foreground">
                      {t("saved.chooseTemplate")}
                    </h1>
                    <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
                      {mode === "online"
                        ? t("templateHub.online.description")
                        : t("templateHub.print.description")}
                    </p>
                  </div>

                  <div
                    role="tablist"
                    aria-label={t("templateHub.filterAria")}
                    className="inline-flex shrink-0 gap-1.5 rounded-2xl bg-muted/70 p-1.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "online"}
                      data-testid="picker-mode-online"
                      onClick={() => selectMode("online")}
                      className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                        mode === "online"
                          ? "bg-card text-sky-700 shadow-xs ring-1 ring-sky-200 dark:text-sky-300"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Smartphone className="size-4" aria-hidden="true" />
                      <span>{t("templateHub.filters.online")}</span>
                      {templates.isSuccess && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums">
                          {catalog.length}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "print"}
                      data-testid="picker-mode-print"
                      onClick={() => selectMode("print")}
                      className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                        mode === "print"
                          ? "bg-card text-amber-800 shadow-xs ring-1 ring-amber-200 dark:text-amber-300"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Printer className="size-4" aria-hidden="true" />
                      <span>{t("templateHub.filters.print")}</span>
                      {paperTemplates.isSuccess && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums">
                          {paperTemplates.data.length}
                        </span>
                      )}
                    </button>
                  </div>
                </div>

                {mode === "online" ? (
                  <section
                    data-testid="picker-online-section"
                    className="space-y-5 rounded-3xl border border-sky-200/70 bg-card/60 p-5 sm:p-6 dark:border-sky-900/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-100/80 px-2.5 py-0.5 text-xs font-semibold text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                        <Smartphone className="size-3.5" aria-hidden="true" />
                        <span>{t("templateHub.online.badge")}</span>
                      </span>
                      <div className="flex flex-wrap gap-2" aria-label={t("picker.filters")}>
                        {["all", "minimalism", "song-hy"].map((value) => (
                          <Button
                            key={value}
                            size="sm"
                            variant={filter === value ? "default" : "outline"}
                            className="rounded-full"
                            aria-pressed={filter === value}
                            onClick={() => setFilter(value)}
                          >
                            {t(`picker.${value}`)}
                          </Button>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {catalog
                        .filter((item) => filter === "all" || item.slug.startsWith(filter))
                        .map((item) => (
                          <article
                            key={item.id}
                            className="flex flex-col overflow-hidden rounded-2xl border bg-card p-4 shadow-2xs"
                          >
                            <button
                              type="button"
                              className="block w-full overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-primary"
                              onClick={() => setDemo(item.slug)}
                              aria-label={`${t("picker.demo")}: ${item.name}`}
                            >
                              <TemplateThumbnail document={item.document} fluid />
                            </button>
                            <h2 className="mt-4 font-display text-xl">{item.name}</h2>
                            <p className="mt-1 text-sm text-muted-foreground">{item.theme}</p>
                            <div className="mt-auto flex flex-wrap gap-2 pt-4">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setDemo(item.slug)}
                              >
                                {t("picker.demo")}
                              </Button>
                              <Button asChild size="sm">
                                <Link
                                  href={`${base}/studio?template=${encodeURIComponent(item.slug)}`}
                                >
                                  {t("picker.editApply")}
                                </Link>
                              </Button>
                            </div>
                          </article>
                        ))}
                    </div>
                  </section>
                ) : (
                  <section
                    data-testid="picker-print-section"
                    className="space-y-4 rounded-3xl border border-amber-200/80 bg-card/60 p-5 sm:p-6 dark:border-amber-900/40"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-amber-100/80 px-2.5 py-0.5 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                        <Printer className="size-3.5" aria-hidden="true" />
                        <span>{t("templateHub.print.badge")}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {t("templateHub.print.quickGallerySubtitle")}
                      </span>
                    </div>

                    <PaperTemplateGallery
                      hideHeading
                      onUse={(templateId) => {
                        router.push(
                          buildPaperStudioHref({
                            weddingId,
                            receptionId: scope?.receptionId,
                            paperTemplate: templateId,
                          }),
                        );
                      }}
                    />
                  </section>
                )}
              </div>
            </main>
          )}
        </PermissionGuard>
      </WeddingAccessProvider>
    </AuthGuard>
  );
}
