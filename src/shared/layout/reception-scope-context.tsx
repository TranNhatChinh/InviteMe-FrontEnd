"use client";
import { createContext, useContext } from "react";
import type { WeddingAccess } from "@/core/auth/auth.types";

export type ReceptionScope = {
  weddingId: string;
  receptionId: string;
  type?: "GROOM" | "BRIDE" | "JOINT" | "UNCLASSIFIED";
  startsAt?: string | null;
  timezone?: string;
  venueName?: string | null;
  venueAddress?: string | null;
  getReceptionAccess?: (id: string, signal?: AbortSignal) => Promise<WeddingAccess>;
};
export const ReceptionScopeContext = createContext<ReceptionScope | null>(null);
export function useReceptionScope() {
  return useContext(ReceptionScopeContext);
}
