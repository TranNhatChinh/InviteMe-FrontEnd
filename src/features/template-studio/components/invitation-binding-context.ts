"use client";

import { createContext, useContext } from "react";
import type { InvitationBindingContext } from "../utils/invitation-bindings";

export const InvitationBindingReactContext = createContext<InvitationBindingContext | null>(null);

export function useInvitationBindingContext() {
  return useContext(InvitationBindingReactContext);
}
