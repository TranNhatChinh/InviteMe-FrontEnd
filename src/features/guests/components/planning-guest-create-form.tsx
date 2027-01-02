"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ApiLocalDuplicateConflict } from "@/core/api/api-error";
import { FormField } from "@/shared/forms/form-field";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronRight,
  Plus,
  UserRound,
  UsersRound,
} from "lucide-react";
import { type Reception } from "@/shared/api/receptions";
import {
  createPlanningGuestCreateSchema,
  groupLabels,
  type ManualGuestCapacity,
  type PlanningGuestCreate,
} from "../api/planning.api";
import { manualGuestAvailability } from "../utils/manual-guest-availability";
import {
  hasFormulaPrefix,
  isValidGuestEmail,
  isValidGuestPhone,
} from "../utils/couple-import";
import { DIETARY_NOTE_MAX, PARTY_RECEPTION_PLACES_LIMIT } from "../utils/party-limits";

export type ManualGuestDraft = {
  profile: PlanningGuestCreate;
  receptionId?: string;
  companions?: string[];
  memberDetails?: {
    fullName: string;
    side?: string;
    group?: string;
    note?: string;
    dietaryNote?: string;
    phone?: string;
    email?: string;
    honorific?: string;
  }[];
  additionalGuestLimitOverride?: number | null;
  confirmDuplicate?: boolean;
};

type ReceptionDraft = { additionalGuestLimitOverride: number | null };

const HONORIFIC_SUGGESTIONS = ["Anh", "Chị", "Cô", "Chú", "Bác", "Vợ chồng"] as const;
const HONORIFIC_DATALIST = [
  "Anh",
  "Chị",
  "Cô",
  "Chú",
  "Bác",
  "Ông",
  "Bà",
  "Vợ chồng",
  "Em",
  "Gia đình",
] as const;

