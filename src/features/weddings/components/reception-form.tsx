"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CalendarHeart,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  ExternalLink,
  MapPin,
  Plus,
  SlidersHorizontal,
  UsersRound,
  X,
} from "lucide-react";
import { ApiError } from "@/core/api/api-error";
import { useRuntime } from "@/core/config/runtime";
import { Button } from "@/shared/ui/button";
import { DateTimePicker } from "@/shared/ui/date-time-picker";
import { Input } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import {
  createReception,
  previewReceptionUpdateImpact,
  receptionKeys,
  updateReception,
  type Reception,
  type ReceptionInformation,
  type ReceptionUpdateImpact,
} from "../api/reception.api";
import {
  appendReceptionNameSuffix,
  buildReceptionNameSuggestions,
  DUPLICATE_NAME_SUFFIX_SUGGESTIONS,
  evaluateReceptionFormReadiness,
  getAvailableCapacityPresets,
  isDuplicateReceptionName,
  isValidHttpMapUrl,
  MAX_RECEPTION_NAME_LENGTH,
  normalizeReceptionName,
  RECEPTION_TIME_PRESETS,
} from "../lib/reception-name-presets";
import { isoToLocalDateTime, localDateTimeToIso } from "../schemas/wedding.schema";
import type { ReceptionCapacityPlan } from "./reception-management";

function formatPreviewDate(dateIso: string, timezone: string): string | null {
  if (!dateIso.trim()) return null;
  const parsed = new Date(`${dateIso.trim()}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: timezone || "Asia/Ho_Chi_Minh",
    }).format(parsed);
  } catch {
    return dateIso;
  }
}

function guestPlacesLimit(error: unknown) {
  return error instanceof ApiError &&
    error.backendCode === "PLAN_LIMIT_REACHED" &&
    error.entitlement?.feature === "guestPlaces"
    ? error.entitlement
    : undefined;
}

function ReceptionFormError({ error, weddingId }: { error: unknown; weddingId: string }) {
  if (
    error instanceof ApiError &&
    error.backendCode === "PLAN_LIMIT_REACHED" &&
    error.entitlement?.feature === "receptions"
  ) {
    const { limit, used, requested } = error.entitlement;
    return (
      <div
        role="alert"
        className="space-y-2.5 rounded-xl border border-primary/30 bg-primary/5 p-4"
      >
        <p className="text-sm font-semibold">Đã đạt giới hạn buổi tiệc của gói hiện tại</p>
        <p className="text-xs text-muted-foreground">
          Gói cho phép tối đa {limit} buổi tiệc (đang dùng {used}, cần {requested}).
        </p>
        <Button asChild size="sm">
          <Link href={`/weddings/${encodeURIComponent(weddingId)}/plan`}>Xem gói nâng cấp</Link>
        </Button>
      </div>
    );
  }
  const message =
    error instanceof ApiError
      ? error.backendCode === "RECEPTION_CONCURRENCY_CONFLICT"
        ? "Thông tin tiệc đã thay đổi ở nơi khác. Hãy tải lại trước khi lưu."
        : error.backendCode === "RECEPTION_FINALIZED"
          ? "Tiệc đã kết thúc nên không thể chỉnh sửa."
          : error.message || "Không thể lưu thông tin tiệc lúc này."
      : error instanceof Error
        ? error.message
        : "Không thể lưu thông tin tiệc lúc này.";
  return (
    <p
      role="alert"
      className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive"
    >
      {message}
    </p>
  );
}

function CompactSwitchRow({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-3 py-2 text-left text-sm text-foreground transition hover:text-primary-hover"
    >
      <span className="leading-snug">{label}</span>
      <span
        aria-hidden="true"
        className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${
          checked ? "justify-end bg-primary" : "justify-start bg-muted-foreground/30"
        }`}
      >
        <span className="size-4 rounded-full bg-white shadow-xs" />
      </span>
    </button>
  );
}

