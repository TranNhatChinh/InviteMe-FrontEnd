"use client";

import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Armchair,
  ArrowLeft,
  Check,
  CheckCheck,
  CircleCheck,
  CircleDashed,
  RotateCcw,
} from "lucide-react";
import type { ApiError } from "@/core/api/api-error";
import { ConfirmDialog } from "@/shared/feedback/confirm-dialog";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { useLocale } from "@/i18n/language-context";
import type { CheckInResult, ReceptionGuest, SeatLookup } from "../api/seat-lookup.api";
import {
  declinedPeople,
  eligibleUncheckedPlaceIds,
  requiresExtraConfirmation,
  undecidedPlaceIds,
} from "../utils/check-in-counter";

type CheckInOutcome = CheckInResult["places"][number]["result"];

function guestInitials(value: string) {
  return value
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => Array.from(part)[0] ?? "")
    .join("")
    .toLocaleUpperCase();
}

function friendlyTime(value: string, language: "vi" | "en") {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat(language === "en" ? "en-US" : "vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(date);
}

function attendanceLabel(
  seat: SeatLookup["seats"][number],
  latestOutcome: CheckInOutcome | undefined,
  t: (key: string) => string,
) {
  if (latestOutcome === "CHECKED_IN" && seat.checkInMethod === "COUNTER_VERIFIED")
    return t("reception.status.counterVerified");
  if (latestOutcome === "CHECKED_IN") return t("reception.status.checkedIn");
  if (
    (latestOutcome === "ALREADY_CHECKED_IN" || seat.checkedInAt) &&
    seat.checkInMethod === "COUNTER_VERIFIED"
  )
    return t("reception.status.counterVerified");
  if (latestOutcome === "ALREADY_CHECKED_IN" || seat.checkedInAt)
    return t("reception.status.alreadyCheckedIn");
  return t("reception.status.notCheckedIn");
}

export function CheckInGuestCard({
  guest,
  guestHeadingRef,
  selectedIds,
  receiving,
  absentIds,
  outcomes,
  activeSearchQuery,
  capacityReview,
  capacityReason,
  checkInPending,
  voidingPlaceId,
  voidReason,
  voidPending,
  onReturnToResults,
  onCapacityReasonChange,
  onTogglePlace,
  onMarkAbsent,
  onSelectAllEligible,
  onClearSelection,
  onConfirmCheckIn,
  onStartVoid,
  onCancelVoid,
  onVoidReasonChange,
  onConfirmVoid,
}: {
  guest: SeatLookup | ReceptionGuest;
  guestHeadingRef: RefObject<HTMLHeadingElement | null>;
  selectedIds: readonly string[];
  receiving: boolean;
  absentIds: readonly string[];
  outcomes: Record<string, CheckInOutcome>;
  activeSearchQuery: string | null;
  capacityReview?: ApiError["capacity"];
  capacityReason: string;
  checkInPending: boolean;
  voidingPlaceId: string | null;
  voidReason: string;
  voidPending: boolean;
  onReturnToResults: () => void;
  onCapacityReasonChange: (value: string) => void;
  onTogglePlace: (placeId: string, checked: boolean) => void;
  onMarkAbsent: (placeId: string, absent: boolean) => void;
  onSelectAllEligible: (ids: string[]) => void;
  onClearSelection: () => void;
  onConfirmCheckIn: () => void;
  onStartVoid: (placeId: string) => void;
  onCancelVoid: () => void;
  onVoidReasonChange: (value: string) => void;
  onConfirmVoid: (placeId: string) => void;
}) {
  const { t } = useTranslation("guests");
  const { language } = useLocale();

  const eligibleIds = eligibleUncheckedPlaceIds(guest);
  const allEligibleSelected =
    eligibleIds.length > 0 && eligibleIds.every((id) => selectedIds.includes(id));

  const checkedInCount = guest.seats.filter((seat) => Boolean(seat.checkedInAt)).length;
  const selectedPending = guest.seats.some(
    (seat) => selectedIds.includes(seat.placeId) && seat.status === "PENDING",
  );
  const needsDialogConfirm =
    absentIds.length > 0 ||
    requiresExtraConfirmation({
      selectedPending,
      capacityOverride: Boolean(capacityReview?.canOverride),
    });
  const declined = declinedPeople(guest.seats);
  const undecidedIds = undecidedPlaceIds(guest, selectedIds, receiving);
  const absentNames = guest.seats
    .filter((seat) => absentIds.includes(seat.placeId))
    .map((seat) => seat.personName ?? t("guestNumber", { number: seat.position }))
    .join(", ");

  const selectedPeople = guest.seats
    .filter((seat) => selectedIds.includes(seat.placeId))
    .map((seat) => seat.personName ?? t("guestNumber", { number: seat.position }));
  const selectedNames =
    selectedPeople.length > 3
      ? `${selectedPeople.slice(0, 3).join(", ")} ${t("reception.andMore", { count: selectedPeople.length - 3 })}`
      : selectedPeople.join(", ");

  const confirmDisabled =
    (selectedIds.length === 0 && absentIds.length === 0) ||
    checkInPending ||
    (capacityReview?.canOverride === true && !capacityReason.trim());

  const actionButtonLabel = checkInPending
    ? t("reception.recording")
    : absentIds.length > 0
      ? selectedIds.length > 0
        ? t("reception.absent.confirmBoth", {
            arrived: selectedIds.length,
            released: absentIds.length,
          })
        : t("reception.absent.releaseOnly", { released: absentIds.length })
      : selectedIds.length > 0
        ? t("reception.confirmCheckInCount", { count: selectedIds.length })
        : t(selectedPending ? "reception.verifiedCheckInAction" : "reception.normalCheckInAction");

  function renderSubmitButton(className: string) {
    if (!needsDialogConfirm) {
      return (
        <Button
          type="button"
          className={className}
          disabled={confirmDisabled}
          onClick={onConfirmCheckIn}
        >
          <Check className="mr-1.5 size-4" aria-hidden="true" />
          {actionButtonLabel}
        </Button>
      );
    }

    return (
      <ConfirmDialog
        trigger={
          <Button type="button" className={className} disabled={confirmDisabled}>
            <Check className="mr-1.5 size-4" aria-hidden="true" />
            {actionButtonLabel}
          </Button>
        }
        title={t(absentIds.length > 0 ? "reception.absent.title" : "reception.confirmTitle")}
        description={
          selectedIds.length > 0
            ? t("reception.confirmNamedDescription", {
                names: selectedNames,
                count: selectedIds.length,
              })
            : t("reception.absent.noneArriving")
        }
        notice={
          <div className="mt-2 space-y-1.5 text-xs">
            {absentIds.length > 0 && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-950">
                {t("reception.absent.releaseNotice", { names: absentNames })}
              </p>
            )}
            {selectedPending && <p>{t("reception.policyOptionalPending")}</p>}
            {capacityReview?.canOverride && (
              <p className="font-medium">
                {t("reception.capacityReason")}: {capacityReason.trim()}
              </p>
            )}
          </div>
        }
        cancelLabel={t("reception.goBack")}
        confirmLabel={absentIds.length > 0 ? actionButtonLabel : t("reception.recordCheckIn")}
        onConfirm={onConfirmCheckIn}
      />
    );
  }

  return (
    <>
      <article className="overflow-hidden rounded-3xl border border-border bg-card shadow-xs">
        {/* Guest Identity Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border bg-gradient-to-br from-rose-50/50 via-card to-card p-5">
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              aria-hidden="true"
              className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/15 text-base font-bold text-primary"
            >
              {guestInitials(guest.recipientName)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("reception.guestLabel")}
                </span>
                {"side" in guest && (
                  <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    {t("planning.sideValues." + guest.side, { defaultValue: guest.side })}
                  </span>
                )}
              </div>
              <h2
                ref={guestHeadingRef}
                tabIndex={-1}
                className="mt-0.5 truncate font-display text-xl font-semibold text-foreground sm:text-2xl"
              >
                {guest.honorific ? `${guest.honorific} ` : ""}
                {guest.recipientName}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-background px-3.5 py-2 text-xs">
              <div>
                <p className="text-muted-foreground">{t("reception.invitedCountLabel")}</p>
                <p className="text-center text-base font-bold tabular-nums text-foreground">
                  {guest.seats.length}
                </p>
              </div>
              <span className="h-7 w-px bg-border" aria-hidden="true" />
              <div>
                <p className="text-muted-foreground">{t("reception.checkedInCountLabel")}</p>
                <p className="text-center text-base font-bold tabular-nums text-emerald-700">
                  {checkedInCount}
                </p>
              </div>
            </div>

            {activeSearchQuery && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={onReturnToResults}
              >
                <ArrowLeft className="mr-1.5 size-3.5" aria-hidden="true" />
                {t("reception.returnToResults")}
              </Button>
            )}
          </div>
        </header>

        <div className="space-y-4 p-5">
          {"published" in guest && !guest.published && (
            <p className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
              {t("reception.seatingNotPublishedCounter")}
            </p>
          )}

          {capacityReview?.canOverride && (
            <section
              className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
              role="status"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="size-4 text-amber-700" aria-hidden="true" />
                <h3>{t("reception.capacityReview")}</h3>
              </div>
              <p className="text-xs">{t("reception.capacityNumbers", capacityReview)}</p>
              <p className="text-xs text-amber-900/90">{t("reception.capacityHelp")}</p>
              <label className="grid gap-1.5 text-xs font-medium">
                {t("reception.capacityReason")}
                <Input
                  value={capacityReason}
                  onChange={(event) => onCapacityReasonChange(event.target.value)}
                  maxLength={500}
                  disabled={checkInPending}
                  className="bg-white"
                />
              </label>
            </section>
          )}

          {/* Member Selection Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id="checkin-people-heading" className="text-sm font-semibold text-foreground">
                {t("reception.eachInvitedPerson")}
              </h3>
              <p className="text-xs text-muted-foreground">
                {t("reception.selectedCount", { count: selectedIds.length })}
              </p>
            </div>
            {eligibleIds.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full text-xs"
                disabled={checkInPending}
                onClick={() =>
                  allEligibleSelected ? onClearSelection() : onSelectAllEligible(eligibleIds)
                }
              >
                <CheckCheck className="mr-1.5 size-3.5 text-primary" aria-hidden="true" />
                {allEligibleSelected
                  ? t("reception.deskUi.deselectAll")
                  : t("reception.deskUi.selectAllEligible", { count: eligibleIds.length })}
              </Button>
            )}
          </div>

          {/* Attendee Cards */}
          {guest.seats.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              {t("reception.noPlacesToCheckIn")}
            </p>
          ) : (
            <ul className="space-y-2.5" aria-labelledby="checkin-people-heading">
              {guest.seats.map((seat) => {
                const outcome = outcomes[seat.placeId];
                const checkedIn = Boolean(seat.checkedInAt) || outcome !== undefined;
                const selected = selectedIds.includes(seat.placeId);
                const disabled =
                  checkedIn ||
                  checkInPending ||
                  seat.status === "UNUSED" ||
                  (seat.status === "PENDING" && guest.rsvpCheckInPolicy === "REQUIRED");
                const statusText = attendanceLabel(seat, outcome, t);

                return (
                  <li
                    key={seat.placeId}
                    className={`rounded-2xl border p-3.5 transition ${
                      checkedIn
                        ? "border-emerald-200 bg-emerald-50/40"
                        : selected
                          ? "border-primary bg-primary/5 ring-2 ring-primary/15"
                          : disabled
                            ? "border-border/70 bg-muted/30 opacity-75"
                            : "border-border bg-background hover:border-primary/40"
                    }`}
                  >
                    <label
                      className={`flex items-start gap-3 ${disabled ? "cursor-default" : "cursor-pointer"}`}
                    >
                      <input
                        type="checkbox"
                        className="mt-1 size-5 shrink-0 accent-primary"
                        checked={selected}
                        onChange={(event) => onTogglePlace(seat.placeId, event.target.checked)}
                        disabled={disabled}
                        aria-label={t("reception.selectPersonForCheckIn", {
                          name: seat.personName ?? t("guestNumber", { number: seat.position }),
                        })}
                      />

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {seat.personName ?? t("guestNumber", { number: seat.position })}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              seat.table
                                ? "bg-primary/10 text-primary"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            <Armchair className="size-3" aria-hidden="true" />
                            {seat.table
                              ? `${t("reception.tableLabel")} ${seat.table}${
                                  seat.seatNumber !== null
                                    ? ` · ${t("reception.seatNumber", { number: seat.seatNumber })}`
                                    : ""
                                }`
                              : t("reception.notAssigned")}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`rounded-full px-2 py-0.5 font-medium ${
                              seat.status === "USED"
                                ? "bg-emerald-100/80 text-emerald-800"
                                : seat.status === "UNUSED"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-amber-100/80 text-amber-900"
                            }`}
                          >
                            {t("reception.attendance." + seat.status)}
                          </span>

                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              checkedIn ? "text-emerald-700" : "text-muted-foreground"
                            }`}
                          >
                            {checkedIn ? (
                              <CircleCheck className="size-3.5" aria-hidden="true" />
                            ) : (
                              <CircleDashed className="size-3.5" aria-hidden="true" />
                            )}
                            <span>{statusText}</span>
                            {seat.checkedInAt && (
                              <span className="text-muted-foreground">
                                ·{" "}
                                {t("reception.checkedInAt", {
                                  time: friendlyTime(seat.checkedInAt, language),
                                })}
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    </label>

                    {seat.seatReleasedAt && !checkedIn && (
                      <p className="mt-2 text-xs font-medium text-amber-900">
                        {t("reception.absent.released")}
                      </p>
                    )}
                    {undecidedIds.includes(seat.placeId) && (
                      <div
                        role="group"
                        aria-label={t("reception.absent.choiceLabel", {
                          name: seat.personName ?? t("guestNumber", { number: seat.position }),
                        })}
                        className="mt-2.5 flex flex-wrap gap-2 border-t border-border/60 pt-2.5"
                      >
                        {([false, true] as const).map((absent) => {
                          const active = absentIds.includes(seat.placeId) === absent;
                          return (
                            <Button
                              key={String(absent)}
                              type="button"
                              size="sm"
                              variant={active ? "outline" : "ghost"}
                              aria-pressed={active}
                              disabled={checkInPending}
                              onClick={() => onMarkAbsent(seat.placeId, absent)}
                            >
                              {active && <Check className="mr-1 size-3.5" aria-hidden="true" />}
                              {t(absent ? "reception.absent.notComing" : "reception.absent.late")}
                            </Button>
                          );
                        })}
                      </div>
                    )}

                    {/* Undo Check-in (Compact inline expansion) */}
                    {seat.checkedInAt && (
                      <div className="mt-2.5 border-t border-emerald-200/70 pt-2.5">
                        {voidingPlaceId === seat.placeId ? (
                          <div className="space-y-2">
                            <label className="grid gap-1 text-xs font-medium text-foreground">
                              <span>{t("reception.undoReason")}</span>
                              <Input
                                value={voidReason}
                                onChange={(event) => onVoidReasonChange(event.target.value)}
                                maxLength={500}
                                placeholder={t("reception.undoReasonPlaceholder")}
                                disabled={voidPending}
                                className="h-9 bg-white text-xs"
                              />
                            </label>
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={voidPending}
                                onClick={onCancelVoid}
                              >
                                {t("reception.goBack")}
                              </Button>
                              <ConfirmDialog
                                trigger={
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={voidPending || !voidReason.trim()}
                                  >
                                    {t("reception.undoCheckIn")}
                                  </Button>
                                }
                                title={t("reception.undoTitle")}
                                description={t("reception.undoDescription")}
                                notice={<p className="text-xs">{voidReason.trim()}</p>}
                                cancelLabel={t("reception.goBack")}
                                confirmLabel={t("reception.undoConfirm")}
                                onConfirm={() => onConfirmVoid(seat.placeId)}
                              />
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={voidPending}
                            onClick={() => onStartVoid(seat.placeId)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-destructive disabled:opacity-40"
                          >
                            <RotateCcw className="size-3" aria-hidden="true" />
                            <span>{t("reception.undoCheckIn")}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Contextual Policy Notices */}
          <div className="space-y-2">
            {guest.seats.some((seat) => seat.status === "PENDING" && !seat.checkedInAt) && (
              <p className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950">
                {guest.rsvpCheckInPolicy === "OPTIONAL"
                  ? t("reception.policyOptionalPending")
                  : t("reception.policyRequired")}
              </p>
            )}
            {declined.seats.length > 0 && (
              <p className="rounded-xl border border-rose-200/80 bg-rose-50/70 px-3.5 py-2 text-xs text-rose-900">
                {declined.all
                  ? t("reception.declinedBlocked")
                  : t("reception.declinedSome", {
                      names: declined.seats
                        .map(
                          (seat) => seat.personName ?? t("guestNumber", { number: seat.position }),
                        )
                        .join(", "),
                    })}
              </p>
            )}
            {guest.seats.some((seat) => selectedIds.includes(seat.placeId) && !seat.table) && (
              <p className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950">
                {t("reception.unassignedSeatWarning")}
              </p>
            )}
          </div>

          {/* Primary Action Footer */}
          <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              {needsDialogConfirm
                ? t("reception.confirmationHint")
                : t("reception.deskUi.instantConfirmHint")}
            </p>
            {renderSubmitButton("h-12 w-full rounded-xl px-6 text-sm font-semibold sm:w-auto")}
          </div>
        </div>
      </article>

      {/* Mobile Sticky Action Bar */}
      {(selectedIds.length > 0 || absentIds.length > 0) && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 p-3 shadow-lg backdrop-blur-xs md:hidden">
          <div className="mx-auto flex max-w-lg items-center gap-3">
            <span className="shrink-0 text-xs font-semibold text-foreground">
              {t("reception.selectedCount", { count: selectedIds.length })}
            </span>
            {renderSubmitButton("h-11 flex-1 rounded-xl text-sm font-semibold")}
          </div>
        </div>
      )}
    </>
  );
}
