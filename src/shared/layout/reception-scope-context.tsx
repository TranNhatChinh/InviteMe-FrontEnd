"use client";
import { createContext, useContext } from "react";

export type ReceptionScope = {
  weddingId: string;
  receptionId: string;
  type?: "GROOM" | "BRIDE" | "JOINT" | "UNCLASSIFIED";
  startsAt?: string | null;
  timezone?: string;
  venueName?: string | null;
  venueAddress?: string | null;
};
export const ReceptionScopeContext = createContext<ReceptionScope | null>(null);
export function useReceptionScope() {
  return useContext(ReceptionScopeContext);
}
