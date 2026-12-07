"use client";

import { useSyncExternalStore } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { ApiError } from "@/core/api/api-error";
import type { WeddingPermission } from "@/core/auth/auth.types";
import { useRuntime } from "@/core/config/runtime";
import { listReceptions, receptionKeys } from "@/shared/api/receptions";
import { usePermission } from "@/shared/components/permission-guard";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { getWeddingAccess } from "../api/wedding.api";

export function useReceptionPermissionOptions(
  weddingId: string,
  permission: WeddingPermission | readonly WeddingPermission[],
  { enabled = true, wideOnly = false }: { enabled?: boolean; wideOnly?: boolean } = {},
) {
  const { api, session } = useRuntime();
  const { access, can, isWeddingWide } = usePermission();
  const scope = useReceptionScope();
  const generation = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.getGeneration(),
    () => 0,
  );
  const list = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled,
    refetchInterval: enabled ? 30_000 : false,
  });
  const assignedIds = access?.receptionIds;
  const active = (list.data ?? []).filter(
    (reception) =>
      reception.status === "ACTIVE" && (!assignedIds || assignedIds.includes(reception.id)),
  );
  const scoped = enabled && assignedIds != null && !list.isError;
  const grants = useQueries({
    queries: scoped
      ? active.map((row) => ({
          queryKey: ["weddings", "access", weddingId, generation, "reception-permission", row.id],
          queryFn: ({ signal }: { signal: AbortSignal }) =>
            scope?.weddingId === weddingId && scope.getReceptionAccess
              ? scope.getReceptionAccess(row.id, signal)
              : getWeddingAccess(api, weddingId, signal, row.id),
          staleTime: 0,
          refetchInterval: 15_000,
          retry: false,
        }))
      : [],
  });
  const requested = typeof permission === "string" ? [permission] : permission;

  function allows(receptionId: string, permission: WeddingPermission, requireWide = false) {
    if (!scoped) return can(permission) && (!requireWide || isWeddingWide(permission));
    const grant = grants[active.findIndex((row) => row.id === receptionId)];
    return Boolean(
      grant?.isSuccess &&
      grant.data.permissions.includes(permission) &&
      (!requireWide ||
        grant.data.scopes?.some((entry) => entry.permission === permission && entry.weddingWide)),
    );
  }

  const options =
    enabled && !list.isError
      ? active.filter((row) => requested.some((item) => allows(row.id, item, wideOnly)))
      : [];
  const failed = grants.filter(
    (grant) =>
      grant.isError &&
      !(grant.error instanceof ApiError && [403, 404, 409].includes(grant.error.status)),
  );

  return {
    options,
    allows,
    hasActiveReceptions: active.length > 0,
    pending: enabled && (list.isPending || grants.some((grant) => grant.isPending)),
    error: list.error ?? failed[0]?.error,
    retry: () => {
      if (list.isError) void list.refetch();
      for (const grant of failed) void grant.refetch();
    },
  };
}
