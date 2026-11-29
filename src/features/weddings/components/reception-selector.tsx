"use client";

import Link from "next/link";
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
    <div className="space-y-2 px-2">
      <label className="sr-only" htmlFor={`reception-${weddingId}`}>
        Chọn tiệc cưới
      </label>
      <select
        id={`reception-${weddingId}`}
        className="h-10 w-full rounded-md border bg-background px-2 text-sm"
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
      {selected && (
        <Link
          href={receptionPath(weddingId, selected.id)}
          className="block text-sm text-primary hover:underline"
        >
          Thông tin tiệc
        </Link>
      )}
      <Link
        href={receptionPath(weddingId)}
        className="block text-sm text-primary underline-offset-4 hover:underline"
      >
        Quản lý tiệc cưới
      </Link>
    </div>
  );
}
