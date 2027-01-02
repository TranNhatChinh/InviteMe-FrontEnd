"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Armchair,
  CheckCircle2,
  Clock,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  UserRoundCheck,
  X,
} from "lucide-react";
import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { useLocale } from "@/i18n/language-context";
import { usePermission } from "@/shared/components/permission-guard";
import {
  addReceptionWalkIn,
  checkInGuestPlaces,
  lookupGuestSeats,
  releaseAbsentSeats,
  searchReceptionGuests,
  voidCheckInPlace,
  type CheckInResult,
  type ReceptionGuest,
  type SeatLookup,
  type WalkInInput,
} from "../api/seat-lookup.api";
import { QrCameraScanner } from "./qr-camera-scanner";
import { CheckInGuestCard } from "./check-in-guest-card";
import { CheckInResultBanner, type CounterDisplayResult } from "./check-in-result-banner";
import {
  playCheckInBeep,
  undecidedGuestIds,
  type RecentCheckInEntry,
} from "../utils/check-in-counter";

type CheckInOutcome = CheckInResult["guests"][number]["result"];
const COUNTER_DISPLAY_SECONDS = 8;

function apiErrorMessage(
  error: unknown,
  action: "lookup" | "check-in" | "search" | "walk-in",
  t: (key: string) => string,
  language: "vi" | "en",
) {
  const quotaError = sharedGuestQuotaError(error, language);
  if (quotaError) return quotaError;
  const actionKey = action.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
  if (!(error instanceof ApiError)) return t(`reception.errors.${actionKey}.network`);
  if (error.status === 401) return t("reception.errors.unauthenticated");
  if (error.status === 403)
    return action === "walk-in"
      ? t("reception.errors.walkInPermissionRequired")
      : t("reception.errors.forbidden");
  if (error.status === 404) return t("reception.errors.notFound");
  if (error.backendCode === "RSVP_DECLINED") return t("reception.errors.rsvpDeclined");
  if (error.backendCode === "RSVP_PLACE_NOT_ATTENDING")
    return t("reception.errors.rsvpPlaceNotAttending");
  if (error.backendCode === "RSVP_CONFIRMATION_REQUIRED")
    return t("reception.errors.rsvpConfirmationRequired");
  if (error.backendCode === "WALK_INS_DISABLED") return t("reception.errors.walkInsDisabled");
  if (error.backendCode === "WALK_IN_DUPLICATE_GUEST")
    return t("reception.errors.walkInDuplicateGuest");
  if (error.backendCode === "CAPACITY_COMMITTED_EXCEEDED") return t("reception.capacityReview");
  if (error.backendCode === "CAPACITY_EXCEEDED" || error.backendCode === "WALK_IN_OVER_CAPACITY")
    return t("reception.errors.capacityExceeded");
  if (error.backendCode === "PLACE_ALREADY_CHECKED_IN") return t("reception.absent.changed");
  if (error.backendCode === "PLACE_NOT_IN_INVITATION") return t("reception.errors.placeChanged");
  if (error.backendCode === "WRONG_RECEPTION")
    return "Mã QR này không thuộc buổi tiệc đang mở. Vui lòng kiểm tra và chuyển đúng buổi tiệc để đón khách.";
  if (error.backendCode === "IDEMPOTENCY_KEY_REUSED")
    return t("reception.errors.idempotencyConflict");
  if (error.status === 400) {
    if (action === "search") return t("reception.errors.searchQuery");
    if (action === "lookup") return t("reception.errors.invalidCode");
    return t(`reception.errors.${actionKey}.generic`);
  }
  if (error.status === 429) return t("reception.errors.rateLimited");
  if (error.status === 409) return t("reception.errors.conflict");
  if (error.status === 422) return t("reception.errors.invalidState");
  return t(`reception.errors.${actionKey}.generic`);
}

function guestInitials(value: string) {
  return value
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => Array.from(part)[0] ?? "")
    .join("")
    .toLocaleUpperCase();
}

