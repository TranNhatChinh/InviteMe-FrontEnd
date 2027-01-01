"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Armchair,
  ArrowRight,
  BadgeDollarSign,
  Bell,
  CalendarDays,
  CalendarHeart,
  ChevronRight,
  ClipboardCheck,
  Files,
  Gift,
  HeartHandshake,
  Home,
  Inbox,
  LayoutDashboard,
  LockKeyhole,
  Mail,
  Megaphone,
  Music,
  Menu,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  PanelsTopLeft,
  ScanLine,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { env } from "@/core/config/env";
import { Button } from "@/shared/ui/button";
import { BrandLogo } from "@/shared/components/brand-logo";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { canLeaveReception } from "@/shared/lib/reception-switch";
import { useUiStore } from "@/shared/stores/ui.store";
import { cn } from "@/shared/lib/utils";
import { useTranslation } from "react-i18next";
import {
  WorkspaceContextProvider,
  useWorkspaceContext,
  type WorkspaceNavigationIcon,
} from "./workspace-context";

export type NavigationIcon = WorkspaceNavigationIcon;
export type NavigationItem = {
  href: string;
  label: string;
  icon: NavigationIcon;
  locked?: boolean;
};
export type NavigationGroup = { label: string; items: NavigationItem[]; content?: ReactNode };

const navigationIcons: Record<NavigationIcon, LucideIcon> = {
  dashboard: LayoutDashboard,
  calendar: CalendarHeart,
  overview: LayoutDashboard,
  website: PanelsTopLeft,
  announcement: Megaphone,
  users: Users,
  weddings: UsersRound,
  templates: Files,
  music: Music,
  permissions: ShieldCheck,
  audit: ScrollText,
  plans: BadgeDollarSign,
  invitations: Mail,
  rsvp: ClipboardCheck,
  reminders: Bell,
  waitlist: Inbox,
  seating: Armchair,
  checkin: ScanLine,
  gifts: Gift,
  "thank-you": HeartHandshake,
  analytics: CalendarDays,
  "co-hosts": UsersRound,
  settings: Settings,
  account: Settings,
};

const weddingRouteLabels: Record<string, string> = {
  receptions: "Tiệc cưới",
  overview: "Tổng quan",
  website: "Website đám cưới",
  announcement: "Thông báo hỷ",
  guests: "Khách mời",
  invitations: "Thiệp mời",
  rsvp: "RSVP",
  "rsvp/reminders": "Nhắc RSVP",
  waitlist: "Yêu cầu RSVP",
  seating: "Sơ đồ bàn",
  "check-in": "Check-in",
  gifts: "Quà mừng & lời chúc",
  "gift-desk": "Quầy ghi quà",
  "thank-you": "Thư cảm ơn",
  analytics: "Tổng quan check-in",
  "audit-logs": "Nhật ký hoạt động",
  settings: "Cài đặt đám cưới",
  "co-hosts": "Co-host",
};

