"use client";

import { useEffect, useId, useMemo, useState } from "react";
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
  type ManualGuestInvitations,
  type PlanningGuestCreate,
} from "../api/planning.api";
import { manualGuestAvailability } from "../utils/manual-guest-availability";

export type ManualGuestDraft = {
  profile: PlanningGuestCreate;
  receptionId?: string;
  invitations?: ManualGuestInvitations;
  companions?: string[];
  memberDetails?: {
    fullName: string;
    side?: string;
    group?: string;
    note?: string;
    phone?: string;
    email?: string;
    honorific?: string;
  }[];
  confirmDuplicate?: boolean;
};

type ReceptionDraft = { companionIds: string[]; unnamedPlaces: number };

export function PlanningGuestCreateForm({
  groups,
  isWeddingWide,
  busy,
  capacity,
  capacityError,
  retryCapacity,
  saveError,
  duplicateConflict,
  onDismissDuplicate,
  onOpenDuplicateCandidate,
  receptions,
  defaultReceptionId,
  fixedReceptionId,
  allowMultiple,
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
  duplicateConflict?: ApiLocalDuplicateConflict | null;
  onDismissDuplicate?: () => void;
  onOpenDuplicateCandidate?: (candidate: { partyId: string; guestId: string | null }) => void;
  receptions: Reception[];
  defaultReceptionId?: string;
  fixedReceptionId?: string;
  allowMultiple: boolean;
  onCancel: () => void;
  onSave: (input: ManualGuestDraft) => void;
}) {
  const { t } = useTranslation("guests");
  const honorificOptions = useId();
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
        expectedPeopleMin: t("planning.validation.expectedPeopleMin"),
        expectedPeopleMax: t("planning.validation.expectedPeopleMax"),
      }),
    [t],
  );
  const form = useForm<PlanningGuestCreate>({
    resolver: zodResolver(schema),
    defaultValues: {
      recipientName: "",
      honorific: "",
      expectedPeople: 1,
      side: "UNSPECIFIED",
      groupId: !isWeddingWide && groups.length === 1 ? (groups[0]?.id ?? null) : null,
      phone: "",
      note: "",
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
      phone?: string;
      email?: string;
      honorific?: string;
    }[]
  >([]);
  const [allocations, setAllocations] = useState<Record<string, ReceptionDraft>>(() => {
    const reception = receptions.find((item) => item.id === defaultReceptionId);
    return reception && isOpen(reception)
      ? {
          [reception.id]: {
            companionIds: [],
            unnamedPlaces: (reception.defaultPartySlots ?? 1) - 1,
          },
        }
      : {};
  });
  const recipientName = useWatch({ control: form.control, name: "recipientName" });
  const watchedPhone = useWatch({ control: form.control, name: "phone" });
  const watchedEmail = useWatch({ control: form.control, name: "email" });
  const watchedGroupId = useWatch({ control: form.control, name: "groupId" });
  const singleScopedMode = !allowMultiple;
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
  const places = Object.fromEntries(
    Object.entries(allocations).map(([id, allocation]) => [
      id,
      1 +
        allocation.unnamedPlaces +
        namedCompanions.filter((person) =>
          singleScopedMode ? true : allocation.companionIds.includes(person.id),
        ).length,
    ]),
  );
  const availability = manualGuestAvailability(capacity, places);
  const invalidReceptionIds = Object.keys(allocations).filter(
    (id) => !receptions.some((reception) => reception.id === id && isOpen(reception)),
  );
  const hasReceptionCapacityError = Object.keys(allocations).some((id) => {
    const { localAfter } = availability.forReception(id);
    return (
      capacity?.receptionRemaining[id] === undefined || (localAfter !== null && localAfter < 0)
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
      setAllocations((current) => ({
        ...(allowMultiple ? current : {}),
        [reception.id]: {
          companionIds: [],
          unnamedPlaces: Math.min(reception.defaultPartySlots ?? 1, canAdd) - 1,
        },
      }));
    }
  }

  function changeAllocation(id: string, change: Partial<ReceptionDraft>) {
    setAllocations((current) => {
      const existing = current[id];
      return existing ? { ...current, [id]: { ...existing, ...change } } : current;
    });
  }

  function resetAllocations() {
    const reception = receptions.find((item) => item.id === defaultReceptionId);
    const remaining = reception
      ? manualGuestAvailability(capacity, {}).forReception(reception.id).canAdd
      : 0;
    setAllocations(
      reception && isOpen(reception) && remaining > 0
        ? {
            [reception.id]: {
              companionIds: [],
              unnamedPlaces: Math.min(reception.defaultPartySlots ?? 1, remaining) - 1,
            },
          }
        : {},
    );
  }

  function submit(values: PlanningGuestCreate, confirmDuplicate = false) {
    if (cannotSave || companions.length !== namedCompanions.length) return;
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
      email: values.email?.trim() || null,
    };
    const receptionId = Object.keys(allocations)[0];
    const expectedPeople = receptionId ? places[receptionId] : undefined;
    if (!receptionId || !expectedPeople) return;
    if (!allowMultiple) {
      const cleanedCompanions = namedCompanions.map((person) => person.name.trim());
      onSave({
        profile: { ...profile, expectedPeople },
        receptionId,
        ...(cleanedCompanions.length
          ? {
              companions: cleanedCompanions,
              memberDetails: namedCompanions.map((p) => ({
                fullName: p.name.trim(),
                phone: p.phone?.trim(),
                email: p.email?.trim(),
                honorific: p.honorific?.trim(),
                side: p.side ?? "UNSPECIFIED",
                group: p.group || (!isWeddingWide ? groups[0]?.id : "OTHER"),
                note: p.note?.trim(),
              })),
            }
          : {}),
        ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
      });
      return;
    }
    onSave({
      profile,
      invitations: {
        companions: namedCompanions.map((person) => person.name.trim()),
        receptions: Object.entries(allocations).map(([id, allocation]) => ({
          receptionId: id,
          unnamedPlaces: allocation.unnamedPlaces,
          companionIndexes: namedCompanions.flatMap((person, index) =>
            allocation.companionIds.includes(person.id) ? [index] : [],
          ),
        })),
      },
      ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
    });
  }

  return (
    <form
      className="flex min-h-full flex-col"
      onSubmit={form.handleSubmit((values) => submit(values, false))}
      aria-busy={busy}
    >
      <section className="space-y-3 px-4 py-4 sm:px-[1.65rem]">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <UserRound size={16} className="text-primary-hover" aria-hidden="true" /> Thông tin khách
          mời
        </h3>
        <fieldset disabled={busy} className="grid grid-cols-2 gap-3">
          <div className="col-span-2 grid grid-cols-[minmax(5.75rem,1fr)_minmax(0,3fr)] gap-3">
            <FormField control={form.control} name="honorific" label={t("planning.honorific")}>
              {(field) => (
                <Input
                  {...field}
                  value={String(field.value ?? "")}
                  maxLength={50}
                  className="h-9 shadow-none"
                  list={honorificOptions}
                  placeholder="Chọn"
                />
              )}
            </FormField>
            <datalist id={honorificOptions}>
              {["Anh", "Chị", "Cô", "Chú", "Bác"].map((title) => (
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
          <FormField control={form.control} name="side" label={t("planning.side")}>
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
          <FormField control={form.control} name="groupId" label={t("planning.group")}>
            {(field) => (
              <select
                {...field}
                value={String(field.value ?? "")}
                onChange={(event) => field.onChange(event.currentTarget.value || null)}
                required={!isWeddingWide}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {isWeddingWide && <option value="">{t("planning.noGroup")}</option>}
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            )}
          </FormField>
        </fieldset>
        <details className="group pt-0.5 text-xs text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-1 rounded focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <ChevronRight size={14} aria-hidden="true" className="group-open:rotate-90" /> Ghi chú
            nội bộ
          </summary>
          <div className="mt-2">
            <FormField control={form.control} name="note" label={t("planning.note")}>
              {(field) => (
                <textarea
                  {...field}
                  value={String(field.value ?? "")}
                  maxLength={2000}
                  rows={2}
                  placeholder="Ví dụ cần chỗ ngồi gần lối đi"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              )}
            </FormField>
          </div>
        </details>
      </section>
      {(allowMultiple || Boolean(Object.keys(allocations)[0])) && (
        <fieldset disabled={busy} className="space-y-3 border-t px-4 py-4 sm:px-[1.65rem]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <UsersRound size={16} className="text-primary-hover" /> Nhận chung thiệp
            </h3>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 px-2.5 text-xs"
              disabled={companions.length >= (singleScopedMode ? 11 : 49)}
              onClick={() =>
                setCompanions((current) => [...current, { id: crypto.randomUUID(), name: "" }])
              }
            >
              <Plus className="size-3.5" aria-hidden="true" /> Thêm thành viên
            </Button>
          </div>
          {companions.map((person, index) => (
            <div key={person.id} className="space-y-1">
              <p className="text-xs font-medium">Thành viên {index + 2}</p>
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`Họ và tên người đi cùng ${index + 1}`}
                  placeholder="Họ và tên người đi cùng"
                  className="h-9 shadow-none"
                  value={person.name}
                  maxLength={150}
                  required
                  onChange={(event) => {
                    const name = event.target.value;
                    setCompanions((current) =>
                      current.map((entry) => (entry.id === person.id ? { ...entry, name } : entry)),
                    );
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    setCompanions((current) => current.filter((entry) => entry.id !== person.id));
                    setAllocations((current) =>
                      Object.fromEntries(
                        Object.entries(current).map(([id, entry]) => [
                          id,
                          {
                            ...entry,
                            companionIds: entry.companionIds.filter(
                              (member) => member !== person.id,
                            ),
                          },
                        ]),
                      ),
                    );
                  }}
                >
                  Xóa
                </Button>
              </div>
              {singleScopedMode && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(["honorific", "phone", "email"] as const).map((key, i) => (
                    <Input
                      key={key}
                      className="h-9"
                      type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
                      placeholder={["Danh xưng", "Số điện thoại", "Email"][i]}
                      aria-label={
                        ["Danh xưng", "Số điện thoại", "Email"][i] + " thành viên " + (index + 2)
                      }
                      value={person[key] ?? ""}
                      maxLength={[50, 30, 254][i]}
                      onChange={(e) => {
                        const value = e.target.value;
                        setCompanions((old) =>
                          old.map((item) =>
                            item.id === person.id ? { ...item, [key]: value } : item,
                          ),
                        );
                      }}
                    />
                  ))}
                  {(["side", "group"] as const).map((k) => (
                    <select
                      key={k}
                      aria-label={
                        (k === "side" ? "Phía khách mời" : "Mối quan hệ") +
                        " thành viên " +
                        (index + 2)
                      }
                      className="h-9 rounded-lg border border-input bg-background px-2 text-sm"
                      value={
                        person[k] ??
                        (k === "side" ? "UNSPECIFIED" : isWeddingWide ? "OTHER" : groups[0]?.id)
                      }
                      onChange={(e) => {
                        const value = e.target.value;
                        setCompanions((old) =>
                          old.map((item) =>
                            item.id === person.id ? { ...item, [k]: value } : item,
                          ),
                        );
                      }}
                    >
                      {k === "side"
                        ? (["BRIDE", "GROOM", "MUTUAL", "UNSPECIFIED"] as const).map((v) => (
                            <option key={v} value={v}>
                              {t(`planning.sideValues.${v}`)}
                            </option>
                          ))
                        : groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                    </select>
                  ))}
                  <Input
                    aria-label={"Ghi chú thành viên " + (index + 2)}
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
                </div>
              )}
            </div>
          ))}
        </fieldset>
      )}
      <fieldset disabled={busy} className="space-y-2.5 border-t px-4 py-4 sm:px-[1.65rem]">
        <div className="flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <CalendarDays size={16} className="text-primary-hover" aria-hidden="true" />{" "}
            {lockedReception ? `Suất mời · ${lockedReception.name}` : "Tiệc mời"}
          </h3>
          <span className="text-xs text-muted-foreground">
            {namedCompanions.length + 1} thành viên
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {lockedReception
            ? "Tổng số người gồm thành viên đã nhập và người đi cùng."
            : "Chọn buổi tiệc và số suất mời cho nhóm khách này."}
        </p>
        {capacityError ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-destructive">
              Chưa tải được hạn mức cấp suất.
            </p>
            <Button type="button" size="sm" variant="outline" onClick={retryCapacity}>
              Thử lại
            </Button>
          </div>
        ) : (
          !capacity && (
            <p role="status" className="text-sm text-muted-foreground">
              Đang tải hạn mức cấp suất…
            </p>
          )
        )}
        {capacity && (
          <div aria-live="polite" className="space-y-1.5 rounded-lg bg-muted px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs font-semibold">
              <p>Hạn mức gói dùng chung</p>
              <p className="tabular-nums">
                {availability.planAfter === null
                  ? "Không giới hạn"
                  : `${Math.max(0, availability.planAfter)}/${Math.max(0, capacity.planRemaining ?? 0)} suất còn lại`}
              </p>
            </div>
            {capacity.planRemaining !== null && (
              <progress
                aria-label="Quota dùng trong bản nháp"
                max={Math.max(1, capacity.planRemaining)}
                value={Math.min(availability.total, Math.max(1, capacity.planRemaining))}
              />
            )}
            <p className="text-xs text-muted-foreground">
              Đang cấp {availability.total} suất · Sức chứa đám cưới còn{" "}
              {formatRemaining(availability.weddingAfter)}
            </p>
            {availability.error && <p className="text-xs text-destructive">{availability.error}</p>}
          </div>
        )}
        {!receptions.length && (
          <p className="text-sm text-muted-foreground">Hãy tạo tiệc trước khi cấp suất.</p>
        )}
        {orderedReceptions.map((reception) => {
          const allocation = allocations[reception.id];
          const { localAfter, canAdd, reason } = availability.forReception(reception.id);
          const open = isOpen(reception);
          const enabled = Boolean(capacity) && !capacityError && open;
          const canSelect =
            allowMultiple || allocation
              ? canAdd
              : manualGuestAvailability(capacity, {}).forReception(reception.id).canAdd;
          const blockReason = enabled
            ? reason
            : capacity && !open
              ? "Tiệc đã kết thúc hoặc không còn khả dụng."
              : "";
          return (
            <section
              key={reception.id}
              className={`rounded-[0.625rem] border px-2.5 py-2.5 ${allocation ? "border-primary/65" : ""}`}
            >
              <label className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2">
                {!lockedReception ? (
                  <input
                    type={allowMultiple ? "checkbox" : "radio"}
                    name={allowMultiple ? undefined : "manual-reception"}
                    className="mt-0.5"
                    checked={Boolean(allocation)}
                    disabled={
                      (!allocation && (!enabled || canSelect === 0)) ||
                      (Boolean(fixedReceptionId) && Boolean(allocation) && open)
                    }
                    onChange={() => selectReception(reception, canSelect)}
                  />
                ) : (
                  <span aria-hidden="true" className="mt-1 size-2 rounded-full bg-primary" />
                )}
                <span>
                  <strong className="block text-[0.8125rem] font-semibold">{reception.name}</strong>
                  {capacity && reception.id in capacity.receptionRemaining && (
                    <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
                      <span className="block">
                        Sức chứa riêng còn {formatRemaining(localAfter)}
                      </span>
                      <span className={enabled && canAdd > 0 ? "block text-foreground" : "block"}>
                        Có thể cấp thêm {enabled ? canAdd : 0} suất
                      </span>
                    </span>
                  )}
                  {capacity && blockReason && (
                    <span className="mt-1 block text-xs text-muted-foreground">{blockReason}</span>
                  )}
                </span>
                {allocation && (
                  <strong className="pt-0.5 text-xs text-primary-hover tabular-nums">
                    {places[reception.id]} suất
                  </strong>
                )}
              </label>
              {allocation &&
                (!open || !(reception.id in (capacity?.receptionRemaining ?? {}))) &&
                capacity && (
                  <Button
                    className="mt-2"
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => removeReception(reception.id)}
                  >
                    Bỏ tiệc
                  </Button>
                )}
              {allocation && (
                <div className="mt-2.5 space-y-1.5 border-t pt-2.5 text-[0.8125rem]">
                  <label className="flex min-h-6 items-center gap-2">
                    <input type="checkbox" checked disabled /> {recipientName.trim() || "Khách mời"}
                  </label>
                  {namedCompanions.map((person) => {
                    const checked = singleScopedMode || allocation.companionIds.includes(person.id);
                    return (
                      <label key={person.id} className="flex min-h-6 items-center gap-2">
                        <input
                          type="checkbox"
                          className="accent-primary"
                          checked={checked}
                          disabled={singleScopedMode || (!checked && (!enabled || canAdd === 0))}
                          onChange={() => {
                            if (singleScopedMode) return;
                            changeAllocation(reception.id, {
                              companionIds: checked
                                ? allocation.companionIds.filter((id) => id !== person.id)
                                : [...allocation.companionIds, person.id],
                            });
                          }}
                        />
                        {person.name}
                        {singleScopedMode && (
                          <span className="ml-auto text-xs text-muted-foreground">Đi cùng</span>
                        )}
                      </label>
                    );
                  })}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
                    <div className="text-xs">
                      <p className="font-medium">Người đi cùng được đăng ký thêm</p>
                      <p className="text-muted-foreground">Khách bổ sung tên khi RSVP</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="size-6 rounded-full p-0"
                        aria-label={`Bớt người đi cùng · ${reception.name}`}
                        disabled={allocation.unnamedPlaces === 0}
                        onClick={() =>
                          changeAllocation(reception.id, {
                            unnamedPlaces: allocation.unnamedPlaces - 1,
                          })
                        }
                      >
                        −
                      </Button>
                      <span className="min-w-2 text-center text-xs tabular-nums">
                        {allocation.unnamedPlaces}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="size-6 rounded-full p-0"
                        aria-label={`Thêm người đi cùng · ${reception.name}`}
                        disabled={!enabled || canAdd === 0}
                        onClick={() =>
                          changeAllocation(reception.id, {
                            unnamedPlaces: allocation.unnamedPlaces + 1,
                          })
                        }
                      >
                        +
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          );
        })}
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
        <div className="mt-2 flex items-center justify-between gap-3 border-t pt-2.5">
          <strong className="text-sm text-primary-hover" aria-live="polite">
            {availability.total} suất mời
          </strong>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={resetAllocations}
          >
            Đặt lại
          </Button>
        </div>
      </fieldset>
      {duplicateConflict && (
        <section
          role="alert"
          data-duplicate-warning=""
          className="mx-4 mb-3 space-y-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 sm:mx-[1.65rem]"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                Có nhóm trùng tên và thông tin liên hệ trong {duplicateConflict.receptionName}
              </p>
              <p className="text-amber-900/90">
                Kiểm tra hồ sơ hiện có bên dưới để tránh mời trùng, hoặc xác nhận vẫn tạo nhóm khách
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
              onClick={() => void form.handleSubmit((values) => submit(values, true))()}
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
        <Button type="submit" size="sm" className="h-8 text-xs" disabled={cannotSave}>
          <Check className="size-3.5" aria-hidden="true" />
          {busy ? t("planning.creating") : "Lưu"}
        </Button>
      </div>
    </form>
  );
}

function formatRemaining(remaining: number | null) {
  return remaining === null ? "không giới hạn" : `${Math.max(0, remaining)} suất`;
}

function isOpen(reception: Reception) {
  return (
    reception.status === "ACTIVE" &&
    (!reception.endsAt || Date.parse(reception.endsAt) > Date.now())
  );
}
