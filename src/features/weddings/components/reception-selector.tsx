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
        className="rounded-xl border border-dashed border-primary/25 bg-background/80 p-3 text-xs"
      >
        <p className="font-semibold text-foreground">
          {isOwner ? "Chưa có buổi tiệc nào" : "Chưa có buổi tiệc được giao"}
        </p>
        <p className="mt-1 leading-relaxed text-muted-foreground">
          {isOwner
            ? "Tạo buổi tiệc đầu tiên để quản lý khách mời, RSVP, sơ đồ bàn và đón khách."
            : "Liên hệ chủ đám cưới để được phân công buổi tiệc."}
        </p>
        {isOwner && (
          <Button asChild size="sm" className="mt-2.5 w-full rounded-lg gap-1.5">
            <Link
              href={`${receptionPath(weddingId)}?create=1`}
              onClick={(event) => {
                if (!canLeaveReception(tGuests("discardChanges"))) event.preventDefault();
              }}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              Tạo tiệc đầu tiên
            </Link>
          </Button>
        )}
      </div>
    );
  }

  // 1 reception: static badge showing name/date/venue, NEVER a 1-option dropdown!
  const single = active.length === 1 && !seatingStudio ? disambiguated[0] : undefined;
  if (single) {
    return (
      <div
        data-reception-scope-state="single"
        className="mb-1.5 flex min-h-11 w-full items-center rounded-xl border border-primary/15 bg-background/80 px-2.5 py-2"
      >
        <span
          className="mr-2.5 flex w-7 shrink-0 items-center justify-center border-r border-primary/15 pr-2 text-primary"
          aria-hidden="true"
        >
          <CalendarHeart className="size-4" strokeWidth={1.6} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-4 text-foreground">
            {single.label}
          </span>
          {single.description && (
            <span className="mt-0.5 block truncate text-[0.7rem] leading-4 text-muted-foreground">
              {single.description}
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
        options={disambiguated.map((opt) => ({
          id: opt.id,
          label: opt.label,
          description: opt.description,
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
