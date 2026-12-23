"use client";
import { createContext, useContext } from "react";
import type { WeddingAccess } from "@/core/auth/auth.types";

export type ReceptionScope = {
  weddingId: string;
  receptionId: string;
  name?: string;
  invitationTitle?: string | null;
  welcomeAt?: string | null;
  startsAt?: string | null;
  timezone?: string;
  venueName?: string | null;
  venueAddress?: string | null;
  mapUrl?: string | null;
  maxCapacity?: number | null;
  readyForGuests?: boolean;
  readyForPublish?: boolean;
  getReceptionAccess?: (id: string, signal?: AbortSignal) => Promise<WeddingAccess>;
};
export const ReceptionScopeContext = createContext<ReceptionScope | null>(null);
export function useReceptionScope() {
  return useContext(ReceptionScopeContext);
}
