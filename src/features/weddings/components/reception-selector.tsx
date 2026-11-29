"use client";

import Link from "next/link";
import { Layers3 } from "lucide-react";
import { ReceptionSwitcherMenu } from "./reception-switcher-menu";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { listReceptions, receptionKeys, receptionLabels } from "../api/reception.api";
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
export function ReceptionSelector({ weddingId }: { weddingId: string }) {
  const { language } = useLocale();
  const { api } = useRuntime();
  const router = useRouter();
  const pathname = usePathname();
  const selectedId = useSelectedReception(weddingId);
  const receptions = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
  });
  if (receptions.isPending)
    return (
      <p role="status" className="px-2 text-sm text-muted-foreground">
        Đang tải tiệc…
      </p>
    );
  if (receptions.isError)
    return (
      <button className="px-2 text-sm text-destructive" onClick={() => void receptions.refetch()}>
        Không tải được tiệc. Thử lại
      </button>
    );
  const selected = receptions.data.find((row) => row.id === selectedId);
  return (
    <div className="space-y-1">
      <ReceptionSwitcherMenu
        value={selected?.id ?? "legacy"}
        options={[
          {
            id: "legacy",
            label: "Dữ liệu hiện tại",
            description: "Danh sách ban đầu",
            legacy: true,
          },
          ...receptions.data.map((row) => ({
            id: row.id,
            label: receptionLabels[row.type],
            description:
              row.status === "DELETING"
                ? "Đang xóa"
                : row.startsAt
                  ? formatDate(row.startsAt, language, {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      timeZone: row.timezone,
                    })
                  : "Chưa đặt ngày",
          })),
        ]}
        onSelect={(id) => {
          if (id !== "legacy" && !receptions.data.some((row) => row.id === id)) return;
          if (
            document.querySelector('[data-reception-dirty="true"]') &&
            !window.confirm("Bạn có thay đổi chưa lưu. Chuyển sang tiệc khác?")
          )
            return;
          const next = id === "legacy" ? null : id;
          remember(weddingId, next ?? "");
          const href = receptionSelectionHref(pathname, weddingId, next);
          if (href) router.push(href);
        }}
      />
      <Link
        href={receptionPath(weddingId)}
        className="flex min-h-7 items-center gap-2 rounded-md px-2 text-xs text-primary transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
      >
        <Layers3 className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        Quản lý các tiệc
      </Link>
    </div>
  );
}
