"use client";
import { z } from "zod";

import Link from "next/link";
import {
  CalendarHeart,
  CalendarClock,
  UsersRound,
  MapPin,
  Pencil,
  Plus,
  Info,
  ArrowLeft,
  Lock,
  BarChart3,
  AlertTriangle,
  Users,
  Armchair,
  QrCode,
  CalendarCheck2,
  CheckCircle2,
} from "lucide-react";
import { ReceptionIllustration } from "@/shared/components/reception-illustration";
import { ReceptionRsvpControl } from "@/shared/components/reception-rsvp-control";
import { ReceptionDeletionPanel } from "./reception-deletion-panel";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRuntime } from "@/core/config/runtime";
import { env } from "@/core/config/env";
import { ApiError } from "@/core/api/api-error";
import { usePermission } from "@/shared/components/permission-guard";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { Input } from "@/shared/ui/input";
import { DateTimePicker } from "@/shared/ui/date-time-picker";
import { ErrorState } from "@/shared/feedback/error-state";
import {
  createReception,
  finalizeReception,
  getFinalizationPreview,
  getReception,
  listReceptions,
  receptionKeys,
  receptionLabels,
  receptionTypes,
  updateReception,
  type Reception,
  type ReceptionInformation,
} from "../api/reception.api";
import { isoToLocalDateTime, localDateTimeToIso } from "../schemas/wedding.schema";
import { receptionPath } from "./reception-selector";
import { CoHostReceptionList, CoHostReceptionWorkspace } from "./co-host-workspace";

