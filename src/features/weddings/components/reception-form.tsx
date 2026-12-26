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
  Sparkles,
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
      <div role="alert" className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <p className="text-sm font-semibold">Đã đạt giới hạn buổi tiệc của gói hiện tại</p>
        <p className="text-sm text-muted-foreground">
          Gói hiện tại cho phép tối đa {limit} buổi tiệc (đang sử dụng {used}, cần {requested}). Hãy
          nâng cấp gói để tạo thêm buổi tiệc.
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
  const [notifyOnVipArrival, setNotifyOnVipArrival] = useState(
    row?.notifyOnVipArrival ?? true,
  );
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
            `Không thể giảm sức chứa xuống ${input.maxCapacity} vì tiệc hiện có ${allocated} suất đã phân bổ.`,
          );
        if (allocated > 0 && input.maxCapacity == null && row.maxCapacity != null)
          throw new Error("Không thể để trống sức chứa khi tiệc đã có khách được phân bổ.");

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
          `Gói hiện tại cho phép tối đa ${limit} suất. Hãy nâng cấp gói để đặt sức chứa ${requested} người.`,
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
        throw new Error("Vui lòng chọn giờ tổ chức.");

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
        throw new Error("Giờ đón khách phải trước hoặc bằng giờ tổ chức.");
      if (endsAt && (!startsAt || Date.parse(endsAt) <= Date.parse(startsAt)))
        throw new Error("Giờ kết thúc phải sau giờ tổ chức.");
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
            `Gói ${plan.planName} cho phép tối đa ${plan.limits.guestPlaces} suất. Hãy nâng cấp gói để đặt sức chứa ${parsedMaxCapacity} người.`,
          );
          return;
        }
      }

      const cleanVenueName = venueName.trim();
      if (cleanVenueName.length > 200) throw new Error("Tên địa điểm tối đa 200 ký tự.");
      const cleanVenueAddress = venueAddress.trim();
      if (cleanVenueAddress.length > 2000) throw new Error("Địa chỉ tổ chức tối đa 2000 ký tự.");

      if (!Number.isInteger(defaultPartySlots) || defaultPartySlots < 1 || defaultPartySlots > 10) {
        throw new Error("Số suất mặc định mỗi lời mời phải từ 1 đến 10.");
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
    <form data-reception-form data-reception-dirty={dirty} onSubmit={submit} className="space-y-6">
      {/* Top navigation & page header */}
      {!row && (
        <header className="space-y-3 border-b pb-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={requestCancel}
              className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground hover:underline"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Quay lại danh sách tiệc cưới
            </button>

            {plan && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">
                <CalendarHeart className="size-3.5 text-primary" aria-hidden="true" />
                Gói {plan.planName}:{" "}
                <strong className="text-foreground">
                  {receptionLimit === null
                    ? `${activeReceptionCount} buổi tiệc · Không giới hạn`
                    : `${activeReceptionCount} / ${receptionLimit} buổi tiệc`}
                </strong>
              </span>
            )}
          </div>

          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"
            >
              <CalendarHeart className="size-5" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-semibold sm:text-3xl">Tạo buổi tiệc mới</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Chỉ cần tên tiệc để tạo ngay. Bạn có thể điền trước lịch, địa điểm và sức chứa để
                sẵn sàng thêm khách và lên thiệp luôn.
              </p>
            </div>
          </div>
        </header>
      )}

      {/* Split-View Studio Layout */}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(310px,0.95fr)]">
        {/* LEFT COLUMN: Structured 3-card form + Advanced accordion */}
        <fieldset disabled={!editable || save.isPending} className="min-w-0 space-y-5">
          {/* Card 1: Identity & Quick Name Presets */}
          <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                1
              </span>
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  {row ? "Chỉnh sửa tên & định danh tiệc" : "Tên & định danh buổi tiệc"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Chọn nhanh tên phổ biến hoặc tự đặt theo cách gọi của gia đình.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <label className="grid gap-1.5 text-sm">
                <span className="flex items-center justify-between gap-2 font-medium">
                  <span>
                    Tên tiệc <span className="text-destructive">*</span>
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
                    placeholder="Ví dụ: Tiệc nhà trai"
                    className={nameValue && editable ? "h-11 pr-9 text-base" : "h-11 text-base"}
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
                <div className="space-y-2" data-testid="reception-name-presets">
                  {row && !showPresets ? (
                    <button
                      type="button"
                      onClick={() => setShowPresets(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                    >
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      Gợi ý tên tiệc nhanh
                    </button>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                          Chọn nhanh:
                        </span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setShowExtendedPresets((prev) => !prev)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            {showExtendedPresets ? (
                              <>
                                Thu gọn
                                <ChevronUp className="size-3.5" aria-hidden="true" />
                              </>
                            ) : (
                              <>
                                Xem thêm gợi ý
                                <ChevronDown className="size-3.5" aria-hidden="true" />
                              </>
                            )}
                          </button>
                          {row && (
                            <button
                              type="button"
                              onClick={() => setShowPresets(false)}
                              className="text-xs text-muted-foreground hover:text-foreground"
                            >
                              Ẩn
                            </button>
                          )}
                        </div>
                      </div>

                      <div
                        role="group"
                        aria-label="Đề xuất tên tiệc nhanh"
                        className="flex flex-wrap gap-1.5"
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
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                                isSelected
                                  ? "border-primary bg-primary/10 text-primary shadow-2xs"
                                  : preset.alreadyUsed
                                    ? "border-border/70 bg-muted/40 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                                    : "border-border bg-background text-foreground hover:border-primary/50 hover:bg-primary/5"
                              }`}
                            >
                              {isSelected && (
                                <Check className="size-3 shrink-0" aria-hidden="true" />
                              )}
                              <span>{preset.label}</span>
                              {preset.alreadyUsed && !isSelected && (
                                <span className="rounded-full bg-muted px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">
                                  Đã có
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {duplicateNameWarning && (
                <div
                  role="status"
                  data-testid="duplicate-reception-name-warning"
                  className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950"
                >
                  <p className="flex items-start gap-2 leading-relaxed">
                    <AlertTriangle
                      className="mt-0.5 size-3.5 shrink-0 text-amber-700"
                      aria-hidden="true"
                    />
                    <span>
                      Tên này trùng với một buổi tiệc đã tạo. Bạn vẫn có thể dùng tiếp hoặc nối hậu
                      tố nhanh bên dưới để dễ phân biệt:
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-1.5 pl-5">
                    {DUPLICATE_NAME_SUFFIX_SUGGESTIONS.map((suffix) => (
                      <button
                        key={suffix}
                        type="button"
                        onClick={() =>
                          applyNamePreset(appendReceptionNameSuffix(nameValue, suffix))
                        }
                        className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-amber-900 transition hover:bg-amber-100"
                      >
                        + {suffix}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Card 2: Schedule & Quick Time Presets */}
          <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  2
                </span>
                <div>
                  <h2 className="text-base font-semibold text-foreground">Thời gian tổ chức</h2>
                  <p className="text-xs text-muted-foreground">
                    Dùng hiển thị trên thiệp mời, thiệp in QR và trang sự kiện.
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-muted/60 px-2.5 py-0.5 text-[11px] text-muted-foreground">
                Tùy chọn
              </span>
            </div>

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
                <span className="font-medium">Giờ khai tiệc</span>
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
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Khung giờ phổ biến:</p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Khung giờ nhanh">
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
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-primary/5"
                        }`}
                      >
                        <Clock className="size-3 shrink-0" aria-hidden="true" />
                        <span>
                          {preset.label} · {preset.startTime}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          (đón {preset.welcomeTime})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="border-t pt-3">
              {showWelcomeTime ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">Giờ đón khách</span>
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
                        Bỏ giờ đón khách
                      </button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-sm">
                      <span className="text-xs text-muted-foreground">Giờ đón khách</span>
                      <Input
                        name="welcomeTime"
                        type="time"
                        value={welcomeTime}
                        onChange={(e) => {
                          setWelcomeTime(e.target.value);
                          markChanged();
                        }}
                        className="h-10"
                      />
                    </label>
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
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    Thêm giờ đón khách (trước giờ khai tiệc)
                  </button>
                )
              )}
            </div>
          </section>

          {/* Card 3: Venue & Guest Capacity */}
          <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  3
                </span>
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    Địa điểm &amp; quy mô khách mời
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Đặt sức chứa ngay để có thể thêm danh sách khách mời liền sau khi tạo.
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-muted/60 px-2.5 py-0.5 text-[11px] text-muted-foreground">
                Tùy chọn
              </span>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm sm:col-span-2">
                <span className="font-medium">Tên nhà hàng / Sảnh tiệc / Tư gia</span>
                <Input
                  name="venueName"
                  maxLength={200}
                  value={venueName}
                  onChange={(e) => {
                    setVenueName(e.target.value);
                    markChanged();
                  }}
                  placeholder="Ví dụ: Trung tâm Hội nghị White Palace — Sảnh Pearl"
                  className="h-11"
                />
              </label>

              <label className="grid gap-1.5 text-sm sm:col-span-2">
                <span className="font-medium">Địa chỉ cụ thể</span>
                <Input
                  name="venueAddress"
                  maxLength={2000}
                  value={venueAddress}
                  onChange={(e) => {
                    setVenueAddress(e.target.value);
                    markChanged();
                  }}
                  placeholder="Ví dụ: 194 Hoàng Văn Thụ, Phường 9, Quận Phú Nhuận, TP.HCM"
                  className="h-11"
                />
              </label>
            </div>

            <div className="space-y-2.5 border-t pt-4">
              <label className="grid gap-1.5 text-sm">
                <span className="flex flex-wrap items-center justify-between gap-2 font-medium">
                  <span>Số khách tối đa (sức chứa)</span>
                  {plan?.limits.guestPlaces != null && (
                    <span className="text-xs font-normal text-muted-foreground">
                      Gói {plan.planName}: tối đa {plan.limits.guestPlaces} suất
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
                  placeholder="Ví dụ: 250"
                  className="h-11"
                />
              </label>

              {editable && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Chọn nhanh:</span>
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
                        className={`rounded-full border px-3 py-1 text-xs font-medium tabular-nums transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-primary/5"
                        }`}
                      >
                        {value} khách
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Card 4: Collapsible Advanced Settings */}
          <section className="rounded-2xl border bg-card shadow-xs">
            <button
              type="button"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((prev) => !prev)}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left sm:px-6"
            >
              <div className="flex items-center gap-2.5">
                <SlidersHorizontal className="size-4 text-muted-foreground" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-foreground">Tùy chọn nâng cao</p>
                  <p className="text-xs text-muted-foreground">
                    Link Google Maps, tiêu đề riêng trên thiệp, số suất mặc định, giờ kết thúc.
                  </p>
                </div>
              </div>
              {showAdvanced ? (
                <ChevronUp className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
            </button>

            {showAdvanced && (
              <div className="space-y-4 border-t px-5 py-5 sm:px-6">
                <label className="grid gap-1.5 text-sm">
                  <span className="flex items-center justify-between gap-2 font-medium">
                    <span>Đường dẫn Google Maps (tùy chọn)</span>
                    {validMapLink && (
                      <a
                        href={mapUrl.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        Mở thử bản đồ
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

                <label className="grid gap-1.5 text-sm">
                  <span className="flex items-center justify-between gap-2 font-medium">
                    <span>Tiêu đề hiển thị trên thiệp (nếu muốn khác tên tiệc)</span>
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
                    placeholder={nameValue.trim() || "Ví dụ: Lễ Thành Hôn & Tiệc Cưới"}
                  />
                  <span className="text-xs text-muted-foreground">
                    Để trống sẽ hiển thị đúng theo Tên tiệc ở mục 1.
                  </span>
                </label>

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-sm">
                    <span className="font-medium">Số suất mặc định mỗi lời mời (1–10)</span>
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
                    label="Giờ kết thúc dự kiến (tùy chọn)"
                    timezone={timezone}
                    name="endsAt"
                    defaultValue={endsAtLocal}
                    onValueChange={(next) => {
                      setEndsAtLocal(next);
                      markChanged();
                    }}
                  />
                </div>

                <div className="rounded-xl border bg-muted/20 p-3.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allowExtraSlotRequests}
                    onClick={() => {
                      setAllowExtraSlotRequests((prev) => !prev);
                      markChanged();
                    }}
                    className="flex w-full items-start gap-3 text-left"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${
                        allowExtraSlotRequests
                          ? "justify-end bg-primary"
                          : "justify-start bg-muted-foreground/30"
                      }`}
                    >
                      <span className="size-4 rounded-full bg-white shadow-xs" />
                    </span>
                    <span>
                      <span className="block text-sm font-medium text-foreground">
                        Cho phép khách xin thêm suất đi cùng khi RSVP
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        Khách có thể thêm người đi cùng theo ngưỡng tự duyệt ở mục RSVP; phần vượt
                        ngưỡng (hoặc khi ngưỡng = 0) sẽ chuyển vào hàng chờ để bạn duyệt.
                      </span>
                    </span>
                  </button>
                </div>

                <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      Thông báo trong ngày tiệc
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Chọn các nhóm thông báo được gửi vào chuông khi buổi tiệc bắt đầu đón khách.
                    </p>
                  </div>
                  {(
                    [
                      {
                        key: "start",
                        checked: notifyOnReceptionStart,
                        toggle: () => {
                          setNotifyOnReceptionStart((prev) => !prev);
                          markChanged();
                        },
                        title: "Khai tiệc & mốc tiến độ đón khách (25% / 50% / 75% / 90% / 100%)",
                        desc: "Báo khi có lượt check-in đầu tiên và khi tổng khách đến đạt các mốc quan trọng.",
                      },
                      {
                        key: "vip",
                        checked: notifyOnVipArrival,
                        toggle: () => {
                          setNotifyOnVipArrival((prev) => !prev);
                          markChanged();
                        },
                        title: "Khách VIP & Gia đình đã đến",
                        desc: "Thông báo ngay khi khách thuộc nhóm VIP hoặc Gia đình check-in để kịp đón tiếp.",
                      },
                      {
                        key: "exceptions",
                        checked: notifyOnCheckInExceptions,
                        toggle: () => {
                          setNotifyOnCheckInExceptions((prev) => !prev);
                          markChanged();
                        },
                        title: "Cảnh báo cần xử lý (chưa có ghế, chờ duyệt, vượt sức chứa, trùng QR)",
                        desc: "Khuyến nghị luôn bật để đội vận hành kịp xếp bàn hoặc xử lý tình huống phát sinh.",
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      role="switch"
                      aria-checked={item.checked}
                      onClick={item.toggle}
                      className="flex w-full items-start gap-3 border-t pt-3 text-left first:border-t-0 first:pt-0"
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${
                          item.checked
                            ? "justify-end bg-primary"
                            : "justify-start bg-muted-foreground/30"
                        }`}
                      >
                        <span className="size-4 rounded-full bg-white shadow-xs" />
                      </span>
                      <span>
                        <span className="block text-sm font-medium text-foreground">
                          {item.title}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {item.desc}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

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

          {/* Action Bar */}
          {editable && (
            <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/95 px-4 py-3.5 shadow-md backdrop-blur-xs sm:px-5">
              <p className="text-xs text-muted-foreground">
                {readiness.readyForGuests && readiness.readyForPublish
                  ? "Đầy đủ thông tin — sẵn sàng thêm khách và lên thiệp ngay."
                  : readiness.hasName
                    ? "Đã đủ điều kiện tạo tiệc (có thể bổ sung thông tin còn lại sau)."
                    : "Nhập hoặc chọn nhanh Tên tiệc để bắt đầu."}
              </p>
              <div className="flex items-center gap-2.5">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={save.isPending}
                  onClick={requestCancel}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl px-5"
                  disabled={save.isPending || (!dirty && Boolean(row))}
                >
                  {save.isPending ? "Đang lưu…" : row ? "Lưu thông tin tiệc" : "Tạo buổi tiệc"}
                </Button>
              </div>
            </div>
          )}
        </fieldset>

        {/* RIGHT COLUMN: Sticky Live Preview Card & Readiness Checklist */}
        <aside className="space-y-4 xl:sticky xl:top-4">
          <div className="overflow-hidden rounded-2xl border border-primary/15 bg-gradient-to-b from-primary/[0.04] to-card shadow-xs">
            <div className="border-b border-primary/10 px-5 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-primary">
                  Xem trước buổi tiệc
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    readiness.readyForGuests
                      ? "bg-emerald-50 text-emerald-800"
                      : "bg-amber-100/80 text-amber-900"
                  }`}
                >
                  {readiness.readyForGuests ? "Có thể thêm khách" : "Chưa đặt sức chứa"}
                </span>
              </div>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <h3
                  className={`font-display text-2xl font-semibold leading-snug ${
                    nameValue.trim() ? "text-foreground" : "text-muted-foreground/60"
                  }`}
                >
                  {previewTitle}
                </h3>
                {invitationTitle.trim() &&
                  nameValue.trim() &&
                  invitationTitle.trim() !== nameValue.trim() && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Tên quản lý nội bộ: <span className="font-medium">{nameValue.trim()}</span>
                    </p>
                  )}
              </div>

              <dl className="space-y-2.5 text-xs text-muted-foreground">
                <div className="flex items-start gap-2.5">
                  <CalendarClock className="mt-0.5 size-4 shrink-0 text-primary" />
                  <dd className="space-y-0.5">
                    <p className="font-medium text-foreground">
                      {previewDateLabel ?? "Chưa chọn ngày tổ chức"}
                    </p>
                    <p>
                      {showWelcomeTime && welcomeTime ? `Đón khách: ${welcomeTime}` : null}
                      {showWelcomeTime && welcomeTime && startTime ? " · " : null}
                      {startTime
                        ? `Khai tiệc: ${startTime}`
                        : !(showWelcomeTime && welcomeTime)
                          ? "Chưa đặt giờ tổ chức"
                          : null}
                    </p>
                  </dd>
                </div>

                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                  <dd className="space-y-0.5">
                    <p className="font-medium text-foreground">
                      {venueName.trim() || "Chưa đặt tên địa điểm"}
                    </p>
                    {venueAddress.trim() && <p>{venueAddress.trim()}</p>}
                    {validMapLink && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                        <ExternalLink className="size-3" aria-hidden="true" />
                        Đã đính kèm Google Maps
                      </span>
                    )}
                  </dd>
                </div>

                <div className="flex items-center gap-2.5">
                  <UsersRound className="size-4 shrink-0 text-primary" />
                  <dd className="font-medium text-foreground">
                    {maxCapacity.trim() && Number(maxCapacity) > 0
                      ? `Tối đa ${maxCapacity.trim()} khách`
                      : "Chưa đặt số khách tối đa"}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Mức độ sẵn sàng
              </h3>
              <span className="text-xs font-semibold tabular-nums text-foreground">
                {readiness.completedCount}/{readiness.totalCount}
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{
                  width: `${Math.round((readiness.completedCount / readiness.totalCount) * 100)}%`,
                }}
              />
            </div>

            <ul className="space-y-2.5 text-xs">
              {[
                {
                  done: readiness.hasName,
                  title: "Tên buổi tiệc (bắt buộc)",
                  hint: "Đủ để tạo buổi tiệc trong hệ thống.",
                },
                {
                  done: readiness.readyForGuests,
                  title: "Sẵn sàng thêm khách mời",
                  hint: "Cần đặt số khách tối đa cho buổi tiệc.",
                },
                {
                  done: readiness.readyForPublish,
                  title: "Sẵn sàng lên thiệp & website",
                  hint: "Cần có ngày giờ tổ chức và tên địa điểm.",
                },
              ].map((item) => (
                <li key={item.title} className="flex items-start gap-2.5">
                  {item.done ? (
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground/50"
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <p
                      className={`font-medium ${
                        item.done ? "text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{item.hint}</p>
                  </div>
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
              Lưu thay đổi sẽ cập nhật các widget dưới đây trên thiệp của{" "}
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
              Link thiệp giữ nguyên. Email/SMS đã gửi hoặc đang chờ gửi giữ nội dung đã lưu.
            </p>

            <div className="flex justify-end gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={save.isPending}
                data-testid="cancel-reception-impact"
                onClick={() => setImpactConfirmation(null)}
              >
                Hủy thay đổi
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
                {save.isPending ? "Đang cập nhật…" : "Xác nhận cập nhật"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </form>
  );
}
