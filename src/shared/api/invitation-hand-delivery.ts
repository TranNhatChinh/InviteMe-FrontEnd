import { z } from "zod";
import type { ApiClient } from "@/core/api/api-client";

export const setInvitationHandDeliveryInputSchema = z.object({
  guestIds: z.array(z.string().min(1)).min(1).max(500),
  delivered: z.boolean(),
});

export const invitationHandDeliveryResultSchema = z.object({
  updatedCount: z.number().int().nonnegative(),
  delivered: z.boolean(),
  handDeliveredAt: z.string().nullable(),
});

export type SetInvitationHandDeliveryInput = z.infer<typeof setInvitationHandDeliveryInputSchema>;
export type InvitationHandDeliveryResult = z.infer<typeof invitationHandDeliveryResultSchema>;

export function setInvitationHandDelivery(
  api: ApiClient,
  weddingId: string,
  receptionId: string,
  input: SetInvitationHandDeliveryInput,
) {
  const body = setInvitationHandDeliveryInputSchema.parse(input);
  return api.request(
    `/weddings/${encodeURIComponent(weddingId)}/receptions/${encodeURIComponent(receptionId)}/invitations/hand-delivery`,
    {
      method: "PUT",
      body,
      schema: invitationHandDeliveryResultSchema,
    },
  );
}
