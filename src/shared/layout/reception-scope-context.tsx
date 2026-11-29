"use client";
import { createContext, useContext } from "react";

export type ReceptionScope = { weddingId: string; receptionId: string };
export const ReceptionScopeContext = createContext<ReceptionScope | null>(null);
export function useReceptionScope() {
  return useContext(ReceptionScopeContext);
}
