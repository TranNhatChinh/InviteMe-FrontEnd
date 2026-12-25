"use client";
import Link from "next/link";
import { ApiError } from "@/core/api/api-error";
import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { RuntimeContext, useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { ErrorState } from "@/shared/feedback/error-state";
import { CalendarHeart } from "lucide-react";
import { ReceptionScopeContext } from "@/shared/layout/reception-scope-context";
import { useLocale } from "@/i18n/language-context";
import { formatDate } from "@/i18n/format";
import { useUiStore } from "@/shared/stores/ui.store";
import { getReception, receptionDisplayName, receptionKeys } from "../api/reception.api";
import { getWeddingAccess } from "../api/wedding.api";
import { receptionApi, receptionQueryClient } from "../lib/reception-workspace";
import { receptionPath, receptionToolSection } from "../lib/reception-navigation";

export function ReceptionWorkspaceProvider({
  weddingId,
  receptionId,
  children,
}: {
  weddingId: string;
  receptionId: string;
  children: ReactNode;
}) {
  const parent = useRuntime();
  const { t } = useTranslation("cohost");
  const { language } = useLocale();
  const setSidebarOpen = useUiStore((state) => state.setSidebarOpen);
  const pathname = usePathname();
  const generation = useSyncExternalStore(
    (listener) => parent.session.subscribe(listener),
    () => parent.session.getGeneration(),
    () => 0,
  );
  const workspace = useMemo(() => {
    const scope = {
      weddingId,
      receptionId,
      getReceptionAccess: (id: string, signal?: AbortSignal) =>
        getWeddingAccess(parent.api, weddingId, signal, id),
    };
    const queryClient = receptionQueryClient(scope, generation);
    const refreshQuota = () => {
      void queryClient.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
      void parent.queryClient.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
    };
    return {
      scope,
      queryClient,
      runtime: { ...parent, queryClient, api: receptionApi(parent.api, scope, refreshQuota) },
    };
  }, [parent, weddingId, receptionId, generation]);
  const reception = useQuery({
    queryKey: receptionKeys.detail(weddingId, receptionId),
    queryFn: ({ signal }) => getReception(parent.api, weddingId, receptionId, signal),
    enabled: env.multiReception,
  });
  useEffect(() => {
    // The parent owns the Wedding connection. Refresh only this namespace; never activate/stop it here.
    const refresh = () => {
      void workspace.queryClient.invalidateQueries();
    };
    const changed = parent.realtime.onPlanningChange(refresh);
    const resync = parent.realtime.onResync(refresh);
    return () => {
      changed();
      resync();
      // Query observers cancel unused requests themselves. The client belongs only to this
      // scope; do not clear it here: Strict Mode can reattach observers before cleanup finishes.
    };
  }, [parent.realtime, workspace]);
  if (!env.multiReception) return <p>{t("workspace.multiReceptionUnavailable")}</p>;
  if (reception.isPending) return <p role="status">{t("workspace.loadingReception")}</p>;
  const isManagement = pathname === receptionPath(weddingId, receptionId);
  const isFullScreen = pathname.endsWith("/seating") || pathname.endsWith("/studio");
  const purgedManagement =
    isManagement &&
    reception.isError &&
    reception.error instanceof ApiError &&
    reception.error.status === 404;
  if (reception.isError && !purgedManagement)
    return <ErrorState error={reception.error} retry={() => void reception.refetch()} />;
  if (reception.data?.status === "DELETING" && !isManagement)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t("workspace.deletingReception")}{" "}
        <Link href={receptionPath(weddingId, receptionId)}>
          {t("workspace.viewProgressOrSwitch")}
        </Link>
      </p>
    );
  return (
    <RuntimeContext value={workspace.runtime}>
      <QueryClientProvider client={workspace.queryClient}>
        <ReceptionScopeContext
          value={
            reception.data
              ? {
                  ...workspace.scope,
                  name: reception.data.name,
                  invitationTitle: reception.data.invitationTitle,
                  welcomeAt: reception.data.welcomeAt,
                  startsAt: reception.data.startsAt,
                  timezone: reception.data.timezone,
                  venueName: reception.data.venueName,
                  venueAddress: reception.data.venueAddress,
                  mapUrl: reception.data.mapUrl,
                  maxCapacity: reception.data.maxCapacity,
                  readyForGuests: reception.data.readyForGuests,
                  readyForPublish: reception.data.readyForPublish,
                }
              : workspace.scope
          }
        >
          {reception.data && !isFullScreen && (
            <div
              data-mobile-reception-banner
              className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs md:hidden"
            >
              <div className="flex min-w-0 items-center gap-2">
                <CalendarHeart className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-foreground">
                    {receptionDisplayName(reception.data)}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {[
                      reception.data.startsAt
                        ? formatDate(reception.data.startsAt, language, {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                            timeZone: reception.data.timezone,
                          })
                        : "Chưa đặt ngày",
                      reception.data.venueName ?? "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="min-h-10 shrink-0 rounded-lg border border-primary/25 bg-card px-3 font-medium text-primary-hover hover:bg-primary/10"
              >
                Đổi tiệc
              </button>
            </div>
          )}
          {reception.data &&
            pathname !== receptionPath(weddingId, receptionId) &&
            !isFullScreen &&
            !receptionToolSection(pathname, weddingId) &&
            !pathname.endsWith("/invitations") &&
            !pathname.endsWith("/summary") && (
              <p className="mb-3 hidden rounded-full bg-[#f9edf0] px-3 py-1.5 text-xs font-medium text-[#754953] md:inline-flex">
                {t("workspace.currentReception", {
                  reception: receptionDisplayName(reception.data),
                })}
              </p>
            )}
          {reception.data?.status === "FINALIZED" &&
            !isManagement &&
            !pathname.endsWith("/summary") &&
            !pathname.endsWith("/gifts") && (
              <div
                role="status"
                className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-800"
              >
                <span>
                  Tiệc {receptionDisplayName(reception.data)} đã kết thúc — dữ liệu vận hành đang ở
                  chế độ chỉ xem.
                </span>
                <Link
                  href={`/weddings/${weddingId}/receptions/${receptionId}/summary`}
                  className="font-semibold text-primary hover:underline"
                >
                  Xem tổng kết tiệc
                </Link>
              </div>
            )}
          {children}
        </ReceptionScopeContext>
      </QueryClientProvider>
    </RuntimeContext>
  );
}