function normalizeGuestName(value: string) {
  return value
    .normalize("NFD")
    .toLocaleLowerCase("vi")
    .replace(/đ/g, "d")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function shortTime(value: string, language: "vi" | "en") {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat(language === "en" ? "en-US" : "vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
}

export function SeatLookupCounter({
  weddingId,
  walkInSettings,
  walkInSettingsLoading = false,
  walkInSettingsFailed = false,
  walkInOnly = false,
  arrivalDesk,
  receiving = false,
  giftDeskHref,
  waitingWalkInCount = 0,
}: {
  weddingId: string;
  walkInSettings: { rsvpCheckInPolicy: "REQUIRED" | "OPTIONAL"; allowWalkIns: boolean } | null;
  walkInSettingsLoading?: boolean;
  walkInSettingsFailed?: boolean;
  walkInOnly?: boolean;
  arrivalDesk?: ReactNode;
  receiving?: boolean;
  giftDeskHref?: string;
  waitingWalkInCount?: number;
}) {
  const { t } = useTranslation("guests");
  const { language } = useLocale();
  const { api, realtime } = useRuntime();
  const { can, isOwner } = usePermission();

  const mayCreateWalkIn = isOwner || can("WALK_IN_MANAGE");
  const allowWalkIns = walkInSettings?.allowWalkIns ?? false;
  const canCreateWalkIn =
    !receiving &&
    mayCreateWalkIn &&
    allowWalkIns &&
    walkInSettings !== null &&
    !walkInSettingsLoading &&
    !walkInSettingsFailed;

  const walkInGateMessage = walkInSettingsLoading
    ? t("reception.walkInSettingsLoading")
    : walkInSettingsFailed || walkInSettings === null
      ? t("reception.walkInSettingsFailed")
      : !mayCreateWalkIn
        ? t("reception.walkInPermissionRequired")
        : t("reception.walkInsDisabled");

  const [mode, setMode] = useState<"QR" | "SEARCH" | "WALK_IN">(walkInOnly ? "WALK_IN" : "QR");
  const [code, setCode] = useState("");
  const [lookupCode, setLookupCode] = useState<string | null>(null);
  const [guest, setGuest] = useState<SeatLookup | ReceptionGuest | null>(null);
  const [searchText, setSearchText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ReceptionGuest[]>([]);
  const [searchPending, setSearchPending] = useState(false);
  const [activeSearchQuery, setActiveSearchQuery] = useState<string | null>(null);

  const [walkInReceptionInvitationId, setWalkInReceptionInvitationId] = useState<string | null>(
    null,
  );
  const [walkInName, setWalkInName] = useState("");
  const [walkInHonorific, setWalkInHonorific] = useState("");
  const [walkInSide, setWalkInSide] = useState<NonNullable<WalkInInput["side"]>>("UNSPECIFIED");
  const [walkInPeople, setWalkInPeople] = useState("1");
  const [walkInNames, setWalkInNames] = useState("");
  const [walkInPending, setWalkInPending] = useState(false);
  const walkInAttempt = useRef<{ signature: string; key: string } | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [absentMark, setAbsentMark] = useState<{ receptionInvitationId: string; ids: string[] }>();
  const undecidedIds = undecidedGuestIds(guest, selectedIds, receiving);
  const absentIds =
    absentMark && absentMark.receptionInvitationId === guest?.receptionInvitationId
      ? absentMark.ids.filter((id) => undecidedIds.includes(id))
      : [];
  const [outcomes, setOutcomes] = useState<Record<string, CheckInOutcome>>({});
  const [voidReason, setVoidReason] = useState("");
  const [voidingGuestId, setVoidingGuestId] = useState<string | null>(null);
  const [voidPending, setVoidPending] = useState(false);
  const [lookupPending, setLookupPending] = useState(false);
  const [checkInPending, setCheckInPending] = useState(false);
  const [counterDisplay, setCounterDisplay] = useState<CounterDisplayResult | null>(null);
  const [returnCountdown, setReturnCountdown] = useState(COUNTER_DISPLAY_SECONDS);
  const [returnPaused, setReturnPaused] = useState(false);
  const [recentFeed, setRecentFeed] = useState<RecentCheckInEntry[]>([]);

  const [capacityAttempt, setCapacityAttempt] = useState<{
    signature: string;
    details: ApiError["capacity"];
  }>();
  const [capacityReason, setCapacityReason] = useState("");
  const selectionSignature = JSON.stringify([
    guest?.receptionInvitationId,
    [...selectedIds].sort(),
  ]);
  const capacityReview =
    capacityAttempt?.signature === selectionSignature ? capacityAttempt.details : undefined;

  const [resumeCameraOnReturn, setResumeCameraOnReturn] = useState(false);
  const [autoStartCamera, setAutoStartCamera] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [forbidden, setForbidden] = useState(false);

  const searchInput = useRef<HTMLInputElement>(null);
  const guestHeading = useRef<HTMLHeadingElement>(null);
  const modeTabs = useRef<Array<HTMLButtonElement | null>>([]);
  const displayHeading = useRef<HTMLHeadingElement>(null);
  const lookupBusy = useRef(false);

  const returnToScanner = useCallback(() => {
    setReturnPaused(false);
    setCounterDisplay(null);
    setReturnCountdown(COUNTER_DISPLAY_SECONDS);
    setMode(walkInOnly ? "WALK_IN" : "QR");
    setCode("");
    setLookupCode(null);
    setGuest(null);
    setSearchText("");
    setSearchQuery("");
    setSearchResults([]);
    setActiveSearchQuery(null);
    setWalkInReceptionInvitationId(null);
    setSelectedIds([]);
    setOutcomes({});
    setVoidReason("");
    setVoidingGuestId(null);
    setError("");
    setMessage("");
    setForbidden(false);
    setAutoStartCamera(resumeCameraOnReturn);
    setResumeCameraOnReturn(false);
  }, [resumeCameraOnReturn, walkInOnly]);

  useEffect(() => {
    if (!counterDisplay || returnPaused) return;
    displayHeading.current?.focus();
    const countdown = window.setInterval(() => {
      setReturnCountdown((current) => Math.max(0, current - 1));
    }, 1000);
    const returnTimer = window.setTimeout(returnToScanner, COUNTER_DISPLAY_SECONDS * 1000);
    return () => {
      window.clearInterval(countdown);
      window.clearTimeout(returnTimer);
    };
  }, [counterDisplay, returnToScanner, returnPaused]);

  const reloadCurrentGuestSnapshot = useCallback(async () => {
    if (!guest || lookupBusy.current) return;
    try {
      const latest = lookupCode
        ? await lookupGuestSeats(api, weddingId, lookupCode)
        : activeSearchQuery
          ? (await searchReceptionGuests(api, weddingId, activeSearchQuery)).find(
              (item) => item.receptionInvitationId === guest.receptionInvitationId,
            )
          : undefined;
      if (!latest || latest.receptionInvitationId !== guest.receptionInvitationId) return;
      const checkedInIds = new Set(
        latest.seats.filter((seat) => seat.checkedInAt).map((seat) => seat.guestId),
      );
      const staleSelectionCount = selectedIds.filter((id) => checkedInIds.has(id)).length;
      setGuest(latest);
      setOutcomes({});
      setSelectedIds((current) => current.filter((id) => !checkedInIds.has(id)));
      if (staleSelectionCount > 0) {
        setMessage(t("reception.realtimeGuestUpdated", { count: staleSelectionCount }));
      }
    } catch {
      /* Keep current view usable if resync fails temporarily. */
    }
  }, [activeSearchQuery, api, guest, lookupCode, selectedIds, t, weddingId]);

  useEffect(() => {
    const unsubscribe = realtime.onPlanningChange((change) => {
      if (
        (change.type === "GuestCheckedIn" || change.type === "GuestCheckInVoided") &&
        change.entityId === guest?.receptionInvitationId
      ) {
        void reloadCurrentGuestSnapshot();
      }
    });
    const unsubscribeResync = realtime.onResync(() => void reloadCurrentGuestSnapshot());
    return () => {
      unsubscribe();
      unsubscribeResync();
    };
  }, [guest?.receptionInvitationId, realtime, reloadCurrentGuestSnapshot]);

  // Debounced auto-search when typing >= 2 chars in SEARCH mode.
  const runSearchQuery = useCallback(
    async (query: string) => {
      const clean = query.trim();
      if (clean.length < 2 || checkInPending || walkInPending) return;
      setSearchPending(true);
      setSearchQuery(clean);
      setError("");
      setForbidden(false);
      try {
        const result = await searchReceptionGuests(api, weddingId, clean);
        setSearchResults(result);
        setMessage(
          result.length
            ? t("reception.searchResults", { count: result.length })
            : t("reception.noSearchResults"),
        );
      } catch (cause) {
        setError(apiErrorMessage(cause, "search", t, language));
        if (cause instanceof ApiError && cause.status === 403 && !sharedGuestQuotaError(cause))
          setForbidden(true);
      } finally {
        setSearchPending(false);
      }
    },
    [api, checkInPending, language, t, walkInPending, weddingId],
  );

  useEffect(() => {
    if (mode !== "SEARCH") return;
    const clean = searchText.trim();
    if (clean.length < 2) return;
    const timer = window.setTimeout(() => {
      void runSearchQuery(clean);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [mode, runSearchQuery, searchText]);

  async function findGuest(value: string) {
    const normalized = value.trim();
    if (!normalized || lookupBusy.current || checkInPending) return;
    if (normalized.length > 2048) {
      setError(t("reception.errors.codeTooLong"));
      return;
    }
    lookupBusy.current = true;
    setLookupPending(true);
    setCounterDisplay(null);
    setGuest(null);
    setLookupCode(null);
    setActiveSearchQuery(null);
    setSelectedIds([]);
    setOutcomes({});
    setVoidReason("");
    setError("");
    setMessage("");
    setForbidden(false);
    try {
      const result = await lookupGuestSeats(api, weddingId, normalized);
      setGuest(result);
      setLookupCode(normalized);
      setActiveSearchQuery(null);
      setMessage(t("reception.lookupOnly"));
      setCode("");
      window.setTimeout(() => guestHeading.current?.focus(), 0);
    } catch (cause) {
      setError(apiErrorMessage(cause, "lookup", t, language));
      if (cause instanceof ApiError && cause.status === 403 && !sharedGuestQuotaError(cause))
        setForbidden(true);
    } finally {
      lookupBusy.current = false;
      setLookupPending(false);
    }
  }

  function submitLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResumeCameraOnReturn(false);
    void findGuest(code);
  }

  function togglePlace(guestId: string, checked: boolean) {
    const seat = guest?.seats.find((item) => item.guestId === guestId);
    if (
      !seat ||
      seat.status === "UNUSED" ||
      (seat.status === "PENDING" && guest?.rsvpCheckInPolicy === "REQUIRED")
    )
      return;
    setSelectedIds((current) =>
      checked ? [...new Set([...current, guestId])] : current.filter((item) => item !== guestId),
    );
  }

  function recordRecentCheckIn(result: CheckInResult, walkIn: boolean) {
    const tables = [...new Set(result.guests.map((p) => p.table).filter(Boolean) as string[])];
    setRecentFeed((prev) => [
      {
        id: `${result.receptionInvitationId}-${Date.now()}`,
        recipientName: result.recipientName,
        honorific: result.honorific,
        count: result.guests.length,
        tables,
        checkedInAt: new Date().toISOString(),
        walkIn,
      },
      ...prev.slice(0, 5),
    ]);
  }

  function markAbsent(guestId: string, absent: boolean) {
    if (!guest) return;
    const others = absentIds.filter((id) => id !== guestId);
    setAbsentMark({
      receptionInvitationId: guest.receptionInvitationId,
      ids: absent ? [...others, guestId] : others,
    });
  }

  // Arrivals first: seats are only given up once the people who came are recorded.
  async function confirmHeadCount() {
    if (!guest || checkInPending) return;
    const { receptionInvitationId } = guest;
    const released = absentIds;
    const arrived = selectedIds.length;
    if (arrived > 0 && !(await confirmCheckIn())) return;
    if (released.length === 0) return;
    setCheckInPending(true);
    setError("");
    try {
      const result = await releaseAbsentSeats(api, weddingId, receptionInvitationId, released);
      setGuest((current) =>
        current?.receptionInvitationId === receptionInvitationId
          ? { ...current, seats: result.seats }
          : current,
      );
      setAbsentMark(undefined);
      setMessage(
        arrived > 0
          ? t("reception.absent.doneBoth", { arrived, released: released.length })
          : t("reception.absent.done", { released: released.length }),
      );
    } catch (cause) {
      // Keep the desk on this guest so the failure is not hidden by the automatic return.
      setReturnPaused(true);
      setError(
        arrived > 0
          ? t("reception.absent.releaseFailed")
          : apiErrorMessage(cause, "check-in", t, language),
      );
      await reloadCurrentGuestSnapshot();
    } finally {
      setCheckInPending(false);
    }
  }

  async function confirmCheckIn() {
    if (
      !guest ||
      (!lookupCode && !("receptionInvitationId" in guest)) ||
      selectedIds.length === 0 ||
      (capacityReview?.canOverride === true && !capacityReason.trim()) ||
      checkInPending
    )
      return false;
    setCheckInPending(true);
    setError("");
    setMessage("");
    setForbidden(false);
    try {
      const result = await checkInGuestPlaces(
        api,
        weddingId,
        lookupCode ? { code: lookupCode } : { receptionInvitationId: guest.receptionInvitationId },
        selectedIds,
        capacityReview?.canOverride ? capacityReason.trim() : undefined,
      );
      playCheckInBeep();
      recordRecentCheckIn(result, false);
      setCounterDisplay({
        recipientName: result.recipientName,
        honorific: result.honorific,
        guests: result.guests,
        walkIn: false,
        overCapacityBy: result.overCapacityBy ?? 0,
      });
      setReturnCountdown(COUNTER_DISPLAY_SECONDS);
      setReturnPaused(false);
      const resultById = Object.fromEntries(
        result.guests.map((place) => [place.guestId, place.result]),
      ) as Record<string, CheckInOutcome>;
      setOutcomes((current) => ({ ...current, ...resultById }));
      setGuest((current) =>
        current
          ? {
              ...current,
              seats: current.seats.map((seat) => {
                const place = result.guests.find((item) => item.guestId === seat.guestId);
                return place
                  ? {
                      ...seat,
                      checkedInAt: place.checkedInAt,
                      checkInKind: place.kind,
                      checkInMethod: place.checkInMethod,
                      originalRsvpStatus: place.originalRsvpStatus,
                    }
                  : seat;
              }),
            }
          : current,
      );
      setSelectedIds([]);
      setVoidReason("");
      const newlyChecked = result.guests.filter((place) => place.result === "CHECKED_IN").length;
      const alreadyDone = result.guests.length - newlyChecked;
      setMessage(
        alreadyDone > 0
          ? t("reception.checkInSummary", { newly: newlyChecked, already: alreadyDone })
          : t("reception.checkInSuccess", { count: newlyChecked }),
      );
      return true;
    } catch (cause) {
      setError(apiErrorMessage(cause, "check-in", t, language));
      if (cause instanceof ApiError && cause.backendCode === "CAPACITY_COMMITTED_EXCEEDED") {
        setCapacityAttempt({ signature: selectionSignature, details: cause.capacity });
        setCapacityReason("");
      }
      if (cause instanceof ApiError && cause.status === 403 && !sharedGuestQuotaError(cause))
        setForbidden(true);
      if (cause instanceof ApiError && cause.status === 409) {
        await reloadCurrentGuestSnapshot();
      }
      return false;
    } finally {
      setCheckInPending(false);
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runSearchQuery(searchText);
  }

  function selectReceptionGuest(result: ReceptionGuest) {
    setCounterDisplay(null);
    setGuest(result);
    setLookupCode(null);
    setActiveSearchQuery(searchQuery);
    setSelectedIds([]);
    setOutcomes({});
    setError("");
    setMessage(t("reception.guestSelected"));
    setForbidden(false);
    window.setTimeout(() => guestHeading.current?.focus(), 0);
  }

  async function confirmVoidCheckIn(guestId: string) {
    const reason = voidReason.trim();
    if (!reason || voidPending) return;
    setVoidPending(true);
    setError("");
    setMessage("");
    try {
      const result = await voidCheckInPlace(api, weddingId, guestId, reason);
      setGuest((current) =>
        current?.receptionInvitationId === result.receptionInvitationId
          ? { ...current, seats: result.seats }
          : current,
      );
      setOutcomes((current) => {
        const next = { ...current };
        delete next[guestId];
        return next;
      });
      setSelectedIds((current) => current.filter((id) => id !== guestId));
      setVoidingGuestId(null);
      setVoidReason("");
      setMessage(t("reception.undoSuccess"));
    } catch (cause) {
      setError(apiErrorMessage(cause, "check-in", t, language));
      if (cause instanceof ApiError && cause.status === 403 && !sharedGuestQuotaError(cause))
        setForbidden(true);
      if (cause instanceof ApiError && cause.status === 409) await reloadCurrentGuestSnapshot();
    } finally {
      setVoidPending(false);
    }
  }

  function startCompanionWalkIn(result: ReceptionGuest) {
    const canAddCompanion = result.seats.some(
      (seat) =>
        seat.status === "USED" ||
        (seat.status === "PENDING" && result.rsvpCheckInPolicy === "OPTIONAL"),
    );
    if (!canAddCompanion) {
      setError(
        result.seats.some((seat) => seat.status === "UNUSED")
          ? t("reception.declinedBlocked")
          : t("reception.policyRequired"),
      );
      return;
    }
    setWalkInReceptionInvitationId(result.receptionInvitationId);
    setWalkInName("");
    setWalkInHonorific("");
    setWalkInSide("UNSPECIFIED");
    setWalkInPeople("1");
    setWalkInNames("");
    setError("");
    setMode("WALK_IN");
  }

  async function submitWalkIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!walkInReceptionInvitationId && !canCreateWalkIn) {
      setError(walkInGateMessage);
      return;
    }
    const people = Number(walkInPeople);
    const recipientName = walkInName.trim();
    const names = walkInNames
      .split(/\r?\n/)
      .map((name) => name.trim())
      .filter(Boolean);
    if (!Number.isInteger(people) || people < 1 || people > 20) {
      setError(t("reception.errors.walkInCount"));
      return;
    }
    if (!walkInReceptionInvitationId && !recipientName) {
      setError(t("reception.errors.walkInName"));
      return;
    }
    if (!walkInOnly && !walkInReceptionInvitationId && recipientName.length >= 2) {
      try {
        const candidates = await searchReceptionGuests(api, weddingId, recipientName);
        const candidateName = normalizeGuestName(recipientName);
        const duplicates = candidates.filter(
          (candidate) =>
            normalizeGuestName(candidate.recipientName) === candidateName ||
            candidate.seats.some(
              (seat) => seat.personName && normalizeGuestName(seat.personName) === candidateName,
            ),
        );
        if (duplicates.length > 0) {
          setSearchText(recipientName);
          setSearchQuery(recipientName);
          setSearchResults(duplicates);
          setGuest(null);
          setLookupCode(null);
          setActiveSearchQuery(null);
          setMode("SEARCH");
          setError(t("reception.errors.walkInDuplicateGuest"));
          return;
        }
      } catch (cause) {
        setError(apiErrorMessage(cause, "search", t, language));
        return;
      }
    }
    if (names.length > (walkInReceptionInvitationId ? people : people - 1)) {
      setError(
        walkInReceptionInvitationId
          ? t("reception.errors.companionNameCount")
          : t("reception.errors.walkInNameCount"),
      );
      return;
    }
    const input: WalkInInput = {
      receptionInvitationId: walkInReceptionInvitationId,
      recipientName: walkInReceptionInvitationId ? null : recipientName,
      people,
      honorific: walkInReceptionInvitationId ? null : walkInHonorific.trim() || null,
      side: walkInReceptionInvitationId ? null : walkInSide,
      names: names.length ? names : null,
    };
    const signature = JSON.stringify(input);
    if (!walkInAttempt.current || walkInAttempt.current.signature !== signature) {
      walkInAttempt.current = { signature, key: crypto.randomUUID() };
    }

    setWalkInPending(true);
    setError("");
    setMessage("");
    setForbidden(false);
    try {
      const result = await addReceptionWalkIn(api, weddingId, input, walkInAttempt.current.key);
      walkInAttempt.current = null;
      playCheckInBeep();
      recordRecentCheckIn(result, true);
      setCounterDisplay({
        recipientName: result.recipientName,
        honorific: result.honorific,
        guests: result.guests,
        walkIn: true,
        overCapacityBy: 0,
      });
      setReturnCountdown(COUNTER_DISPLAY_SECONDS);
      setReturnPaused(false);
      setSelectedIds([]);
      setOutcomes(Object.fromEntries(result.guests.map((place) => [place.guestId, place.result])));
      setMessage(
        result.newGuest
          ? t("reception.walkInCreated", { count: result.guests.length })
          : t("reception.companionsAdded", { count: result.guests.length }),
      );
    } catch (cause) {
      setError(apiErrorMessage(cause, "walk-in", t, language));
      if (cause instanceof ApiError && cause.status === 403 && !sharedGuestQuotaError(cause))
        setForbidden(true);
    } finally {
      setWalkInPending(false);
    }
  }

  // Search results and the opened guest are already on screen: only announce these to screen readers.
  const screenAlreadyShows = [
    t("reception.guestSelected"),
    t("reception.noSearchResults"),
    t("reception.searchResults", { count: searchResults.length }),
  ].includes(message);
  const isFullWidthWalkIn = mode === "WALK_IN" && Boolean(arrivalDesk);

  return (
    <section
      className="space-y-4 md:pb-6"
      data-reception-saving={checkInPending || walkInPending || voidPending}
      data-reception-dirty={Boolean(
        selectedIds.length ||
        absentIds.length ||
        walkInName.trim() ||
        walkInNames.trim() ||
        voidReason.trim() ||
        capacityAttempt,
      )}
    >
      {/* Mode Switcher Bar */}
      {!walkInOnly && (
        <div
          role="tablist"
          aria-label={t("reception.modesLabel")}
          className="grid grid-cols-3 gap-1.5 rounded-2xl border border-border bg-muted/40 p-1.5"
        >
          {(
            [
              ["QR", t("reception.scanQr"), QrCode],
              ["SEARCH", t("reception.searchGuest"), Search],
              ["WALK_IN", t("reception.walkIn"), UserPlus],
            ] as const
          ).map(([value, label, Icon], index) => {
            const active = mode === value;
            return (
              <button
                key={value}
                ref={(element) => {
                  modeTabs.current[index] = element;
                }}
                id={`check-in-tab-${value.toLowerCase()}`}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onKeyDown={(event) => {
                  let nextIndex = index;
                  if (event.key === "ArrowRight") nextIndex = (index + 1) % 3;
                  else if (event.key === "ArrowLeft") nextIndex = (index + 2) % 3;
                  else if (event.key === "Home") nextIndex = 0;
                  else if (event.key === "End") nextIndex = 2;
                  else return;
                  event.preventDefault();
                  const nextMode = (["QR", "SEARCH", "WALK_IN"] as const)[nextIndex];
                  if (!nextMode) return;
                  setMode(nextMode);
                  setError("");
                  setMessage("");
                  setResumeCameraOnReturn(false);
                  setAutoStartCamera(false);
                  modeTabs.current[nextIndex]?.focus();
                }}
                onClick={() => {
                  setMode(value);
                  setError("");
                  setMessage("");
                  setResumeCameraOnReturn(false);
                  setAutoStartCamera(false);
                }}
                className={`relative inline-flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-semibold transition sm:min-h-11 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${
                  active
                    ? "bg-card text-primary-hover shadow-xs"
                    : "text-muted-foreground hover:bg-card/60 hover:text-foreground"
                }`}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
                {value === "WALK_IN" && waitingWalkInCount > 0 && (
                  <span className="absolute right-1.5 top-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900 tabular-nums sm:static">
                    {waitingWalkInCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className={`rounded-2xl border px-4 py-3 text-sm ${
            forbidden
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          <p>{error}</p>
          {forbidden && <p className="mt-1 text-xs">{t("reception.checkInPermissionRequired")}</p>}
        </div>
      )}

      {/* Full-width Walk-in Arrival Desk */}
      {isFullWidthWalkIn ? (
        <div role="tabpanel" aria-labelledby="check-in-tab-walk_in">
          {arrivalDesk}
        </div>
      ) : (
        /* Split-View 2-Column Command Desk */
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* LEFT COLUMN (5/12): Input / Scanner / Search / Legacy Walk-in */}
          <div className="rounded-3xl border border-border bg-card p-5 shadow-2xs lg:col-span-5">
            {mode === "QR" && (
              <div
                id="check-in-panel-qr"
                role="tabpanel"
                aria-labelledby="check-in-tab-qr"
                className="space-y-4"
              >
                <QrCameraScanner
                  disabled={lookupPending || checkInPending}
                  autoStart={autoStartCamera}
                  onDetected={(value) => {
                    setResumeCameraOnReturn(true);
                    setCode(value);
                    void findGuest(value);
                  }}
                />

                <div className="space-y-2 border-t border-border pt-4">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t("reception.manualLookupTitle")}
                  </h2>
                  <form onSubmit={submitLookup} className="flex gap-2">
                    <Input
                      id="checkin-lookup-code"
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-label={t("reception.codeLabel")}
                      className="h-11 rounded-xl"
                      disabled={lookupPending || checkInPending}
                    />
                    <Button
                      type="submit"
                      aria-label={t("reception.lookup")}
                      disabled={!code.trim() || lookupPending || checkInPending}
                      className="h-11 shrink-0 gap-1.5 rounded-xl px-4"
                    >
                      <Search className="size-4" aria-hidden="true" />
                      <span className="hidden sm:inline">
                        {lookupPending ? t("reception.lookupPending") : t("reception.lookup")}
                      </span>
                    </Button>
                  </form>
                </div>
              </div>
            )}

            {mode === "SEARCH" && (
              <div
                id="check-in-panel-search"
                role="tabpanel"
                aria-labelledby="check-in-tab-search"
                className="space-y-3.5"
              >
                <form onSubmit={handleSearchSubmit} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      id="checkin-guest-search"
                      ref={searchInput}
                      value={searchText}
                      onChange={(event) => setSearchText(event.target.value)}
                      autoComplete="off"
                      aria-label={t("reception.searchLabel")}
                      placeholder={t("reception.searchPlaceholder")}
                      className="h-11 rounded-xl pl-10 pr-11"
                      disabled={checkInPending}
                    />
                    {searchText && (
                      <button
                        type="button"
                        aria-label={t("reception.clearSearch")}
                        onClick={() => {
                          setSearchText("");
                          setSearchQuery("");
                          setSearchResults([]);
                          setGuest(null);
                          setSelectedIds([]);
                          setOutcomes({});
                          setActiveSearchQuery(null);
                          setError("");
                          searchInput.current?.focus();
                        }}
                        className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <Button
                    type="submit"
                    disabled={searchText.trim().length < 2 || searchPending || checkInPending}
                    className="h-11 shrink-0 rounded-xl px-4"
                  >
                    {searchPending ? t("reception.searching") : t("reception.search")}
                  </Button>
                </form>

                {!searchQuery && (
                  <p className="text-xs text-muted-foreground">
                    {t("reception.deskUi.searchAutoHint")}
                  </p>
                )}

                {searchResults.length > 0 && (
                  <div className="space-y-2">
                    <ul
                      aria-label={t("reception.searchResultsLabel")}
                      className="max-h-[460px] space-y-2 overflow-y-auto pr-1"
                    >
                      {searchResults.map((result) => {
                        const isSelected =
                          guest?.receptionInvitationId === result.receptionInvitationId;
                        const allArrived =
                          result.guestCount > 0 && result.checkedIn >= result.guestCount;
                        return (
                          <li
                            key={result.receptionInvitationId}
                            className={`rounded-2xl border p-3 transition ${
                              isSelected
                                ? "border-primary bg-primary/5 ring-2 ring-primary/15"
                                : "border-border bg-background hover:border-primary/40"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => selectReceptionGuest(result)}
                              className="flex w-full items-center justify-between gap-2.5 text-left"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary-hover">
                                  {guestInitials(result.recipientName)}
                                </span>
                                <div className="min-w-0">
                                  <p className="break-words text-sm font-semibold text-foreground">
                                    {result.honorific ? `${result.honorific} ` : ""}
                                    {result.recipientName}
                                  </p>
                                  <p className="truncate text-xs text-muted-foreground">
                                    {result.side !== "UNSPECIFIED" &&
                                      `${t("planning.sideValues." + result.side, { defaultValue: result.side })} · `}
                                    {result.tables.length
                                      ? result.tables.join(", ")
                                      : t("reception.notAssigned")}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                                  allArrived
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-muted text-foreground"
                                }`}
                              >
                                {result.checkedIn}/{result.guestCount}
                              </span>
                            </button>

                            <div className="mt-2 flex flex-wrap gap-1.5 border-t border-border/60 pt-2">
                              <Button
                                type="button"
                                size="sm"
                                variant={isSelected ? "default" : "outline"}
                                className="flex-1 rounded-lg text-xs"
                                onClick={() => selectReceptionGuest(result)}
                              >
                                <UserRoundCheck className="mr-1 size-3.5" aria-hidden="true" />
                                {t("reception.selectForCheckIn")}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="rounded-lg text-xs"
                                onClick={() => startCompanionWalkIn(result)}
                                disabled={
                                  !result.seats.some(
                                    (seat) =>
                                      seat.status === "USED" ||
                                      (seat.status === "PENDING" &&
                                        result.rsvpCheckInPolicy === "OPTIONAL"),
                                  )
                                }
                              >
                                <UserPlus className="mr-1 size-3.5" aria-hidden="true" />
                                {t("reception.addCompanion")}
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {searchQuery && !searchPending && searchResults.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-5 text-center text-xs text-muted-foreground">
                    <p>{t("reception.noSearchMatchHint")}</p>
                    {canCreateWalkIn || arrivalDesk ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-3 rounded-full"
                        onClick={() => {
                          setWalkInReceptionInvitationId(null);
                          setMode("WALK_IN");
                        }}
                      >
                        <UserPlus className="mr-1.5 size-3.5" aria-hidden="true" />
                        {t("reception.createWalkIn")}
                      </Button>
                    ) : (
                      <p className="mt-2 font-medium text-amber-900">{walkInGateMessage}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {mode === "WALK_IN" && !arrivalDesk && (
              <form
                id="check-in-panel-walk_in"
                role="tabpanel"
                aria-labelledby={walkInOnly ? undefined : "check-in-tab-walk_in"}
                onSubmit={submitWalkIn}
                className="space-y-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    {t("reception.walkInTitle")}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t("reception.walkInImmediateHint")}
                  </p>
                </div>

                {!walkInReceptionInvitationId && !canCreateWalkIn && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                    {walkInGateMessage}
                  </p>
                )}

                {walkInReceptionInvitationId ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs">
                    <p>
                      {t("reception.addCompanionFor")}{" "}
                      <strong>
                        {searchResults.find(
                          (item) => item.receptionInvitationId === walkInReceptionInvitationId,
                        )?.recipientName ?? t("reception.selectedGuest")}
                      </strong>
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setWalkInReceptionInvitationId(null)}
                    >
                      {t("reception.createNewGuest")}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="grid gap-1 text-sm">
                      <span className="font-medium">{t("reception.primaryGuestName")} *</span>
                      <Input
                        value={walkInName}
                        onChange={(e) => setWalkInName(e.target.value)}
                        placeholder={t("reception.walkInNamePlaceholder")}
                        maxLength={120}
                        disabled={walkInPending}
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="grid gap-1 text-sm">
                        <span className="font-medium">{t("reception.honorific")}</span>
                        <Input
                          value={walkInHonorific}
                          onChange={(e) => setWalkInHonorific(e.target.value)}
                          placeholder={t("reception.honorificPlaceholder")}
                          maxLength={40}
                          disabled={walkInPending}
                        />
                      </label>
                      <label className="grid gap-1 text-sm">
                        <span className="font-medium">{t("reception.sideGroup")}</span>
                        <select
                          value={walkInSide}
                          onChange={(e) =>
                            setWalkInSide(e.target.value as NonNullable<WalkInInput["side"]>)
                          }
                          disabled={walkInPending}
                          className="h-10 rounded-md border border-input bg-background px-2.5 text-sm"
                        >
                          <option value="UNSPECIFIED">
                            {t("planning.sideValues.UNSPECIFIED")}
                          </option>
                          <option value="GROOM">{t("planning.sideValues.GROOM")}</option>
                          <option value="BRIDE">{t("planning.sideValues.BRIDE")}</option>
                          <option value="MUTUAL">{t("planning.sideValues.MUTUAL")}</option>
                        </select>
                      </label>
                    </div>
                  </div>
                )}

                <label className="grid gap-1 text-sm">
                  <span className="font-medium">
                    {walkInReceptionInvitationId
                      ? t("reception.companionCount")
                      : t("reception.totalPeople")}
                  </span>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={walkInPeople}
                    onChange={(e) => setWalkInPeople(e.target.value)}
                    disabled={walkInPending}
                  />
                </label>

                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t("reception.companionNames")}</span>
                  <textarea
                    rows={2}
                    value={walkInNames}
                    onChange={(e) => setWalkInNames(e.target.value)}
                    placeholder={t("reception.companionNamesPlaceholder")}
                    disabled={walkInPending}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </label>

                <Button
                  type="submit"
                  className="h-11 w-full gap-2 rounded-xl"
                  disabled={
                    walkInPending ||
                    checkInPending ||
                    (!walkInReceptionInvitationId && !canCreateWalkIn)
                  }
                >
                  <UserPlus className="size-4" aria-hidden="true" />
                  {walkInPending
                    ? t("reception.creatingAndCheckingIn")
                    : walkInReceptionInvitationId
                      ? t("reception.addAndCheckInCompanions")
                      : t("reception.createAndCheckInWalkIn")}
                </Button>
              </form>
            )}
          </div>

          {/* RIGHT COLUMN (7/12): Result Display / Active Guest Card / Live Idle Feed */}
          <div className="space-y-4 lg:col-span-7">
            {counterDisplay ? (
              <CheckInResultBanner
                weddingId={weddingId}
                display={counterDisplay}
                displayHeadingRef={displayHeading}
                countdown={returnCountdown}
                totalSeconds={COUNTER_DISPLAY_SECONDS}
                paused={returnPaused}
                giftDeskHref={giftDeskHref}
                onTogglePause={() => setReturnPaused((prev) => !prev)}
                onNextGuest={returnToScanner}
              />
            ) : guest ? (
              <CheckInGuestCard
                guest={guest}
                guestHeadingRef={guestHeading}
                selectedIds={selectedIds}
                receiving={receiving}
                absentIds={absentIds}
                outcomes={outcomes}
                activeSearchQuery={activeSearchQuery}
                capacityReview={capacityReview}
                capacityReason={capacityReason}
                checkInPending={checkInPending}
                voidingGuestId={voidingGuestId}
                voidReason={voidReason}
                voidPending={voidPending}
                onReturnToResults={() => {
                  setGuest(null);
                  setSelectedIds([]);
                  setOutcomes({});
                  setVoidReason("");
                  setError("");
                  setMessage("");
                  window.setTimeout(() => searchInput.current?.focus(), 0);
                }}
                onCapacityReasonChange={setCapacityReason}
                onTogglePlace={togglePlace}
                onMarkAbsent={markAbsent}
                onSelectAllEligible={setSelectedIds}
                onClearSelection={() => setSelectedIds([])}
                onConfirmCheckIn={() => void confirmHeadCount()}
                onStartVoid={(guestId) => {
                  setVoidingGuestId(guestId);
                  setVoidReason("");
                }}
                onCancelVoid={() => {
                  setVoidingGuestId(null);
                  setVoidReason("");
                }}
                onVoidReasonChange={setVoidReason}
                onConfirmVoid={(guestId) => void confirmVoidCheckIn(guestId)}
              />
            ) : (
              /* Idle Desk State: Reception Policy Summary + Recent Session Check-ins */
              <div className="space-y-4 rounded-3xl border border-dashed border-border bg-card/70 p-4 lg:p-6">
                {/* Stacked below lg, the search box is right above: keep only the rules and the recent list. */}
                <div className="flex flex-col items-center justify-center text-center lg:py-6">
                  <span className="hidden size-14 place-items-center lg:grid rounded-2xl bg-primary/10 text-primary-hover">
                    <Sparkles className="size-7" aria-hidden="true" />
                  </span>
                  <h2 className="mt-3 hidden font-display text-xl font-semibold text-foreground lg:block">
                    {t("reception.deskUi.idleTitle")}
                  </h2>

                  {walkInSettings && (
                    <div className="flex flex-wrap items-center justify-center gap-2 text-xs lg:mt-4">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 font-medium text-foreground">
                        <ShieldCheck className="size-3.5 text-primary-hover" aria-hidden="true" />
                        {walkInSettings.rsvpCheckInPolicy === "REQUIRED"
                          ? t("reception.deskUi.policyRsvpRequired")
                          : t("reception.deskUi.policyRsvpOptional")}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 font-medium text-foreground">
                        <UserPlus className="size-3.5 text-primary-hover" aria-hidden="true" />
                        {walkInSettings.allowWalkIns
                          ? t("reception.deskUi.walkInsEnabledBadge")
                          : t("reception.deskUi.walkInsDisabledBadge")}
                      </span>
                    </div>
                  )}
                </div>

                {recentFeed.length > 0 && (
                  <div className="space-y-2.5 border-t border-border pt-4">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <Clock className="size-3.5" aria-hidden="true" />
                      <span>{t("reception.deskUi.recentSessionTitle")}</span>
                    </p>
                    <ul className="space-y-2">
                      {recentFeed.map((entry) => (
                        <li
                          key={entry.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <CheckCircle2
                              className="size-4 shrink-0 text-emerald-600"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-foreground">
                                {entry.honorific ? `${entry.honorific} ` : ""}
                                {entry.recipientName}
                              </p>
                              <p className="text-muted-foreground">
                                {entry.count}{" "}
                                {t("peopleResultCount", { count: entry.count }).replace(
                                  /^\d+\s*/,
                                  "",
                                )}{" "}
                                · {shortTime(entry.checkedInAt, language)}
                              </p>
                            </div>
                          </div>
                          {entry.tables.length > 0 && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 font-semibold text-primary-hover">
                              <Armchair className="size-3" aria-hidden="true" />
                              {entry.tables.join(", ")}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {message && !counterDisplay && (
              <p
                role="status"
                aria-live="polite"
                className={
                  screenAlreadyShows
                    ? "sr-only"
                    : "rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-2.5 text-xs font-medium text-emerald-900"
                }
              >
                {message}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
