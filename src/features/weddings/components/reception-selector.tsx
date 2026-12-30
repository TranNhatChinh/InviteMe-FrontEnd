"use client";

import Link from "next/link";
import { CalendarHeart, Plus } from "lucide-react";
import { ReceptionSwitcherMenu } from "./reception-switcher-menu";
import { Button } from "@/shared/ui/button";
import { usePermission } from "@/shared/components/permission-guard";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { disambiguateReceptions, listReceptions, receptionKeys } from "../api/reception.api";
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
export function rememberSelectedReception(weddingId: string, receptionId: string) {
  try {
    localStorage.setItem(`reception:${weddingId}`, receptionId);
  } catch {
    /* URL remains authoritative when storage is unavailable. */
  }
  window.dispatchEvent(new Event(changeEvent));
}
export function useSelectedReception(weddingId: string) {
  const { api } = useRuntime();
  const { access } = usePermission();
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
  const receptionIds = access?.receptionIds;
  const viewable = useMemo(
    () =>
      (list.data ?? []).filter(
        (row) => row.status !== "DELETING" && (!receptionIds || receptionIds.includes(row.id)),
      ),
    [list.data, receptionIds],
  );
  useEffect(() => {
    if (routeId) rememberSelectedReception(weddingId, routeId);
  }, [routeId, weddingId]);
  if (routeId && viewable.some((row) => row.id === routeId)) return routeId;
  if (stored && viewable.some((row) => row.id === stored)) return stored;
  return viewable[0]?.id ?? null;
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
  isOwner: isOwnerProp,
  assignedReceptionIds: assignedReceptionIdsProp,
}: {
  weddingId: string;
  selectedId?: string;
  autoSelect?: boolean;
  seatingStudio?: boolean;
  isOwner?: boolean;
  assignedReceptionIds?: readonly string[] | null;
}) {
  const { language } = useLocale();
  const permissionCtx = usePermission();
  const isOwner = isOwnerProp ?? permissionCtx.isOwner;
  const receptionIds =
    assignedReceptionIdsProp !== undefined
      ? (assignedReceptionIdsProp ?? undefined)
      : permissionCtx.access?.receptionIds;
  const { t } = useTranslation("cohost");
  const { t: tNav } = useTranslation("navigation");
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
  const viewableReceptions = useMemo(
    () =>
      (receptions.data ?? []).filter(
        (row) => row.status !== "DELETING" && (!receptionIds || receptionIds.includes(row.id)),
      ),
    [receptionIds, receptions.data],
  );
  const active = seatingStudio && tool ? allowed.options : viewableReceptions;
  const onlyId = active.length === 1 ? active[0]?.id : undefined;

  useEffect(() => {
    if (!autoSelect || tool || selectedId || !onlyId) return;
    const href = receptionSelectionHref(pathname, weddingId, onlyId);
    if (href && href !== pathname) router.replace(href);
  }, [autoSelect, onlyId, pathname, router, selectedId, tool, weddingId]);

  const disambiguated = useMemo(
    () =>
      disambiguateReceptions(active, (startsAt, timezone) =>
        startsAt
          ? formatDate(startsAt, language, {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              timeZone: timezone,
            })
          : t("workspace.dateNotSet"),
      ),
    [active, language, t],
  );

  if (receptions.isPending || (seatingStudio && tool && allowed.pending))
    return (
      <p role="status" className="px-2 py-1 text-xs text-muted-foreground">
        {t("workspace.loadingReceptions")}
      </p>
    );
  if (receptions.isError || (seatingStudio && tool && allowed.error && !active.length))
    return (
      <button
        type="button"
        className="px-2 py-1 text-left text-xs text-destructive underline"
        onClick={() => (seatingStudio && tool ? allowed.retry() : void receptions.refetch())}
      >
        {t("workspace.receptionLoadFailed")} {t("workspace.retry")}
      </button>
    );
  if (seatingStudio && active.length < 2) return null;

  // 0 receptions: show direct CTA to create the first reception, zero dead ends!
  if (active.length === 0) {
    return (
      <div
        data-reception-scope-state="empty"
        className="mb-1.5 rounded-lg border border-dashed border-primary/35 bg-card p-3 text-xs shadow-2xs"
      >
        <p className="font-semibold text-foreground">
          {isOwner ? tNav("noReceptionTitle") : tNav("noReceptionAssignedTitle")}
        </p>
        <p className="mt-1 leading-relaxed text-muted-foreground">
          {isOwner ? tNav("noReceptionDescription") : tNav("noReceptionAssignedDescription")}
        </p>
        {isOwner && (
          <Button asChild size="sm" className="mt-2.5 w-full gap-1.5 rounded-lg">
            <Link
              href={`${receptionPath(weddingId)}?create=1`}
              onClick={(event) => {
                if (!canLeaveReception(tGuests("discardChanges"))) event.preventDefault();
              }}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              {tNav("createFirstReception")}
            </Link>
          </Button>
        )}
      </div>
    );
  }

  const receptionById = new Map(active.map((row) => [row.id, row]));
  const formatReceptionDate = (startsAt: string | null, timezone: string) =>
    startsAt
      ? formatDate(startsAt, language, {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          timeZone: timezone,
        })
      : t("workspace.dateNotSet");

  // 1 reception: static badge showing name/date/status, NEVER a 1-option dropdown!
  const single = active.length === 1 && !seatingStudio ? disambiguated[0] : undefined;
  if (single) {
    const singleRow = receptionById.get(single.id);
    const singleDate = singleRow
      ? formatReceptionDate(singleRow.startsAt, singleRow.timezone)
      : single.description;
    const singleFullTitle = [single.label, singleDate, singleRow?.venueName?.trim()]
      .filter(Boolean)
      .join(" · ");
    return (
      <div
        data-reception-scope-state="single"
        title={singleFullTitle}
        className="mb-1.5 flex min-h-12 w-full items-center gap-2.5 rounded-lg border border-border bg-card px-2.5 py-2 shadow-2xs"
      >
        <span
          className="flex size-8 shrink-0 items-center justify-center rounded-md bg-petal text-primary-hover"
          aria-hidden="true"
        >
          <CalendarHeart className="size-4" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold leading-tight text-foreground">
              {single.label}
            </span>
            {singleRow && (
              <span
                aria-hidden="true"
                className={`size-1.5 shrink-0 rounded-full ${
                  singleRow.status === "FINALIZED" ? "bg-slate-400" : "bg-emerald-500"
                }`}
              />
            )}
          </span>
          {singleDate && (
            <span className="mt-0.5 block truncate text-[11px] leading-tight text-muted-foreground tabular-nums">
              {singleDate}
            </span>
          )}
        </span>
      </div>
    );
  }

  // >= 2 receptions: dropdown switcher with duplicate-name disambiguation!
  const assignedOnly = Boolean(receptionIds);
  const currentSelected = active.some((row) => row.id === selectedId)
    ? selectedId
    : (active[0]?.id ?? "");

  return (
    <div
      data-reception-scope-state="multi"
      className={seatingStudio ? "flex min-w-0 flex-wrap items-center gap-2" : "mb-1.5 w-full"}
    >
      {seatingStudio && <SeatingOverviewLink weddingId={weddingId} />}
      <ReceptionSwitcherMenu
        value={currentSelected}
        managementHref={seatingStudio ? undefined : receptionPath(weddingId)}
        createHref={isOwner && !seatingStudio ? `${receptionPath(weddingId)}?create=1` : undefined}
        options={disambiguated.map((opt) => {
          const row = receptionById.get(opt.id);
          return {
            id: opt.id,
            label: opt.label,
            description: opt.description,
            dateLabel: row ? formatReceptionDate(row.startsAt, row.timezone) : opt.description,
            venueName: row?.venueName?.trim() || undefined,
            status: row?.status,
          };
        })}
        labels={
          assignedOnly
            ? {
                selectReception: t("workspace.selectReception"),
                menuTitle: t("workspace.switchReception"),
                emptyTitle: t("workspace.emptyTitle"),
                emptyDescription: t("workspace.emptyDescription"),
                manage: t("workspace.viewAssignedReceptions"),
                countLabel: tNav("receptionCount", { count: active.length }),
                statusActive: tNav("receptionActive"),
                statusFinalized: tNav("receptionFinalized"),
              }
            : {
                selectReception: t("workspace.selectAnyReception"),
                menuTitle: seatingStudio
                  ? tGuests("switchReception")
                  : t("workspace.selectAnyReception"),
                emptyTitle: t("workspace.noReceptionsTitle"),
                emptyDescription: t("workspace.noReceptionsDescription"),
                manage: t("workspace.manageReceptions"),
                createNew: tNav("createReceptionShort"),
                countLabel: tNav("receptionCount", { count: active.length }),
                statusActive: tNav("receptionActive"),
                statusFinalized: tNav("receptionFinalized"),
              }
        }
        onSelect={(id) => {
          if (!active.some((row) => row.id === id)) return;
          if (!canLeaveReception(tGuests("discardChanges"))) return;
          const view = new URLSearchParams(window.location.search).get("view");
          const toolAllowedOnTarget =
            !tool ||
            allowed.options.some((row) => row.id === id) ||
            (!receptionIds && !allowed.pending);
          const href = tool
            ? toolAllowedOnTarget
              ? receptionToolHref(weddingId, tool, id, view)
              : receptionPath(weddingId, id)
            : (receptionSelectionHref(pathname, weddingId, id) ?? receptionPath(weddingId, id));
          rememberSelectedReception(weddingId, id);
          if (href && href !== pathname + window.location.search) {
            router.push(href);
          }
        }}
      />
    </div>
  );
}