export function localizeNavigationLabel(label: string, t: (key: string) => string) {
  const translations: Record<string, string> = {
    "Không gian làm việc": t("workspace"),
    Workspace: t("workspace"),
    "Lễ cưới": t("weddings"),
    Weddings: t("weddings"),
    "Tất cả lễ cưới": t("allWeddings"),
    "Wedding workspace": t("weddingSpace"),
    "Tổng quan": t("dashboard"),
    Dashboard: t("dashboard"),
    Overview: t("adminOverview"),
    Administration: t("management"),
    Management: t("management"),
    Security: t("security"),
    Users: t("users"),
    Templates: t("templates"),
    Music: t("musicLibrary"),
    "Paper Templates": t("printTemplates"),
    "Story Templates": t("storyTemplates"),
    "Announcement Templates": t("announcementTemplates"),
    "Mẫu thông báo hỷ": t("announcementTemplates"),
    Plans: t("plans"),
    "Roles & permissions": t("rolesPermissions"),
    "Audit logs": t("auditLogs"),
    "Website đám cưới": t("weddingWebsite"),
    "Website cưới": t("weddingWebsite"),
    "Thông báo hỷ": t("announcement"),
    Announcement: t("announcement"),
    "Mẫu thiệp": t("templates"),
    "Thông tin tiệc": t("receptionInfo"),
    "Thiệp mời & Gửi thiệp": t("invitationsAndDelivery"),
    "Thiệp & RSVP": t("invitationsAndRsvp"),
    "Invitations & RSVP": t("invitationsAndRsvp"),
    "Đón khách": t("checkIn"),
    "+ Thêm tiệc": t("addReception"),
    "Thành viên & phân quyền": t("membersAndPermissions"),
    "Cài đặt": t("settingsShort"),
    "Khách mời": t("guests"),
    "Thiệp mời": t("invitations"),
    RSVP: t("rsvp"),
    "Nhắc RSVP": t("rsvpReminders"),
    "Yêu cầu RSVP": t("waitlist"),
    "Sơ đồ bàn": t("seating"),
    "Check-in": t("checkIn"),
    "Quà mừng & lời chúc": t("gifts"),
    "Quầy ghi quà": t("giftDesk"),
    "Thư cảm ơn": t("thankYou"),
    "Tổng quan check-in": t("checkInOverview"),
    "Nhật ký hoạt động": t("activityHistory"),
    "Cài đặt đám cưới": t("weddingSettings"),
    "Co-host": t("coHosts"),
    "Gói dịch vụ": t("plans"),
    "Cài đặt tài khoản": t("accountSettings"),
    "Không gian cưới": t("weddingSpace"),
    "Tiệc được giao": t("assignedReceptions"),
    "Khách mời & RSVP": t("guestsAndRsvp"),
    "Tiệc cưới": t("reception"),
    "Quản lý": t("manage"),
  };
  const normalizedLabel = label.trim().replace(/\s+/g, " ");
  return translations[normalizedLabel] ?? normalizedLabel;
}

function weddingNavigationPath(pathname: string) {
  return pathname.replace(/^\/weddings\/([^/]+)\/receptions\/[^/]+\/([^/].*)$/, "/weddings/$1/$2");
}

function isActiveRoute(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin" || pathname === "/admin/dashboard";
  if (href === "/weddings") return pathname === "/weddings" || pathname === "/weddings/new";
  const navigationPath = weddingNavigationPath(pathname);
  // Keep merged "Thiệp & RSVP" sidebar item highlighted across all 4 tabs.
  const isMergedInvitationsRsvp = href.endsWith("/rsvp") || href.endsWith("/invitations");
  if (isMergedInvitationsRsvp) {
    const base = href.replace(/\/(rsvp|invitations)$/, "");
    return ["/rsvp", "/invitations", "/waitlist"].some(
      (sub) => navigationPath === `${base}${sub}` || navigationPath.startsWith(`${base}${sub}/`),
    );
  }
  return navigationPath === href || navigationPath.startsWith(`${href}/`);
}

