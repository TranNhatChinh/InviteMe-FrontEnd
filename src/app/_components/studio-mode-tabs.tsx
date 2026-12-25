"use client";

import Link from "next/link";
import { Printer, Smartphone } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { invitationWorkspaceBase } from "@/shared/lib/invitation-scope";

export function StudioModeTabs({
  weddingId,
  mode,
  onlineHref,
}: {
  weddingId: string;
  mode: "online" | "print";
  /** A reception using the shared invitation edits it at wedding level. */
  onlineHref?: string | undefined;
}) {
  const { t } = useTranslation("printCard");
  const base = `${invitationWorkspaceBase(weddingId, useReceptionScope())}/studio`;
  return (
    <nav aria-label={t("modes.label")} className="flex rounded-full border bg-muted p-0.5 text-sm">
      {(["online", "print"] as const).map((value) => {
        const Icon = value === "print" ? Printer : Smartphone;
        return (
          <Link
            key={value}
            href={value === "print" ? `${base}?mode=print` : (onlineHref ?? base)}
            aria-current={mode === value ? "page" : undefined}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 font-medium aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t(`modes.${value}`)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
