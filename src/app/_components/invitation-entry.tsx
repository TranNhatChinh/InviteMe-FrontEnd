"use client";

import { InvitationManagement } from "./invitation-management";

export function InvitationEntry({ weddingId }: { weddingId: string }) {
  return <InvitationManagement weddingId={weddingId} />;
}
