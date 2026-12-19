"use client";

import Link from "next/link";
import { ReceptionSwitcherMenu } from "./reception-switcher-menu";
import { Button } from "@/shared/ui/button";
import { usePermission } from "@/shared/components/permission-guard";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { listReceptions, receptionDisplayName, receptionKeys } from "../api/reception.api";
import { canLeaveReception } from "@/shared/lib/reception-switch";
import {
  receptionPath,
  receptionSelectionHref,
  receptionToolAccess,
  receptionToolHref,
  receptionToolSection,
} from "../lib/reception-navigation";
import { useReceptionPermissionOptions } from "../lib/use-reception-permission-options";

export { receptionPath } from "../lib/reception-navigation";

const changeEvent = "inviteme:reception-selection";
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(changeEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(changeEvent, listener);
  };
}
function remember(weddingId: string, receptionId: string) {
  try {
    localStorage.setItem(`reception:${weddingId}`, receptionId);
  } catch {
    /* URL remains authoritative when storage is unavailable. */
  }
  window.dispatchEvent(new Event(changeEvent));
}
export function useSelectedReception(weddingId: string) {
  const { api } = useRuntime();
  const list = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: env.multiReception,
  });
  const pathname = usePathname();
  const stored = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(`reception:${weddingId}`);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const prefix = `${receptionPath(weddingId)}/`;
  const routeId = pathname.startsWith(prefix) ? pathname.slice(prefix.length).split("/")[0] : null;
  useEffect(() => {
    if (routeId) remember(weddingId, routeId);
  }, [routeId, weddingId]);
  return routeId ?? (list.data?.some((row) => row.id === stored) ? stored : null);
}

function SeatingOverviewLink({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation("guests", { keyPrefix: "receptionTools" });
  const params = useSearchParams();
  return (
    <Button asChild size="sm" variant="outline">
      <Link
        href={receptionToolHref(weddingId, "seating", undefined, params.get("view"))}
        onClick={(event) => {
          if (!canLeaveReception(t("discardChanges"))) event.preventDefault();
        }}
      >
        {t("overview")}
      </Link>
    </Button>
  );
}

export function ReceptionSelector({
  weddingId,
  selectedId: selectedIdProp,
  autoSelect = false,
  seatingStudio = false,
}: {
  weddingId: string;
  selectedId?: string;
  autoSelect?: boolean;
  seatingStudio?: boolean;
}) {
  const { language } = useLocale();
  const { access } = usePermission();
  const { t } = useTranslation("cohost");
  const { api } = useRuntime();
  const router = useRouter();
  const pathname = usePathname();
  const { t: tGuests } = useTranslation("guests", { keyPrefix: "receptionTools" });
  const selectedFromStore = useSelectedReception(weddingId);
  const selectedId = selectedIdProp ?? selectedFromStore ?? "";
  const receptions = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
  });
  const tool = receptionToolSection(pathname, weddingId);
  const policy = tool ? receptionToolAccess[tool] : undefined;
  const allowed = useReceptionPermissionOptions(weddingId, policy?.permissions ?? [], {
    enabled: Boolean(tool),
    wideOnly: policy?.wideOnly,
  });
  const active = tool
    ? allowed.options
    : (receptions.data?.filter((row) => row.status === "ACTIVE") ?? []);
  const onlyId = active.length === 1 ? active[0]?.id : undefined;

  useEffect(() => {
    if (!autoSelect || tool || selectedId || !onlyId) return;
    const href = receptionSelectionHref(pathname, weddingId, onlyId);
    if (href && href !== pathname) router.replace(href);
  }, [autoSelect, onlyId, pathname, router, selectedId, tool, weddingId]);

  if (receptions.isPending || (tool && allowed.pending))
    return (
      <p role="status" className="px-2 text-sm text-muted-foreground">
        {t("workspace.loadingReceptions")}
      </p>
    );
  if (receptions.isError || (tool && allowed.error && !active.length))
    return (
      <button
        type="button"
        className="px-2 text-left text-sm text-destructive"
        onClick={() => (tool ? allowed.retry() : void receptions.refetch())}
      >
        {t("workspace.receptionLoadFailed")} {t("workspace.retry")}
      </button>
    );
  if (seatingStudio && active.length < 2) return null;
  const assignedOnly = Boolean(access?.receptionIds);
  return (
    <div
      className={seatingStudio ? "flex min-w-0 flex-wrap items-center gap-2" : "w-full max-w-60"}
    >
      {seatingStudio && <SeatingOverviewLink weddingId={weddingId} />}
      <ReceptionSwitcherMenu
        value={tool && !active.some((row) => row.id === selectedId) ? "" : selectedId}
        managementHref={seatingStudio ? undefined : receptionPath(weddingId)}
        options={active.map((row) => ({
          id: row.id,
          label: receptionDisplayName(row),
          description: assignedOnly
            ? ""
            : row.status === "DELETING"
              ? t("workspace.deleting")
              : row.startsAt
                ? formatDate(row.startsAt, language, {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    timeZone: row.timezone,
                  })
                : t("workspace.dateNotSet"),
        }))}
        labels={
          assignedOnly
            ? {
                selectReception: t("workspace.selectReception"),
                menuTitle: t("workspace.switchReception"),
                emptyTitle: t("workspace.emptyTitle"),
                emptyDescription: t("workspace.emptyDescription"),
                manage: t("workspace.viewAssignedReceptions"),
              }
            : {
                selectReception: t("workspace.selectAnyReception"),
                menuTitle: seatingStudio
                  ? tGuests("switchReception")
                  : t("workspace.selectAnyReception"),
                emptyTitle: t("workspace.noReceptionsTitle"),
                emptyDescription: t("workspace.noReceptionsDescription"),
                manage: t("workspace.manageReceptions"),
              }
        }
        onSelect={(id) => {
          if ((!tool && id === selectedId) || !active.some((row) => row.id === id)) return;
          const view = new URLSearchParams(window.location.search).get("view");
          const href = tool
            ? receptionToolHref(weddingId, tool, id, view)
            : access?.receptionIds
              ? receptionPath(weddingId, id)
              : receptionSelectionHref(pathname, weddingId, id);
          if (!href || href === pathname + window.location.search) return;
          if (!canLeaveReception(tGuests("discardChanges"))) return;
          remember(weddingId, id);
          router.push(href);
        }}
      />
    </div>
  );
}
