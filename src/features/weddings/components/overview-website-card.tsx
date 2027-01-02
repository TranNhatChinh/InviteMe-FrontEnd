"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Globe } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { getWebsite } from "../api/website.api";

export function OverviewWebsiteCard({
  weddingId,
  slug,
  isOwner,
}: {
  weddingId: string;
  slug: string;
  isOwner: boolean;
}) {
  const { t } = useTranslation("weddings");
  const { api } = useRuntime();
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const website = useQuery({
    queryKey: ["overview-website-status", weddingId],
    queryFn: ({ signal }) => getWebsite(api, weddingId, signal),
    enabled: isOwner,
  });
  if (!isOwner) return null;
  const published = !website.isError && website.data?.status === "PUBLISHED";
  const state = website.isError
    ? "error"
    : website.isPending
      ? "loading"
      : published
        ? website.data.hasUnpublishedChanges
          ? "changes"
          : "published"
        : "draft";
  const path = `/wedding/${encodeURIComponent(slug)}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  return (
    <section
      className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5 shadow-2xs"
      aria-labelledby="overview-website-heading"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
            <Globe className="size-4" aria-hidden="true" />
            {t("overviewWebsite.title")}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              state === "published"
                ? "bg-emerald-50 text-emerald-700"
                : state === "changes"
                  ? "bg-amber-50 text-amber-800"
                  : "bg-muted text-muted-foreground"
            }`}
          >
            {t(`overviewWebsite.${state}`)}
          </span>
        </div>

        <h2
          id="overview-website-heading"
          className="font-display text-lg font-semibold text-foreground"
        >
          {t("overviewWebsite.title")}
        </h2>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2">
          <span className="truncate font-mono text-xs text-muted-foreground">{path}</span>
          {published && (
            <button
              type="button"
              onClick={() => void copyLink()}
              aria-label={t("overviewWebsite.copy")}
              title={t("overviewWebsite.copy")}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-foreground transition hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {copyState === "copied" ? (
                <Check className="size-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5 text-muted-foreground" aria-hidden="true" />
              )}
              <span className="sr-only">{t("overviewWebsite.copy")}</span>
            </button>
          )}
        </div>

        {!published && !website.isError && !website.isPending && (
          <p className="text-xs leading-5 text-muted-foreground">
            {t("overviewWebsite.publishHint")}
          </p>
        )}

        {copyState !== "idle" && (
          <p role="status" className="text-xs text-muted-foreground">
            {t(`overviewWebsite.${copyState === "error" ? "copyError" : "copied"}`)}
          </p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3.5">
        <Button asChild size="sm" variant="outline" className="rounded-xl">
          <Link href={`/weddings/${encodeURIComponent(weddingId)}/website`}>
            {t("overviewWebsite.builder")}
          </Link>
        </Button>
        {website.isError && (
          <Button
            size="sm"
            variant="outline"
            className="rounded-xl"
            onClick={() => void website.refetch()}
          >
            {t("overviewWebsite.retry")}
          </Button>
        )}
        {published && (
          <Button asChild size="sm" className="rounded-xl gap-1.5">
            <Link href={path} target="_blank" rel="noopener noreferrer">
              {t("overviewWebsite.view")}
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}