function createBreadcrumbs(
  pathname: string,
  navigation: NavigationGroup[],
  title: string,
  homeHref: string,
  wedding: ReturnType<typeof useWorkspaceContext>["wedding"],
) {
  const weddingMatch = /^\/weddings\/([^/]+)(?:\/(.*))?$/.exec(weddingNavigationPath(pathname));
  if (weddingMatch) {
    const rawWeddingId = weddingMatch[1];
    const rawSection = weddingMatch[2] ?? "overview";
    if (!rawWeddingId) return [{ label: title, href: "" }];
    const weddingId = decodeURIComponent(rawWeddingId);
    const weddingPath = `/weddings/${encodeURIComponent(weddingId)}`;
    const crumbs: { label: string; href?: string }[] = [
      {
        label: wedding?.id === weddingId ? wedding.name : "Wedding workspace",
        href: wedding?.id === weddingId ? wedding.href : undefined,
      },
    ];
    const section = decodeURIComponent(rawSection)
      .replace(/\/$/, "")
      .replace(/^receptions\/[^/]+$/, "receptions");
    if (section !== "overview") {
      const parentSection = section.startsWith("rsvp/") ? "rsvp" : section;
      const parentLabel = weddingRouteLabels[parentSection];
      if (parentLabel && parentSection !== section) {
        crumbs.push({ label: parentLabel, href: `${weddingPath}/${parentSection}` });
      }
      crumbs.push({
        label: weddingRouteLabels[section] ?? "Wedding workspace",
        href: "",
      });
    } else {
      crumbs.push({ label: "Tổng quan", href: "" });
    }
    return crumbs;
  }

  if (pathname === "/account" || pathname.startsWith("/account/")) {
    return [{ label: "Cài đặt tài khoản", href: "" }];
  }

  const items = navigation.flatMap((group) => group.items);
  const current = items
    .filter((item) => isActiveRoute(pathname, item.href))
    .sort((left, right) => right.href.length - left.href.length)[0];
  if (!current) return [{ label: title, href: "" }];
  if (pathname === current.href || current.href === homeHref) {
    return [{ label: current.label, href: "" }];
  }
  const homeItem = items.find((item) => item.href === homeHref);
  return [
    { label: homeItem?.label ?? title, href: homeHref },
    { label: current.label, href: "" },
  ];
}

