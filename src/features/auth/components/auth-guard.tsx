"use client";
import { useEffect, type ReactNode } from "react";
import { useRouter, usePathname } from "next/navigation";
import type { PlatformRole } from "@/core/auth/auth.types";
import { useCurrentUser } from "../hooks/use-current-user";
import { SessionLoading } from "@/shared/feedback/session-loading";

/**
 * Client-side route guard.
 *
 * Checks in-memory session status and current user profile:
 * 1. While the session is being restored (or profile query is loading), displays a clean loading state.
 * 2. If not authenticated after session restore, redirects to `/login` with `returnTo`.
 * 3. If a specific `role` is required (e.g. "ADMIN") and user does not have it, redirects to `/dashboard`.
 * 4. Otherwise, renders children.
 *
 * Security note: Client guards are UX boundaries. Every API endpoint and hub method
 * independently enforces JWT authentication, role claims, and revocation.
 */
let returnToSuppressedUntil = 0;

/**
 * Temporarily skips the automatic `/login?returnTo=...` redirect when an
 * authenticated page intentionally clears the session and navigates to `/login`
 * with its own status query (e.g. `?passwordChanged=1` or `?accountDeleted=1`).
 */
export function suppressAuthGuardRedirect(durationMs = 2000) {
  returnToSuppressedUntil = Date.now() + durationMs;
}

export function isAuthGuardRedirectSuppressed(now = Date.now()) {
  return now < returnToSuppressedUntil;
}

export function AuthGuard({ children, role }: { children: ReactNode; role?: PlatformRole }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isRestored, isLoading } = useCurrentUser();

  useEffect(() => {
    if (!isRestored) return;

    if (!isAuthenticated) {
      if (isAuthGuardRedirectSuppressed()) return;
      const returnTo = pathname || "/dashboard";
      router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }

    returnToSuppressedUntil = 0;

    if (role && user && user.role !== role) {
      // Forbidden: redirect user to their authorized dashboard
      router.replace("/dashboard");
    }
  }, [isRestored, isAuthenticated, user, role, pathname, router]);

  // Show loading while restoring session or fetching user details
  if (!isRestored || isLoading) {
    return <SessionLoading />;
  }

  // Not authenticated — will be redirected by useEffect
  if (!isAuthenticated) {
    return <SessionLoading />;
  }

  // Unauthorized role — will be redirected by useEffect
  if (role && user?.role !== role) {
    return <SessionLoading />;
  }

  return <>{children}</>;
}
