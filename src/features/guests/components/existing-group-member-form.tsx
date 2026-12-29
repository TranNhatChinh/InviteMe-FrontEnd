"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Search, UserPlus } from "lucide-react";
import type { ApiClient } from "@/core/api/api-client";
import { ApiError } from "@/core/api/api-error";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  createPartyMember,
  groupLabels,
  listWeddingGuests,
  sideLabels,
  type WeddingGuestRow,
} from "../api/planning.api";
import { DIETARY_NOTE_MAX, PARTY_RECEPTION_PLACES_LIMIT } from "../utils/party-limits";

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

function displayGroupTitle(row: WeddingGuestRow) {
  if (row.members.length > 2) {
    return `${row.members
      .slice(0, 2)
      .map((m) => m.fullName)
      .join(" & ")} +${row.members.length - 2}`;
  }
  return row.recipientName;
}

export function ExistingGroupMemberForm({
  api,
  weddingId,
  receptionId,
  groups,
  onCancel,
  onSaved,
}: {
  api: ApiClient;
  weddingId: string;
  receptionId?: string;
  groups: { id: string; name: string }[];
  onCancel: () => void;
  onSaved: (
    result: { partyId: string; fullName: string; groupLabel: string },
    keepOpen: boolean,
  ) => void;
}) {
  const honorificListId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<{ key: string; id: string } | null>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selected, setSelected] = useState<WeddingGuestRow | null>(null);

  const [honorific, setHonorific] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [side, setSide] = useState("UNSPECIFIED");
  const [group, setGroup] = useState("INHERIT");
  const [note, setNote] = useState("");
  const [dietaryNote, setDietaryNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inlineNotice, setInlineNotice] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useQuery({
    queryKey: [
      "guest-planning",
      weddingId,
      "existing-group-picker",
      receptionId ?? "all",
      debouncedSearch,
    ],
    queryFn: ({ signal }) =>
      listWeddingGuests(api, weddingId, 1, debouncedSearch, signal, {
        receptionId,
        scopedReceptionId: receptionId,
      }),
    staleTime: 10_000,
  });

  const rows = query.data?.items ?? [];

  function selectGroup(row: WeddingGuestRow) {
    setSelected(row);
    setStep(2);
    setError("");
    setInlineNotice("");
    window.setTimeout(() => nameInputRef.current?.focus(), 20);
  }

  function backToPicker() {
    setStep(1);
    setError("");
    setInlineNotice("");
  }

  function receptionInfo(row: WeddingGuestRow) {
    return receptionId
      ? row.receptions.find((r) => r.receptionId === receptionId)
      : row.receptions[0];
  }

  function memberCount(row: WeddingGuestRow) {
    return row.members.length;
  }

  function allowanceCount(row: WeddingGuestRow) {
    return receptionInfo(row)?.additionalGuestAllowance ?? 0;
  }

  async function submit(keepOpen: boolean) {
    if (!selected || busy) return;
    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setError("Vui lòng nhập họ và tên khách.");
      nameInputRef.current?.focus();
      return;
    }
    const count = memberCount(selected);
    if (receptionId && count >= PARTY_RECEPTION_PLACES_LIMIT) {
      setError(`Mỗi nhóm tối đa ${PARTY_RECEPTION_PLACES_LIMIT} khách tại một tiệc.`);
      return;
    }

    const effectiveGroup = group === "INHERIT" ? selected.group : group;
    const details = {
      honorific: honorific.trim() || undefined,
      phone: phone.trim() || undefined,
      email: email.trim() || undefined,
      side: side || "UNSPECIFIED",
      group: effectiveGroup || undefined,
      note: note.trim() || undefined,
      dietaryNote: dietaryNote.trim() || undefined,
    };
    const key = JSON.stringify([selected.id, trimmedName, details]);
    if (requestRef.current?.key !== key) {
      requestRef.current = { key, id: crypto.randomUUID() };
    }

    setBusy(true);
    setError("");
    setInlineNotice("");
    try {
      await createPartyMember(
        api,
        weddingId,
        selected.id,
        trimmedName,
        requestRef.current.id,
        receptionId,
        details,
      );
      const label = displayGroupTitle(selected);
      requestRef.current = null;
      const nextCount = count + 1;
      const nextAllowance = Math.max(0, allowanceCount(selected) - 1);
      onSaved({ partyId: selected.id, fullName: trimmedName, groupLabel: label }, keepOpen);
      if (keepOpen) {
        setSelected((current) => {
          if (!current) return null;
          return {
            ...current,
            members: [
              ...current.members,
              {
                key: crypto.randomUUID(),
                fullName: trimmedName,
                role: "COMPANION",
                statusByReception: {},
                honorific: details.honorific ?? null,
                phone: details.phone ?? null,
                email: details.email ?? null,
                side: details.side,
                group: (details.group as WeddingGuestRow["group"]) ?? current.group,
                note: details.note ?? null,
              },
            ],
            receptions: current.receptions.map((rec) =>
              rec.receptionId === receptionId
                ? { ...rec, additionalGuestAllowance: nextAllowance }
                : rec,
            ),
          };
        });
        setHonorific("");
        setFullName("");
        setPhone("");
        setEmail("");
        setNote("");
        setDietaryNote("");
        if (receptionId && nextCount >= PARTY_RECEPTION_PLACES_LIMIT) {
          setStep(1);
          setSelected(null);
        } else {
          setInlineNotice(
            `Đã thêm “${trimmedName}” vào nhóm (${nextCount}/${PARTY_RECEPTION_PLACES_LIMIT} khách).`,
          );
          window.setTimeout(() => nameInputRef.current?.focus(), 20);
        }
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.backendCode === "PARTY_SIZE_LIMIT") {
        setError(`Mỗi nhóm tối đa ${PARTY_RECEPTION_PLACES_LIMIT} khách tại một tiệc.`);
      } else if (cause instanceof ApiError && cause.backendCode === "PARTY_MEMBER_LIMIT_REACHED") {
        setError("Một nhóm tối đa 50 khách.");
      } else if (cause instanceof ApiError && cause.backendCode === "RECEPTION_CLOSED") {
        setError("Tiệc đã kết thúc. Không thể thêm khách.");
      } else if (
        cause instanceof ApiError &&
        (cause.backendCode === "RECEPTION_CAPACITY_EXCEEDED" ||
          cause.backendCode === "PLAN_LIMIT_REACHED")
      ) {
        setError(cause.message || "Không thể thêm vì vượt sức chứa hoặc hạn mức gói.");
      } else if (cause instanceof ApiError && cause.backendCode === "GUEST_CONTACT_IN_USE") {
        setError("Số điện thoại hoặc email này đã được dùng cho một nhóm khác.");
      } else {
        setError(
          cause instanceof Error ? cause.message : "Chưa thêm được khách. Vui lòng thử lại.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    void submit(false);
  }

  return (
    <form className="flex min-h-full flex-col" onSubmit={handleFormSubmit} aria-busy={busy}>
      <div className="flex items-center gap-2 border-b px-4 py-2.5 text-xs sm:px-[1.65rem]">
        <span
          className={`rounded-full px-2 py-0.5 font-semibold ${
            step === 1 ? "bg-primary text-primary-foreground" : "bg-muted text-primary-hover"
          }`}
        >
          1. Chọn nhóm
        </span>
        <span className="text-muted-foreground" aria-hidden="true">
          →
        </span>
        <span
          className={`rounded-full px-2 py-0.5 font-medium ${
            step === 2 ? "bg-primary text-primary-foreground" : "text-muted-foreground"
          }`}
        >
          2. Điền thông tin khách
        </span>
      </div>

      {step === 1 ? (
        <section className="space-y-3 px-4 py-4 sm:px-[1.65rem]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm nhóm theo tên khách hoặc SĐT…"
              className="h-9 pl-9 shadow-none"
              aria-label="Tìm nhóm có sẵn"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Bấm vào 1 nhóm để chuyển sang bước điền thông tin khách.
          </p>

          {query.isPending ? (
            <p role="status" className="py-4 text-center text-sm text-muted-foreground">
              Đang tải danh sách nhóm…
            </p>
          ) : query.isError ? (
            <div className="space-y-2 py-3 text-center">
              <p role="alert" className="text-sm text-destructive">
                Chưa tải được danh sách nhóm.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void query.refetch()}
              >
                Thử lại
              </Button>
            </div>
          ) : rows.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Không tìm thấy nhóm phù hợp.
            </p>
          ) : (
            <div className="space-y-2">
              {rows.map((row) => {
                const count = memberCount(row);
                const full = Boolean(receptionId) && count >= PARTY_RECEPTION_PLACES_LIMIT;
                const allowance = allowanceCount(row);
                const info = receptionInfo(row);
                return (
                  <button
                    key={row.id}
                    type="button"
                    disabled={full}
                    onClick={() => selectGroup(row)}
                    className={`flex w-full items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                      full
                        ? "cursor-not-allowed opacity-55"
                        : "hover:border-primary/70 hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{displayGroupTitle(row)}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {sideLabels[row.side as keyof typeof sideLabels] ?? row.side} ·{" "}
                        {groupLabels[row.group]}
                        {row.phone ? ` · ${row.phone}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 space-y-1 text-right">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                          full
                            ? "bg-destructive/10 text-destructive"
                            : "border bg-muted text-primary-hover"
                        }`}
                      >
                        {count}/{PARTY_RECEPTION_PLACES_LIMIT} khách
                      </span>
                      {allowance > 0 && !full && (
                        <span className="block text-xs text-primary-hover">
                          Cho phép +{allowance} RSVP
                        </span>
                      )}
                      {full ? (
                        <span className="block text-xs text-destructive">Đã đầy</span>
                      ) : info?.phase === "OPEN" ? (
                        <span className="block text-xs text-emerald-700">Đang mở RSVP</span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        selected && (
          <section className="space-y-3.5 px-4 py-4 sm:px-[1.65rem]">
            <div className="flex items-start justify-between gap-2 rounded-xl border border-primary/60 bg-muted/60 p-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-primary-hover">Đang thêm vào nhóm</p>
                <p className="truncate text-sm font-semibold">{displayGroupTitle(selected)}</p>
                <p className="text-xs text-muted-foreground">
                  {sideLabels[selected.side as keyof typeof sideLabels] ?? selected.side} ·{" "}
                  {groupLabels[selected.group]} · {memberCount(selected)}/
                  {PARTY_RECEPTION_PLACES_LIMIT} khách
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 shrink-0 px-2.5 text-xs"
                onClick={backToPicker}
                disabled={busy}
              >
                Đổi nhóm
              </Button>
            </div>

            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <UserPlus size={16} className="text-primary-hover" aria-hidden="true" />
              Thông tin khách thêm vào
            </h3>

            <fieldset disabled={busy} className="space-y-3">
              <div className="grid grid-cols-[minmax(5.75rem,1fr)_minmax(0,3fr)] gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Xưng hô</span>
                  <Input
                    value={honorific}
                    onChange={(event) => setHonorific(event.target.value)}
                    list={honorificListId}
                    maxLength={50}
                    className="h-9 shadow-none"
                    placeholder="Anh/Chị…"
                  />
                  <datalist id={honorificListId}>
                    {HONORIFIC_DATALIST.map((title) => (
                      <option key={title} value={title} />
                    ))}
                  </datalist>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Họ và tên *</span>
                  <Input
                    ref={nameInputRef}
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    maxLength={150}
                    required
                    className="h-9 shadow-none"
                    placeholder="Ví dụ Nguyễn Minh Khôi"
                  />
                </label>
              </div>

              <div className="-mt-1 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Gợi ý:</span>
                {HONORIFIC_SUGGESTIONS.map((title) => {
                  const active = honorific.trim().toLowerCase() === title.toLowerCase();
                  return (
                    <button
                      key={title}
                      type="button"
                      onClick={() => setHonorific(title)}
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

              <details className="group pt-0.5 text-xs text-muted-foreground">
                <summary className="flex cursor-pointer list-none items-center gap-1 rounded py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 [&::-webkit-details-marker]:hidden">
                  <ChevronRight size={14} aria-hidden="true" className="group-open:rotate-90" />
                  Chi tiết liên hệ (mặc định kế thừa mối quan hệ từ nhóm)
                </summary>
                <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Input
                    type="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    maxLength={30}
                    placeholder="Số điện thoại"
                    className="h-9 shadow-none"
                  />
                  <Input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    maxLength={254}
                    placeholder="Email"
                    className="h-9 shadow-none"
                  />
                  <select
                    aria-label="Phía"
                    value={side}
                    onChange={(event) => setSide(event.target.value)}
                    className="h-9 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground"
                  >
                    <option value="UNSPECIFIED">Phía: Chưa xác định</option>
                    <option value="GROOM">Nhà trai</option>
                    <option value="BRIDE">Nhà gái</option>
                    <option value="MUTUAL">Chung</option>
                  </select>
                  <select
                    aria-label="Mối quan hệ"
                    value={group}
                    onChange={(event) => setGroup(event.target.value)}
                    className="h-9 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground"
                  >
                    <option value="INHERIT">Mối quan hệ: Kế thừa từ nhóm</option>
                    {groups.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={2000}
                    rows={2}
                    placeholder="Ghi chú nội bộ cho khách này"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground sm:col-span-2"
                  />
                  <Input
                    value={dietaryNote}
                    onChange={(event) => setDietaryNote(event.target.value)}
                    maxLength={DIETARY_NOTE_MAX}
                    placeholder="Ăn uống / dị ứng (VD: ăn chay, dị ứng hải sản…)"
                    className="h-9 text-foreground shadow-none sm:col-span-2"
                  />
                </div>
              </details>
            </fieldset>

            <div className="space-y-1 rounded-xl border bg-muted/60 px-3.5 py-2.5 text-xs">
              <p>
                Số khách: {memberCount(selected)} →{" "}
                <strong>
                  {memberCount(selected) + 1}/{PARTY_RECEPTION_PLACES_LIMIT} khách
                </strong>
              </p>
              <p className="text-muted-foreground">
                Mối quan hệ:{" "}
                {groupLabels[
                  (group === "INHERIT" ? selected.group : group) as keyof typeof groupLabels
                ] ?? group}{" "}
                · Phía: {sideLabels[side as keyof typeof sideLabels] ?? side}
              </p>
              {allowanceCount(selected) > 0 ? (
                <p className="text-primary-hover">
                  Tự động trừ 1 quyền +1 có sẵn ({allowanceCount(selected)} →{" "}
                  {Math.max(0, allowanceCount(selected) - 1)}).
                </p>
              ) : (
                <p className="text-muted-foreground">
                  Hệ thống tự kiểm tra sức chứa tiệc (+1 khách thực tế).
                </p>
              )}
            </div>

            {inlineNotice && (
              <p role="status" className="text-xs font-medium text-emerald-700">
                {inlineNotice}
              </p>
            )}
            {error && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {error}
              </p>
            )}
          </section>
        )
      )}

      <div className="sticky bottom-0 z-10 mt-auto flex flex-wrap items-center justify-end gap-2 border-t bg-card px-4 py-3 sm:px-[1.65rem]">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          onClick={step === 2 ? backToPicker : onCancel}
          disabled={busy}
        >
          {step === 2 ? "← Chọn lại" : "Hủy"}
        </Button>
        {step === 2 && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              disabled={busy || !fullName.trim()}
              onClick={() => void submit(true)}
            >
              Lưu &amp; thêm tiếp
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-8 text-xs"
              disabled={busy || !fullName.trim()}
            >
              <Check className="size-3.5" aria-hidden="true" />
              {busy ? "Đang thêm…" : "Thêm vào nhóm"}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
