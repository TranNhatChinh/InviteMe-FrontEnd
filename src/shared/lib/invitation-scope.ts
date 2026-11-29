import type { ReceptionScope } from "@/shared/layout/reception-scope-context";

export function invitationWorkspaceBase(weddingId: string, scope: ReceptionScope | null) {
  const base = `/weddings/${encodeURIComponent(weddingId)}`;
  return scope?.weddingId === weddingId
    ? `${base}/receptions/${encodeURIComponent(scope.receptionId)}`
    : base;
}

export function invitationStorageScope(
  userId: string,
  weddingId: string,
  scope: ReceptionScope | null,
) {
  const legacy = `wedding:${userId}:${weddingId}`;
  return scope?.weddingId === weddingId ? `${legacy}:reception:${scope.receptionId}` : legacy;
}
