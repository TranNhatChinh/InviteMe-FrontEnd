"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { formatDate } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";
import { ReceptionSwitcherMenu } from "./reception-switcher-menu";
import { listReceptions, receptionKeys, receptionLabels } from "../api/reception.api";
import { receptionPath, receptionSelectionHref } from "../lib/reception-navigation";

export { receptionPath } from "../lib/reception-navigation";

export function ReceptionSelector({
  weddingId,
  selectedId = "",
  autoSelect = false,
}: {
  weddingId: string;
  selectedId?: string;
  autoSelect?: boolean;
}) {
  const { language } = useLocale();
  const { api } = useRuntime();
  const router = useRouter();
  const pathname = usePathname();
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

  if (receptions.isPending) return <p role="status">Đang tải danh sách tiệc…</p>;
  if (receptions.isError)
    return (
      <button
        type="button"
        className="text-sm text-destructive"
        onClick={() => void receptions.refetch()}
      >
        Không tải được tiệc. Thử lại
      </button>
    );

  return (
    <div className="w-full max-w-60">
      <ReceptionSwitcherMenu
        value={selectedId}
        managementHref={receptionPath(weddingId)}
        options={active.map((row) => ({
          id: row.id,
          label: receptionLabels[row.type],
          description: row.startsAt
            ? formatDate(row.startsAt, language, {
                dateStyle: "short",
                timeZone: row.timezone,
              })
            : "Chưa đặt ngày",
        }))}
        onSelect={(id) => {
          if (id === selectedId || !active.some((row) => row.id === id)) return;
          if (document.querySelector('[data-reception-saving="true"]')) return;
          if (
            document.querySelector('[data-reception-dirty="true"]') &&
            !window.confirm("Bạn có thay đổi chưa lưu. Chuyển sang tiệc khác?")
          )
            return;
          const href = receptionSelectionHref(pathname, weddingId, id);
          if (href) router.push(href);
        }}
      />
    </div>
  );
}