function WorkspaceBreadcrumbs({
  pathname,
  navigation,
  title,
  homeHref,
}: {
  pathname: string;
  navigation: NavigationGroup[];
  title: string;
  homeHref: string;
}) {
  const { wedding } = useWorkspaceContext();
  const { t } = useTranslation("navigation");
  const crumbs = useMemo(
    () => createBreadcrumbs(pathname, navigation, title, homeHref, wedding),
    [homeHref, navigation, pathname, title, wedding],
  );

  return (
    <nav aria-label={t("crumbSeparator")} className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {crumbs.map((crumb, index) => {
          const current = index === crumbs.length - 1;
          return (
            <li key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1.5">
              {index > 0 && (
                <ChevronRight
                  className="hidden size-3.5 shrink-0 text-muted-foreground/70 sm:block"
                  aria-hidden="true"
                />
              )}
              {crumb.href && !current ? (
                <Link
                  href={crumb.href}
                  title={localizeNavigationLabel(crumb.label, t)}
                  className="hidden min-w-0 max-w-[160px] truncate rounded-sm text-muted-foreground transition-colors hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline lg:max-w-[260px]"
                >
                  {localizeNavigationLabel(crumb.label, t)}
                </Link>
              ) : (
                <span
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "min-w-0 truncate",
                    current ? "font-semibold text-foreground" : "text-muted-foreground sm:hidden",
                  )}
                  title={localizeNavigationLabel(crumb.label, t)}
                >
                  {localizeNavigationLabel(crumb.label, t)}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function DashboardShellFrame({
  children,
  navigation,
  account,
  title,
  homeHref,
}: {
  children: ReactNode;
  navigation: NavigationGroup[];
  account: ReactNode;
  title: string;
  homeHref: string;
}) {
  const { t } = useTranslation("navigation");
  const pathname = usePathname();
  const { wedding, weddingNavigation } = useWorkspaceContext();
  const localizedTitle = localizeNavigationLabel(title, t);
  const showSidebarTitle = !navigation.some(
    (group) =>
      localizeNavigationLabel(group.label, t).trim().toLocaleLowerCase() ===
      localizedTitle.trim().toLocaleLowerCase(),
  );
  const open = useUiStore((state) => state.sidebarOpen);
  const setOpen = useUiStore((state) => state.setSidebarOpen);
  const [collapsed, setCollapsed] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const weddingRoute = /^\/weddings\/([^/]+)(?:\/|$)/.exec(pathname);
  const routeWeddingId =
    weddingRoute?.[1] && weddingRoute[1] !== "new" ? decodeURIComponent(weddingRoute[1]) : null;
  const contextualNavigation =
    routeWeddingId && weddingNavigation?.weddingId === routeWeddingId ? weddingNavigation : null;
  const contextualItems = contextualNavigation?.groups.flatMap((group) => group.items) ?? [];
  const contextualPathname =
    routeWeddingId && pathname === `/weddings/${encodeURIComponent(routeWeddingId)}`
      ? `/weddings/${encodeURIComponent(routeWeddingId)}/overview`
      : pathname;
  const normalizedContextPath = weddingNavigationPath(contextualPathname);
  const canonicalContextualPath = contextualPathname
    .replace(/\/receptions\/([^/]+)\/waitlist(?:\/|$)/, "/receptions/$1/rsvp")
    .replace(/\/receptions\/([^/]+)\/rsvp\/reminders(?:\/|$)/, "/receptions/$1/rsvp")
    .replace(/\/receptions\/([^/]+)\/gift-desk(?:\/|$)/, "/receptions/$1/check-in");
  const exactActiveHref = contextualItems
    .filter((item) => {
      const itemPath = item.href.split("?")[0] ?? item.href;
      if (item.href.includes("?create=1")) return false;
      return (
        canonicalContextualPath === itemPath || canonicalContextualPath.startsWith(`${itemPath}/`)
      );
    })
    .sort((left, right) => right.href.length - left.href.length)[0]?.href;
  const activeContextHref =
    exactActiveHref ??
    contextualItems
      .filter((item) => {
        if (item.href.includes("?create=1")) return false;
        const itemPath = item.href.split("?")[0] ?? item.href;
        if (
          itemPath.endsWith("/invitations") &&
          !itemPath.includes("/receptions/") &&
          contextualPathname.includes("/receptions/")
        ) {
          return false;
        }
        const normalizedItemHref = weddingNavigationPath(itemPath);
        return (
          normalizedContextPath === normalizedItemHref ||
          normalizedContextPath.startsWith(`${normalizedItemHref}/`)
        );
      })
      .sort((left, right) => right.href.length - left.href.length)[0]?.href;

  useEffect(() => {
    if (!open) return;

    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !sidebarRef.current) return;

      const focusable = sidebarRef.current.querySelectorAll<HTMLElement>(
        "a[href], button:not(:disabled)",
      );
      const visible = Array.from(focusable).filter(
        (element) => element.getClientRects().length > 0,
      );
      const first = visible[0];
      const last = visible.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [open, setOpen]);

  useEffect(() => {
    setOpen(false);
  }, [pathname, setOpen]);

  if (/^\/weddings\/[^/]+\/receptions\/[^/]+\/studio\/?$/.test(pathname)) {
    return <>{children}</>;
  }

  const isSeatingStudio =
    /^\/weddings\/[^/]+\/receptions\/[^/]+\/seating\/?$/.test(pathname) ||
    (!env.multiReception && /^\/weddings\/[^/]+\/seating\/?$/.test(pathname));
  if (isSeatingStudio) {
    return (
      <main id="main-content" className="min-h-dvh bg-background p-3 sm:p-5">
        {children}
      </main>
    );
  }

  return (
    <div
      className={cn(
        "min-h-screen md:grid",
        collapsed ? "md:grid-cols-[4.5rem_minmax(0,1fr)]" : "md:grid-cols-[17rem_minmax(0,1fr)]",
      )}
    >
      {open && (
        <button
          type="button"
          className="fixed inset-0 z-40 cursor-default bg-foreground/30 backdrop-blur-[2px] md:hidden"
          aria-label={t("closeMenu")}
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        ref={sidebarRef}
        id="dashboard-navigation"
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-label={localizedTitle}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[min(18rem,calc(100vw-2rem))] flex-col border-r border-border/80 bg-card px-4 py-4 shadow-xl transition-[transform,visibility,width] duration-200 motion-reduce:transition-none md:sticky md:top-0 md:z-auto md:h-screen md:w-auto md:translate-x-0 md:shadow-none",
          open
            ? "visible translate-x-0"
            : "invisible -translate-x-full md:visible md:translate-x-0",
          collapsed ? "md:px-2.5 md:py-3.5" : "md:px-5",
        )}
      >
        <div
          className={cn(
            "mb-6 flex min-h-11 items-center justify-between gap-2",
            collapsed &&
              "md:mb-4 md:flex-col md:items-center md:gap-2.5 md:border-b md:border-border/70 md:pb-3",
          )}
        >
          <BrandLogo
            href={homeHref}
            size={collapsed ? "sm" : "md"}
            markOnly={collapsed}
            className="shrink-0"
          />
          <div className="flex items-center gap-1">
            <Button
              ref={closeButtonRef}
              variant="ghost"
              size="icon"
              className="size-11 md:hidden"
              aria-label={t("closeMenu")}
              onClick={() => {
                setOpen(false);
                menuButtonRef.current?.focus();
              }}
            >
              <X aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                "hidden shrink-0 rounded-xl text-muted-foreground hover:text-foreground md:inline-flex",
                collapsed ? "size-9" : "size-10",
              )}
              aria-label={collapsed ? t("expandSidebar") : t("collapseSidebar")}
              title={collapsed ? t("expandSidebar") : t("collapseSidebar")}
              aria-expanded={!collapsed}
              aria-controls="dashboard-navigation"
              onClick={() => setCollapsed((value) => !value)}
            >
              {collapsed ? (
                <PanelLeftOpen className="size-[1.125rem]" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="size-[1.125rem]" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        {showSidebarTitle && !routeWeddingId && (
          <p
            className={cn(
              "mb-5 px-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground",
              collapsed && "md:sr-only",
            )}
          >
            {localizedTitle}
          </p>
        )}
        <nav
          aria-label={t("mainNavigation")}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto pb-3",
            collapsed
              ? "sidebar-scroll-collapsed space-y-6 md:space-y-3"
              : "sidebar-scroll space-y-6",
          )}
        >
          {!routeWeddingId &&
            navigation.map((group, groupIndex) => (
              <section
                key={group.label}
                aria-label={localizeNavigationLabel(group.label, t)}
                className={cn(group.content && !collapsed && "rounded-xl bg-primary/[0.04] p-1.5")}
              >
                {collapsed && groupIndex > 0 && (
                  <div
                    className="hidden md:mx-auto md:mb-2.5 md:block md:h-px md:w-6 md:bg-border/90"
                    aria-hidden="true"
                  />
                )}
                <h2
                  className={cn(
                    "mb-2 px-2 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground",
                    collapsed && "md:sr-only",
                  )}
                >
                  {localizeNavigationLabel(group.label, t)}
                </h2>
                <div className={cn("space-y-1", collapsed && "md:space-y-1.5")}>
                  {!collapsed && group.content}
                  {group.items.map((item) => {
                    const active = isActiveRoute(pathname, item.href);
                    const Icon = item.href.endsWith("/gift-desk")
                      ? NotebookPen
                      : navigationIcons[item.icon];
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        title={
                          collapsed
                            ? `${localizeNavigationLabel(item.label, t)}${item.locked ? ` · ${t("planFeatureLocked")}` : ""}`
                            : item.locked
                              ? t("planFeatureLocked")
                              : undefined
                        }
                        onClick={() => setOpen(false)}
                        className={cn(
                          "relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                          "md:justify-start",
                          collapsed &&
                            "md:mx-auto md:size-10 md:min-h-10 md:justify-center md:px-0",
                          active
                            ? "bg-petal font-semibold text-primary-hover"
                            : "text-foreground hover:bg-petal/70 hover:text-primary-hover",
                        )}
                      >
                        {active && !collapsed && (
                          <span
                            aria-hidden="true"
                            className="absolute left-1 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-primary-hover"
                          />
                        )}
                        <Icon className="size-[1.125rem] shrink-0" aria-hidden="true" />
                        <span className={cn(collapsed && "md:sr-only")}>
                          {localizeNavigationLabel(item.label, t)}
                        </span>
                        {item.locked && (
                          <LockKeyhole
                            className={cn(
                              "shrink-0 text-primary-hover",
                              collapsed
                                ? "ml-auto size-4 md:absolute md:right-1 md:top-1 md:ml-0 md:size-2.5"
                                : "ml-auto size-4",
                            )}
                            aria-label={t("planFeatureLocked")}
                          />
                        )}
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          {!routeWeddingId && wedding?.href && (
            <section
              aria-label={t("weddingSpace")}
              data-sidebar-wedding-hub
              className={cn("pt-1", collapsed && "flex justify-center pt-2")}
            >
              {collapsed ? (
                <Link
                  href={wedding.href}
                  title={`${wedding.name} · ${t("openManagementHub")}`}
                  aria-label={`${wedding.name} · ${t("openManagementHub")}`}
                  onClick={() => setOpen(false)}
                  className="mx-auto flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm transition hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <CalendarHeart className="size-[1.125rem]" aria-hidden="true" />
                </Link>
              ) : (
                <div className="space-y-3 rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card p-3.5 shadow-2xs">
                  <div className="space-y-1">
                    <span className="inline-flex items-center rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
                      {wedding.isOwner === false ? t("coHostRole") : t("ownerRole")}
                    </span>
                    <p
                      className="truncate text-sm font-semibold text-foreground"
                      title={wedding.name}
                    >
                      {wedding.name}
                    </p>
                  </div>
                  <Link
                    href={wedding.href}
                    onClick={() => setOpen(false)}
                    className="flex min-h-10 w-full items-center justify-between gap-2 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-xs transition hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <span className="truncate">{t("openManagementHub")}</span>
                    <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {t("openManagementHubHint")}
                  </p>
                </div>
              )}
            </section>
          )}
          {routeWeddingId && (
            <section aria-label={t("weddingSections")}>
              <div
                className={cn(
                  "mb-3 rounded-xl bg-background px-3 py-2.5",
                  collapsed && "md:hidden",
                )}
              >
                <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("weddingSpace")}
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-foreground">
                  {wedding?.id === routeWeddingId ? wedding.name : t("loadingWedding")}
                </p>
              </div>
              {contextualNavigation ? (
                <div className={cn("space-y-5", collapsed && "md:space-y-3")}>
                  {contextualNavigation.groups.map((group, groupIndex) => (
                    <section
                      key={group.label}
                      aria-label={localizeNavigationLabel(group.label, t)}
                      className={cn(
                        group.content && !collapsed && "border-t border-border/75 pt-4",
                      )}
                    >
                      {collapsed && groupIndex > 0 && (
                        <div
                          className="hidden md:mx-auto md:mb-2.5 md:block md:h-px md:w-6 md:bg-border/90"
                          aria-hidden="true"
                        />
                      )}
                      <h3
                        className={cn(
                          "mb-2 px-2 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground",
                          collapsed && "md:sr-only",
                        )}
                      >
                        {localizeNavigationLabel(group.label, t)}
                      </h3>
                      <div className={cn("space-y-1", collapsed && "md:space-y-1.5")}>
                        {!collapsed && group.content}
                        {group.items.map((item) => {
                          const Icon = item.href.endsWith("/gift-desk")
                            ? NotebookPen
                            : navigationIcons[item.icon];
                          const active = activeContextHref === item.href;
                          return (
                            <Link
                              key={item.href}
                              href={item.href}
                              aria-current={active ? "page" : undefined}
                              title={
                                collapsed
                                  ? `${localizeNavigationLabel(item.label, t)}${item.locked ? ` · ${t("planFeatureLocked")}` : ""}`
                                  : undefined
                              }
                              onClick={(event) => {
                                if (!canLeaveReception(t("discardChanges"))) {
                                  event.preventDefault();
                                  return;
                                }
                                setOpen(false);
                              }}
                              className={cn(
                                "relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                                collapsed &&
                                  "md:mx-auto md:size-10 md:min-h-10 md:justify-center md:px-0",
                                active
                                  ? "bg-petal font-semibold text-primary-hover"
                                  : "text-foreground hover:bg-petal/70 hover:text-primary-hover",
                              )}
                            >
                              {active && !collapsed && (
                                <span
                                  aria-hidden="true"
                                  className="absolute left-1 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-primary-hover"
                                />
                              )}
                              <Icon className="size-[1.125rem] shrink-0" aria-hidden="true" />
                              <span className={cn("truncate", collapsed && "md:sr-only")}>
                                {localizeNavigationLabel(item.label, t)}
                              </span>
                              {item.locked && (
                                <LockKeyhole
                                  className={cn(
                                    "shrink-0 text-primary-hover",
                                    collapsed
                                      ? "ml-auto size-4 md:absolute md:right-1 md:top-1 md:ml-0 md:size-2.5"
                                      : "ml-auto size-4",
                                  )}
                                  aria-label={t("planFeatureLocked")}
                                />
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div role="status" className="space-y-2 px-2 py-1">
                  <span className="sr-only">{t("loadingWeddingAccess")}</span>
                  <div className="h-10 animate-pulse rounded-xl bg-petal motion-reduce:animate-none" />
                  <div className="h-10 w-4/5 animate-pulse rounded-xl bg-petal motion-reduce:animate-none" />
                </div>
              )}
            </section>
          )}
        </nav>
        <div className={cn("mt-3 border-t border-border/80 pt-3", collapsed && "md:space-y-1.5")}>
          <Link
            href="/"
            title={collapsed ? t("home") : undefined}
            onClick={() => setOpen(false)}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-foreground transition-colors hover:bg-petal/80 hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              collapsed && "md:mx-auto md:size-10 md:min-h-10 md:justify-center md:px-0",
            )}
          >
            <Home className="size-[1.125rem] shrink-0" aria-hidden="true" />
            <span className={cn(collapsed && "md:sr-only")}>{t("home")}</span>
          </Link>
          <div className="mb-2 px-1 sm:hidden">
            <LanguageSwitcher className="w-full" />
          </div>
          <Link
            href="/account"
            aria-current={isActiveRoute(pathname, "/account") ? "page" : undefined}
            title={collapsed ? t("accountSettings") : undefined}
            onClick={() => setOpen(false)}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-xl border-l-2 border-transparent px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              collapsed &&
                "md:mx-auto md:size-10 md:min-h-10 md:justify-center md:border-l-0 md:px-0",
              isActiveRoute(pathname, "/account")
                ? "border-primary-hover bg-petal font-semibold text-primary-hover"
                : "text-foreground hover:bg-petal/80 hover:text-primary-hover",
            )}
          >
            <Settings className="size-[1.125rem] shrink-0" aria-hidden="true" />
            <span className={cn(collapsed && "md:sr-only")}>{t("accountSettings")}</span>
          </Link>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border/80 bg-card/95 px-3 backdrop-blur sm:px-5 md:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
            <Button
              ref={menuButtonRef}
              variant="ghost"
              size="icon"
              className="size-11 shrink-0 md:hidden"
              aria-label={t("openMenu")}
              aria-expanded={open}
              aria-controls="dashboard-navigation"
              onClick={() => setOpen(true)}
            >
              <Menu aria-hidden="true" />
            </Button>
            <BrandLogo href={homeHref} size="sm" markOnly className="shrink-0 sm:hidden" />
            <WorkspaceBreadcrumbs
              pathname={pathname}
              navigation={navigation}
              title={title}
              homeHref={homeHref}
            />
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <LanguageSwitcher className="hidden sm:inline-flex" />
            {account}
          </div>
        </header>
        <main
          id="main-content"
          className="mx-auto min-h-[calc(100svh-4rem)] max-w-[1600px] p-4 sm:p-6 lg:p-8 xl:p-10"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

export function DashboardShell({
  children,
  navigation,
  account,
  title = "Wedding workspace",
  homeHref = "/dashboard",
}: {
  children: ReactNode;
  navigation: NavigationGroup[];
  account: ReactNode;
  title?: string;
  homeHref?: string;
}) {
  return (
    <WorkspaceContextProvider>
      <DashboardShellFrame
        navigation={navigation}
        account={account}
        title={title}
        homeHref={homeHref}
      >
        {children}
      </DashboardShellFrame>
    </WorkspaceContextProvider>
  );
}
