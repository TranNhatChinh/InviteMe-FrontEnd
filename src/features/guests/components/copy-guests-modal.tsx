"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Copy, LoaderCircle, Users } from "lucide-react";
import type { ApiClient } from "@/core/api/api-client";
import { ApiError } from "@/core/api/api-error";
import { sharedGuestQuotaError } from "@/shared/lib/guest-quota-error";
import type { Reception } from "@/shared/api/receptions";
import { groupLabels } from "@/shared/lib/planning-groups";

type GuestGroupKind = keyof typeof groupLabels;
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { cn } from "@/shared/lib/utils";
import {
  copyGuestsFromReception,
  previewCopyGuests,
  type CopyGuestDecision,
  type CopyGuestsPreview,
  type CopyGuestsResult,
} from "../api/planning.api";

export function CopyGuestsModal({
  api,
  weddingId,
  targetReception,
  sourceReceptions,
  allowedTargetGroups,
  isTargetWeddingWide,
  language,
  onClose,
  onCopied,
}: {
  api: ApiClient;
  weddingId: string;
  targetReception: Reception;
  sourceReceptions: Reception[];
  allowedTargetGroups: GuestGroupKind[];
  isTargetWeddingWide: boolean;
  language: "vi" | "en";
  onClose: () => void;
  onCopied: (result: CopyGuestsResult) => void;
}) {
  const [sourceReceptionId, setSourceReceptionId] = useState<string>(sourceReceptions[0]?.id ?? "");
  const [copyContacts, setCopyContacts] = useState(true);
  const [copyMembers, setCopyMembers] = useState(false);
  const [keepExpectedPeople, setKeepExpectedPeople] = useState(false);
  const [targetGroupOverride, setTargetGroupOverride] = useState<GuestGroupKind | "">(
    !isTargetWeddingWide && allowedTargetGroups.length === 1 ? (allowedTargetGroups[0] ?? "") : "",
  );

  const [selectedParties, setSelectedParties] = useState<Set<string> | null>(null);
  const [decisions, setDecisions] = useState<Record<string, "CREATE_SEPARATE" | "SKIP">>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<CopyGuestsResult | null>(null);

  const attemptRef = useRef<{ signature: string; key: string } | null>(null);

  const previewQuery = useQuery<CopyGuestsPreview>({
    queryKey: [
      "guest-planning-copy-preview",
      weddingId,
      targetReception.id,
      sourceReceptionId,
      copyContacts,
      copyMembers,
      keepExpectedPeople,
      targetGroupOverride,
    ],
    queryFn: ({ signal }) =>
      previewCopyGuests(
        api,
        weddingId,
        targetReception.id,
        {
          sourceReceptionId,
          copyContacts,
          copyMembers,
          keepExpectedPeople,
          targetGroupOverride: targetGroupOverride || null,
        },
        signal,
      ),
    enabled: Boolean(sourceReceptionId) && !result,
    staleTime: 0,
  });

  const preview = previewQuery.data ?? null;
  const loadingPreview = previewQuery.isPending;
  const previewError = previewQuery.error
    ? previewQuery.error instanceof ApiError && previewQuery.error.status === 403
      ? "Bạn không có quyền đọc danh sách khách của tiệc nguồn này."
      : previewQuery.error instanceof ApiError && previewQuery.error.status === 404
        ? "Không tìm thấy tiệc nguồn hoặc phạm vi quyền đã thay đổi."
        : "Không thể tải bản xem trước sao chép khách. Vui lòng thử lại."
    : "";

  const rows = preview?.rows ?? [];
  const activeSelection = selectedParties ?? new Set(rows.map((r) => r.sourcePartyId));
  const chosenRows = rows.filter((r) => activeSelection.has(r.sourcePartyId));

  const effectiveAction = (row: CopyGuestsPreview["rows"][number]) => {
    const chosen = decisions[row.sourcePartyId];
    if (chosen) return chosen;
    if (row.status === "NEED_DECISION") return undefined;
    return "CREATE_SEPARATE" as const;
  };

  const unresolvedCount = chosenRows.filter(
    (r) => r.status === "NEED_DECISION" && !decisions[r.sourcePartyId],
  ).length;
  const errorCount = chosenRows.filter(
    (r) => r.status === "ERROR" && decisions[r.sourcePartyId] !== "SKIP",
  ).length;
  const willCreateRows = chosenRows.filter(
    (r) => r.status !== "ERROR" && effectiveAction(r) === "CREATE_SEPARATE",
  );
  const willSkipCount = chosenRows.filter((r) => effectiveAction(r) === "SKIP").length;
  const totalProposedPlaces = willCreateRows.reduce((sum, r) => sum + r.targetExpectedPeople, 0);

  const overCapacity =
    preview?.targetCapacityRemaining != null &&
    totalProposedPlaces > preview.targetCapacityRemaining;
  const overWeddingCapacity =
    preview?.weddingCapacityRemaining != null &&
    totalProposedPlaces > preview.weddingCapacityRemaining;
  const overQuota = preview?.quotaRemaining != null && totalProposedPlaces > preview.quotaRemaining;

  const canCommit =
    !loadingPreview &&
    !submitting &&
    chosenRows.length > 0 &&
    unresolvedCount === 0 &&
    errorCount === 0 &&
    !overCapacity &&
    !overWeddingCapacity &&
    !overQuota;

  async function handleCommit() {
    if (!canCommit) return;
    setSubmitError("");
    const partyIds = chosenRows.map((r) => r.sourcePartyId);
    const payloadDecisions: CopyGuestDecision[] = chosenRows.map((r) => ({
      sourcePartyId: r.sourcePartyId,
      action: effectiveAction(r) ?? "SKIP",
    }));
    const requestBody = {
      sourceReceptionId,
      partyIds,
      copyContacts,
      copyMembers,
      keepExpectedPeople,
      targetGroupOverride: targetGroupOverride || null,
      decisions: payloadDecisions,
    };
    const signature = JSON.stringify(requestBody);
    if (attemptRef.current?.signature !== signature) {
      attemptRef.current = { signature, key: crypto.randomUUID() };
    }
    setSubmitting(true);
    try {
      const copyResult = await copyGuestsFromReception(
        api,
        weddingId,
        targetReception.id,
        requestBody,
        attemptRef.current.key,
      );
      setResult(copyResult);
    } catch (err) {
      setSubmitError(
        sharedGuestQuotaError(err, language) ??
          (err instanceof ApiError && err.message
            ? err.message
            : "Không thể sao chép danh sách khách đã chọn. Vui lòng kiểm tra lại."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (submitting) return;
        if (result) onCopied(result);
        else onClose();
      }}
      title={`Sao chép khách sang ${targetReception.name}`}
      description="Tạo bản sao hồ sơ khách độc lập cho buổi tiệc này. Không sao chép RSVP, chỗ ngồi, check-in, quà mừng hoặc lịch sử gửi thiệp."
    >
      {result ? (
        <div className="space-y-4 text-sm" data-copy-guests-result="">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                Đã sao chép {result.createdPartyCount} nhóm khách ({result.createdPlaceCount} suất)
                sang {targetReception.name}
              </p>
              <p className="text-xs text-emerald-900">
                Đã bỏ qua {result.skippedCount} nhóm. Mỗi nhóm mới có hồ sơ, suất mời và link thiệp
                riêng biệt với tiệc nguồn.
              </p>
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="button" onClick={() => onCopied(result)}>
              Xem danh sách khách {targetReception.name}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 text-sm" data-copy-guests-modal="">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="block text-xs font-semibold text-stone-700">Chọn tiệc nguồn</span>
              <select
                aria-label="Chọn tiệc nguồn"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                value={sourceReceptionId}
                onChange={(e) => {
                  setSourceReceptionId(e.target.value);
                  setSelectedParties(null);
                  setDecisions({});
                  setSubmitError("");
                }}
              >
                {sourceReceptions.map((rec) => (
                  <option key={rec.id} value={rec.id}>
                    {rec.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-semibold text-stone-700">
                Nhóm khách tại tiệc đích
              </span>
              <select
                aria-label="Nhóm khách tại tiệc đích"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                value={targetGroupOverride}
                onChange={(e) => setTargetGroupOverride(e.target.value as GuestGroupKind | "")}
              >
                <option value="">Giữ nguyên nhóm của tiệc nguồn</option>
                {(isTargetWeddingWide
                  ? (Object.keys(groupLabels) as GuestGroupKind[])
                  : allowedTargetGroups
                ).map((g) => (
                  <option key={g} value={g}>
                    Đổi tất cả sang: {groupLabels[g]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3 text-xs sm:grid-cols-3">
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                checked={copyContacts}
                onChange={(e) => setCopyContacts(e.target.checked)}
                className="mt-0.5 size-4 rounded border-stone-300 accent-[#a62b4c]"
              />
              <span>Sao chép liên hệ (SĐT, Email)</span>
            </label>
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                checked={copyMembers}
                onChange={(e) => setCopyMembers(e.target.checked)}
                className="mt-0.5 size-4 rounded border-stone-300 accent-[#a62b4c]"
              />
              <span>Sao chép thành viên có tên</span>
            </label>
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                checked={keepExpectedPeople}
                onChange={(e) => setKeepExpectedPeople(e.target.checked)}
                className="mt-0.5 size-4 rounded border-stone-300 accent-[#a62b4c]"
              />
              <span>Giữ nguyên số suất tiệc nguồn</span>
            </label>
          </div>

          {loadingPreview ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-stone-200 p-8 text-xs text-stone-600">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              <span>Đang kiểm tra danh sách khách tiệc nguồn…</span>
            </div>
          ) : previewError ? (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              {previewError}
            </p>
          ) : rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-200 p-8 text-center text-xs text-stone-500">
              Tiệc nguồn chưa có nhóm khách nào trong phạm vi bạn được xem.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    Đã chọn: <strong>{chosenRows.length}</strong>/{rows.length} nhóm
                  </span>
                  <span>·</span>
                  <span>
                    Sẽ tạo: <strong>{willCreateRows.length}</strong> nhóm (
                    <strong>{totalProposedPlaces}</strong> suất)
                  </span>
                  {willSkipCount > 0 && (
                    <>
                      <span>·</span>
                      <span>Bỏ qua: {willSkipCount}</span>
                    </>
                  )}
                  {preview?.targetCapacityRemaining != null && (
                    <>
                      <span>·</span>
                      <span className={cn(overCapacity && "font-semibold text-red-700")}>
                        Chỗ trống tiệc: {preview.targetCapacityRemaining}
                      </span>
                    </>
                  )}
                  {preview?.quotaRemaining != null && (
                    <>
                      <span>·</span>
                      <span className={cn(overQuota && "font-semibold text-red-700")}>
                        Quota gói còn: {preview.quotaRemaining}
                      </span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="font-medium text-[#a62b4c] hover:underline"
                    onClick={() =>
                      setSelectedParties(
                        activeSelection.size === rows.length
                          ? new Set()
                          : new Set(rows.map((r) => r.sourcePartyId)),
                      )
                    }
                  >
                    {activeSelection.size === rows.length ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                  </button>
                </div>
              </div>

              {chosenRows.some((r) => r.status === "NEED_DECISION") && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                  <span className="flex items-center gap-1.5 font-medium">
                    <AlertCircle className="size-4 shrink-0 text-amber-700" aria-hidden="true" />
                    Có {chosenRows.filter((r) => r.status === "NEED_DECISION").length} nhóm trùng
                    tên và liên hệ tại {targetReception.name}.
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setDecisions((prev) => ({
                          ...prev,
                          ...Object.fromEntries(
                            chosenRows
                              .filter((r) => r.status === "NEED_DECISION")
                              .map((r) => [r.sourcePartyId, "SKIP" as const]),
                          ),
                        }))
                      }
                    >
                      Bỏ qua các nhóm trùng
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setDecisions((prev) => ({
                          ...prev,
                          ...Object.fromEntries(
                            chosenRows
                              .filter((r) => r.status === "NEED_DECISION")
                              .map((r) => [r.sourcePartyId, "CREATE_SEPARATE" as const]),
                          ),
                        }))
                      }
                    >
                      Vẫn tạo riêng tất cả
                    </Button>
                  </div>
                </div>
              )}

              {(overCapacity || overWeddingCapacity || overQuota) && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                >
                  {overCapacity
                    ? `Số suất sao chép (${totalProposedPlaces}) vượt quá sức chứa còn lại của ${targetReception.name} (${preview?.targetCapacityRemaining ?? 0} suất).`
                    : overWeddingCapacity
                      ? `Số suất sao chép (${totalProposedPlaces}) vượt quá giới hạn sức chứa toàn đám cưới.`
                      : `Số suất sao chép (${totalProposedPlaces}) vượt quá hạn mức gói còn lại (${preview?.quotaRemaining ?? 0} suất).`}
                </p>
              )}

              <div className="max-h-72 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200 bg-white">
                {rows.map((row) => {
                  const checked = activeSelection.has(row.sourcePartyId);
                  const rowAction = effectiveAction(row);
                  return (
                    <div
                      key={row.sourcePartyId}
                      className={cn("space-y-2 p-3 text-xs", !checked && "opacity-60")}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <label className="flex cursor-pointer items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = new Set(activeSelection);
                              if (e.target.checked) next.add(row.sourcePartyId);
                              else next.delete(row.sourcePartyId);
                              setSelectedParties(next);
                            }}
                            className="mt-0.5 size-4 rounded border-stone-300 accent-[#a62b4c]"
                          />
                          <div>
                            <p className="font-semibold text-stone-900">
                              {row.honorific ? `${row.honorific} ` : ""}
                              {row.recipientName}
                            </p>
                            <p className="mt-0.5 text-stone-500">
                              Nhóm {groupLabels[row.effectiveTargetGroup]} ·{" "}
                              <strong>{row.targetExpectedPeople} suất</strong>
                              {row.copiedMembers.length > 0 && (
                                <>
                                  {" "}
                                  · <Users className="inline size-3" aria-hidden="true" /> Đi cùng:{" "}
                                  {row.copiedMembers.join(", ")}
                                </>
                              )}
                            </p>
                            {(row.phone || row.email) && (
                              <p className="mt-0.5 text-stone-500">
                                {[row.phone, row.email].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </div>
                        </label>

                        {checked && row.status === "NEED_DECISION" && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant={rowAction === "SKIP" ? "default" : "outline"}
                              onClick={() =>
                                setDecisions((prev) => ({
                                  ...prev,
                                  [row.sourcePartyId]: "SKIP",
                                }))
                              }
                            >
                              Bỏ qua
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={rowAction === "CREATE_SEPARATE" ? "default" : "outline"}
                              onClick={() =>
                                setDecisions((prev) => ({
                                  ...prev,
                                  [row.sourcePartyId]: "CREATE_SEPARATE",
                                }))
                              }
                            >
                              Vẫn tạo riêng
                            </Button>
                          </div>
                        )}
                      </div>

                      {checked && row.status === "NEED_DECISION" && (
                        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-900">
                          Đã có hồ sơ trùng tên và liên hệ trong {targetReception.name} (
                          {row.targetDuplicates.map((d) => d.recipientName).join(", ")}).{" "}
                          {rowAction === "SKIP"
                            ? "Đang chọn: Bỏ qua."
                            : rowAction === "CREATE_SEPARATE"
                              ? "Đang chọn: Vẫn tạo riêng bản sao mới."
                              : "Hãy chọn Bỏ qua hoặc Vẫn tạo riêng."}
                        </p>
                      )}
                      {checked && row.status === "WARNING" && (
                        <p className="rounded-lg bg-amber-50/70 px-2.5 py-1.5 text-amber-800">
                          Dùng chung SĐT/Email với một khách khác tên tại {targetReception.name}{" "}
                          (không chặn sao chép).
                        </p>
                      )}
                      {checked && row.status === "ERROR" && row.errorMessage && (
                        <p role="alert" className="rounded-lg bg-red-50 px-2.5 py-1.5 text-red-700">
                          {row.errorMessage}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {submitError && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              {submitError}
            </p>
          )}

          <div className="flex items-center justify-between gap-3 border-t pt-3">
            <span className="text-xs text-stone-500">
              {unresolvedCount > 0
                ? `Còn ${unresolvedCount} nhóm trùng cần chọn xử lý`
                : `Sẽ tạo ${willCreateRows.length} nhóm mới (${totalProposedPlaces} suất)`}
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" disabled={submitting} onClick={onClose}>
                Hủy
              </Button>
              <Button type="button" disabled={!canCommit} onClick={() => void handleCommit()}>
                <Copy className="mr-1.5 size-4" aria-hidden="true" />
                {submitting ? "Đang sao chép…" : "Xác nhận sao chép"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
