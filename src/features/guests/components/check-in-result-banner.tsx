"use client";

import { useMemo, useState, type RefObject } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  Armchair,
  ArrowRight,
  CircleCheck,
  Gift,
  MapPin,
  Pause,
  Play,
} from "lucide-react";
import { useRuntime } from "@/core/config/runtime";
import { usePermission } from "@/shared/components/permission-guard";
import { useReceptionScope } from "@/shared/layout/reception-scope-context";
import { GuestSeatingMapViewer } from "@/shared/components/guest-seating-map-viewer";
import { Button } from "@/shared/ui/button";
import { useLocale } from "@/i18n/language-context";
import { getSeatingPlan, seatingKey } from "../api/planning-seating.api";
import type { CheckInResult } from "../api/seat-lookup.api";
import { buildCheckInSeatingMapReceptions } from "../utils/check-in-counter";

export type CounterDisplayResult = {
  recipientName: string;
  honorific: string | null;
  places: CheckInResult["places"];
  walkIn: boolean;
  overCapacityBy: number;
};

function friendlyTime(value: string, language: "vi" | "en") {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat(language === "en" ? "en-US" : "vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(date);
}

export function CheckInResultBanner({
  weddingId,
  display,
  displayHeadingRef,
  countdown,
  totalSeconds,
  paused,
  giftDeskHref,
  onTogglePause,
  onNextGuest,
}: {
  weddingId: string;
  display: CounterDisplayResult;
  displayHeadingRef: RefObject<HTMLHeadingElement | null>;
  countdown: number;
  totalSeconds: number;
  paused: boolean;
  giftDeskHref?: string;
  onTogglePause: () => void;
  onNextGuest: () => void;
}) {
  const { t } = useTranslation("guests");
  const { language } = useLocale();
  const { api } = useRuntime();
  const { can } = usePermission();
  const scope = useReceptionScope();
  const [mapOpen, setMapOpen] = useState(false);

  const newlyCheckedIn = display.places.filter((place) => place.result === "CHECKED_IN").length;
  const previouslyCheckedIn = display.places.length - newlyCheckedIn;
  const allAlreadyCheckedIn = newlyCheckedIn === 0 && previouslyCheckedIn > 0;
  const hasAnyTable = display.places.some((place) => Boolean(place.table));
  const canOpenMap = can("SEATING_VIEW") && hasAnyTable;

  const seatingPlan = useQuery({
    queryKey: seatingKey(weddingId, scope?.receptionId),
    queryFn: ({ signal }) => getSeatingPlan(api, weddingId, signal, scope?.receptionId),
    enabled: mapOpen && canOpenMap,
    staleTime: 30_000,
  });

  const mapReceptions = useMemo(() => {
    if (!mapOpen || !seatingPlan.data) return [];
    return buildCheckInSeatingMapReceptions({
      plan: seatingPlan.data,
      places: display.places,
      recipientName: display.recipientName,
      receptionId: scope?.receptionId,
      receptionName: scope?.name,
      venueName: scope?.venueName,
      startsAt: scope?.startsAt,
      timezone: scope?.timezone,
    });
  }, [display.places, display.recipientName, mapOpen, scope, seatingPlan.data]);

  const uniqueTables = useMemo(
    () => [...new Set(display.places.map((p) => p.table).filter(Boolean) as string[])],
    [display.places],
  );

  function openWayfindingMap() {
    if (!paused) onTogglePause();
    setMapOpen(true);
  }

  return (
    <>
      <section
        aria-labelledby="counter-result-heading"
        role="region"
        data-result={allAlreadyCheckedIn ? "already-checked-in" : "recorded"}
        className={`overflow-hidden rounded-3xl border shadow-sm ${
          allAlreadyCheckedIn
            ? "border-amber-300 bg-gradient-to-b from-amber-50/70 via-card to-card"
            : "border-emerald-300 bg-gradient-to-b from-emerald-50/70 via-card to-card"
        }`}
      >
        <div className="space-y-6 p-6 sm:p-8">
          {/* Status + Guest Name + Huge Table Callout */}
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <span
                aria-hidden="true"
                className={`grid size-14 shrink-0 place-items-center rounded-2xl ${
                  allAlreadyCheckedIn
                    ? "bg-amber-100 text-amber-800"
                    : "bg-emerald-100 text-emerald-700"
                }`}
              >
                {allAlreadyCheckedIn ? (
                  <AlertCircle className="size-7" />
                ) : (
                  <CircleCheck className="size-7" />
                )}
              </span>
              <div>
                <p
                  className={`text-xs font-semibold uppercase tracking-wider ${
                    allAlreadyCheckedIn ? "text-amber-800" : "text-emerald-700"
                  }`}
                >
                  {allAlreadyCheckedIn
                    ? t("reception.resultAlreadyCheckedIn")
                    : display.walkIn
                      ? t("reception.resultWalkIn")
                      : t("reception.resultSuccess")}
                </p>
                <h2
                  ref={displayHeadingRef}
                  id="counter-result-heading"
                  tabIndex={-1}
                  className="mt-1 font-display text-2xl font-bold text-foreground sm:text-3xl"
                >
                  {display.honorific ? `${display.honorific} ` : ""}
                  {display.recipientName}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {newlyCheckedIn > 0
                    ? t(
                        previouslyCheckedIn > 0
                          ? "reception.resultCounts"
                          : "reception.resultNewCount",
                        { newly: newlyCheckedIn, already: previouslyCheckedIn },
                      )
                    : t("reception.resultAlreadyCount", { count: previouslyCheckedIn })}
                </p>
              </div>
            </div>

            {/* Huge Table Highlight for iPad Display */}
            {uniqueTables.length > 0 && (
              <div className="rounded-2xl border border-primary/25 bg-primary/5 px-5 py-3.5 text-center sm:min-w-44">
                <p className="text-xs font-semibold uppercase tracking-widest text-primary-hover">
                  {t("reception.tableNumber")}
                </p>
                <p className="mt-0.5 font-display text-3xl font-bold text-foreground">
                  {uniqueTables.join(" · ")}
                </p>
              </div>
            )}
          </div>

          {display.overCapacityBy > 0 && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-sm font-medium text-amber-950"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t("reception.overCapacityBy", { count: display.overCapacityBy })}
            </p>
          )}

          {/* Per-person Seat List */}
          <ul aria-label={t("reception.resultList")} className="grid gap-2.5 sm:grid-cols-2">
            {display.places.map((place) => {
              const alreadyCheckedIn = place.result === "ALREADY_CHECKED_IN";
              return (
                <li
                  key={place.placeId}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-2xs"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={`grid size-8 shrink-0 place-items-center rounded-full ${
                        alreadyCheckedIn
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {alreadyCheckedIn ? (
                        <AlertCircle className="size-4" />
                      ) : (
                        <CircleCheck className="size-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-foreground">
                        {place.personName ?? t("guestNumber", { number: place.position })}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {alreadyCheckedIn
                          ? t("reception.status.alreadyCheckedIn")
                          : place.checkInMethod === "COUNTER_VERIFIED"
                            ? t("reception.status.counterVerified")
                            : t("reception.status.justCheckedIn")}
                        {" · "}
                        {friendlyTime(place.checkedInAt, language)}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary-hover">
                      <Armchair className="size-3.5" aria-hidden="true" />
                      {place.table ?? t("reception.notAssigned")}
                    </span>
                    {place.table && place.seatNumber !== null && (
                      <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                        {t("reception.seatNumber", { number: place.seatNumber })}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Actions: Next Guest + Map Wayfinding + Gift Desk + Pause */}
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                className="h-11 gap-2 rounded-xl px-6 font-semibold"
                onClick={onNextGuest}
              >
                <span>{t("reception.nextGuest")}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>

              {canOpenMap && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 gap-2 rounded-xl border-primary/40 text-primary-hover hover:bg-primary/5"
                  onClick={openWayfindingMap}
                >
                  <MapPin className="size-4" aria-hidden="true" />
                  <span>{t("reception.deskUi.showTableOnMap")}</span>
                </Button>
              )}

              {giftDeskHref && (
                <Button asChild variant="outline" className="h-11 gap-2 rounded-xl">
                  <Link href={giftDeskHref}>
                    <Gift className="size-4 text-primary-hover" aria-hidden="true" />
                    <span>{t("reception.deskUi.openGiftDesk")}</span>
                  </Link>
                </Button>
              )}

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto gap-1.5 rounded-full text-xs text-muted-foreground"
                onClick={onTogglePause}
              >
                {paused ? (
                  <Play className="size-3.5" aria-hidden="true" />
                ) : (
                  <Pause className="size-3.5" aria-hidden="true" />
                )}
                <span>{t(paused ? "reception.resumeReturn" : "reception.pauseReturn")}</span>
              </Button>
            </div>

            <div className="space-y-1.5">
              <p aria-live="off" className="text-xs text-muted-foreground">
                {paused
                  ? t("reception.returnPaused")
                  : t("reception.returnCountdown", { count: countdown })}
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <span
                  className="block h-full rounded-full bg-emerald-500 transition-[width] duration-700"
                  style={{ width: `${Math.max(0, (countdown / totalSeconds) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <GuestSeatingMapViewer
        open={mapOpen}
        onClose={() => setMapOpen(false)}
        receptions={mapReceptions}
        loading={seatingPlan.isPending}
        error={seatingPlan.isError ? t("seatingMap.loadError") : null}
        onRetry={() => void seatingPlan.refetch()}
      />
    </>
  );
}
