import { hashKey } from "@tanstack/react-query";
import type { ApiClient } from "@/core/api/api-client";
import { ApiError } from "@/core/api/api-error";
import { createQueryClient } from "@/core/query/query-client";
import type { ReceptionScope } from "@/shared/layout/reception-scope-context";

const scopedModules = [
  "/guest-planning",
  "/rsvps",
  "/rsvp-settings",
  "/invitation-design",
  "/invitation-wording",
  "/invitation-messages",
];
export function receptionApiPath(path: string, scope: ReceptionScope) {
  const wedding = `/weddings/${encodeURIComponent(scope.weddingId)}`;
  const reception = `${wedding}/receptions/${encodeURIComponent(scope.receptionId)}`;
  if (!path.startsWith("/weddings/")) return path;
  if (!path.startsWith(`${wedding}/`) && path !== wedding)
    throw new ApiError(0, "configuration", "The operation belongs to another wedding.");
  if (path.startsWith(`${wedding}/receptions/`)) {
    if (
      path !== reception &&
      !path.startsWith(`${reception}/`) &&
      !path.startsWith(`${reception}?`)
    )
      throw new ApiError(0, "configuration", "The operation belongs to another reception.");
    return path;
  }
  const tail = path.slice(wedding.length);
  return scopedModules.some(
    (module) => tail === module || tail.startsWith(`${module}/`) || tail.startsWith(`${module}?`),
  )
    ? reception + tail
    : path;
}

// Reuse the established feature APIs while pinning every operation to this immutable route scope.
// Shared Setup/Story, plans, banks and media paths are deliberately left Wedding-scoped.
export function receptionApi(
  api: ApiClient,
  scope: ReceptionScope,
  onMutationSettled: () => void,
): ApiClient {
  const settled = (method?: string) => {
    if (method && !["GET", "HEAD"].includes(method.toUpperCase())) onMutationSettled();
  };
  return {
    async request(path, options) {
      try {
        return await api.request(receptionApiPath(path, scope), options);
      } finally {
        settled(options.method);
      }
    },
    async requestWithStatus(path, options) {
      try {
        return await api.requestWithStatus(receptionApiPath(path, scope), options);
      } finally {
        settled(options.method);
      }
    },
    download: (path, options) => api.download(receptionApiPath(path, scope), options),
  };
}

export function receptionQueryClient(scope: ReceptionScope, generation = 0) {
  const client = createQueryClient();
  const defaults = client.getDefaultOptions();
  client.setDefaultOptions({
    ...defaults,
    queries: {
      ...defaults.queries,
      queryKeyHashFn: (key) =>
        hashKey(["reception", scope.weddingId, scope.receptionId, generation, key]),
      meta: { weddingId: scope.weddingId, receptionId: scope.receptionId },
    },
  });
  return client;
}
