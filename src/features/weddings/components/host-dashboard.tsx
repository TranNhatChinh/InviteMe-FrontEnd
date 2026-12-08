"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import Link from "next/link";
import Image from "next/image";
import {
  Clock,
  Crown,
  Heart,
  Plus,
  Send,
  Sparkles,
  Users,
  UtensilsCrossed,
  ArrowRight,
} from "lucide-react";
import { gsap } from "gsap";
import { useWeddings } from "../hooks/use-weddings";
import { useDashboardReception } from "../hooks/use-dashboard-reception";
import { Button } from "@/shared/ui/button";
import { resolveWeddingMediaUrl } from "./wedding-cover-uploader";
import { formatDate } from "@/i18n/format";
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

const DASHBOARD_LIST_PARAMS = { page: 1, pageSize: 20 } as const;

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
  const { data: weddingsData, isPending } = useWeddings(DASHBOARD_LIST_PARAMS);
  const containerRef = useRef<HTMLDivElement>(null);
  const accountKey = user?.id ?? user?.email ?? "";
  const [weddingSelection, setWeddingSelection] = useState<{ account: string; id: string } | null>(
    null,
  );
  const [failedCover, setFailedCover] = useState<string | null>(null);

  const weddings = weddingsData?.items ?? [];
  const primaryWedding =
    (weddingSelection?.account === accountKey
      ? weddings.find((wedding) => wedding.id === weddingSelection.id)
      : undefined) ??
    weddings[0] ??
    null;
  const coverUrl = primaryWedding?.coverImageUrl
    ? resolveWeddingMediaUrl(primaryWedding.coverImageUrl)
    : null;

  // Time-aware greeting & live clock via useSyncExternalStore
  const greeting = useSyncExternalStore(subscribeToClock, getGreetingSnapshot, () => "hello");
  const now = useSyncExternalStore(subscribeToClock, getNowSnapshot, () => null);

  const reception = useDashboardReception(primaryWedding?.id, user?.id ?? user?.email, now);
  const selected = reception.selected;
  const canOpenReception = Boolean(selected) && !reception.isError && !reception.isPending;
  const receptionName = selected ? t(`dashboard.receptionTypes.${selected.type}`) : "";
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

  // GSAP entrance animation
  useEffect(() => {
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
  }, [isPending]);

  return (
    <div ref={containerRef} className="space-y-8 pb-12">
      {/* 1. HERO GREETING & QUICK STATUS */}
      <section className="dash-fade-in relative overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-card via-card to-primary/5 p-6 sm:p-10 shadow-sm">
        <div className="absolute right-0 top-0 -mr-16 -mt-16 size-64 rounded-full bg-primary/10 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Sparkles className="size-3.5" />
              <span>{t("dashboard.eyebrow")}</span>
            </div>
            <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground sm:text-4xl">
              {t("dashboard.greetingLine", {
                greeting: t(`dashboard.greeting.${greeting}`),
                name: user?.displayName || t("dashboard.you"),
              })}
            </h1>
            <p className="max-w-xl text-sm sm:text-base text-muted-foreground font-light leading-relaxed">
              {t("dashboard.welcome")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              asChild
              className="rounded-full px-6 py-5 font-medium shadow-md shadow-primary/20 gap-2"
            >
              <Link href="/weddings/new">
                <Plus className="size-4" />
                <span>{t("dashboard.createWedding")}</span>
              </Link>
            </Button>
            {primaryWedding && (
              <Button
                asChild
                variant="outline"
                className="rounded-full px-6 py-5 font-medium gap-2"
              >
                <Link href={`/weddings/${primaryWedding.id}/plan`}>
                  <Crown className="size-4 text-amber-500" />
                  <span>{t("dashboard.plan")}</span>
                </Link>
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* 2. PRIMARY WEDDING SPOTLIGHT CARD */}
      {isPending ? (
        <div className="dash-fade-in h-72 animate-pulse rounded-3xl border border-border bg-card/60" />
      ) : primaryWedding ? (
        <section className="dash-fade-in grid gap-6 lg:grid-cols-12 items-stretch">
          {/* Main banner */}
          <div className="relative overflow-hidden rounded-3xl border border-border bg-card shadow-sm lg:col-span-8 flex flex-col justify-between p-6 sm:p-8">
            {coverUrl && failedCover !== coverUrl && (
              <div aria-hidden="true" className="absolute inset-0 z-0 opacity-15 overflow-hidden">
                <Image
                  src={coverUrl}
                  alt=""
                  onError={() => setFailedCover(coverUrl)}
                  fill
                  className="object-cover"
                />
              </div>
            )}
            <div className="relative z-10 space-y-4">
              {weddings.length > 1 && (
                <label className="grid w-full max-w-sm gap-2 text-xs font-medium text-muted-foreground">
                  <span className="sr-only">
                    {t("dashboard.chooseWedding", {
                      defaultValue: language === "vi" ? "Chọn đám cưới" : "Choose a wedding",
                    })}
                  </span>
                  <select
                    value={primaryWedding.id}
                    onChange={(event) =>
                      setWeddingSelection({ account: accountKey, id: event.target.value })
                    }
                    className="min-h-11 w-full min-w-0 rounded-xl border border-primary/20 bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {weddings.map((wedding) => (
                      <option key={wedding.id} value={wedding.id}>
                        {wedding.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
                  <Heart className="size-3 fill-current" />
                  <span>{t(`dashboard.receptionStates.${reception.timing}`)}</span>
                </span>
                <Link
                  href={`/weddings/${primaryWedding.id}/overview`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <span>{t("dashboard.openHub")}</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>

              <div>
                <h2 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                  {primaryWedding.title}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {receptionDate ? (
                    <>
                      <span className="block font-medium text-foreground">{receptionName}</span>
                      <span>{receptionDate}</span>
                    </>
                  ) : (
                    t(`dashboard.receptionStates.${reception.timing}`)
                  )}
                  {canOpenReception && selected?.venueName && (
                    <span className="mt-1 block">
                      {[selected.venueName, selected.venueAddress].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {/* Metrics footer */}
            <div className="relative z-10 mt-8 grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-border/60 pt-6">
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
                <div className="text-xs text-muted-foreground">{t("dashboard.websiteStatus")}</div>
                <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{t("dashboard.ready")}</span>
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 flex items-center justify-end">
                {canOpenReception ? (
                  <Button asChild variant="outline" className="rounded-full text-xs gap-1.5">
                    <Link href={`${reception.base}/invitations`}>
                      <Send className="size-3.5" />
                      {t("dashboard.sendInvitations")}
                    </Link>
                  </Button>
                ) : (
                  <Button disabled variant="outline" className="rounded-full text-xs gap-1.5">
                    <Send className="size-3.5" />
                    {t("dashboard.sendInvitations")}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Countdown card */}
          <div className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-6 sm:p-8 lg:col-span-4 flex flex-col justify-between shadow-sm">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Clock className="size-4" />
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
                    {t(`dashboard.receptionTypes.${row.type}`)}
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
                <p
                  role="status"
                  className="rounded-2xl bg-muted/40 p-4 text-center text-sm text-muted-foreground"
                >
                  {t(`dashboard.receptionStates.${reception.timing}`)}
                </p>
              )}
              {reception.timing === "missing" && primaryWedding.isOwner && (
                <Link
                  className="mt-3 inline-flex min-h-10 items-center text-sm text-primary underline"
                  href={`/weddings/${primaryWedding.id}/receptions`}
                >
                  {t("dashboard.setupReception")}
                </Link>
              )}
            </div>
            {canOpenReception ? (
              <Button asChild variant="outline" className="min-h-11 w-full rounded-full text-xs">
                <Link href={`${reception.base}/guests`}>
                  <Users className="mr-1.5 size-3.5" />
                  {t("dashboard.viewGuests")}
                </Link>
              </Button>
            ) : (
              <Button disabled variant="outline" className="min-h-11 w-full rounded-full text-xs">
                {t("dashboard.viewGuests")}
              </Button>
            )}
          </div>
        </section>
      ) : (
        /* Empty State */
        <section className="dash-fade-in rounded-3xl border border-dashed border-border p-12 text-center bg-card/40">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Heart className="size-8" />
          </div>
          <h2 className="mt-4 font-serif text-2xl font-normal text-foreground">
            {t("dashboard.emptyTitle")}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {t("dashboard.emptyDescription")}
          </p>
          <Button asChild className="mt-6 rounded-full px-8 py-5">
            <Link href="/weddings/new">
              <Plus className="size-4 mr-2" />
              <span>{t("dashboard.createNow")}</span>
            </Link>
          </Button>
        </section>
      )}

      {/* 3. PLANNING STEPS CHECKLIST */}
      {primaryWedding && (
        <section className="dash-fade-in rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-6">
            <div>
              <h2 className="font-serif text-xl sm:text-2xl font-semibold text-foreground">
                {t("dashboard.roadmapTitle")}
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5">
                {t("dashboard.roadmapDescription")}
              </p>
            </div>
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              {t("dashboard.keySteps")}
            </span>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Step 1 */}
            <Link
              href={`/weddings/${primaryWedding.id}`}
              className="group relative flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/20 p-5 transition-all hover:border-primary/40 hover:bg-card hover:shadow-sm"
            >
              <div className="space-y-3">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                  <Heart className="size-5" />
                </div>
                <h3 className="font-serif text-base font-semibold text-foreground">
                  {t("dashboard.steps.website.title")}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("dashboard.steps.website.description")}
                </p>
              </div>
              <div className="mt-4 flex items-center text-xs font-medium text-primary">
                <span>{t("dashboard.steps.website.action")}</span>
                <ArrowRight className="size-3 ml-1 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>

            {/* Step 2 */}
            <Link
              href={`/weddings/${primaryWedding.id}/guests`}
              className="group relative flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/20 p-5 transition-all hover:border-primary/40 hover:bg-card hover:shadow-sm"
            >
              <div className="space-y-3">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                  <Users className="size-5" />
                </div>
                <h3 className="font-serif text-base font-semibold text-foreground">
                  {t("dashboard.steps.guests.title")}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("dashboard.steps.guests.description")}
                </p>
              </div>
              <div className="mt-4 flex items-center text-xs font-medium text-primary">
                <span>{t("dashboard.steps.guests.action")}</span>
                <ArrowRight className="size-3 ml-1 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>

            {/* Step 3 */}
            <Link
              href={`/weddings/${primaryWedding.id}/seating`}
              className="group relative flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/20 p-5 transition-all hover:border-primary/40 hover:bg-card hover:shadow-sm"
            >
              <div className="space-y-3">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                  <UtensilsCrossed className="size-5" />
                </div>
                <h3 className="font-serif text-base font-semibold text-foreground">
                  {t("dashboard.steps.seating.title")}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("dashboard.steps.seating.description")}
                </p>
              </div>
              <div className="mt-4 flex items-center text-xs font-medium text-primary">
                <span>{t("dashboard.steps.seating.action")}</span>
                <ArrowRight className="size-3 ml-1 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>

            {/* Step 4 */}
            <Link
              href={`/weddings/${primaryWedding.id}/invitations`}
              className="group relative flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/20 p-5 transition-all hover:border-primary/40 hover:bg-card hover:shadow-sm"
            >
              <div className="space-y-3">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                  <Send className="size-5" />
                </div>
                <h3 className="font-serif text-base font-semibold text-foreground">
                  {t("dashboard.steps.invitations.title")}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("dashboard.steps.invitations.description")}
                </p>
              </div>
              <div className="mt-4 flex items-center text-xs font-medium text-primary">
                <span>{t("dashboard.steps.invitations.action")}</span>
                <ArrowRight className="size-3 ml-1 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          </div>
        </section>
      )}

      {/* 4. OTHER WEDDINGS LIST (IF MULTIPLE) */}
      {weddings.length > 1 && (
        <section className="dash-fade-in space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold text-foreground">
              {t("dashboard.otherWeddings", { count: weddings.length })}
            </h2>
            <Button asChild variant="outline" size="sm" className="rounded-full text-xs">
              <Link href="/weddings">{t("dashboard.viewAll")}</Link>
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {weddings
              .filter((w) => w.id !== primaryWedding?.id)
              .map((w) => (
                <Link
                  key={w.id}
                  href={`/weddings/${w.id}`}
                  className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 transition-all hover:border-primary/40 hover:shadow-sm"
                >
                  <div>
                    <h3 className="font-serif text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                      {w.title}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-1">
                      {w.weddingDate
                        ? formatDate(w.weddingDate, language, { dateStyle: "medium" })
                        : t("dashboard.noDate")}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-border/50 pt-3 text-xs text-muted-foreground">
                    <span>{t("dashboard.guestCount", { count: w.participantCount })}</span>
                    <span className="inline-flex items-center gap-1 text-primary">
                      {t("dashboard.details")} <ArrowRight className="size-3" />
                    </span>
                  </div>
                </Link>
              ))}
          </div>
        </section>
      )}
    </div>
  );
}
