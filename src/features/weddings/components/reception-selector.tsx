"use client";

import { ReceptionSwitcherMenu } from "./reception-switcher-menu";
import { usePermission } from "@/shared/components/permission-guard";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { listReceptions, receptionKeys } from "../api/reception.api";
import { receptionPath, receptionSelectionHref } from "../lib/reception-navigation";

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

export function ReceptionSelector({
  weddingId,
  selectedId: selectedIdProp,
  autoSelect = false,
}: {
  weddingId: string;
  selectedId?: string;
  autoSelect?: boolean;
}) {
  const { language } = useLocale();
  const { access } = usePermission();
  const { t } = useTranslation("cohost");
  const { api } = useRuntime();
  const router = useRouter();
  const pathname = usePathname();
  const selectedFromStore = useSelectedReception(weddingId);
  const selectedId = selectedIdProp ?? selectedFromStore ?? "";
  const receptions = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
  });
  const active = receptions.data?.filter((row) => row.status === "ACTIVE") ?? [];
  const onlyId = active.length === 1 ? active[0]?.id : undefined;

  useEffect(() => {
    if (!autoSelect || selectedId || !onlyId) return;
    const href = receptionSelectionHref(pathname, weddingId, onlyId);
    if (href) router.replace(href);
  }, [autoSelect, onlyId, pathname, router, selectedId, weddingId]);

  if (receptions.isPending)
    return (
      <p role="status" className="px-2 text-sm text-muted-foreground">
        {t("workspace.loadingReceptions")}
      </p>
    );
  if (receptions.isError)
    return (
      <button
        type="button"
        className="px-2 text-left text-sm text-destructive"
        onClick={() => void receptions.refetch()}
      >
        {t("workspace.receptionLoadFailed")} {t("workspace.retry")}
      </button>
    );
  const assignedOnly = Boolean(access?.receptionIds);
  return (
    <div className="w-full max-w-60">
      <ReceptionSwitcherMenu
        value={selectedId}
        managementHref={receptionPath(weddingId)}
        options={active.map((row) => ({
          id: row.id,
          label: t(`receptionTypes.${row.type}`),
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
                menuTitle: t("workspace.selectAnyReception"),
                emptyTitle: t("workspace.noReceptionsTitle"),
                emptyDescription: t("workspace.noReceptionsDescription"),
                manage: t("workspace.manageReceptions"),
              }
        }
        onSelect={(id) => {
          if (id === selectedId || !active.some((row) => row.id === id)) return;
          if (document.querySelector('[data-reception-saving="true"]')) return;
          if (
            document.querySelector('[data-reception-dirty="true"]') &&
            !window.confirm("Bạn có thay đổi chưa lưu. Chuyển sang tiệc khác?")
          )
            return;
          const next = id;
          remember(weddingId, next ?? "");
          const href = access?.receptionIds
            ? receptionPath(weddingId, next)
            : receptionSelectionHref(pathname, weddingId, next);
          if (href) router.push(href);
        }}
      />
    </div>
  );
}