export function PlanningGuestCreateForm({
  groups,
  isWeddingWide,
  busy,
  capacity,
  capacityError,
  retryCapacity,
  saveError,
  saveFieldErrors,
  duplicateConflict,
  onDismissDuplicate,
  onOpenDuplicateCandidate,
  receptions,
  defaultReceptionId,
  fixedReceptionId,
  initialSide = "UNSPECIFIED",
  initialGroupId,
  onCancel,
  onSave,
}: {
  groups: { id: string; name: string }[];
  isWeddingWide: boolean;
  busy: boolean;
  capacity?: ManualGuestCapacity;
  capacityError: boolean;
  retryCapacity: () => void;
  saveError: string;
  saveFieldErrors?: Record<string, string[]>;
  duplicateConflict?: ApiLocalDuplicateConflict | null;
  onDismissDuplicate?: () => void;
  onOpenDuplicateCandidate?: (candidate: { partyId: string; guestId: string | null }) => void;
  receptions: Reception[];
  defaultReceptionId?: string;
  fixedReceptionId?: string;
  initialSide?: PlanningGuestCreate["side"];
  initialGroupId?: string | null;
  onCancel: () => void;
  onSave: (input: ManualGuestDraft, keepOpen?: boolean) => void;
}) {
  const { t } = useTranslation("guests");
  const honorificOptions = useId();
  const duplicateBannerRef = useRef<HTMLElement>(null);
  const [companionErrors, setCompanionErrors] = useState<
    Record<
      string,
      {
        name?: string;
        honorific?: string;
        phone?: string;
        email?: string;
        note?: string;
        dietaryNote?: string;
      }
    >
  >({});
  const schema = useMemo(
    () =>
      createPlanningGuestCreateSchema({
        nameRequired: t("planning.validation.nameRequired"),
        nameMax: t("planning.validation.nameMax"),
        honorificMax: t("planning.validation.honorificMax"),
        phoneMax: t("planning.validation.phoneMax"),
        phoneInvalid: t("planning.validation.phoneInvalid"),
        noteMax: t("planning.validation.noteMax"),
        emailInvalid: t("planning.validation.emailInvalid"),
        versionInvalid: t("planning.validation.versionInvalid"),
      }),
    [t],
  );
  const defaultGroupId =
    initialGroupId !== undefined
      ? initialGroupId
      : isWeddingWide
        ? (groups.find((g) => g.id === "OTHER")?.id ?? null)
        : groups.length === 1
          ? (groups[0]?.id ?? null)
          : null;

  const form = useForm<PlanningGuestCreate>({
    resolver: zodResolver(schema),
    defaultValues: {
      recipientName: "",
      honorific: "",
      side: initialSide,
      groupId: defaultGroupId,
      phone: "",
      note: "",
      dietaryNote: "",
      email: "",
    },
  });

  const [companions, setCompanions] = useState<
    {
      id: string;
      name: string;
      side?: string;
      group?: string;
      note?: string;
      dietaryNote?: string;
      phone?: string;
      email?: string;
      honorific?: string;
    }[]
  >([]);
  const [showQuotaDetails, setShowQuotaDetails] = useState(false);
  const [allocations, setAllocations] = useState<Record<string, ReceptionDraft>>(() => {
    const reception = receptions.find((item) => item.id === defaultReceptionId);
    return reception && isOpen(reception)
      ? {
          [reception.id]: {
            additionalGuestLimitOverride: null,
          },
        }
      : {};
  });

  const recipientName = useWatch({ control: form.control, name: "recipientName" });
  const watchedHonorific = useWatch({ control: form.control, name: "honorific" });
  const watchedPhone = useWatch({ control: form.control, name: "phone" });
  const watchedEmail = useWatch({ control: form.control, name: "email" });
  const watchedSide = useWatch({ control: form.control, name: "side" });
  const watchedGroupId = useWatch({ control: form.control, name: "groupId" });
  const lockedReception = fixedReceptionId
    ? receptions.find((item) => item.id === fixedReceptionId)
    : undefined;

  useEffect(() => {
    if (duplicateConflict && onDismissDuplicate) {
      onDismissDuplicate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Reset duplicate prompt whenever identity/contact/group fields change.
  }, [recipientName, watchedPhone, watchedEmail, watchedGroupId]);

  const namedCompanions = companions.filter((person) => person.name.trim());
  const orderedReceptions = [...receptions];

  // Backend capacity & quota only count actual Guest rows (never AdditionalGuestLimitOverride).
  const actualPlaces = Object.fromEntries(
    Object.keys(allocations).map((id) => [id, 1 + namedCompanions.length]),
  );
  // Total party size including explicit RSVP override is capped at 10 per reception.
  const totalWithAllowance = Object.fromEntries(
    Object.entries(allocations).map(([id, allocation]) => [
      id,
      (actualPlaces[id] ?? 1) + (allocation.additionalGuestLimitOverride ?? 0),
    ]),
  );

  const availability = manualGuestAvailability(capacity, actualPlaces);
  const invalidReceptionIds = Object.keys(allocations).filter(
    (id) => !receptions.some((reception) => reception.id === id && isOpen(reception)),
  );
  const hasReceptionCapacityError = Object.keys(allocations).some((id) => {
    const { localAfter } = availability.forReception(id);
    const overMaxGroup = (totalWithAllowance[id] ?? 0) > PARTY_RECEPTION_PLACES_LIMIT;
    return (
      overMaxGroup ||
      capacity?.receptionRemaining[id] === undefined ||
      (localAfter !== null && localAfter < 0)
    );
  });
  const cannotSave =
    busy ||
    !capacity ||
    capacityError ||
    !availability.total ||
    Boolean(availability.error) ||
    hasReceptionCapacityError ||
    invalidReceptionIds.length > 0;

  function removeReception(id: string) {
    setAllocations((current) =>
      Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)),
    );
  }

  function selectReception(reception: Reception, canAdd: number) {
    if (allocations[reception.id]) {
      removeReception(reception.id);
    } else if (canAdd > 0) {
      setAllocations({
        [reception.id]: {
          additionalGuestLimitOverride: null,
        },
      });
    }
  }

  function changeAllocation(id: string, change: Partial<ReceptionDraft>) {
    setAllocations((current) => {
      const existing = current[id];
      return existing ? { ...current, [id]: { ...existing, ...change } } : current;
    });
  }

  useEffect(() => {
    if (duplicateConflict) {
      duplicateBannerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [duplicateConflict]);

  useEffect(() => {
    if (!saveFieldErrors) return;
    const fieldMap: Record<string, keyof PlanningGuestCreate> = {
      recipientname: "recipientName",
      honorific: "honorific",
      phone: "phone",
      email: "email",
      side: "side",
      group: "groupId",
      groupid: "groupId",
      note: "note",
      dietarynote: "dietaryNote",
    };
    for (const [rawKey, messages] of Object.entries(saveFieldErrors)) {
      const target = fieldMap[rawKey.toLowerCase()];
      const firstMessage = messages.find(Boolean);
      if (target && firstMessage) {
        form.setError(target, { type: "server", message: firstMessage });
      }
    }
  }, [saveFieldErrors, form]);

  function validateCompanions(): boolean {
    const next: typeof companionErrors = {};
    let firstInvalidId: string | null = null;
    for (const person of companions) {
      const entry: (typeof companionErrors)[string] = {};
      const trimmedName = person.name.trim();
      if (!trimmedName) {
        entry.name = "Vui lòng nhập họ và tên khách đi cùng hoặc xóa dòng trống này.";
      } else if (hasFormulaPrefix(trimmedName)) {
        entry.name = "Họ và tên không được bắt đầu bằng =, +, @ hoặc -.";
      }
      if (person.honorific && hasFormulaPrefix(person.honorific)) {
        entry.honorific = "Xưng hô không được bắt đầu bằng =, +, @ hoặc -.";
      }
      if (person.phone?.trim() && !isValidGuestPhone(person.phone)) {
        entry.phone =
          "SĐT cần 7–15 chữ số, có thể có dấu + ở đầu, khoảng trắng, dấu chấm, gạch nối hoặc ngoặc.";
      }
      if (person.email?.trim() && !isValidGuestEmail(person.email)) {
        entry.email = "Email không hợp lệ (không chứa khoảng trắng và cần có tên miền hợp lệ).";
      }
      if (person.note && hasFormulaPrefix(person.note)) {
        entry.note = "Ghi chú không được bắt đầu bằng =, +, @ hoặc -.";
      }
      if ((person.dietaryNote?.trim().length ?? 0) > DIETARY_NOTE_MAX) {
        entry.dietaryNote = `Ghi chú ăn uống / dị ứng tối đa ${DIETARY_NOTE_MAX} ký tự.`;
      }
      if (Object.keys(entry).length > 0) {
        next[person.id] = entry;
        if (!firstInvalidId) firstInvalidId = person.id;
      }
    }
    setCompanionErrors(next);
    if (firstInvalidId) {
      window.setTimeout(() => {
        const el = document.querySelector<HTMLElement>(
          `[data-companion-id="${firstInvalidId}"] input`,
        );
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        el?.focus();
      }, 20);
      return false;
    }
    return true;
  }

  function submit(values: PlanningGuestCreate, confirmDuplicate = false, keepOpen = false) {
    if (cannotSave) return;
    if (!validateCompanions()) return;
    if (!isWeddingWide && !values.groupId) {
      form.setError("groupId", {
        type: "manual",
        message: t("planning.validation.groupRequired"),
      });
      return;
    }
    const profile = {
      ...values,
      honorific: values.honorific?.trim() || null,
      groupId: values.groupId || null,
      phone: values.phone?.trim() || null,
      note: values.note?.trim() || null,
      dietaryNote: values.dietaryNote?.trim() || null,
      email: values.email?.trim() || null,
    };
    const receptionId = Object.keys(allocations)[0];
    const namedCount = receptionId ? actualPlaces[receptionId] : undefined;
    const limitOverride = receptionId
      ? (allocations[receptionId]?.additionalGuestLimitOverride ?? null)
      : null;
    if (!receptionId || !namedCount) return;
    const cleanedCompanions = namedCompanions.map((person) => person.name.trim());
    onSave(
      {
        profile,
        receptionId,
        additionalGuestLimitOverride: limitOverride,
        ...(cleanedCompanions.length
          ? {
              companions: cleanedCompanions,
              memberDetails: namedCompanions.map((p) => ({
                fullName: p.name.trim(),
                phone: p.phone?.trim(),
                email: p.email?.trim(),
                honorific: p.honorific?.trim(),
                side: p.side ?? values.side ?? "UNSPECIFIED",
                group: p.group || values.groupId || (!isWeddingWide ? groups[0]?.id : "OTHER"),
                note: p.note?.trim(),
                dietaryNote: p.dietaryNote?.trim(),
              })),
            }
          : {}),
        ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
      },
      keepOpen,
    );
  }

  const autoDisplayName = [
    recipientName?.trim() || "Khách mời",
    ...namedCompanions.map((p) => p.name.trim()),
  ].join(" & ");

  const singleReception = lockedReception ?? orderedReceptions[0];
  const singleAllocation = singleReception ? allocations[singleReception.id] : undefined;
  const singleActual = singleReception ? (actualPlaces[singleReception.id] ?? 1) : 1;
  const singleTotalWithAllowance = singleReception
    ? (totalWithAllowance[singleReception.id] ?? singleActual)
    : singleActual;
  const singleAvailability = singleReception ? availability.forReception(singleReception.id) : null;

  return (
    <form
      noValidate
      className="flex min-h-full flex-col"
      onSubmit={form.handleSubmit((values) => submit(values, false, false))}
      aria-busy={busy}
    >
      <section className="space-y-3 px-4 py-4 sm:px-[1.65rem]">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <UserRound size={16} className="text-primary-hover" aria-hidden="true" /> Thông tin khách
          mời
        </h3>
        <fieldset disabled={busy} className="space-y-3">
          <div className="grid grid-cols-[minmax(5.75rem,1fr)_minmax(0,3fr)] gap-3">
            <FormField control={form.control} name="honorific" label={t("planning.honorific")}>
              {(field) => (
                <Input
                  {...field}
                  value={String(field.value ?? "")}
                  maxLength={50}
                  className="h-9 shadow-none"
                  list={honorificOptions}
                  placeholder="Anh/Chị…"
                />
              )}
            </FormField>
            <datalist id={honorificOptions}>
              {HONORIFIC_DATALIST.map((title) => (
                <option key={title} value={title} />
              ))}
            </datalist>
            <FormField control={form.control} name="recipientName" label="Họ và tên *">
              {(field) => (
                <Input
                  {...field}
                  value={String(field.value ?? "")}
                  maxLength={150}
                  required
                  className="h-9 shadow-none"
                  placeholder="Ví dụ Nguyễn Minh Anh"
                />
              )}
            </FormField>
          </div>
          <div className="-mt-1 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Gợi ý:</span>
            {HONORIFIC_SUGGESTIONS.map((title) => {
              const active =
                String(watchedHonorific ?? "")
                  .trim()
                  .toLowerCase() === title.toLowerCase();
              return (
                <button
                  key={title}
                  type="button"
                  onClick={() => form.setValue("honorific", title, { shouldDirty: true })}
                  className={`rounded-md border px-2 py-0.5 text-xs transition ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {title}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField control={form.control} name="phone" label={t("planning.phone")}>
              {(field) => (
                <Input
                  {...field}
                  value={String(field.value ?? "")}
                  type="tel"
                  maxLength={30}
                  className="h-9 shadow-none"
                  placeholder="09xx xxx xxx"
                />
              )}
            </FormField>
            <FormField control={form.control} name="email" label={t("planning.email")}>
              {(field) => (
                <Input
                  {...field}
                  value={String(field.value ?? "")}
                  type="email"
                  maxLength={254}
                  className="h-9 shadow-none"
                  placeholder="ten@example.com"
                />
              )}
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField control={form.control} name="side" label="Phía">
              {(field) => (
                <select
                  {...field}
                  value={String(field.value)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {(["BRIDE", "GROOM", "MUTUAL", "UNSPECIFIED"] as const).map((value) => (
                    <option key={value} value={value}>
                      {t(`planning.sideValues.${value}`)}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
            <FormField control={form.control} name="groupId" label="Mối quan hệ">
              {(field) => (
                <select
                  {...field}
                  value={String(field.value ?? "")}
                  onChange={(event) => field.onChange(event.currentTarget.value || null)}
                  required={!isWeddingWide}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {isWeddingWide && !groups.some((g) => g.id === "OTHER") && (
                    <option value="">Khác</option>
                  )}
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          </div>
        </fieldset>
        <details className="group pt-0.5 text-xs text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 [&::-webkit-details-marker]:hidden">
            <ChevronRight size={14} aria-hidden="true" className="group-open:rotate-90" /> Ghi chú
            &amp; ăn uống
          </summary>
          <div className="mt-2 space-y-2.5">
            <FormField control={form.control} name="note" label="Ghi chú nội bộ">
              {(field) => (
                <textarea
                  {...field}
                  value={String(field.value ?? "")}
                  maxLength={2000}
                  rows={2}
                  placeholder="Ví dụ cần chỗ ngồi gần lối đi"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground"
                />
              )}
            </FormField>
            <FormField control={form.control} name="dietaryNote" label="Ăn uống / dị ứng">
              {(field) => {
                const val = String(field.value ?? "");
                return (
                  <div className="space-y-1">
                    <Input
                      {...field}
                      value={val}
                      className={`h-9 text-foreground shadow-none ${
                        val.length > DIETARY_NOTE_MAX ? "border-red-500" : ""
                      }`}
                      placeholder="Ví dụ ăn chay, dị ứng hải sản…"
                    />
                    <div className="text-right text-[11px] tabular-nums text-muted-foreground">
                      <span
                        className={
                          val.length > DIETARY_NOTE_MAX ? "font-semibold text-red-600" : undefined
                        }
                      >
                        {val.length}/{DIETARY_NOTE_MAX}
                      </span>
                    </div>
                  </div>
                );
              }}
            </FormField>
          </div>
        </details>
      </section>

      {Boolean(Object.keys(allocations)[0]) && (
        <fieldset disabled={busy} className="space-y-3 border-t px-4 py-4 sm:px-[1.65rem]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <UsersRound size={16} className="text-primary-hover" aria-hidden="true" /> Khách đi
              chung nhóm
            </h3>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 px-2.5 text-xs"
              disabled={companions.length >= 11}
              onClick={() =>
                setCompanions((current) => [...current, { id: crypto.randomUUID(), name: "" }])
              }
            >
              <Plus className="size-3.5" aria-hidden="true" /> Thêm khách
            </Button>
          </div>
          {namedCompanions.length > 0 && (
            <p className="rounded-lg border bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground">
              Tên hiển thị nhóm (tự ghép từ tên khách): {autoDisplayName}
            </p>
          )}
          {companions.map((person, index) => {
            const cErr = companionErrors[person.id];
            const hasDetailErr = Boolean(
              cErr?.honorific || cErr?.phone || cErr?.email || cErr?.note || cErr?.dietaryNote,
            );
            return (
            <div
              key={person.id}
              data-companion-id={person.id}
              className="space-y-2 rounded-xl border bg-background p-2.5"
            >
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`Xưng hô khách ${index + 2}`}
                  placeholder="Xưng hô"
                  className="h-9 w-20 shrink-0 px-2 text-xs shadow-none"
                  list={honorificOptions}
                  value={person.honorific ?? ""}
                  maxLength={50}
                  onChange={(event) => {
                    const honorific = event.target.value;
                    setCompanions((current) =>
                      current.map((entry) =>
                        entry.id === person.id ? { ...entry, honorific } : entry,
                      ),
                    );
                  }}
                />
                <Input
                  aria-label={`Họ và tên khách ${index + 2}`}
                  aria-invalid={Boolean(cErr?.name) || undefined}
                  placeholder={`Họ và tên khách ${index + 2} *`}
                  className={`h-9 min-w-0 flex-1 shadow-none ${cErr?.name ? "border-red-500" : ""}`}
                  value={person.name}
                  maxLength={150}
                  onChange={(event) => {
                    const name = event.target.value;
                    setCompanions((current) =>
                      current.map((entry) => (entry.id === person.id ? { ...entry, name } : entry)),
                    );
                    if (cErr?.name) {
                      setCompanionErrors((prev) => ({
                        ...prev,
                        [person.id]: { ...prev[person.id], name: undefined },
                      }));
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 text-xs"
                  onClick={() => {
                    setCompanions((current) => current.filter((entry) => entry.id !== person.id));
                    setCompanionErrors((prev) => {
                      const next = { ...prev };
                      delete next[person.id];
                      return next;
                    });
                  }}
                >
                  Xóa
                </Button>
              </div>
              {cErr?.name && (
                <p role="alert" className="text-xs text-destructive">
                  {cErr.name}
                </p>
              )}
              <details
                open={hasDetailErr || undefined}
                className="group text-xs text-muted-foreground"
              >
                  <summary className="flex cursor-pointer list-none items-center gap-1 py-0.5 [&::-webkit-details-marker]:hidden">
                    <ChevronRight size={13} aria-hidden="true" className="group-open:rotate-90" />
                    Chi tiết liên hệ (mặc định kế thừa phía &amp; mối quan hệ)
                  </summary>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <Input
                        className={`h-8 text-xs shadow-none ${cErr?.phone ? "border-red-500" : ""}`}
                        type="tel"
                        placeholder="Số điện thoại"
                        aria-label={`Số điện thoại khách ${index + 2}`}
                        aria-invalid={Boolean(cErr?.phone) || undefined}
                        value={person.phone ?? ""}
                        maxLength={30}
                        onChange={(e) => {
                          const phone = e.target.value;
                          setCompanions((old) =>
                            old.map((item) => (item.id === person.id ? { ...item, phone } : item)),
                          );
                          if (cErr?.phone) {
                            setCompanionErrors((prev) => ({
                              ...prev,
                              [person.id]: { ...prev[person.id], phone: undefined },
                            }));
                          }
                        }}
                      />
                      {cErr?.phone && <p className="mt-0.5 text-[11px] text-destructive">{cErr.phone}</p>}
                    </div>
                    <div>
                      <Input
                        className={`h-8 text-xs shadow-none ${cErr?.email ? "border-red-500" : ""}`}
                        type="email"
                        placeholder="Email"
                        aria-label={`Email khách ${index + 2}`}
                        aria-invalid={Boolean(cErr?.email) || undefined}
                        value={person.email ?? ""}
                        maxLength={254}
                        onChange={(e) => {
                          const email = e.target.value;
                          setCompanions((old) =>
                            old.map((item) => (item.id === person.id ? { ...item, email } : item)),
                          );
                          if (cErr?.email) {
                            setCompanionErrors((prev) => ({
                              ...prev,
                              [person.id]: { ...prev[person.id], email: undefined },
                            }));
                          }
                        }}
                      />
                      {cErr?.email && <p className="mt-0.5 text-[11px] text-destructive">{cErr.email}</p>}
                    </div>
                    <select
                      aria-label={`Phía khách ${index + 2}`}
                      className="h-8 rounded-lg border border-input bg-background px-2 text-xs text-foreground"
                      value={person.side ?? watchedSide ?? "UNSPECIFIED"}
                      onChange={(e) => {
                        const side = e.target.value;
                        setCompanions((old) =>
                          old.map((item) => (item.id === person.id ? { ...item, side } : item)),
                        );
                      }}
                    >
                      {(["BRIDE", "GROOM", "MUTUAL", "UNSPECIFIED"] as const).map((v) => (
                        <option key={v} value={v}>
                          {t(`planning.sideValues.${v}`)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`Mối quan hệ khách ${index + 2}`}
                      className="h-8 rounded-lg border border-input bg-background px-2 text-xs text-foreground"
                      value={person.group ?? watchedGroupId ?? groups[0]?.id ?? "OTHER"}
                      onChange={(e) => {
                        const group = e.target.value;
                        setCompanions((old) =>
                          old.map((item) => (item.id === person.id ? { ...item, group } : item)),
                        );
                      }}
                    >
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    <div className="sm:col-span-2">
                      <Input
                        className={`h-8 text-xs shadow-none ${cErr?.note ? "border-red-500" : ""}`}
                        aria-label={`Ghi chú khách ${index + 2}`}
                        placeholder="Ghi chú nội bộ"
                        maxLength={2000}
                        value={person.note ?? ""}
                        onChange={(e) => {
                          const note = e.target.value;
                          setCompanions((old) =>
                            old.map((item) => (item.id === person.id ? { ...item, note } : item)),
                          );
                        }}
                      />
                      {cErr?.note && <p className="mt-0.5 text-[11px] text-destructive">{cErr.note}</p>}
                    </div>
                    <div className="space-y-0.5 sm:col-span-2">
                      <Input
                        className={`h-8 text-xs shadow-none ${
                          (person.dietaryNote?.length ?? 0) > DIETARY_NOTE_MAX || cErr?.dietaryNote
                            ? "border-red-500"
                            : ""
                        }`}
                        aria-label={`Ăn uống khách ${index + 2}`}
                        placeholder="Ăn uống / dị ứng (VD: ăn chay, dị ứng hải sản…)"
                        value={person.dietaryNote ?? ""}
                        onChange={(e) => {
                          const dietaryNote = e.target.value;
                          setCompanions((old) =>
                            old.map((item) =>
                              item.id === person.id ? { ...item, dietaryNote } : item,
                            ),
                          );
                        }}
                      />
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-destructive">{cErr?.dietaryNote ?? ""}</span>
                        <span
                          className={`tabular-nums ${
                            (person.dietaryNote?.length ?? 0) > DIETARY_NOTE_MAX
                              ? "font-semibold text-red-600"
                              : "text-muted-foreground"
                          }`}
                        >
                          {person.dietaryNote?.length ?? 0}/{DIETARY_NOTE_MAX}
                        </span>
                      </div>
                    </div>
                  </div>
                </details>
            </div>
            );
          })}
        </fieldset>
      )}

      <fieldset disabled={busy} className="space-y-3 border-t px-4 py-4 sm:px-[1.65rem]">
        <div className="flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <CalendarDays size={16} className="text-primary-hover" aria-hidden="true" />
            {lockedReception ? "Số khách & quyền thêm khi RSVP" : "Tiệc mời"}
          </h3>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-primary-hover tabular-nums">
            {availability.total} khách thực tế
          </span>
        </div>

        {capacityError ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-destructive">
              Chưa tải được sức chứa tiệc.
            </p>
            <Button type="button" size="sm" variant="outline" onClick={retryCapacity}>
              Thử lại
            </Button>
          </div>
        ) : (
          !capacity && (
            <p role="status" className="text-sm text-muted-foreground">
              Đang tải sức chứa tiệc…
            </p>
          )
        )}

        {!receptions.length && (
          <p className="text-sm text-muted-foreground">Hãy tạo tiệc trước khi thêm khách.</p>
        )}

        {lockedReception && singleReception && singleAllocation ? (
          <div className="space-y-3">
            <div className="space-y-2.5 rounded-xl border bg-background p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 text-xs">
                  <p className="text-sm font-medium">Hạn mức tự thêm người khi RSVP</p>
                  <p className="text-muted-foreground">
                    {singleAllocation.additionalGuestLimitOverride === null
                      ? "Đang theo cài đặt chung của tiệc (chưa trừ sức chứa lúc tạo)."
                      : "Thiết lập riêng cho thiệp này — đè mức chung của tiệc (chưa trừ sức chứa lúc tạo)."}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    changeAllocation(singleReception.id, {
                      additionalGuestLimitOverride:
                        singleAllocation.additionalGuestLimitOverride === null ? 1 : null,
                    })
                  }
                >
                  {singleAllocation.additionalGuestLimitOverride === null
                    ? "Thiết lập riêng"
                    : "Dùng theo tiệc"}
                </Button>
              </div>
              {singleAllocation.additionalGuestLimitOverride !== null && (
                <div className="flex items-center justify-between gap-2 border-t pt-2">
                  <span className="text-xs text-muted-foreground">
                    Số người tự thêm tối đa (tổng nhóm ≤ {PARTY_RECEPTION_PLACES_LIMIT})
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="size-8 rounded-full p-0"
                      aria-label="Bớt quyền thêm khi RSVP"
                      disabled={singleAllocation.additionalGuestLimitOverride === 0}
                      onClick={() =>
                        changeAllocation(singleReception.id, {
                          additionalGuestLimitOverride:
                            (singleAllocation.additionalGuestLimitOverride ?? 0) - 1,
                        })
                      }
                    >
                      −
                    </Button>
                    <span className="min-w-4 text-center text-sm font-semibold tabular-nums">
                      {singleAllocation.additionalGuestLimitOverride}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="size-8 rounded-full p-0"
                      aria-label="Tăng quyền thêm khi RSVP"
                      disabled={
                        !capacity ||
                        capacityError ||
                        !isOpen(singleReception) ||
                        singleTotalWithAllowance >= PARTY_RECEPTION_PLACES_LIMIT
                      }
                      onClick={() =>
                        changeAllocation(singleReception.id, {
                          additionalGuestLimitOverride:
                            (singleAllocation.additionalGuestLimitOverride ?? 0) + 1,
                        })
                      }
                    >
                      +
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {capacity && (
              <div
                aria-live="polite"
                className="space-y-2 rounded-xl border bg-muted/60 px-3.5 py-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm text-primary-hover tabular-nums">
                      {singleActual} khách thực tế
                    </strong>
                    {singleAvailability && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
                          (singleAvailability.localAfter !== null &&
                            singleAvailability.localAfter < 0) ||
                          singleTotalWithAllowance > PARTY_RECEPTION_PLACES_LIMIT
                            ? "bg-destructive/10 text-destructive"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {(singleAvailability.localAfter !== null &&
                          singleAvailability.localAfter < 0) ||
                        singleTotalWithAllowance > PARTY_RECEPTION_PLACES_LIMIT
                          ? "Vượt giới hạn!"
                          : `Tiệc còn ${formatRemaining(singleAvailability.localAfter)}`}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="text-xs font-medium text-muted-foreground underline underline-offset-2"
                    onClick={() => setShowQuotaDetails((open) => !open)}
                  >
                    {showQuotaDetails ? "Thu gọn" : "Chi tiết"}
                  </button>
                </div>
                {singleAllocation.additionalGuestLimitOverride !== null && (
                  <p className="text-xs text-muted-foreground">
                    Thiết lập riêng khi RSVP: tối đa +{singleAllocation.additionalGuestLimitOverride}{" "}
                    người (chưa trừ vào sức chứa tiệc lúc tạo).
                  </p>
                )}
                {showQuotaDetails && (
                  <div className="space-y-1 border-t pt-2 text-xs">
                    <div className="flex justify-between tabular-nums">
                      <span className="text-muted-foreground">Hạn mức gói dùng chung</span>
                      <span className="font-semibold">
                        {availability.planAfter === null
                          ? "Không giới hạn"
                          : `${Math.max(0, availability.planAfter)}/${Math.max(0, capacity.planRemaining ?? 0)} còn lại`}
                      </span>
                    </div>
                    <div className="flex justify-between text-muted-foreground tabular-nums">
                      <span>Sức chứa toàn đám cưới</span>
                      <span>còn {formatRemaining(availability.weddingAfter)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground tabular-nums">
                      <span>Giới hạn mỗi nhóm / tiệc</span>
                      <span>
                        {singleTotalWithAllowance} / {PARTY_RECEPTION_PLACES_LIMIT} khách
                      </span>
                    </div>
                  </div>
                )}
                {singleTotalWithAllowance > PARTY_RECEPTION_PLACES_LIMIT && (
                  <p className="text-xs font-medium text-destructive">
                    Mỗi nhóm tối đa {PARTY_RECEPTION_PLACES_LIMIT} khách tại một tiệc.
                  </p>
                )}
                {availability.error && (
                  <p className="text-xs font-medium text-destructive">{availability.error}</p>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {capacity && (
              <div aria-live="polite" className="space-y-1 rounded-lg bg-muted px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>Hạn mức gói dùng chung</span>
                  <span className="tabular-nums">
                    {availability.planAfter === null
                      ? "Không giới hạn"
                      : `${Math.max(0, availability.planAfter)}/${Math.max(0, capacity.planRemaining ?? 0)} còn lại`}
                  </span>
                </div>
                <p className="text-muted-foreground">
                  Đang tạo {availability.total} khách thực tế · Sức chứa đám cưới còn{" "}
                  {formatRemaining(availability.weddingAfter)}
                </p>
                {availability.error && <p className="text-destructive">{availability.error}</p>}
              </div>
            )}
            {orderedReceptions.map((reception) => {
              const allocation = allocations[reception.id];
              const { localAfter, canAdd, reason } = availability.forReception(reception.id);
              const open = isOpen(reception);
              const enabled = Boolean(capacity) && !capacityError && open;
              const canSelect = allocation
                ? canAdd
                : manualGuestAvailability(capacity, {}).forReception(reception.id).canAdd;
              const totalInRec = totalWithAllowance[reception.id] ?? 0;
              return (
                <section
                  key={reception.id}
                  className={`rounded-[0.625rem] border px-2.5 py-2.5 ${allocation ? "border-primary/65" : ""}`}
                >
                  <label className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2">
                    <input
                      type="radio"
                      name="manual-reception"
                      className="mt-0.5"
                      checked={Boolean(allocation)}
                      disabled={
                        (!allocation && (!enabled || canSelect === 0)) ||
                        (Boolean(fixedReceptionId) && Boolean(allocation) && open)
                      }
                      onChange={() => selectReception(reception, canSelect)}
                    />
                    <span>
                      <strong className="block text-[0.8125rem] font-semibold">
                        {reception.name}
                      </strong>
                      {capacity && reception.id in capacity.receptionRemaining && (
                        <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
                          Sức chứa riêng còn {formatRemaining(localAfter)}
                        </span>
                      )}
                      {capacity && (enabled ? reason : !open ? "Tiệc đã kết thúc." : "") && (
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {enabled ? reason : !open ? "Tiệc đã kết thúc." : ""}
                        </span>
                      )}
                    </span>
                    {allocation && (
                      <strong className="pt-0.5 text-xs text-primary-hover tabular-nums">
                        {actualPlaces[reception.id]} khách
                      </strong>
                    )}
                  </label>
                  {allocation && (
                    <div className="mt-2.5 space-y-1.5 border-t pt-2.5 text-[0.8125rem]">
                      {namedCompanions.map((person) => (
                        <div key={person.id} className="flex min-h-6 items-center gap-2 text-muted-foreground">
                          <Check size={14} className="text-primary" aria-hidden="true" />
                          <span>{person.name}</span>
                        </div>
                      ))}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2">
                        <div className="text-xs">
                          <p className="font-medium">Hạn mức tự thêm khi RSVP</p>
                          <p className="text-muted-foreground">
                            {allocation.additionalGuestLimitOverride === null
                              ? "Theo cài đặt tiệc"
                              : "Thiết lập riêng (chưa trừ sức chứa lúc tạo)"}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[11px]"
                            onClick={() =>
                              changeAllocation(reception.id, {
                                additionalGuestLimitOverride:
                                  allocation.additionalGuestLimitOverride === null ? 1 : null,
                              })
                            }
                          >
                            {allocation.additionalGuestLimitOverride === null
                              ? "Thiết lập riêng"
                              : "Theo tiệc"}
                          </Button>
                          {allocation.additionalGuestLimitOverride !== null && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="size-6 rounded-full p-0"
                                aria-label={`Bớt quyền thêm khi RSVP · ${reception.name}`}
                                disabled={allocation.additionalGuestLimitOverride === 0}
                                onClick={() =>
                                  changeAllocation(reception.id, {
                                    additionalGuestLimitOverride:
                                      (allocation.additionalGuestLimitOverride ?? 0) - 1,
                                  })
                                }
                              >
                                −
                              </Button>
                              <span className="min-w-2 text-center text-xs tabular-nums">
                                {allocation.additionalGuestLimitOverride}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="size-6 rounded-full p-0"
                                aria-label={`Tăng quyền thêm khi RSVP · ${reception.name}`}
                                disabled={!enabled || totalInRec >= PARTY_RECEPTION_PLACES_LIMIT}
                                onClick={() =>
                                  changeAllocation(reception.id, {
                                    additionalGuestLimitOverride:
                                      (allocation.additionalGuestLimitOverride ?? 0) + 1,
                                  })
                                }
                              >
                                +
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {invalidReceptionIds
          .filter((id) => !receptions.some((reception) => reception.id === id))
          .map((id) => (
            <div key={id} className="flex flex-wrap items-center gap-2 text-sm">
              <p role="alert" className="text-destructive">
                Một tiệc đã chọn không còn khả dụng.
              </p>
              <Button type="button" size="sm" variant="outline" onClick={() => removeReception(id)}>
                Bỏ tiệc
              </Button>
            </div>
          ))}
      </fieldset>

      {duplicateConflict && (
        <section
          ref={duplicateBannerRef}
          role="alert"
          data-duplicate-warning=""
          className="mx-4 mb-16 space-y-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 sm:mx-[1.65rem]"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                Có nhóm trùng tên và thông tin liên hệ trong {duplicateConflict.receptionName}
              </p>
              <p className="text-amber-900/90">
                Kiểm tra hồ sơ hiện có bên dưới để tránh mời trùng, hoặc xác nhận vẫn tạo nhóm
                riêng.
              </p>
            </div>
          </div>
          {duplicateConflict.candidates.length > 0 && (
            <ul className="space-y-1.5 rounded-lg border border-amber-200 bg-white/80 p-2.5">
              {duplicateConflict.candidates.map((candidate) => (
                <li
                  key={candidate.partyId}
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {candidate.recipientName} ·{" "}
                      {groupLabels[candidate.group as keyof typeof groupLabels] ?? candidate.group}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {[candidate.phone, candidate.email].filter(Boolean).join(" · ") ||
                        "Chưa có liên hệ"}
                      {candidate.conflictingFields.length > 0 &&
                        " · Liên hệ còn lại khác với thông tin đang nhập"}
                    </p>
                  </div>
                  {onOpenDuplicateCandidate && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() =>
                        onOpenDuplicateCandidate({
                          partyId: candidate.partyId,
                          guestId: candidate.guestId,
                        })
                      }
                    >
                      Xem hồ sơ
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            {onDismissDuplicate && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                disabled={busy}
                onClick={onDismissDuplicate}
              >
                Quay lại sửa
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              disabled={cannotSave}
              onClick={() => void form.handleSubmit((values) => submit(values, true, false))()}
            >
              Vẫn tạo riêng
            </Button>
          </div>
        </section>
      )}
      {saveError && !duplicateConflict && (
        <p role="alert" className="px-4 pb-3 text-sm text-destructive sm:px-[1.65rem]">
          {saveError}
        </p>
      )}
      <div className="sticky bottom-0 z-10 mt-auto flex flex-wrap items-center justify-end gap-2 border-t bg-card px-4 py-3 sm:px-[1.65rem]">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          onClick={onCancel}
          disabled={busy}
        >
          {t("planning.cancel")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          disabled={cannotSave}
          onClick={() => void form.handleSubmit((values) => submit(values, false, true))()}
        >
          Lưu &amp; thêm tiếp
        </Button>
        <Button type="submit" size="sm" className="h-8 text-xs" disabled={cannotSave}>
          <Check className="size-3.5" aria-hidden="true" />
          {busy ? t("planning.creating") : "Lưu"}
        </Button>
      </div>
    </form>
  );
}

function formatRemaining(remaining: number | null) {
  return remaining === null ? "không giới hạn" : `${Math.max(0, remaining)} chỗ`;
}

function isOpen(reception: Reception) {
  return (
    reception.status === "ACTIVE" &&
    (!reception.endsAt || Date.parse(reception.endsAt) > Date.now())
  );
}
