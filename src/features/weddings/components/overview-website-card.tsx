"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
      className="rounded-2xl border bg-card p-5 sm:p-6"
      aria-labelledby="overview-website-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="overview-website-heading" className="font-display text-xl">
          {t("overviewWebsite.title")}
        </h2>
        <span
          className={`rounded-full px-3 py-1 text-xs ${state === "published" ? "bg-emerald-50 text-emerald-800" : state === "changes" ? "bg-amber-50 text-amber-900" : "bg-muted text-muted-foreground"}`}
        >
          {t(`overviewWebsite.${state}`)}
        </span>
      </div>
      <p className="mt-3 break-all text-sm text-muted-foreground">{path}</p>
      {!published && !website.isError && !website.isPending && (
        <p className="mt-2 text-sm text-muted-foreground">{t("overviewWebsite.publishHint")}</p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href={`/weddings/${weddingId}/website`}>{t("overviewWebsite.builder")}</Link>
        </Button>
        {website.isError && (
          <Button variant="outline" onClick={() => void website.refetch()}>
            {t("overviewWebsite.retry")}
          </Button>
        )}
        {published && (
          <>
            <Button asChild>
              <Link href={path} target="_blank" rel="noopener noreferrer">
                {t("overviewWebsite.view")}
              </Link>
            </Button>
            <Button variant="outline" onClick={() => void copyLink()}>
              {t("overviewWebsite.copy")}
            </Button>
          </>
        )}
      </div>
      <p role="status" className="mt-2 text-sm text-muted-foreground">
        {copyState !== "idle" &&
          t(`overviewWebsite.${copyState === "error" ? "copyError" : "copied"}`)}
      </p>
    </section>
  );
}
