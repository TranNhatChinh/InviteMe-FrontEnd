"use client";

import Link from "next/link";
import { ChevronDown, Layers3, Wine } from "lucide-react";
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
      <label className="sr-only" htmlFor={`reception-${weddingId}`}>
        Chọn tiệc cưới
      </label>
      <div className="relative flex min-h-11 items-center rounded-xl border border-primary/15 bg-background/70 px-2.5 py-1.5 transition-colors hover:border-primary/35 focus-within:ring-2 focus-within:ring-primary/30">
        <span
          className="pointer-events-none mr-2.5 flex w-8 shrink-0 items-center justify-center border-r border-primary/15 pr-2 text-primary"
          aria-hidden="true"
        >
          <Wine className="size-5" strokeWidth={1.4} />
        </span>
        <div className="pointer-events-none min-w-0 flex-1" aria-hidden="true">
          <p className="truncate text-sm font-semibold leading-4">
            {selected ? receptionLabels[selected.type] : "Dữ liệu hiện tại"}
          </p>
          <p className="mt-0.5 truncate text-[0.7rem] leading-4 text-muted-foreground">
            {selected?.status === "DELETING"
              ? "Đang xóa"
              : selected?.startsAt
                ? formatDate(selected.startsAt, language, {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    timeZone: selected.timezone,
                  })
                : "Chưa đặt ngày"}
          </p>
        </div>
        <ChevronDown
          className="pointer-events-none ml-2 size-4 shrink-0 text-foreground/70"
          aria-hidden="true"
        />
        <select
          id={`reception-${weddingId}`}
          className="absolute inset-0 h-full w-full cursor-pointer rounded-xl opacity-0"
          value={selected?.id ?? "legacy"}
          onChange={(event) => {
            const id = event.target.value;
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
        >
          <option value="legacy">Dữ liệu hiện tại</option>
          {receptions.data.map((row) => (
            <option key={row.id} value={row.id}>
              {receptionLabels[row.type]}
              {row.status === "DELETING" ? " · Đang xóa" : ""}
            </option>
          ))}
        </select>
      </div>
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