export function ReceptionForm({
  row,
  weddingId,
  editable,
  plan,
  existingNames = [],
  activeReceptionCount = 0,
  onCancel,
  onSaved,
}: {
  row?: Reception;
  weddingId: string;
  editable: boolean;
  plan?: ReceptionCapacityPlan;
  existingNames?: readonly string[];
  activeReceptionCount?: number;
  onCancel: () => void;
  onSaved: (saved: Reception) => void;
}) {
  const { api } = useRuntime();
  const client = useQueryClient();
  const timezone = row?.timezone ?? "Asia/Ho_Chi_Minh";

  const initialStart = isoToLocalDateTime(row?.startsAt ?? null, timezone);
  const initialWelcome = isoToLocalDateTime(row?.welcomeAt ?? null, timezone);
  const initialHasSeparateWelcomeDay = Boolean(
    initialWelcome && initialStart && initialWelcome.slice(0, 10) !== initialStart.slice(0, 10),
  );
  const initialHasAdvancedValues = Boolean(
    row &&
    ((row.invitationTitle && row.invitationTitle.trim() !== row.name.trim()) ||
      row.mapUrl ||
      row.endsAt ||
      (row.defaultPartySlots != null && row.defaultPartySlots !== 1) ||
      row.allowExtraSlotRequests === false ||
      row.notifyOnReceptionStart === false ||
      row.notifyOnVipArrival === false ||
      row.notifyOnCheckInExceptions === false),
  );

  const [dirty, setDirty] = useState(false);
  const [nameValue, setNameValue] = useState(row?.name ?? "");
  const [invitationTitle, setInvitationTitle] = useState(row?.invitationTitle ?? "");
  const [eventDate, setEventDate] = useState((initialStart || initialWelcome).slice(0, 10));
  const [startTime, setStartTime] = useState(initialStart.slice(11));
  const [showWelcomeTime, setShowWelcomeTime] = useState(Boolean(initialWelcome));
  const [welcomeDate, setWelcomeDate] = useState(
    initialHasSeparateWelcomeDay ? initialWelcome.slice(0, 10) : "",
  );
  const [welcomeTime, setWelcomeTime] = useState(initialWelcome.slice(11));
  const [endsAtLocal, setEndsAtLocal] = useState(isoToLocalDateTime(row?.endsAt ?? null, timezone));
  const [venueName, setVenueName] = useState(row?.venueName ?? "");
  const [venueAddress, setVenueAddress] = useState(row?.venueAddress ?? "");
  const [mapUrl, setMapUrl] = useState(row?.mapUrl ?? "");
  const [maxCapacity, setMaxCapacity] = useState(row?.maxCapacity ? String(row.maxCapacity) : "");
  const [defaultPartySlots, setDefaultPartySlots] = useState(row?.defaultPartySlots ?? 1);
  const [allowExtraSlotRequests, setAllowExtraSlotRequests] = useState(
    row?.allowExtraSlotRequests ?? true,
  );
  const [notifyOnReceptionStart, setNotifyOnReceptionStart] = useState(
    row?.notifyOnReceptionStart ?? true,
  );
  const [notifyOnVipArrival, setNotifyOnVipArrival] = useState(row?.notifyOnVipArrival ?? true);
  const [notifyOnCheckInExceptions, setNotifyOnCheckInExceptions] = useState(
    row?.notifyOnCheckInExceptions ?? true,
  );

  const [showPresets, setShowPresets] = useState(!row);
  const [showExtendedPresets, setShowExtendedPresets] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(initialHasAdvancedValues);
  const [formError, setFormError] = useState<string | null>(null);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  const [impactConfirmation, setImpactConfirmation] = useState<{
    input: ReceptionInformation;
    impact: ReceptionUpdateImpact;
  } | null>(null);

  const nameSuggestions = useMemo(
    () => buildReceptionNameSuggestions(existingNames, row?.name),
    [existingNames, row?.name],
  );
  const duplicateNameWarning = useMemo(
    () => isDuplicateReceptionName(nameValue, existingNames, row?.name),
    [existingNames, nameValue, row?.name],
  );
  const normalizedCurrentInput = normalizeReceptionName(nameValue);

  const capacityPresets = useMemo(
    () => getAvailableCapacityPresets(plan?.limits.guestPlaces),
    [plan?.limits.guestPlaces],
  );

  const readiness = useMemo(
    () =>
      evaluateReceptionFormReadiness({
        name: nameValue,
        eventDate,
        startTime,
        venueName,
        maxCapacity,
      }),
    [eventDate, maxCapacity, nameValue, startTime, venueName],
  );

  const validMapLink = isValidHttpMapUrl(mapUrl);
  const previewTitle = invitationTitle.trim() || nameValue.trim() || "Tên buổi tiệc của bạn";
  const previewDateLabel = formatPreviewDate(eventDate, timezone);
  const receptionLimit = plan?.limits.receptions ?? null;

  const save = useMutation({
    mutationFn: async (input: ReceptionInformation): Promise<Reception | null> => {
      if (row) {
        const capacity = await api.request(
          `/weddings/${weddingId}/receptions/${row.id}/guest-planning/capacity`,
          {
            schema: z.object({
              remaining: z.number().nullable(),
              limit: z.number().nullable(),
              allocated: z.number(),
            }),
          },
        );
        const allocated = capacity.allocated;
        if (allocated != null && input.maxCapacity != null && input.maxCapacity < allocated)
          throw new Error(
            `Không thể giảm sức chứa xuống ${input.maxCapacity} vì tiệc hiện có ${allocated} khách đã được xếp.`,
          );
        if (allocated > 0 && input.maxCapacity == null && row.maxCapacity != null)
          throw new Error("Không thể để trống sức chứa khi tiệc đã có khách mời.");

        if (!input.confirmInvitationImpact) {
          const impact = await previewReceptionUpdateImpact(api, weddingId, row.id, input);
          if (impact.requiresConfirmation) {
            setImpactConfirmation({ input, impact });
            return null;
          }
        }
        return updateReception(api, weddingId, row.id, input);
      }
      const { expectedVersion: _unusedVersion, ...createInput } = input;
      void _unusedVersion;
      return createReception(api, weddingId, createInput);
    },
    onSuccess: (saved) => {
      if (!saved) return;
      setImpactConfirmation(null);
      setDirty(false);
      client.setQueryData(receptionKeys.detail(weddingId, saved.id), saved);
      void client.invalidateQueries({ queryKey: ["wedding-plan", weddingId] });
      void client.invalidateQueries({ queryKey: receptionKeys.list(weddingId) });
      void client.invalidateQueries({ queryKey: ["invitation-design"] });
      void client.invalidateQueries({ queryKey: ["invitation-design-overview", weddingId] });
      void client.invalidateQueries({ queryKey: ["reception-resolved-preview", weddingId] });
      void client.invalidateQueries({ queryKey: ["guest-planning"] });
      void client.invalidateQueries({ queryKey: ["guest-planning-party", weddingId] });
      void client.invalidateQueries({ queryKey: ["host-rsvp", weddingId] });
      onSaved(saved);
    },
    onError: (error) => {
      const quota = guestPlacesLimit(error);
      if (quota) {
        const { limit, requested } = quota;
        setLimitMessage(
          `Gói hiện tại cho phép tối đa ${limit} khách. Hãy nâng cấp gói để đặt sức chứa ${requested} người.`,
        );
      }
    },
  });

  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  function markChanged() {
    setDirty(true);
    setFormError(null);
    if (save.isError) save.reset();
  }

  function applyNamePreset(nextName: string) {
    setNameValue(nextName);
    markChanged();
  }

  function applyTimePreset(preset: (typeof RECEPTION_TIME_PRESETS)[number]) {
    setShowWelcomeTime(true);
    setWelcomeTime(preset.welcomeTime);
    setStartTime(preset.startTime);
    markChanged();
  }

  function requestCancel() {
    if (!dirty || window.confirm("Bỏ các thay đổi chưa lưu?")) {
      onCancel();
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    try {
      const cleanName = nameValue.trim();
      if (!cleanName) throw new Error("Vui lòng nhập tên tiệc.");
      if (cleanName.length > MAX_RECEPTION_NAME_LENGTH)
        throw new Error(`Tên tiệc tối đa ${MAX_RECEPTION_NAME_LENGTH} ký tự.`);

      const cleanInvitationTitle = invitationTitle.trim();
      if (cleanInvitationTitle.length > 150)
        throw new Error("Tiêu đề hiển thị trên thiệp tối đa 150 ký tự.");

      const day = eventDate.trim();
      const effectiveWelcomeDay = (welcomeDate || day).trim();
      const cleanStartTime = startTime.trim();
      const cleanWelcomeTime = showWelcomeTime ? welcomeTime.trim() : "";

      if ((cleanStartTime && !day) || (cleanWelcomeTime && !effectiveWelcomeDay))
        throw new Error("Vui lòng chọn ngày tổ chức trước khi đặt giờ.");
      if (day && !cleanStartTime && (!cleanWelcomeTime || day !== effectiveWelcomeDay))
        throw new Error("Vui lòng chọn giờ khai tiệc.");

      const timestamp = (local: string, original?: string | null) =>
        !local
          ? null
          : original && local === isoToLocalDateTime(original, timezone)
            ? original
            : localDateTimeToIso(local, timezone);

      const welcomeAt = timestamp(
        cleanWelcomeTime ? `${effectiveWelcomeDay}T${cleanWelcomeTime}` : "",
        row?.welcomeAt,
      );
      const startsAt = timestamp(cleanStartTime ? `${day}T${cleanStartTime}` : "", row?.startsAt);
      const endsAt = timestamp(endsAtLocal.trim(), row?.endsAt);
      const rsvpDeadline = row?.rsvpDeadline ?? null;

      if (welcomeAt && startsAt && Date.parse(welcomeAt) > Date.parse(startsAt))
        throw new Error("Giờ đón khách phải trước hoặc bằng giờ khai tiệc.");
      if (endsAt && (!startsAt || Date.parse(endsAt) <= Date.parse(startsAt)))
        throw new Error("Giờ kết thúc phải sau giờ khai tiệc.");
      if (rsvpDeadline && startsAt && Date.parse(rsvpDeadline) > Date.parse(startsAt))
        throw new Error(
          "Hạn RSVP hiện tại muộn hơn giờ tổ chức. Hãy chỉnh hạn trong Cài đặt RSVP trước khi đổi lịch.",
        );

      const cleanMapUrl = mapUrl.trim();
      if (cleanMapUrl && !isValidHttpMapUrl(cleanMapUrl)) {
        throw new Error("Đường dẫn bản đồ phải bắt đầu bằng https:// hoặc http:// hợp lệ.");
      }

      const rawMaxCapacity = maxCapacity.trim();
      let parsedMaxCapacity: number | null = null;
      if (rawMaxCapacity) {
        parsedMaxCapacity = Number(rawMaxCapacity);
        if (
          !Number.isInteger(parsedMaxCapacity) ||
          parsedMaxCapacity < 1 ||
          parsedMaxCapacity > 2147483647
        )
          throw new Error("Sức chứa phải là số nguyên dương từ 1 trở lên.");
        if (plan?.limits.guestPlaces != null && parsedMaxCapacity > plan.limits.guestPlaces) {
          setLimitMessage(
            `Gói ${plan.planName} cho phép tối đa ${plan.limits.guestPlaces} khách. Hãy nâng cấp gói để đặt sức chứa ${parsedMaxCapacity} người.`,
          );
          return;
        }
      }

      const cleanVenueName = venueName.trim();
      if (cleanVenueName.length > 200) throw new Error("Tên địa điểm tối đa 200 ký tự.");
      const cleanVenueAddress = venueAddress.trim();
      if (cleanVenueAddress.length > 2000) throw new Error("Địa chỉ tối đa 2000 ký tự.");

      if (!Number.isInteger(defaultPartySlots) || defaultPartySlots < 1 || defaultPartySlots > 10) {
        throw new Error("Số khách mặc định mỗi thiệp phải từ 1 đến 10.");
      }

      save.mutate({
        expectedVersion: row?.version ?? 1,
        name: cleanName,
        invitationTitle: cleanInvitationTitle || null,
        welcomeAt,
        startsAt,
        endsAt,
        rsvpDeadline,
        timezone,
        venueName: cleanVenueName || null,
        venueAddress: cleanVenueAddress || null,
        mapUrl: cleanMapUrl || null,
        maxCapacity: parsedMaxCapacity,
        defaultPartySlots,
        allowExtraSlotRequests,
        notifyOnReceptionStart,
        notifyOnVipArrival,
        notifyOnCheckInExceptions,
      });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Thông tin chưa hợp lệ.");
    }
  }

  return (
    <form
      data-reception-form
      data-reception-dirty={dirty}
      onSubmit={submit}
      className={row ? "space-y-5" : "space-y-5 pb-8"}
    >
      {/* Minimal Header (Create mode) */}
      {!row && (
        <header className="space-y-3 border-b border-border/80 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={requestCancel}
              className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Danh sách tiệc
            </button>

            {plan && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 text-xs text-muted-foreground">
                <CalendarHeart className="size-3.5 text-primary-hover" aria-hidden="true" />
                <span>
                  {plan.planName}:{" "}
                  <strong className="font-semibold text-foreground tabular-nums">
                    {receptionLimit === null
                      ? `${activeReceptionCount} tiệc`
                      : `${activeReceptionCount}/${receptionLimit} tiệc`}
                  </strong>
                </span>
              </span>
            )}
          </div>

          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
            Tạo buổi tiệc mới
          </h1>
        </header>
      )}

      {/* Balanced Split Layout: Clean Form (Left) + Live Preview & Readiness (Right) */}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.9fr)]">
        <fieldset disabled={!editable || save.isPending} className="min-w-0 space-y-4">
          <div className="divide-y divide-border/80 rounded-2xl border border-border bg-card shadow-2xs">
            {/* 1. Name */}
            <section className="space-y-3 p-5 sm:p-6">
              <label className="grid gap-1.5 text-sm">
                <span className="flex items-center justify-between gap-2 font-semibold text-foreground">
                  <span>
                    Tên buổi tiệc <span className="text-destructive">*</span>
                  </span>
                  <span className="text-xs font-normal tabular-nums text-muted-foreground">
                    {nameValue.length}/{MAX_RECEPTION_NAME_LENGTH}
                  </span>
                </span>
                <div className="relative">
                  <Input
                    name="name"
                    required
                    maxLength={MAX_RECEPTION_NAME_LENGTH}
                    value={nameValue}
                    onChange={(e) => {
                      setNameValue(e.target.value);
                      markChanged();
                    }}
                    placeholder="VD: Lễ Thành Hôn, Tiệc nhà trai..."
                    className={nameValue && editable ? "h-11 pr-9 text-[15px]" : "h-11 text-[15px]"}
                  />
                  {nameValue && editable && (
                    <button
                      type="button"
                      aria-label="Xóa tên tiệc"
                      onClick={() => applyNamePreset("")}
                      className="absolute right-2.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </label>

              {editable && (
                <div data-testid="reception-name-presets">
                  {row && !showPresets ? (
                    <button
                      type="button"
                      onClick={() => setShowPresets(true)}
                      className="text-xs font-medium text-primary-hover hover:underline"
                    >
                      + Gợi ý tên tiệc
                    </button>
                  ) : (
                    <div
                      role="group"
                      aria-label="Đề xuất tên tiệc nhanh"
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      {[
                        ...nameSuggestions.primary,
                        ...(showExtendedPresets ? nameSuggestions.extended : []),
                      ].map((preset) => {
                        const isSelected =
                          normalizedCurrentInput === normalizeReceptionName(preset.label);
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => applyNamePreset(preset.label)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                              isSelected
                                ? "border-primary bg-petal text-primary-hover"
                                : preset.alreadyUsed
                                  ? "border-border/70 bg-muted/35 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                                  : "border-border bg-background text-foreground hover:border-primary/50 hover:bg-petal/50"
                            }`}
                          >
                            {isSelected && <Check className="size-3 shrink-0" aria-hidden="true" />}
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setShowExtendedPresets((prev) => !prev)}
                        className="inline-flex items-center gap-0.5 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-muted/60 hover:text-foreground"
                      >
                        {showExtendedPresets ? "Thu gọn" : "+ Khác"}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {duplicateNameWarning && (
                <div
                  role="status"
                  data-testid="duplicate-reception-name-warning"
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950"
                >
                  <AlertTriangle className="size-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>Tên trùng tiệc đã có. Thêm hậu tố:</span>
                  <div className="flex flex-wrap gap-1">
                    {DUPLICATE_NAME_SUFFIX_SUGGESTIONS.map((suffix) => (
                      <button
                        key={suffix}
                        type="button"
                        onClick={() =>
                          applyNamePreset(appendReceptionNameSuffix(nameValue, suffix))
                        }
                        className="rounded-full border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-900 transition hover:bg-amber-100"
                      >
                        + {suffix}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* 2. Schedule */}
            <section className="space-y-3.5 p-5 sm:p-6">
              <h2 className="text-sm font-semibold text-foreground">Thời gian</h2>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <DateTimePicker
                  dateOnly
                  label="Ngày tổ chức"
                  name="eventDate"
                  timezone={timezone}
                  defaultValue={eventDate}
                  onValueChange={(next) => {
                    setEventDate(next);
                    markChanged();
                  }}
                />

                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium text-foreground">Giờ khai tiệc</span>
                  <Input
                    name="startTime"
                    type="time"
                    value={startTime}
                    onChange={(e) => {
                      setStartTime(e.target.value);
                      markChanged();
                    }}
                    className="h-11"
                  />
                </label>
              </div>

              {editable && (
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="Khung giờ nhanh"
                >
                  {RECEPTION_TIME_PRESETS.map((preset) => {
                    const active =
                      startTime === preset.startTime &&
                      (!showWelcomeTime || welcomeTime === preset.welcomeTime);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => applyTimePreset(preset)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums transition ${
                          active
                            ? "border-primary bg-petal text-primary-hover"
                            : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-petal/50"
                        }`}
                      >
                        <Clock className="size-3 shrink-0 opacity-75" aria-hidden="true" />
                        {preset.label} · {preset.startTime}
                      </button>
                    );
                  })}
                </div>
              )}

              {showWelcomeTime ? (
                <div className="grid gap-3 rounded-xl bg-background/70 p-3 sm:grid-cols-2">
                  <div className="grid gap-1.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="reception-welcome-time"
                        className="text-xs font-medium text-foreground"
                      >
                        Giờ đón khách
                      </label>
                      {editable && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowWelcomeTime(false);
                            setWelcomeTime("");
                            setWelcomeDate("");
                            markChanged();
                          }}
                          className="text-xs text-muted-foreground hover:text-foreground"
                        >
                          Bỏ
                        </button>
                      )}
                    </div>
                    <Input
                      id="reception-welcome-time"
                      name="welcomeTime"
                      type="time"
                      value={welcomeTime}
                      onChange={(e) => {
                        setWelcomeTime(e.target.value);
                        markChanged();
                      }}
                      className="h-10"
                    />
                  </div>
                  {initialHasSeparateWelcomeDay && (
                    <DateTimePicker
                      dateOnly
                      label="Ngày đón khách"
                      name="welcomeDate"
                      timezone={timezone}
                      defaultValue={welcomeDate}
                      onValueChange={(next) => {
                        setWelcomeDate(next);
                        markChanged();
                      }}
                    />
                  )}
                </div>
              ) : (
                editable && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowWelcomeTime(true);
                      if (!welcomeTime && startTime === "18:00") setWelcomeTime("17:30");
                      markChanged();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary-hover hover:underline"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    Thêm giờ đón khách
                  </button>
                )
              )}
            </section>

            {/* 3. Venue & Capacity */}
            <section className="space-y-3.5 p-5 sm:p-6">
              <h2 className="text-sm font-semibold text-foreground">Địa điểm &amp; Sức chứa</h2>

              <div className="grid gap-3.5">
                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium text-foreground">Tên địa điểm / Sảnh tiệc</span>
                  <Input
                    name="venueName"
                    maxLength={200}
                    value={venueName}
                    onChange={(e) => {
                      setVenueName(e.target.value);
                      markChanged();
                    }}
                    placeholder="VD: White Palace — Sảnh Pearl"
                    className="h-11"
                  />
                </label>

                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium text-foreground">Địa chỉ</span>
                  <Input
                    name="venueAddress"
                    maxLength={2000}
                    value={venueAddress}
                    onChange={(e) => {
                      setVenueAddress(e.target.value);
                      markChanged();
                    }}
                    placeholder="Số nhà, tên đường, quận/huyện, tỉnh/TP"
                    className="h-11"
                  />
                </label>

                <div className="space-y-2">
                  <label className="grid gap-1.5 text-sm">
                    <span className="flex flex-wrap items-center justify-between gap-2 font-medium text-foreground">
                      <span>Số khách tối đa</span>
                      {plan?.limits.guestPlaces != null && (
                        <span className="text-xs font-normal text-muted-foreground tabular-nums">
                          Tối đa {plan.limits.guestPlaces} khách ({plan.planName})
                        </span>
                      )}
                    </span>
                    <Input
                      name="maxCapacity"
                      type="number"
                      min={1}
                      max={2147483647}
                      step={1}
                      value={maxCapacity}
                      onChange={(e) => {
                        setMaxCapacity(e.target.value);
                        markChanged();
                      }}
                      placeholder="VD: 250"
                      className="h-11"
                    />
                  </label>

                  {editable && (
                    <div className="flex flex-wrap gap-1.5">
                      {capacityPresets.map(({ value, exceedsLimit }) => {
                        const active = maxCapacity.trim() === String(value);
                        return (
                          <button
                            key={value}
                            type="button"
                            disabled={exceedsLimit}
                            aria-pressed={active}
                            onClick={() => {
                              setMaxCapacity(String(value));
                              markChanged();
                            }}
                            className={`rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums transition disabled:cursor-not-allowed disabled:opacity-40 ${
                              active
                                ? "border-primary bg-petal text-primary-hover"
                                : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-petal/50"
                            }`}
                          >
                            {value} khách
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* 4. Collapsible Advanced Options */}
            <section>
              <button
                type="button"
                aria-expanded={showAdvanced}
                onClick={() => setShowAdvanced((prev) => !prev)}
                className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-petal/35 sm:px-6"
              >
                <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                  <SlidersHorizontal className="size-4 text-muted-foreground" aria-hidden="true" />
                  Tùy chọn nâng cao
                </span>
                <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="hidden sm:inline">Bản đồ, tiêu đề thiệp, thông báo</span>
                  {showAdvanced ? (
                    <ChevronUp className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
                  )}
                </span>
              </button>

              {showAdvanced && (
                <div className="space-y-4 border-t border-border/70 px-5 py-5 sm:px-6">
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-sm sm:col-span-2">
                      <span className="flex items-center justify-between gap-2 font-medium">
                        <span>Link Google Maps</span>
                        {validMapLink && (
                          <a
                            href={mapUrl.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary-hover hover:underline"
                          >
                            Mở thử
                            <ExternalLink className="size-3" aria-hidden="true" />
                          </a>
                        )}
                      </span>
                      <Input
                        name="mapUrl"
                        type="url"
                        maxLength={2048}
                        value={mapUrl}
                        onChange={(e) => {
                          setMapUrl(e.target.value);
                          markChanged();
                        }}
                        placeholder="https://maps.google.com/..."
                      />
                    </label>

                    <label className="grid gap-1.5 text-sm sm:col-span-2">
                      <span className="flex items-center justify-between gap-2 font-medium">
                        <span>Tiêu đề riêng trên thiệp</span>
                        <span className="text-xs font-normal tabular-nums text-muted-foreground">
                          {invitationTitle.length}/150
                        </span>
                      </span>
                      <Input
                        name="invitationTitle"
                        maxLength={150}
                        value={invitationTitle}
                        onChange={(e) => {
                          setInvitationTitle(e.target.value);
                          markChanged();
                        }}
                        placeholder={nameValue.trim() || "Mặc định dùng tên buổi tiệc"}
                      />
                    </label>

                    <label className="grid gap-1.5 text-sm">
                      <span className="font-medium">Số khách mặc định mỗi thiệp</span>
                      <Input
                        name="defaultPartySlots"
                        type="number"
                        min={1}
                        max={10}
                        step={1}
                        value={defaultPartySlots}
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          setDefaultPartySlots(Number.isNaN(parsed) ? 1 : parsed);
                          markChanged();
                        }}
                      />
                    </label>

                    <DateTimePicker
                      label="Giờ kết thúc dự kiến"
                      timezone={timezone}
                      name="endsAt"
                      defaultValue={endsAtLocal}
                      onValueChange={(next) => {
                        setEndsAtLocal(next);
                        markChanged();
                      }}
                    />
                  </div>

                  <div className="divide-y divide-border/70 rounded-xl border border-border/80 bg-background/60 px-3.5 py-1">
                    <CompactSwitchRow
                      checked={allowExtraSlotRequests}
                      label="Cho phép khách thêm người đi cùng khi RSVP"
                      onToggle={() => {
                        setAllowExtraSlotRequests((prev) => !prev);
                        markChanged();
                      }}
                    />
                    <CompactSwitchRow
                      checked={notifyOnReceptionStart}
                      label="Thông báo các mốc tiến độ đón khách (25% – 100%)"
                      onToggle={() => {
                        setNotifyOnReceptionStart((prev) => !prev);
                        markChanged();
                      }}
                    />
                    <CompactSwitchRow
                      checked={notifyOnVipArrival}
                      label="Thông báo khi khách VIP & Gia đình check-in"
                      onToggle={() => {
                        setNotifyOnVipArrival((prev) => !prev);
                        markChanged();
                      }}
                    />
                    <CompactSwitchRow
                      checked={notifyOnCheckInExceptions}
                      label="Cảnh báo sự cố đón khách (chưa có ghế, vượt chỗ, trùng QR)"
                      onToggle={() => {
                        setNotifyOnCheckInExceptions((prev) => !prev);
                        markChanged();
                      }}
                    />
                  </div>
                </div>
              )}
            </section>
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive"
            >
              {formError}
            </p>
          )}
          {save.isError && !guestPlacesLimit(save.error) && (
            <ReceptionFormError error={save.error} weddingId={weddingId} />
          )}

          {/* Clean Footer Action Bar */}
          {editable && (
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                disabled={save.isPending}
                onClick={requestCancel}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                className="rounded-xl px-6"
                disabled={save.isPending || (!dirty && Boolean(row))}
              >
                {save.isPending ? "Đang lưu…" : row ? "Lưu thay đổi" : "Tạo buổi tiệc"}
              </Button>
            </div>
          )}
        </fieldset>

        {/* Right Sticky Column: Live Preview & Concise Readiness Checklist */}
        <aside className="space-y-4 xl:sticky xl:top-4">
          <div className="overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-b from-petal/50 via-card to-card shadow-2xs">
            <div className="flex items-center justify-between gap-2 border-b border-border/70 px-5 py-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-hover">
                Xem trước buổi tiệc
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  readiness.readyForGuests
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-amber-100/80 text-amber-900"
                }`}
              >
                {readiness.readyForGuests ? "Sẵn sàng thêm khách" : "Chưa đặt sức chứa"}
              </span>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <h3
                  className={`font-display text-2xl font-semibold leading-snug ${
                    nameValue.trim() ? "text-foreground" : "text-muted-foreground/55"
                  }`}
                >
                  {previewTitle}
                </h3>
                {invitationTitle.trim() &&
                  nameValue.trim() &&
                  invitationTitle.trim() !== nameValue.trim() && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Tên nội bộ: <span className="font-medium">{nameValue.trim()}</span>
                    </p>
                  )}
              </div>

              <dl className="space-y-2.5 text-xs text-muted-foreground">
                <div className="flex items-start gap-2.5">
                  <CalendarClock
                    className="mt-0.5 size-4 shrink-0 text-primary-hover"
                    aria-hidden="true"
                  />
                  <dd className="space-y-0.5">
                    <p className="font-medium text-foreground">
                      {previewDateLabel ?? "Chưa chọn ngày tổ chức"}
                    </p>
                    <p>
                      {showWelcomeTime && welcomeTime ? `Đón khách ${welcomeTime}` : null}
                      {showWelcomeTime && welcomeTime && startTime ? " · " : null}
                      {startTime
                        ? `Khai tiệc ${startTime}`
                        : !(showWelcomeTime && welcomeTime)
                          ? "Chưa đặt giờ"
                          : null}
                    </p>
                  </dd>
                </div>

                <div className="flex items-start gap-2.5">
                  <MapPin
                    className="mt-0.5 size-4 shrink-0 text-primary-hover"
                    aria-hidden="true"
                  />
                  <dd className="space-y-0.5">
                    <p className="font-medium text-foreground">
                      {venueName.trim() || "Chưa đặt địa điểm"}
                    </p>
                    {venueAddress.trim() && (
                      <p className="leading-relaxed">{venueAddress.trim()}</p>
                    )}
                    {validMapLink && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary-hover">
                        <ExternalLink className="size-3" aria-hidden="true" />
                        Có link Google Maps
                      </span>
                    )}
                  </dd>
                </div>

                <div className="flex items-center gap-2.5">
                  <UsersRound className="size-4 shrink-0 text-primary-hover" aria-hidden="true" />
                  <dd className="font-medium text-foreground tabular-nums">
                    {maxCapacity.trim() && Number(maxCapacity) > 0
                      ? `Tối đa ${maxCapacity.trim()} khách`
                      : "Chưa đặt số khách tối đa"}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Mức độ sẵn sàng
              </h3>
              <span className="text-xs font-semibold tabular-nums text-foreground">
                {readiness.completedCount}/{readiness.totalCount}
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-petal" aria-hidden="true">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{
                  width: `${Math.round((readiness.completedCount / readiness.totalCount) * 100)}%`,
                }}
              />
            </div>

            <ul className="space-y-2 text-xs">
              {[
                {
                  done: readiness.hasName,
                  label: "Tên buổi tiệc",
                  note: "Bắt buộc",
                },
                {
                  done: readiness.readyForGuests,
                  label: "Số khách tối đa",
                  note: "Để thêm khách mời",
                },
                {
                  done: readiness.readyForPublish,
                  label: "Ngày giờ & địa điểm",
                  note: "Để hiển thị trên thiệp",
                },
              ].map((item) => (
                <li key={item.label} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2">
                    {item.done ? (
                      <CheckCircle2
                        className="size-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="size-4 shrink-0 text-muted-foreground/45"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={
                        item.done ? "font-medium text-foreground" : "text-muted-foreground"
                      }
                    >
                      {item.label}
                    </span>
                  </span>
                  <span className="text-[11px] text-muted-foreground/85">{item.note}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      {/* Quota modal */}
      <Modal
        open={limitMessage !== null}
        onClose={() => setLimitMessage(null)}
        title="Sức chứa vượt giới hạn gói"
        size="small"
      >
        <p className="text-sm">{limitMessage}</p>
        <Button asChild className="mt-4">
          <Link href={`/weddings/${weddingId}/plan`}>Xem gói nâng cấp</Link>
        </Button>
      </Modal>

      {/* Invitation impact confirmation modal when editing live receptions */}
      <Modal
        open={impactConfirmation !== null}
        onClose={() => {
          if (!save.isPending) setImpactConfirmation(null);
        }}
        title="Cập nhật thông tin trên thiệp?"
      >
        {impactConfirmation && (
          <div className="space-y-4 text-sm" data-testid="reception-impact-modal">
            <p className="text-muted-foreground">
              Lưu thay đổi sẽ cập nhật các thông tin dưới đây trên thiệp của{" "}
              <strong>{row?.name ?? impactConfirmation.input.name}</strong>.
            </p>
            <div className="space-y-2 rounded-xl border bg-muted/25 p-3">
              {impactConfirmation.impact.changes.map((c) => (
                <div
                  key={JSON.stringify(c)}
                  className="grid gap-1 border-b pb-2 last:border-0 last:pb-0"
                >
                  <div className="text-xs font-semibold text-foreground">{c.label}</div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded bg-rose-50/80 px-2 py-1 text-rose-900">
                      <span className="font-medium">Trước:</span> {c.before ?? "Chưa đặt"}
                    </div>
                    <div className="rounded bg-emerald-50/80 px-2 py-1 text-emerald-900">
                      <span className="font-medium">Sau:</span> {c.after ?? "Chưa đặt"}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-xs text-muted-foreground">
              Link thiệp giữ nguyên. Email/SMS đã gửi giữ nguyên nội dung cũ.
            </p>

            <div className="flex justify-end gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={save.isPending}
                data-testid="cancel-reception-impact"
                onClick={() => setImpactConfirmation(null)}
              >
                Hủy
              </Button>
              <Button
                type="button"
                disabled={save.isPending}
                data-testid="confirm-reception-impact"
                onClick={() =>
                  save.mutate({
                    ...impactConfirmation.input,
                    confirmInvitationImpact: true,
                  })
                }
              >
                {save.isPending ? "Đang cập nhật…" : "Xác nhận"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </form>
  );
}
