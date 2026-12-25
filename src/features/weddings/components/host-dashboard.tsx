"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import Link from "next/link";
import Image from "next/image";
import {
  Armchair,
  ArrowRight,
  CalendarHeart,
  ClipboardCheck,
  Clock,
  Crown,
  Gift,
  Heart,
  LayoutDashboard,
  Mail,
  NotebookPen,
  PanelsTopLeft,
  Plus,
  ScanLine,
  Send,
  Settings,
  Sparkles,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { gsap } from "gsap";
import { useWeddingWorkspace } from "../hooks/use-wedding-workspace";
import { useDashboardReception } from "../hooks/use-dashboard-reception";
import { receptionDisplayName } from "../api/reception.api";
import { ErrorState } from "@/shared/feedback/error-state";
import { SessionLoading } from "@/shared/feedback/session-loading";
import { useOptionalWorkspaceContext } from "@/shared/layout/workspace-context";
import { Button } from "@/shared/ui/button";
import { resolveWeddingMediaUrl } from "./wedding-cover-uploader";
import { shouldRequireWeddingOnboarding } from "../lib/wedding-onboarding";
import {
  buildDashboardHubPlan,
  type DashboardPrimaryStepId,
  type DashboardQuickModuleId,
} from "../lib/dashboard-hub";
import { formatDate, formatNumber } from "@/i18n/format";
import { useLocale } from "@/i18n/language-context";

let currentNow = Date.now();
function computeGreeting(hour: number) {
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}
let currentGreeting = computeGreeting(new Date().getHours());

function subscribeToClock(callback: () => void) {
  currentNow = Date.now();
  currentGreeting = computeGreeting(new Date().getHours());
  const timer = setInterval(() => {
    currentNow = Date.now();
    currentGreeting = computeGreeting(new Date().getHours());
    callback();
  }, 1000);
  return () => clearInterval(timer);
}

function getNowSnapshot() {
  return currentNow;
}

function getGreetingSnapshot() {
  return currentGreeting;
}

const primaryStepIcons: Record<DashboardPrimaryStepId, LucideIcon> = {
  website: PanelsTopLeft,
  invitations: Mail,
  receptions: CalendarHeart,
};

const quickModuleIcons: Record<DashboardQuickModuleId, LucideIcon> = {
  receptions: CalendarHeart,
  guests: Users,
  rsvp: ClipboardCheck,
  seating: Armchair,
  checkin: ScanLine,
  gifts: Gift,
  giftDesk: NotebookPen,
  coHosts: UsersRound,
  settings: Settings,
};

interface HostDashboardProps {
  GuestCount: React.ComponentType<{ weddingId: string; count: number }>;
  user?: {
    id?: string;
    displayName?: string;
    email?: string;
  } | null;
}

export function HostDashboard({ user, GuestCount }: HostDashboardProps) {
  const { t } = useTranslation("weddingEditor");
  const { language } = useLocale();
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const workspaceContext = useOptionalWorkspaceContext();
  const setSidebarWedding = workspaceContext?.setWedding;
  const accountKey = user?.id ?? user?.email ?? "";
  const workspace = useWeddingWorkspace(accountKey || undefined);
  const isPending = workspace.isPending;
  const [failedCover, setFailedCover] = useState<string | null>(null);

  const weddings = workspace.workspaces;
  const primaryWedding = workspace.primaryWedding;
  const hasOwnedWedding = weddings.some((w) => w.isOwner);
  const needsOnboarding = Boolean(primaryWedding && shouldRequireWeddingOnboarding(primaryWedding));
  const coverUrl = primaryWedding?.coverImageUrl
    ? resolveWeddingMediaUrl(primaryWedding.coverImageUrl)
    : null;

  useEffect(() => {
    if (needsOnboarding && primaryWedding) {
      router.replace(`/weddings/${encodeURIComponent(primaryWedding.id)}/onboarding`);
    }
  }, [needsOnboarding, primaryWedding, router]);

  // Time-aware greeting & live clock via useSyncExternalStore
  const greeting = useSyncExternalStore(subscribeToClock, getGreetingSnapshot, () => "hello");
  const now = useSyncExternalStore(subscribeToClock, getNowSnapshot, () => null);

  const reception = useDashboardReception(primaryWedding?.id, user?.id ?? user?.email, now);
  const selected = reception.selected;
  const activeReceptionCount = reception.active.length;
  const canOpenReception = Boolean(selected) && !reception.isError && !reception.isPending;
  const receptionName = selected ? receptionDisplayName(selected) : "";
  const receptionDate =
    canOpenReception && selected?.startsAt && Number.isFinite(Date.parse(selected.startsAt))
      ? formatDate(selected.startsAt, language, {
          dateStyle: "full",
          timeStyle: "short",
          timeZone: selected.timezone,
        })
      : "";
  const countdown =
    reception.remaining === null
      ? null
      : {
          days: Math.floor(reception.remaining / 1440),
          hours: Math.floor((reception.remaining % 1440) / 60),
          minutes: reception.remaining % 60,
        };

  const hubPlan = useMemo(
    () =>
      primaryWedding
        ? buildDashboardHubPlan({
            weddingId: primaryWedding.id,
            isOwner: primaryWedding.isOwner,
            activeReceptionCount,
            receptionBasePath: canOpenReception ? reception.base : null,
          })
        : null,
    [activeReceptionCount, canOpenReception, primaryWedding, reception.base],
  );

  // Sync active wedding into DashboardShell sidebar so users on /dashboard always see a clear entry into the management hub.
  useEffect(() => {
    if (!setSidebarWedding) return;
    if (!primaryWedding || !hubPlan) {
      setSidebarWedding(null);
      return;
    }
    const syncedId = primaryWedding.id;
    setSidebarWedding({
      id: primaryWedding.id,
      name: primaryWedding.title,
      status: primaryWedding.setupCompleted === false ? "DRAFT" : "ACTIVE",
      href: hubPlan.hubHref,
      isOwner: primaryWedding.isOwner,
    });
    return () => {
      setSidebarWedding((current) => (current?.id === syncedId ? null : current));
    };
  }, [hubPlan, primaryWedding, setSidebarWedding]);

  // GSAP entrance animation
  useEffect(() => {
    if (needsOnboarding) return;
    const ctx = gsap.context(() => {
      gsap.from(".dash-fade-in", {
        opacity: 0,
        y: 20,
        duration: 0.7,
        stagger: 0.12,
        ease: "power2.out",
      });
    }, containerRef);
    return () => ctx.revert();
  }, [isPending, needsOnboarding]);

  if (needsOnboarding) {
    return <SessionLoading />;
  }

  return (
    <div ref={containerRef} className="space-y-7 pb-12">
      {/* 1. HERO GREETING & PRIMARY ENTRY INTO MANAGEMENT HUB */}
      <section className="dash-fade-in relative overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-card via-card to-primary/5 p-6 shadow-sm sm:p-8 lg:p-10">
        <div className="pointer-events-none absolute right-0 top-0 -mr-16 -mt-16 size-64 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span>{t("dashboard.eyebrow")}</span>
            </div>
            <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground sm:text-4xl">
              {t("dashboard.greetingLine", {
                greeting: t(`dashboard.greeting.${greeting}`),
                name: user?.displayName || t("dashboard.you"),
              })}
            </h1>
            <p className="max-w-xl text-sm font-light leading-relaxed text-muted-foreground sm:text-base">
              {t("dashboard.welcome")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {primaryWedding && hubPlan && primaryWedding.isOwner && (
              <>
                <Button
                  asChild
                  className="h-11 gap-2 rounded-full px-6 font-semibold shadow-md shadow-primary/20"
                >
                  <Link href={hubPlan.hubHref} data-dashboard-primary-hub-cta>
                    <LayoutDashboard className="size-4" aria-hidden="true" />
                    <span>{t("dashboard.openHub")}</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="h-11 gap-2 rounded-full px-5 font-medium"
                >
                  <Link href={hubPlan.createReceptionHref}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>{t("dashboard.createReception")}</span>
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="h-11 gap-2 rounded-full px-5 font-medium"
                >
                  <Link href={hubPlan.planHref}>
                    <Crown className="size-4 text-amber-500" aria-hidden="true" />
                    <span>{t("dashboard.plan")}</span>
                  </Link>
                </Button>
              </>
            )}
            {primaryWedding && hubPlan && !primaryWedding.isOwner && (
              <>
                <Button
                  asChild
                  className="h-11 gap-2 rounded-full px-6 font-semibold shadow-md shadow-primary/20"
                >
                  <Link href={hubPlan.hubHref} data-dashboard-primary-hub-cta>
                    <CalendarHeart className="size-4" aria-hidden="true" />
                    <span>{t("dashboard.openInvitedSpace")}</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
                {!hasOwnedWedding && (
                  <Button
                    asChild
                    variant="outline"
                    className="h-11 gap-2 rounded-full px-5 font-medium"
                  >
                    <Link href="/weddings/new">
                      <Plus className="size-4" aria-hidden="true" />
                      <span>{t("dashboard.createOwnWedding")}</span>
                    </Link>
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {workspace.requiresSelection && weddings.length > 1 && primaryWedding && (
        <section
          role="region"
          aria-label={t("dashboard.selectWorkspaceRegion")}
          className="dash-fade-in rounded-2xl border border-primary/25 bg-primary/5 p-5"
        >
          <p className="text-sm font-semibold text-foreground">
            {t("dashboard.multiWorkspacePrompt", {
              count: formatNumber(weddings.length, language),
            })}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {weddings.map((w) => (
              <Button
                key={w.id}
                type="button"
                size="sm"
                variant={w.id === primaryWedding.id ? "default" : "outline"}
                className="rounded-full"
                onClick={() => workspace.selectWorkspace(w.id)}
              >
                {w.title}
              </Button>
            ))}
          </div>
        </section>
      )}

      {/* 2. PRIMARY WEDDING SPOTLIGHT CARD + COUNTDOWN */}
      {isPending ? (
        <div className="dash-fade-in h-72 animate-pulse rounded-3xl border border-border bg-card/60" />
      ) : workspace.isError ? (
        <ErrorState error={workspace.error} retry={() => void workspace.refetch()} />
      ) : primaryWedding && hubPlan ? (
        <section className="dash-fade-in grid items-stretch gap-6 lg:grid-cols-12">
          {/* Main wedding spotlight */}
          <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-8 lg:col-span-8">
            {coverUrl && failedCover !== coverUrl ? (
              <div aria-hidden="true" className="absolute inset-0 z-0 overflow-hidden opacity-15">
                <Image
                  src={coverUrl}
                  alt=""
                  onError={() => setFailedCover(coverUrl)}
                  fill
                  className="object-cover"
                />
              </div>
            ) : (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-20 -right-20 z-0 size-72 rounded-full bg-primary/5 blur-3xl"
              />
            )}

            <div className="relative z-10 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
                    <Heart className="size-3 fill-current" aria-hidden="true" />
                    <span>{t(`dashboard.receptionStates.${reception.timing}`)}</span>
                  </span>
                  <span className="inline-flex items-center rounded-full border border-border bg-background/80 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                    {primaryWedding.isOwner ? t("dashboard.roleOwner") : t("dashboard.roleCoHost")}
                  </span>
                </div>

                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="h-9 gap-1.5 rounded-full border-primary/25 bg-primary/10 px-4 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
                >
                  <Link href={hubPlan.hubHref}>
                    <LayoutDashboard className="size-3.5" aria-hidden="true" />
                    <span>
                      {primaryWedding.isOwner
                        ? t("dashboard.openHub")
                        : t("dashboard.openInvitedSpace")}
                    </span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>

              <div>
                <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  <Link
                    href={hubPlan.hubHref}
                    className="rounded-md transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {primaryWedding.title}
                  </Link>
                </h2>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {receptionDate ? (
                    <>
                      <span className="block font-medium text-foreground">{receptionName}</span>
                      <span>{receptionDate}</span>
                    </>
                  ) : (
                    t("dashboard.hubEntryGuide")
                  )}
                  {canOpenReception && selected?.venueName && (
                    <span className="mt-1 block">
                      {[selected.venueName, selected.venueAddress].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </p>
              </div>

              {/* Helpful prompt strip when owner has not created a reception yet */}
              {primaryWedding.isOwner && !reception.isPending && activeReceptionCount === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/60 px-4 py-3 text-xs dark:border-amber-800/60 dark:bg-amber-950/20">
                  <p className="font-medium text-amber-950 dark:text-amber-100">
                    {t("dashboard.noReceptionBanner")}
                  </p>
                  <Link
                    href={hubPlan.createReceptionHref}
                    className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary hover:underline"
                  >
                    <span>{t("dashboard.createFirstReception")}</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>

            {/* Metrics & Clear Action Footer */}
            <div className="relative z-10 mt-7 flex flex-col gap-5 border-t border-border/60 pt-5 sm:flex-row sm:items-end sm:justify-between">
              <div className="grid grid-cols-3 gap-4 sm:gap-6">
                <div>
                  <div className="text-xs text-muted-foreground">
                    {t("dashboard.confirmedGuests")}
                  </div>
                  <div className="mt-1 font-serif text-2xl font-bold text-foreground">
                    <GuestCount
                      weddingId={primaryWedding.id}
                      count={primaryWedding.participantCount}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">
                    {t("dashboard.receptionsLabel")}
                  </div>
                  <div className="mt-1 font-serif text-2xl font-bold tabular-nums text-foreground">
                    {reception.isPending ? "—" : formatNumber(activeReceptionCount, language)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">
                    {t("dashboard.websiteStatus")}
                  </div>
                  <div className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                    <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
                    <span>{t("dashboard.ready")}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canOpenReception ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-10 gap-1.5 rounded-full px-4 text-xs"
                  >
                    <Link href={`${reception.base}/invitations`}>
                      <Send className="size-3.5" aria-hidden="true" />
                      {t("dashboard.sendInvitations")}
                    </Link>
                  </Button>
                ) : (
                  <Button
                    disabled
                    variant="outline"
                    size="sm"
                    title={t("dashboard.sendInvitationsNeedReception")}
                    className="h-10 gap-1.5 rounded-full px-4 text-xs"
                  >
                    <Send className="size-3.5" aria-hidden="true" />
                    {t("dashboard.sendInvitations")}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Countdown card */}
          <div className="flex flex-col justify-between rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-6 shadow-sm sm:p-8 lg:col-span-4">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Clock className="size-4" aria-hidden="true" />
                <span>{t("dashboard.countdown")}</span>
              </div>
              <label
                htmlFor="dashboard-reception"
                className="block text-sm font-medium text-foreground"
              >
                {t("dashboard.chooseReception")}
              </label>
              <select
                id="dashboard-reception"
                value={selected?.id ?? ""}
                onChange={(event) => reception.choose(event.target.value)}
                disabled={reception.isPending || reception.isError || reception.active.length === 0}
                className="min-h-11 w-full min-w-0 rounded-xl border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {reception.active.length === 0 && (
                  <option value="">{t("dashboard.receptionStates.missing")}</option>
                )}
                {reception.active.map((row) => (
                  <option key={row.id} value={row.id}>
                    {receptionDisplayName(row)}
                  </option>
                ))}
              </select>
              {receptionDate && (
                <p className="text-xs leading-5 text-muted-foreground">
                  {receptionDate}
                  <span className="block">
                    {t("dashboard.receptionTimeZone", { zone: selected?.timezone })}
                  </span>
                </p>
              )}
            </div>

            <div className="my-6" aria-live="off">
              {reception.isError ? (
                <div role="alert" className="rounded-2xl bg-muted/50 p-4 text-center text-sm">
                  <p>{t("dashboard.receptionStates.unavailable")}</p>
                  <Button variant="outline" className="mt-3 min-h-10" onClick={reception.refetch}>
                    {t("dashboard.retryReception")}
                  </Button>
                </div>
              ) : countdown ? (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {[
                      [countdown.days, "daysLeft"],
                      [countdown.hours, "hours"],
                      [countdown.minutes, "minutes"],
                    ].map(([value, label]) => (
                      <div
                        key={label}
                        className="min-w-0 rounded-2xl border border-primary/20 bg-card px-2 py-4"
                      >
                        <div className="font-serif text-3xl font-bold tabular-nums text-primary sm:text-4xl">
                          {value}
                        </div>
                        <div className="mt-1 text-xs font-semibold uppercase text-muted-foreground">
                          {t(`dashboard.${label}`)}
                        </div>
                      </div>
                    ))}
                  </div>
                  {reception.remaining === 0 && (
                    <p className="mt-3 text-center text-sm text-primary">
                      {t("dashboard.lessThanMinute")}
                    </p>
                  )}
                </>
              ) : (
                <div
                  role="status"
                  className="space-y-3 rounded-2xl border border-dashed border-primary/25 bg-card/70 p-4 text-center"
                >
                  <p className="text-sm font-medium text-foreground">
                    {t(`dashboard.receptionStates.${reception.timing}`)}
                  </p>
                  {reception.timing === "missing" && primaryWedding.isOwner && (
                    <Button asChild size="sm" className="rounded-full px-4 text-xs">
                      <Link href={hubPlan.createReceptionHref}>
                        <Plus className="mr-1.5 size-3.5" aria-hidden="true" />
                        {t("dashboard.createFirstReception")}
                      </Link>
                    </Button>
                  )}
                </div>
              )}
            </div>

            {canOpenReception ? (
              <Button asChild variant="outline" className="min-h-11 w-full rounded-full text-xs">
                <Link href={`${reception.base}/guests`}>
                  <Users className="mr-1.5 size-3.5" aria-hidden="true" />
                  {t("dashboard.viewGuests")}
                </Link>
              </Button>
            ) : (
              <Button asChild variant="outline" className="min-h-11 w-full rounded-full text-xs">
                <Link href={hubPlan.hubHref}>
                  <LayoutDashboard className="mr-1.5 size-3.5" aria-hidden="true" />
                  {primaryWedding.isOwner
                    ? t("dashboard.openHub")
                    : t("dashboard.openInvitedSpace")}
                </Link>
              </Button>
            )}
          </div>
        </section>
      ) : (
        <section className="dash-fade-in rounded-3xl border border-dashed border-border bg-card/40 p-12 text-center">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Heart className="size-8" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-serif text-2xl font-normal text-foreground">
            {t("dashboard.waitingCoHostTitle")}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {t("dashboard.waitingCoHostDescription")}
          </p>
        </section>
      )}

      {/* 3. MANAGEMENT HUB DIRECTORY (OPENS FULL SIDEBAR WORKSPACE) */}
      {primaryWedding && hubPlan && (
        <section
          data-workspace-quick-start
          className="dash-fade-in rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-8"
        >
          <div className="flex flex-col justify-between gap-4 border-b border-border/60 pb-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-serif text-xl font-semibold text-foreground sm:text-2xl">
                {primaryWedding.isOwner
                  ? t("dashboard.hubDirectory.title")
                  : t("dashboard.hubDirectory.coHostTitle")}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {primaryWedding.isOwner
                  ? t("dashboard.hubDirectory.subtitle")
                  : t("dashboard.hubDirectory.coHostSubtitle")}
              </p>
            </div>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 shrink-0 gap-1.5 rounded-full border-primary/30 text-xs font-semibold text-primary hover:bg-primary/10"
            >
              <Link href={hubPlan.hubHref}>
                <LayoutDashboard className="size-3.5" aria-hidden="true" />
                <span>
                  {primaryWedding.isOwner
                    ? t("dashboard.openHub")
                    : t("dashboard.openInvitedSpace")}
                </span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          {hubPlan.primarySteps.length > 0 && (
            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              {hubPlan.primarySteps.map((step) => {
                const Icon = primaryStepIcons[step.id];
                return (
                  <Link
                    key={step.id}
                    href={step.href}
                    className="group relative flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/20 p-5 transition-all hover:border-primary/40 hover:bg-card hover:shadow-sm"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                          <Icon className="size-5" aria-hidden="true" />
                        </div>
                        {step.id === "receptions" && (
                          <span
                            className={
                              step.highlightFirstReception
                                ? "rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900"
                                : "rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                            }
                          >
                            {step.highlightFirstReception
                              ? t("dashboard.hubDirectory.startHereBadge")
                              : t("dashboard.hubDirectory.receptionsCountBadge", {
                                  count: formatNumber(activeReceptionCount, language),
                                })}
                          </span>
                        )}
                      </div>
                      <h3 className="font-serif text-base font-semibold text-foreground">
                        {t(`dashboard.hubDirectory.primary.${step.id}.title`)}
                      </h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {t(`dashboard.hubDirectory.primary.${step.id}.description`)}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center text-xs font-semibold text-primary">
                      <span>{t(`dashboard.hubDirectory.primary.${step.id}.action`)}</span>
                      <ArrowRight
                        className="ml-1 size-3.5 transition-transform group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {/* Direct Shortcuts into All Management Sections */}
          <div className="mt-6 border-t border-border/50 pt-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("dashboard.hubDirectory.quickLinksLabel")}
            </p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {hubPlan.quickModules.map((mod) => {
                const Icon = quickModuleIcons[mod.id];
                return (
                  <Link
                    key={mod.id}
                    href={mod.href}
                    className="group flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-background px-3.5 py-3 text-xs font-medium text-foreground transition hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {t(`dashboard.hubDirectory.modules.${mod.id}`)}
                      </span>
                    </span>
                    <ArrowRight
                      className="size-3.5 shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
