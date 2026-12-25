"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { authApi } from "../api/auth.api";
import { markSignedOut } from "../components/auth-guard";

export function useLogout() {
  const { api, session, queryClient } = useRuntime();
  const router = useRouter();
  const { t } = useTranslation("ui");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const logout = async () => {
    setIsLoggingOut(true);
    setError(null);
    try {
      await authApi.logout(api);
    } catch (failure) {
      // 401: the server had already ended this session. Any other failure leaves the refresh
      // cookie valid, so the person must know that they are still signed in.
      if (!(failure instanceof ApiError && failure.status === 401)) {
        setError(t("logout.serverFailed"));
        setIsLoggingOut(false);
        return;
      }
    }
    markSignedOut();
    session.clear();
    queryClient.clear();
    setIsLoggingOut(false);
    router.push("/login");
  };

  return { logout, isLoggingOut, error };
}
