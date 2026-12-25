"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Pencil, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRuntime } from "@/core/config/runtime";
import { PrintCardThumbnail } from "@/features/template-studio";
import { receptionPath } from "@/features/weddings";
import { getPrintWorkspace, printDesignKey } from "@/shared/api/print-design";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";

/** Paper card entry next to the online design, so both are designed from one place. */
export function PrintCardSummary({
  weddingId,
  receptionId,
  onExport,
}: {
  weddingId: string;
  receptionId: string;
  onExport: () => void;
}) {
  const { t } = useTranslation("printCard");
  const { api } = useRuntime();
  const { can } = usePermission();
  const workspace = useQuery({
    queryKey: printDesignKey(weddingId, receptionId),
    queryFn: ({ signal }) => getPrintWorkspace(api, weddingId, receptionId, signal),
  });
  const data = workspace.data;
  const design = data?.designs.find((value) => value.isActive) ?? data?.designs[0];
  const facts = useMemo(
    () => ({
      coupleNames: data?.coupleNames,
      invitationTitle: data?.invitationTitle ?? "",
      startsAt: data?.startsAt,
      timezone: data?.timezone ?? "Asia/Ho_Chi_Minh",
      venueName: data?.venueName,
      venueAddress: data?.venueAddress,
    }),
    [data],
  );
  const state = !design
    ? "none"
    : !design.isActive
      ? "draft"
      : design.outdated
        ? "outdated"
        : design.hasUnfinalizedChanges
          ? "changed"
          : "ready";
  return (
    <section
      aria-labelledby="print-card-summary"
      className="grid overflow-hidden rounded-3xl border bg-card md:grid-cols-[304px_1fr]"
    >
      <div className="grid min-h-60 place-items-center border-b bg-muted/40 p-6 md:border-b-0 md:border-r">
        {design ? (
          <PrintCardThumbnail card={design.document} facts={facts} label={t("summary.title")} />
        ) : (
          <Printer className="size-12 text-muted-foreground" aria-hidden="true" />
        )}
      </div>
      <div className="space-y-4 p-5 sm:p-7 lg:p-8">
        <div className="space-y-1">
          <h2 id="print-card-summary" className="text-2xl">
            {t("summary.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("summary.description")}</p>
        </div>
        {workspace.isError ? (
          <p role="status" className="text-sm">
            {t("export.loadFailed")}{" "}
            <button type="button" className="underline" onClick={() => void workspace.refetch()}>
              {t("export.retry")}
            </button>
          </p>
        ) : (
          data && (
            <p className="text-sm font-medium">
              {design &&
                `${t(`types.${design.cardType}`)} ${design.size
                  .split("x")
                  .map((mm) => Number(mm) / 10)
                  .join(" × ")} cm · `}
              {t(`summary.${state}`)}
            </p>
          )
        )}
        <div className="flex flex-wrap gap-2.5 border-t pt-4">
          {can("WEDDING_EDIT") && (
            <Button
              asChild
              variant="outline"
              className="border-rose-200/80 bg-rose-50/80 text-foreground hover:bg-rose-100/80"
            >
              <Link href={`${receptionPath(weddingId, receptionId)}/studio?mode=print`}>
                <Pencil className="size-4" aria-hidden="true" />
                {t(design ? "summary.edit" : "summary.create")}
              </Link>
            </Button>
          )}
          {design?.isActive && !design.outdated && (
            <Button type="button" variant="outline" onClick={onExport}>
              <Printer className="size-4" aria-hidden="true" />
              {t("summary.export")}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