export function ReceptionManagement({
  weddingId,
  receptionId,
  plan,
}: {
  weddingId: string;
  receptionId?: string;
  plan?: ReceptionCapacityPlan;
}) {
  const { api } = useRuntime();
  const { access, isOwner } = usePermission();
  const [editing, setEditing] = useState(false);
  const [creatingType, setCreatingType] = useState<(typeof receptionTypes)[number] | null>(null);
  const [finalizingReception, setFinalizingReception] = useState<Reception | null>(null);
  const list = useQuery({
    queryKey: receptionKeys.list(weddingId),
    queryFn: ({ signal }) => listReceptions(api, weddingId, signal),
    enabled: env.multiReception,
  });
  const detail = useQuery({
    queryKey: receptionKeys.detail(weddingId, receptionId ?? ""),
    queryFn: ({ signal }) => getReception(api, weddingId, receptionId ?? "", signal),
    enabled: env.multiReception && Boolean(receptionId),
    // Preserve in-progress values. Server version checks still reject stale saves.
    staleTime: 0,
    refetchOnWindowFocus: !editing,
    refetchInterval: editing ? false : 10000,
  });
  if (!env.multiReception) return <p>Trang này hiện chưa khả dụng.</p>;
  if (list.isPending || (receptionId && detail.isPending))
    return <p role="status">Đang tải tiệc cưới…</p>;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  if (receptionId && detail.isError)
    return detail.error instanceof ApiError && detail.error.status === 404 && isOwner ? (
      <ReceptionDeletionPanel weddingId={weddingId} receptionId={receptionId} />
    ) : (
      <ErrorState error={detail.error} retry={() => void detail.refetch()} />
    );
  const row = detail.data?.id === receptionId ? detail.data : undefined;
  if (access?.receptionIds) {
    if (row)
      return <CoHostReceptionWorkspace weddingId={weddingId} reception={row} access={access} />;
    return <CoHostReceptionList weddingId={weddingId} receptions={list.data} />;
  }
  return (
    <section data-reception-screen className="mx-auto max-w-6xl space-y-8">
      <header>
        <h1 className="flex items-center gap-3 font-display text-3xl font-semibold sm:text-4xl">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <CalendarHeart className="size-6" />
          </span>
          {row ? receptionLabels[row.type] : "Quản lý tiệc cưới"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Tạo và quản lý các buổi tiệc trong lễ cưới của bạn: Nhà trai, Nhà gái và Tiệc chung.
        </p>
      </header>
      {!receptionId && creatingType && isOwner && (
        <ReceptionForm
          key={creatingType}
          weddingId={weddingId}
          creatingType={creatingType}
          plan={plan}
          editable
          onDone={() => setCreatingType(null)}
        />
      )}
      {!receptionId && !creatingType && (
        <>
          <div className="flex items-start gap-4 rounded-2xl bg-amber-50/70 p-5">
            <Info className="mt-0.5 size-5 shrink-0 text-amber-600" />
            <div>
              <h2 className="font-display text-lg font-semibold">Về các loại tiệc</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Bạn có thể tạo một hoặc nhiều tiệc tùy theo kế hoạch tổ chức, ví dụ: tiệc Nhà trai,
                tiệc Nhà gái hoặc một tiệc chung cho cả hai bên.
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {receptionTypes.map((type) => {
              const reception = list.data.find((item) => item.type === type);
              return (
                <div
                  key={type}
                  className="flex flex-col items-center rounded-3xl border border-primary/15 bg-card/80 px-6 py-8 text-center shadow-sm"
                >
                  <div className="mb-5">
                    <ReceptionIllustration type={type} />
                  </div>
                  <h2 className="font-display text-3xl font-semibold">{receptionLabels[type]}</h2>
                  <span
                    className={`mt-3 rounded-full px-3 py-1 text-xs font-medium ${
                      reception?.status === "DELETING"
                        ? "bg-primary/10 text-primary"
                        : reception?.status === "FINALIZED"
                          ? "border border-slate-200 bg-slate-100 text-slate-800"
                          : reception
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-amber-100/70 text-amber-900"
                    }`}
                  >
                    {reception?.status === "DELETING"
                      ? "Đang xóa"
                      : reception?.status === "FINALIZED"
                        ? "Đã kết thúc"
                        : reception
                          ? "Đã tạo"
                          : "Chưa có tiệc"}
                  </span>
                  <p className="mb-4 mt-4 flex-1 text-sm leading-6 text-muted-foreground">
                    {type === "JOINT"
                      ? "Tiệc chung cho cả hai bên"
                      : `Tiệc ${receptionLabels[type]}`}{" "}
                    để quản lý khách mời, thiệp mời, xác nhận tham dự và sơ đồ bàn.
                  </p>
                  {reception?.status === "FINALIZED" && reception.finalizedAt && (
                    <p className="mb-4 text-xs text-muted-foreground">
                      Chốt tiệc lúc{" "}
                      {new Intl.DateTimeFormat("vi-VN", {
                        dateStyle: "short",
                        timeStyle: "short",
                        timeZone: reception.timezone,
                      }).format(new Date(reception.finalizedAt))}
                      {reception.finalizedByName ? ` bởi ${reception.finalizedByName}` : ""}
                    </p>
                  )}
                  {reception ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button asChild variant="outline">
                        <Link href={receptionPath(weddingId, reception.id)}>Xem thông tin</Link>
                      </Button>
                      {reception.status === "FINALIZED" ? (
                        <Button asChild>
                          <Link href={`/weddings/${weddingId}/receptions/${reception.id}/summary`}>
                            <BarChart3 />
                            Xem tổng kết
                          </Link>
                        </Button>
                      ) : (
                        reception.status === "ACTIVE" &&
                        isOwner && (
                          <Button
                            variant="outline"
                            onClick={() => setFinalizingReception(reception)}
                          >
                            <Lock />
                            Kết thúc tiệc
                          </Button>
                        )
                      )}
                    </div>
                  ) : isOwner ? (
                    <Button
                      className="min-w-36 rounded-xl"
                      aria-label={`Tạo tiệc ${receptionLabels[type]}`}
                      onClick={() => setCreatingType(type)}
                    >
                      <Plus />
                      Tạo tiệc
                    </Button>
                  ) : (
                    <p className="text-sm text-muted-foreground">Chưa tạo tiệc</p>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      {row && (
        <>
          <Link className="text-sm text-primary hover:underline" href={receptionPath(weddingId)}>
            <ArrowLeft className="mr-2 inline size-4" />
            Quản lý tiệc cưới
          </Link>
          {row.status === "FINALIZED" && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/90 px-5 py-4">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 size-4 text-slate-700" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Tiệc đã kết thúc</p>
                  <p className="text-xs text-muted-foreground">
                    Dữ liệu vận hành đã chuyển sang chế độ chỉ xem
                    {row.finalizedAt
                      ? ` · Chốt lúc ${new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "short",
                          timeStyle: "short",
                          timeZone: row.timezone,
                        }).format(new Date(row.finalizedAt))}`
                      : ""}
                    {row.finalizedByName ? ` bởi ${row.finalizedByName}` : ""}
                  </p>
                </div>
              </div>
              <Button asChild>
                <Link href={`/weddings/${weddingId}/receptions/${row.id}/summary`}>
                  <BarChart3 />
                  Xem tổng kết
                </Link>
              </Button>
            </div>
          )}
          {row.status === "ACTIVE" && (
            <ReceptionRsvpControl weddingId={weddingId} receptions={[row]} editable={isOwner} />
          )}
          {row.status === "DELETING" ? (
            <p role="status">Tiệc đang được xóa. Bạn không thể thay đổi thông tin tiệc này.</p>
          ) : editing && row.status === "ACTIVE" ? (
            <ReceptionForm
              key={`${weddingId}:${row.id}:${row.version}`}
              row={row}
              weddingId={weddingId}
              plan={plan}
              editable={isOwner}
              onDone={() => setEditing(false)}
            />
          ) : (
            <div className="max-w-3xl rounded-2xl border bg-card p-6">
              <div className="mb-5 flex items-center justify-between gap-4">
                <h2 className="text-lg font-semibold">Thông tin tiệc</h2>
                <div className="flex items-center gap-2">
                  {isOwner && row.status === "ACTIVE" && (
                    <>
                      <Button variant="outline" onClick={() => setEditing(true)}>
                        <Pencil />
                        Chỉnh sửa
                      </Button>
                      <Button variant="outline" onClick={() => setFinalizingReception(row)}>
                        <Lock />
                        Kết thúc tiệc
                      </Button>
                    </>
                  )}
                </div>
              </div>
              <dl className="divide-y divide-border/60">
                {[
                  {
                    Icon: CalendarHeart,
                    label: "Ngày tổ chức",
                    value: row.startsAt
                      ? new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "short",
                          timeStyle: "short",
                          timeZone: row.timezone,
                        }).format(new Date(row.startsAt))
                      : "Chưa đặt ngày",
                  },
                  {
                    Icon: UsersRound,
                    label: "Sức chứa tối đa",
                    value: row.maxCapacity ? `${row.maxCapacity} khách` : "Chưa đặt sức chứa",
                  },
                  {
                    Icon: CalendarClock,
                    label: "Hạn xác nhận tham dự",
                    value: row.rsvpDeadline
                      ? new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "short",
                          timeStyle: "short",
                          timeZone: row.timezone,
                        }).format(new Date(row.rsvpDeadline))
                      : "Chưa đặt hạn",
                  },
                  {
                    Icon: MapPin,
                    label: "Địa điểm",
                    value:
                      [row.venueName, row.venueAddress].filter(Boolean).join(" · ") ||
                      "Chưa đặt địa điểm",
                  },
                ].map(({ Icon, label, value }) => (
                  <div key={label} className="flex flex-wrap justify-between gap-3 py-4 text-sm">
                    <dt className="flex items-center gap-3 text-muted-foreground">
                      <Icon className="size-4" />
                      {label}
                    </dt>
                    <dd className="text-right font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </>
      )}
      {row && isOwner && row.status !== "FINALIZED" && (
        <ReceptionDeletionPanel weddingId={weddingId} receptionId={row.id} reception={row} />
      )}
      {finalizingReception && (
        <FinalizeReceptionModal
          weddingId={weddingId}
          reception={finalizingReception}
          onClose={() => setFinalizingReception(null)}
        />
      )}
    </section>
  );
}

type ReceptionCapacityPlan = { planName: string; limits: { guestPlaces: number | null } };

function ReceptionForm({
  row,
  weddingId,
  creatingType,
  editable,
  plan,
  onDone,
}: {
  row?: Reception;
  weddingId: string;
  creatingType?: (typeof receptionTypes)[number];
  editable: boolean;
  plan?: ReceptionCapacityPlan;
  onDone: () => void;
}) {
  const { api } = useRuntime();
  const client = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  const timezone = row?.timezone ?? "Asia/Ho_Chi_Minh";
  const save = useMutation({
    mutationFn: async (input: ReceptionInformation) => {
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
        return updateReception(api, weddingId, row.id, input);
      }
      if (!creatingType) throw new Error("Chưa chọn loại tiệc.");
      const {
        startsAt,
        endsAt,
        timezone,
        venueName,
        venueAddress,
        rsvpDeadline,
        maxCapacity,
        defaultPartySlots,
        allowExtraSlotRequests,
      } = input;
      return createReception(api, weddingId, creatingType, {
        startsAt,
        endsAt,
        timezone,
        venueName,
        venueAddress,
        rsvpDeadline,
        maxCapacity,
        defaultPartySlots,
        allowExtraSlotRequests,
      });
    },
    onSuccess: (saved) => {
      setDirty(false);
      client.setQueryData(receptionKeys.detail(weddingId, saved.id), saved);
      void client.invalidateQueries({ queryKey: receptionKeys.list(weddingId) });
      void client.invalidateQueries({ queryKey: ["guest-planning"] });
      void client.invalidateQueries({ queryKey: ["guest-planning-party", weddingId] });
      void client.invalidateQueries({ queryKey: ["host-rsvp", weddingId] });
      onDone();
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
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    try {
      const date = (name: string) => (text(name) ? localDateTimeToIso(text(name), timezone) : null);
      const startsAt = date("startsAt"),
        endsAt = row?.endsAt ?? null,
        rsvpDeadline = date("rsvpDeadline");
      if (endsAt && (!startsAt || endsAt <= startsAt))
        throw new Error("Giờ kết thúc phải sau giờ bắt đầu.");
      if (rsvpDeadline && startsAt && rsvpDeadline > startsAt)
        throw new Error("Hạn RSVP phải trước hoặc bằng giờ bắt đầu tiệc.");
      const rawMaxCapacity = text("maxCapacity");
      if (!rawMaxCapacity) throw new Error("Vui lòng nhập sức chứa cho tiệc.");
      const maxCapacity = Number(rawMaxCapacity);
      if (!Number.isInteger(maxCapacity) || maxCapacity < 1 || maxCapacity > 2147483647)
        throw new Error("Sức chứa phải là số nguyên dương từ 1 trở lên.");
      if (plan?.limits.guestPlaces != null && maxCapacity > plan.limits.guestPlaces) {
        setLimitMessage(
          `Gói ${plan.planName} cho phép tối đa ${plan.limits.guestPlaces} suất. Hãy nâng cấp gói để đặt sức chứa ${maxCapacity} người.`,
        );
        return;
      }
      save.mutate({
        expectedVersion: row?.version ?? 1,
        startsAt,
        endsAt,
        rsvpDeadline,
        timezone,
        venueName: text("venueName") || null,
        venueAddress: text("venueAddress") || null,
        maxCapacity,
        defaultPartySlots: Number(text("defaultPartySlots") || 1),
        allowExtraSlotRequests: data.get("allowExtraSlotRequests") === "on",
      });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Thông tin chưa hợp lệ.");
    }
  }
  return (
    <form
      data-reception-dirty={dirty}
      onChange={() => setDirty(true)}
      onSubmit={submit}
      className="space-y-5 rounded-xl border bg-card p-5"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">
          {creatingType ? `Tạo tiệc ${receptionLabels[creatingType]}` : "Chỉnh sửa thông tin tiệc"}
        </h2>
        <Button
          type="button"
          variant="ghost"
          disabled={save.isPending}
          onClick={() => {
            if (!dirty || window.confirm("Bỏ các thay đổi chưa lưu?")) onDone();
          }}
        >
          Hủy
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Thông tin dùng để quản lý tiệc, xác nhận tham dự và gửi email/SMS. Nội dung bạn đã điền
        trong thiệp được giữ nguyên.
      </p>
      <p className="text-xs text-muted-foreground">
        {timezone === "Asia/Ho_Chi_Minh"
          ? "Thời gian theo giờ Việt Nam (UTC+7)."
          : `Múi giờ hiện tại: ${timezone}.`}
      </p>
      <fieldset disabled={!editable || save.isPending} className="grid gap-4 sm:grid-cols-2">
        <DateTimePicker
          label="Ngày giờ tổ chức"
          name="startsAt"
          timezone={timezone}
          onValueChange={() => setDirty(true)}
          defaultValue={isoToLocalDateTime(row?.startsAt ?? null, timezone)}
        />
        <DateTimePicker
          label="Hạn xác nhận tham dự"
          name="rsvpDeadline"
          timezone={timezone}
          onValueChange={() => setDirty(true)}
          defaultValue={isoToLocalDateTime(row?.rsvpDeadline ?? null, timezone)}
        />
        <label className="space-y-2 text-sm">
          Địa điểm
          <Input name="venueName" maxLength={200} defaultValue={row?.venueName ?? ""} />
          <span className="block text-xs text-muted-foreground">
            Dùng trong email/SMS gửi khách.
          </span>
        </label>
        <label className="space-y-2 text-sm">
          Địa chỉ
          <Input name="venueAddress" maxLength={2000} defaultValue={row?.venueAddress ?? ""} />
          <span className="block text-xs text-muted-foreground">
            Dùng trong email/SMS gửi khách.
          </span>
        </label>
        <label className="space-y-2 text-sm">
          <span>
            Sức chứa <span className="text-destructive">*</span>
          </span>
          <Input
            name="maxCapacity"
            type="number"
            min={1}
            max={2147483647}
            step={1}
            required
            placeholder="Ví dụ: 100"
            defaultValue={row?.maxCapacity ?? ""}
          />
          <span className="block text-xs text-muted-foreground">
            Bắt buộc nhập số người tối đa của tiệc, khác với giới hạn khách của gói dịch vụ.
          </span>
        </label>
        <label className="space-y-2 text-sm">
          Số suất mời mặc định mỗi nhóm
          <Input
            name="defaultPartySlots"
            type="number"
            min={1}
            max={10}
            step={1}
            defaultValue={row?.defaultPartySlots ?? 1}
          />
          <span className="block text-xs text-muted-foreground">
            Áp dụng khi không khai báo số suất riêng, bao gồm người đại diện nếu tham dự. Đổi mặc
            định không cập nhật các nhóm đã cấp suất.
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="allowExtraSlotRequests"
            defaultChecked={row?.allowExtraSlotRequests ?? true}
          />
          <span>
            Cho phép yêu cầu thêm suất
            <span className="mt-1 block text-xs text-muted-foreground">
              Cho phép khách gửi yêu cầu tăng số người đi cùng hơn số suất đã cấp hoặc số suất mặc
              định; suất thêm phải được cô dâu chú rể duyệt trước khi cập nhật.
            </span>
          </span>
        </label>
      </fieldset>
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      {save.isError && !guestPlacesLimit(save.error) && (
        <ReceptionError
          error={save.error}
          weddingId={weddingId}
          retry={() =>
            void client.invalidateQueries({
              queryKey: row
                ? receptionKeys.detail(weddingId, row.id)
                : receptionKeys.list(weddingId),
            })
          }
        />
      )}
      {editable && (
        <Button type="submit" disabled={save.isPending || !dirty}>
          {save.isPending ? "Đang lưu…" : creatingType ? "Lưu tiệc" : "Lưu thông tin"}
        </Button>
      )}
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
    </form>
  );
}

function guestPlacesLimit(error: unknown) {
  return error instanceof ApiError &&
    error.backendCode === "PLAN_LIMIT_REACHED" &&
    error.entitlement?.feature === "guestPlaces"
    ? error.entitlement
    : undefined;
}

function ReceptionError({
  error,
  weddingId,
  retry,
}: {
  error: unknown;
  weddingId: string;
  retry?: () => void;
}) {
  if (
    error instanceof ApiError &&
    error.backendCode === "PLAN_LIMIT_REACHED" &&
    error.entitlement?.feature === "receptions"
  ) {
    const { limit, used, requested } = error.entitlement;
    return (
      <div role="alert" className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <div className="space-y-1">
          <p className="text-sm font-semibold">Đã đạt giới hạn số tiệc của gói hiện tại</p>
          <p className="text-sm text-muted-foreground">
            {limit == null
              ? `Đã dùng ${used} tiệc.`
              : `Gói hiện tại cho phép tối đa ${limit} tiệc; bạn đã dùng ${used}.`}{" "}
            Hãy xem gói dịch vụ để thêm {requested} tiệc.
          </p>
        </div>
        <Button asChild type="button" variant="outline">
          <Link href={`/weddings/${weddingId}/plan`}>Xem gói dịch vụ</Link>
        </Button>
      </div>
    );
  }

  const messages: Record<string, string> = {
    RECEPTION_TYPE_EXISTS: "Loại tiệc này đã tồn tại. Tải lại danh sách để xem tiệc đã tạo.",
    RECEPTION_CONCURRENCY_CONFLICT:
      "Thông tin tiệc đã thay đổi. Tải lại thông tin mới nhất trước khi lưu tiếp.",
    RECEPTION_DELETING: "Tiệc đang được xóa nên không thể chỉnh sửa.",
    RECEPTION_DELETION_DISABLED: "Chức năng xóa tiệc hiện chưa khả dụng.",
    RECEPTION_FINALIZED: "Tiệc đã kết thúc và dữ liệu đã chuyển sang chế độ chỉ xem.",
    RECEPTION_ALREADY_FINALIZED: "Tiệc này đã được kết thúc trước đó.",
  };
  const message = error instanceof ApiError ? messages[error.backendCode ?? ""] : undefined;
  if (!message) return <ErrorState error={error} retry={retry} />;
  return (
    <div role="alert" className="space-y-3 rounded-xl border border-destructive/30 p-4">
      <p className="text-sm">{message}</p>
      {retry && (
        <Button type="button" variant="outline" onClick={retry}>
          Tải lại thông tin
        </Button>
      )}
    </div>
  );
}

function FinalizeReceptionModal({
  weddingId,
  reception,
  onClose,
}: {
  weddingId: string;
  reception: Reception;
  onClose: () => void;
}) {
  const { api } = useRuntime();
  const client = useQueryClient();
  const [confirmText, setConfirmText] = useState("");
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const preview = useQuery({
    queryKey: receptionKeys.finalizationPreview(weddingId, reception.id),
    queryFn: ({ signal }) => getFinalizationPreview(api, weddingId, reception.id, signal),
  });
  const finalize = useMutation({
    mutationFn: () =>
      finalizeReception(api, weddingId, reception.id, preview.data?.version ?? reception.version),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: receptionKeys.list(weddingId) }),
        client.invalidateQueries({ queryKey: receptionKeys.detail(weddingId, reception.id) }),
      ]);
      onClose();
    },
  });

  const label = receptionLabels[reception.type];
  const hasPending =
    preview.data &&
    (preview.data.pendingRsvpChangeRequests > 0 ||
      preview.data.pendingArrivalRecords > 0 ||
      preview.data.pendingInvitationJobs > 0);

  function handleConfirmSubmit(event: FormEvent) {
    event.preventDefault();
    if (confirmText.trim() !== "KẾT THÚC") {
      setConfirmError('Vui lòng nhập đúng chữ "KẾT THÚC" để xác nhận.');
      return;
    }
    setConfirmError(null);
    finalize.mutate();
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="small"
      title={`Kết thúc tiệc ${label}?`}
      description="Dữ liệu của tiệc sẽ được khóa sau khi xác nhận."
    >
      <form onSubmit={handleConfirmSubmit} className="space-y-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-foreground/90">Dữ liệu chuyển sang chế độ chỉ xem</p>
          <ul className="divide-y divide-border/40 rounded-2xl bg-muted/35 px-3.5 py-1">
            {[
              { Icon: CalendarHeart, text: "Thông tin và cấu hình tiệc" },
              { Icon: Users, text: "Danh sách khách mời và suất khách" },
              { Icon: CalendarCheck2, text: "Thiệp mời và xác nhận tham dự" },
              { Icon: Armchair, text: "Sơ đồ bàn và phân bổ chỗ ngồi" },
              { Icon: QrCode, text: "Check-in và xử lý khách phát sinh" },
            ].map(({ Icon, text }) => (
              <li key={text} className="flex items-center justify-between gap-3 py-2 text-xs text-foreground/90">
                <span className="flex items-center gap-2.5">
                  <Icon className="size-3.5 shrink-0 text-primary/75" />
                  <span>{text}</span>
                </span>
                <Lock className="size-3 shrink-0 text-muted-foreground/70" />
              </li>
            ))}
          </ul>
        </div>

        {preview.isPending ? (
          <p className="text-xs text-muted-foreground">Đang kiểm tra nghiệp vụ tồn đọng...</p>
        ) : preview.isError ? (
          <ErrorState error={preview.error} retry={() => void preview.refetch()} />
        ) : hasPending ? (
          <div className="space-y-1.5 rounded-xl border border-amber-300/80 bg-amber-50/80 p-3 text-xs text-amber-950">
            <p className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="size-3.5 shrink-0 text-amber-700" />
              Cần rà soát trước khi kết thúc
            </p>
            <ul className="list-disc space-y-1 pl-5">
              {preview.data.pendingRsvpChangeRequests > 0 && (
                <li>
                  {preview.data.pendingRsvpChangeRequests} yêu cầu RSVP chờ duyệt
                  {preview.data.pendingRsvpExtraPlaces > 0
                    ? ` (+${preview.data.pendingRsvpExtraPlaces} suất)`
                    : ""}
                  .{" "}
                  <Link
                    href={`/weddings/${weddingId}/receptions/${reception.id}/rsvp`}
                    onClick={onClose}
                    className="font-medium text-primary underline"
                  >
                    Rà soát RSVP
                  </Link>
                </li>
              )}
              {preview.data.pendingArrivalRecords > 0 && (
                <li>
                  {preview.data.pendingArrivalRecords} lượt khách đến chưa xử lý ({preview.data.pendingArrivalPeople} người).{" "}
                  <Link
                    href={`/weddings/${weddingId}/receptions/${reception.id}/check-in`}
                    onClick={onClose}
                    className="font-medium text-primary underline"
                  >
                    Rà soát Check-in
                  </Link>
                </li>
              )}
              {preview.data.pendingInvitationJobs > 0 && (
                <li>
                  {preview.data.pendingInvitationJobs} lượt gửi thiệp đang chờ.{" "}
                  <Link
                    href={`/weddings/${weddingId}/receptions/${reception.id}/invitations`}
                    onClick={onClose}
                    className="font-medium text-primary underline"
                  >
                    Kiểm tra Thiệp mời
                  </Link>
                </li>
              )}
            </ul>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 px-0.5 text-xs">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold text-emerald-700">Sẵn sàng kết thúc tiệc</p>
              <p className="text-muted-foreground">
                Không còn yêu cầu RSVP hoặc lượt đón khách đang chờ xử lý.
              </p>
            </div>
          </div>
        )}

        <div className="flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Các tiệc khác không bị ảnh hưởng. Bạn vẫn có thể xem báo cáo và đối soát quà mừng.
          </span>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="finalize-confirm-input" className="block text-xs font-medium text-foreground">
            Nhập <span className="font-semibold">KẾT THÚC</span> để xác nhận
          </label>
          <Input
            id="finalize-confirm-input"
            value={confirmText}
            onChange={(e) => {
              setConfirmText(e.target.value);
              if (confirmError) setConfirmError(null);
            }}
            placeholder="KẾT THÚC"
            autoComplete="off"
            aria-invalid={confirmError ? true : undefined}
          />
          {confirmError && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {confirmError}
            </p>
          )}
        </div>

        {finalize.isError && (
          <ReceptionError
            error={finalize.error}
            weddingId={weddingId}
            retry={() => void preview.refetch()}
          />
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose} disabled={finalize.isPending}>
            Hủy
          </Button>
          <Button
            type="submit"
            disabled={finalize.isPending || preview.isPending}
          >
            {finalize.isPending ? "Đang kết thúc..." : "Kết thúc tiệc"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
