"use client";
import { useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { WeddingAccessContext } from "@/shared/components/permission-guard";
import { SessionLoading } from "@/shared/feedback/session-loading";
import { ErrorState } from "@/shared/feedback/error-state";
import {
  receptionPath,
  receptionToolHref,
  receptionToolSection,
} from "../lib/reception-navigation";
import { getWeddingAccess } from "../api/wedding.api";

export function WeddingAccessProvider({
  weddingId,
  children,
}: {
  weddingId: string;
  children: ReactNode;
}) {
  const { api, session } = useRuntime();
  const { t } = useTranslation("cohost");
  const { t: tGuests } = useTranslation("guests");
  const pathname = usePathname();
  const prefix = receptionPath(weddingId) + "/";
  const receptionId = pathname.startsWith(prefix)
    ? pathname.slice(prefix.length).split("/")[0]
    : undefined;
  const generation = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.getGeneration(),
    () => 0,
  );
  const access = useQuery({
    queryKey: ["weddings", "access", weddingId, generation],
    queryFn: ({ signal }) => getWeddingAccess(api, weddingId, signal),
    enabled: session.authenticated,
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.isOwner ? false : 15_000),
  });
  const scoped = Boolean(receptionId && access.data?.receptionIds);
  const allowed = receptionId ? access.data?.receptionIds?.includes(receptionId) : false;
  const receptionAccess = useQuery({
    queryKey: ["weddings", "access", weddingId, generation, receptionId],
    queryFn: ({ signal }) => getWeddingAccess(api, weddingId, signal, receptionId),
    enabled: scoped && Boolean(allowed),
    staleTime: 0,
    refetchInterval: 15_000,
  });
  if (!session.authenticated || access.isPending) return <SessionLoading />;
  if (access.isError)
    return (
      <ErrorState error={access.error} retry={() => void access.refetch()} homeHref="/dashboard" />
    );
  if (scoped && !allowed) {
    const tool = receptionToolSection(pathname, weddingId);
    return (
      <Link
        className="text-primary underline"
        href={tool ? receptionToolHref(weddingId, tool) : receptionPath(weddingId)}
      >
        {tool ? tGuests("receptionTools.overview") : t("openAssignedReceptions")}
      </Link>
    );
  }
  if (scoped && receptionAccess.isPending) return <SessionLoading />;
  if (scoped && receptionAccess.isError)
    return (
      <ErrorState
        error={receptionAccess.error}
        retry={() => void receptionAccess.refetch()}
        homeHref="/dashboard"
      />
    );
  return (
    <WeddingAccessContext value={scoped ? (receptionAccess.data ?? null) : access.data}>
      {children}
    </WeddingAccessContext>
  );
}
