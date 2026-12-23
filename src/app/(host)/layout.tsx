import type { ReactNode } from "react";
import { AuthGuard, UserMenu } from "@/features/auth";
import { DashboardShell } from "@/shared/layout/dashboard-shell";
import { NotificationBell } from "@/features/notifications";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <DashboardShell
        title="Không gian cưới"
        navigation={[
          {
            label: "Không gian cưới",
            items: [{ href: "/dashboard", label: "Tổng quan", icon: "dashboard" }],
          },
        ]}
        account={
          <>
            <NotificationBell />
            <UserMenu />
          </>
        }
      >
        {children}
      </DashboardShell>
    </AuthGuard>
  );
}
