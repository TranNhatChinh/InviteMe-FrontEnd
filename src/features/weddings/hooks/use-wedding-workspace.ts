"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { resolveWeddingWorkspace, type WeddingWorkspaceResolution } from "../api/wedding.api";
import { weddingKeys } from "../api/wedding.keys";

const WORKSPACE_SELECTION_EVENT = "inviteme:workspace-selection";

function storageKeyFor(accountKey: string | undefined): string {
  return accountKey ? `inviteme:active-workspace:${encodeURIComponent(accountKey)}` : "";
}

function subscribeWorkspaceSelection(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(WORKSPACE_SELECTION_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(WORKSPACE_SELECTION_EVENT, listener);
  };
}

export function rememberSelectedWorkspace(accountKey: string | undefined, weddingId: string) {
  const key = storageKeyFor(accountKey);
  if (!key) return;
  try {
    localStorage.setItem(key, weddingId);
  } catch {
    /* Selection remains usable within memory if storage is blocked. */
  }
  window.dispatchEvent(new Event(WORKSPACE_SELECTION_EVENT));
}

export function useSelectedWorkspaceId(accountKey: string | undefined): string | null {
  const key = storageKeyFor(accountKey);
  return useSyncExternalStore(
    subscribeWorkspaceSelection,
    () => {
      if (!key) return null;
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
}

export function useWeddingWorkspace(
  accountKey: string | undefined,
  options?: { enabled?: boolean; coHostInviteFlow?: boolean },
) {
  const { api, session } = useRuntime();
  const queryClient = useQueryClient();
  const generation = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.getGeneration(),
    () => 0,
  );
  const preferredWeddingId = useSelectedWorkspaceId(accountKey);
  const coHostInviteFlow = options?.coHostInviteFlow ?? false;
  const enabled = (options?.enabled ?? true) && Boolean(accountKey);

  const query = useQuery<WeddingWorkspaceResolution>({
    queryKey: [
      "wedding-workspace",
      accountKey ?? "",
      preferredWeddingId ?? "",
      coHostInviteFlow,
      generation,
    ],
    queryFn: ({ signal }) =>
      resolveWeddingWorkspace(
        api,
        {
          preferredWeddingId,
          coHostInviteFlow,
        },
        signal,
      ),
    enabled,
    staleTime: 30_000,
  });

  const selectWorkspace = useCallback(
    (weddingId: string) => {
      rememberSelectedWorkspace(accountKey, weddingId);
      void queryClient.invalidateQueries({ queryKey: ["wedding-workspace", accountKey ?? ""] });
      void queryClient.invalidateQueries({ queryKey: weddingKeys.all });
    },
    [accountKey, queryClient],
  );

  return {
    ...query,
    primaryWedding: query.data?.primaryWedding ?? null,
    workspaces: query.data?.workspaces ?? [],
    created: query.data?.created ?? false,
    requiresSelection: query.data?.requiresSelection ?? false,
    selectWorkspace,
  };
}
